import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  PIX_KEYS_PER_ACCOUNT_LIMIT,
  type CreatedPixKeyResponse,
  type CreatePixKeyRequest,
  type PixKeyResponse,
  type PixKeyStatus,
  type PixKeyType,
  type ResolvePixKeyResponse,
  type TransferPixRequest,
  type TransferResponse,
  type UserProfile,
  type VerifyPixKeyRequest,
} from '@nyx/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuditRequestContext, AuditService } from '../audit/audit.service';
import { ExecuteTransferUseCase } from '../transfers/application/use-cases/transfer.use-cases';
import { isUniqueConstraintError } from '../common/application/request-hash';
import {
  assertCanOperateAccount,
  assertCanReadCustomer,
  resolveCustomerScope,
} from '../auth/application/policies/resource-access.policy';
import {
  isValidCpf,
  isValidEmail,
  maskAccountNumber,
  maskDocument,
  maskKeyValue,
  maskName,
  normalizeEmail,
  normalizeLookupKey,
  normalizePhone,
  onlyDigits,
} from './pix-keys';

export const PIX_CURRENCY = 'BRL';
export const PIX_BANK_NAME = 'NYX';
const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFICATION_ATTEMPTS = 5;

interface LockedAccountRow {
  id: string;
  customer_id: string;
  currency: string;
  status: string;
}

type PixKeyRecord = Prisma.PixKeyGetPayload<object>;

function hashVerificationCode(keyId: string, code: string): string {
  return createHash('sha256').update(`${keyId}:${code}`).digest('hex');
}

