import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  MINIMUM_CUSTOMER_AGE,
  ageOn,
  type AccountResponse,
  type CustomerResponse,
  type OnboardingRequest,
  type OnboardingResponse,
  type UserProfile,
} from '@nyx/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuditRequestContext, AuditService } from '../audit/audit.service';
import { OutboxService } from '../outbox/outbox.service';
import {
  isAccountNumberCollision,
  withUniqueAccountNumber,
} from '../accounts/domain/account-number';

const ONBOARDING_CURRENCY = 'BRL';

/**
 * Self-service onboarding: turns a registered user into a customer with a checking account.
 *
 * The user row is locked so concurrent attempts by the same user produce one customer. An
 * existing customer record is never attached to the user, even when the email matches, because
 * the email alone does not prove ownership of that record.
 */
@Injectable()
export class OnboardCustomerUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
  ) {}

  async execute(
    currentUser: UserProfile,
    dto: OnboardingRequest,
    auditContext: AuditRequestContext = {},
  ): Promise<OnboardingResponse> {
    if (currentUser.role !== 'user') {
      throw new ForbiddenException('Only customer users can open an account through onboarding');
    }
    if (currentUser.customerId) {
      throw new ConflictException('This user already has a customer profile');
    }
    if (ageOn(dto.birthDate, new Date()) < MINIMUM_CUSTOMER_AGE) {
      throw new UnprocessableEntityException(
        `Customers must be at least ${MINIMUM_CUSTOMER_AGE} years old`,
      );
    }

    try {
      return await withUniqueAccountNumber(accountNumber =>
        this.onboard(currentUser, dto, accountNumber, auditContext),
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002' &&
        !isAccountNumberCollision(error)
      ) {
        throw new ConflictException('A customer with this CPF or email already exists');
      }
      throw error;
    }
  }

  private async onboard(
    currentUser: UserProfile,
    dto: OnboardingRequest,
    accountNumber: string,
    auditContext: AuditRequestContext,
  ): Promise<OnboardingResponse> {
    return this.prisma.$transaction(async tx => {
      const [user] = await tx.$queryRaw<
        Array<{ id: string; email: string; customer_id: string | null }>
      >`
        SELECT id, email, customer_id FROM users WHERE id = ${currentUser.id} FOR UPDATE
      `;
      if (!user) {
        throw new ForbiddenException('User not found');
      }
      if (user.customer_id) {
        throw new ConflictException('This user already has a customer profile');
      }

      const conflicting = await tx.customer.findFirst({
        where: { OR: [{ documentNumber: dto.documentNumber }, { email: user.email }] },
        select: { documentNumber: true },
      });
      if (conflicting) {
        throw new ConflictException(
          conflicting.documentNumber === dto.documentNumber
            ? 'A customer with this CPF already exists'
            : 'This email already belongs to another customer record',
        );
      }

      const customer = await tx.customer.create({
        data: {
          id: randomUUID(),
          name: dto.fullName,
          email: user.email,
          documentNumber: dto.documentNumber,
          birthDate: new Date(`${dto.birthDate}T00:00:00Z`),
          status: 'active',
        },
      });
      await tx.user.update({ where: { id: user.id }, data: { customerId: customer.id } });

      const account = await tx.account.create({
        data: {
          id: randomUUID(),
          customerId: customer.id,
          accountNumber,
          currency: ONBOARDING_CURRENCY,
          type: 'checking',
          status: 'active',
          balance: 0n,
        },
      });

      await this.auditService.record(
        {
          ...auditContext,
          actorId: user.id,
          action: 'CUSTOMER_ONBOARDED',
          resourceType: 'customer',
          resourceId: customer.id,
          details: { accountId: account.id, accountNumber: account.accountNumber },
        },
        tx,
      );
      await this.outboxService.recordEvent(
        {
          eventType: 'customer.onboarded',
          aggregateType: 'customer',
          aggregateId: customer.id,
          payload: { customerId: customer.id, accountId: account.id },
        },
        tx,
      );

      const customerResponse: CustomerResponse = {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        documentNumber: customer.documentNumber,
        status: customer.status as CustomerResponse['status'],
        createdAt: customer.createdAt.toISOString(),
        updatedAt: customer.updatedAt.toISOString(),
      };
      const accountResponse: AccountResponse = {
        id: account.id,
        customerId: account.customerId,
        accountNumber: account.accountNumber,
        currency: account.currency,
        type: account.type as AccountResponse['type'],
        status: account.status as AccountResponse['status'],
        balance: account.balance.toString(),
        createdAt: account.createdAt.toISOString(),
        updatedAt: account.updatedAt.toISOString(),
      };
      return { customer: customerResponse, account: accountResponse };
    });
  }
}