@Injectable()
export class PixService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly executeTransferUseCase: ExecuteTransferUseCase,
  ) {}

  async createKey(
    dto: CreatePixKeyRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<CreatedPixKeyResponse> {
    const keyValue = this.normalizeNewKey(dto);
    const requiresVerification = dto.keyType === 'phone';
    const keyId = randomUUID();
    const verificationCode = requiresVerification
      ? String(randomInt(0, 1_000_000)).padStart(6, '0')
      : null;

    let created: PixKeyRecord;
    try {
      created = await this.prisma.$transaction(async tx => {
        const [account] = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT id, customer_id, currency, status
          FROM accounts
          WHERE id = ${dto.accountId}
          FOR UPDATE
        `;
        if (!account) {
          throw new NotFoundException(`Account "${dto.accountId}" not found`);
        }
        assertCanOperateAccount(currentUser, account.customer_id);
        if (account.status !== 'active') {
          throw new BadRequestException('Pix keys can only be linked to active accounts');
        }
        if (account.currency !== PIX_CURRENCY) {
          throw new BadRequestException('Pix keys can only be linked to BRL accounts');
        }

        const holder = await tx.customer.findUniqueOrThrow({
          where: { id: account.customer_id },
          select: { documentNumber: true, email: true },
        });
        this.assertKeyBelongsToHolder(dto.keyType, keyValue, holder);

        const now = new Date();
        await tx.pixKey.deleteMany({
          where: { keyValue, status: 'pending_verification', verificationExpiresAt: { lt: now } },
        });

        const keysOnAccount = await tx.pixKey.count({
          where: {
            accountId: account.id,
            OR: [
              { status: 'active' },
              { status: 'pending_verification', verificationExpiresAt: { gte: now } },
            ],
          },
        });
        if (keysOnAccount >= PIX_KEYS_PER_ACCOUNT_LIMIT) {
          throw new ConflictException(
            `An account can hold at most ${PIX_KEYS_PER_ACCOUNT_LIMIT} Pix keys`,
          );
        }

        const existing = await tx.pixKey.findUnique({ where: { keyValue }, select: { id: true } });
        if (existing) {
          throw new ConflictException('This Pix key is already registered');
        }

        const key = await tx.pixKey.create({
          data: {
            id: keyId,
            accountId: account.id,
            keyType: dto.keyType,
            keyValue,
            status: requiresVerification ? 'pending_verification' : 'active',
            ...(verificationCode
              ? {
                  verificationCodeHash: hashVerificationCode(keyId, verificationCode),
                  verificationExpiresAt: new Date(now.getTime() + VERIFICATION_TTL_MS),
                }
              : {}),
          },
        });

        await this.auditService.record(
          {
            ...auditContext,
            actorId: currentUser.id,
            action: 'PIX_KEY_REGISTERED',
            resourceType: 'pix_key',
            resourceId: key.id,
            details: {
              accountId: key.accountId,
              keyType: key.keyType,
              keyMasked: maskKeyValue(dto.keyType, keyValue),
              status: key.status,
            },
          },
          tx,
        );

        return key;
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('This Pix key is already registered');
      }
      throw error;
    }

    return {
      ...this.toKeyResponse(created),
      ...(verificationCode && process.env.NODE_ENV !== 'production' ? { verificationCode } : {}),
    };
  }

  async verifyKey(
    keyId: string,
    dto: VerifyPixKeyRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<PixKeyResponse> {
    const outcome = await this.prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM pix_keys WHERE id = ${keyId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException(`Pix key "${keyId}" not found`);
      }
      const key = await tx.pixKey.findUniqueOrThrow({
        where: { id: keyId },
        include: { account: { select: { customerId: true } } },
      });
      assertCanOperateAccount(currentUser, key.account.customerId);

      if (key.status !== 'pending_verification' || !key.verificationCodeHash) {
        throw new ConflictException('This Pix key is not awaiting verification');
      }
      if (!key.verificationExpiresAt || key.verificationExpiresAt.getTime() < Date.now()) {
        return { error: 'Verification code expired; register the key again' } as const;
      }
      if (key.verificationAttempts >= MAX_VERIFICATION_ATTEMPTS) {
        return { error: 'Too many invalid attempts; register the key again' } as const;
      }

      const expected = Buffer.from(key.verificationCodeHash, 'hex');
      const provided = Buffer.from(hashVerificationCode(key.id, dto.code), 'hex');
      if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
        await tx.pixKey.update({
          where: { id: key.id },
          data: { verificationAttempts: { increment: 1 } },
        });
        return { error: 'Invalid verification code' } as const;
      }

      const verified = await tx.pixKey.update({
        where: { id: key.id },
        data: {
          status: 'active',
          verificationCodeHash: null,
          verificationExpiresAt: null,
          verificationAttempts: 0,
        },
      });

      await this.auditService.record(
        {
          ...auditContext,
          actorId: currentUser.id,
          action: 'PIX_KEY_VERIFIED',
          resourceType: 'pix_key',
          resourceId: verified.id,
          details: { accountId: verified.accountId, keyType: verified.keyType },
        },
        tx,
      );

      return { key: verified } as const;
    });

    if ('error' in outcome) {
      throw new BadRequestException(outcome.error);
    }
    return this.toKeyResponse(outcome.key);
  }

  async listKeys(accountId: string, currentUser: UserProfile): Promise<PixKeyResponse[]> {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: { customerId: true },
    });
    if (!account) {
      throw new NotFoundException(`Account "${accountId}" not found`);
    }
    assertCanReadCustomer(currentUser, account.customerId);

    const keys = await this.prisma.pixKey.findMany({
      where: {
        accountId,
        OR: [
          { status: 'active' },
          { status: 'pending_verification', verificationExpiresAt: { gte: new Date() } },
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return keys.map(key => this.toKeyResponse(key));
  }

  async deleteKey(
    keyId: string,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<void> {
    await this.prisma.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM pix_keys WHERE id = ${keyId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException(`Pix key "${keyId}" not found`);
      }
      const key = await tx.pixKey.findUniqueOrThrow({
        where: { id: keyId },
        include: { account: { select: { customerId: true } } },
      });
      assertCanOperateAccount(currentUser, key.account.customerId);

      await tx.pixKey.delete({ where: { id: key.id } });
      await this.auditService.record(
        {
          ...auditContext,
          actorId: currentUser.id,
          action: 'PIX_KEY_REMOVED',
          resourceType: 'pix_key',
          resourceId: key.id,
          details: {
            accountId: key.accountId,
            keyType: key.keyType,
            keyMasked: maskKeyValue(key.keyType as PixKeyType, key.keyValue),
          },
        },
        tx,
      );
    });
  }

  async resolveKey(rawKey: string, currentUser: UserProfile): Promise<ResolvePixKeyResponse> {
    this.assertCanUseDirectory(currentUser);
    const { key, account } = await this.findActiveKey(rawKey);

    return {
      key: key.keyValue,
      keyType: key.keyType as PixKeyType,
      recipientName: maskName(account.customer.name),
      documentMasked: maskDocument(account.customer.documentNumber),
      bankName: PIX_BANK_NAME,
      accountNumberMasked: maskAccountNumber(account.accountNumber),
    };
  }

  async transferByPix(
    dto: TransferPixRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<TransferResponse> {
    this.assertCanUseDirectory(currentUser);
    const { account } = await this.findActiveKey(dto.pixKey);

    if (account.id === dto.sourceAccountId) {
      throw new BadRequestException('A Pix transfer cannot be sent to the source account');
    }

    return this.executeTransferUseCase.execute(
      {
        sourceAccountId: dto.sourceAccountId,
        destinationAccountId: account.id,
        amount: dto.amount,
        currency: PIX_CURRENCY,
        idempotencyKey: dto.idempotencyKey,
        description: dto.description ?? `Pix para ${maskName(account.customer.name)}`,
      },
      currentUser,
      auditContext,
    );
  }

  private assertCanUseDirectory(currentUser: UserProfile): void {
    if (resolveCustomerScope(currentUser).kind === 'none') {
      throw new ForbiddenException('Only account holders can use the Pix directory');
    }
  }

  private async findActiveKey(rawKey: string) {
    const keyValue = normalizeLookupKey(rawKey);
    const key = await this.prisma.pixKey.findUnique({
      where: { keyValue },
      include: { account: { include: { customer: true } } },
    });
    if (
      !key ||
      key.status !== 'active' ||
      key.account.status !== 'active' ||
      key.account.currency !== PIX_CURRENCY
    ) {
      throw new NotFoundException('Pix key not found');
    }
    return { key, account: key.account };
  }

  private normalizeNewKey(dto: CreatePixKeyRequest): string {
    const raw = dto.keyValue ?? '';
    switch (dto.keyType) {
      case 'random':
        return randomUUID();
      case 'cpf': {
        if (!isValidCpf(raw)) {
          throw new BadRequestException('CPF key must be a valid CPF');
        }
        return onlyDigits(raw);
      }
      case 'email': {
        const email = normalizeEmail(raw);
        if (!isValidEmail(email)) {
          throw new BadRequestException('Email key must be a valid email address');
        }
        return email;
      }
      case 'phone': {
        const phone = normalizePhone(raw);
        if (!phone) {
          throw new BadRequestException(
            'Phone key must be in international format, for example +5511999999999',
          );
        }
        return phone;
      }
    }
  }

  private assertKeyBelongsToHolder(
    keyType: PixKeyType,
    keyValue: string,
    holder: { documentNumber: string; email: string },
  ): void {
    if (keyType === 'cpf' && onlyDigits(holder.documentNumber) !== keyValue) {
      throw new UnprocessableEntityException("A CPF key must match the account holder's CPF");
    }
    if (keyType === 'email' && normalizeEmail(holder.email) !== keyValue) {
      throw new UnprocessableEntityException(
        "An email key must match the account holder's registered email",
      );
    }
  }

  private toKeyResponse(key: PixKeyRecord): PixKeyResponse {
    return {
      id: key.id,
      accountId: key.accountId,
      keyType: key.keyType as PixKeyType,
      keyValue: key.keyValue,
      status: key.status as PixKeyStatus,
      createdAt: key.createdAt.toISOString(),
    };
  }
}
