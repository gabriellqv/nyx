import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import type { LoginRequest, RegisterUserRequest } from '@nyx/contracts';
import { User } from '../../domain/entities/user.entity';
import { USER_REPOSITORY, type IUserRepository } from '../ports/user.repository';
import { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { AuditService } from '../../../audit/audit.service';
import { isUniqueConstraintError } from '../../../common/application/request-hash';
import { IssuedSession, SessionTokenService } from '../session-token.service';
import {
  LOGIN_LOCKOUT_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  PASSWORD_HASH_ROUNDS,
} from '../../auth.constants';

const INVALID_CREDENTIALS = 'Invalid email or password';

let timingEqualizerHash: Promise<string> | null = null;

/**
 * A hash that is compared when the email is unknown, so that response time does not reveal
 * whether an account exists.
 */
function getTimingEqualizerHash(): Promise<string> {
  timingEqualizerHash ??= bcrypt.hash(randomUUID(), PASSWORD_HASH_ROUNDS);
  return timingEqualizerHash;
}

@Injectable()
export class RegisterUserUseCase {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    private readonly sessionTokens: SessionTokenService,
  ) {}

  async execute(dto: RegisterUserRequest, ipAddress?: string): Promise<IssuedSession> {
    const existing = await this.userRepository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('An account already exists for this email');
    }

    const user = new User({
      id: randomUUID(),
      name: dto.name,
      email: dto.email,
      passwordHash: await bcrypt.hash(dto.password, PASSWORD_HASH_ROUNDS),
      role: 'user',
      customerId: null,
    });

    let saved: User;
    try {
      saved = await this.userRepository.save(user);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('An account already exists for this email');
      }
      throw error;
    }

    return this.sessionTokens.startSession(
      {
        id: saved.id,
        email: saved.email,
        name: saved.name,
        role: saved.role,
        customerId: saved.customerId,
        tokenVersion: 0,
      },
      ipAddress,
    );
  }
}

/**
 * Verifies credentials and starts a session.
 *
 * After repeated failures the account is locked for a period. The response for a locked account
 * is the same as for wrong credentials, so the lock cannot be used to discover which emails exist.
 */
@Injectable()
export class LoginUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionTokens: SessionTokenService,
    private readonly auditService: AuditService,
  ) {}

  async execute(dto: LoginRequest, ipAddress?: string): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        customerId: true,
        tokenVersion: true,
        passwordHash: true,
        failedLoginAttempts: true,
        lockedUntil: true,
      },
    });

    if (!user) {
      await bcrypt.compare(dto.password, await getTimingEqualizerHash());
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    const locked = user.lockedUntil !== null && user.lockedUntil.getTime() > Date.now();

    if (locked) {
      await this.audit('LOGIN_BLOCKED', user.id, ipAddress);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    if (!passwordMatches) {
      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: { increment: 1 } },
        select: { failedLoginAttempts: true },
      });
      if (updated.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: new Date(Date.now() + LOGIN_LOCKOUT_MS),
          },
        });
        await this.audit('ACCOUNT_LOCKED', user.id, ipAddress);
      } else {
        await this.audit('LOGIN_FAILED', user.id, ipAddress);
      }
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const needsRehash = bcrypt.getRounds(user.passwordHash) < PASSWORD_HASH_ROUNDS;
    if (user.failedLoginAttempts > 0 || user.lockedUntil !== null || needsRehash) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          ...(needsRehash
            ? { passwordHash: await bcrypt.hash(dto.password, PASSWORD_HASH_ROUNDS) }
            : {}),
        },
      });
    }

    await this.audit('LOGIN_SUCCEEDED', user.id, ipAddress);
    return this.sessionTokens.startSession(user, ipAddress);
  }

  private async audit(action: string, userId: string, ipAddress?: string): Promise<void> {
    await this.auditService.record({
      actorId: userId,
      action,
      resourceType: 'user',
      resourceId: userId,
      ipAddress: ipAddress ?? null,
    });
  }
}

@Injectable()
export class RefreshSessionUseCase {
  constructor(private readonly sessionTokens: SessionTokenService) {}

  execute(refreshToken: string | undefined, ipAddress?: string): Promise<IssuedSession> {
    if (!refreshToken) {
      throw new UnauthorizedException('Session expired');
    }
    return this.sessionTokens.rotate(refreshToken, ipAddress);
  }
}

@Injectable()
export class LogoutUseCase {
  constructor(private readonly sessionTokens: SessionTokenService) {}

  async execute(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) {
      await this.sessionTokens.revokeSession(refreshToken);
    }
  }
}

@Injectable()
export class LogoutAllSessionsUseCase {
  constructor(
    private readonly sessionTokens: SessionTokenService,
    private readonly auditService: AuditService,
  ) {}

  async execute(userId: string, ipAddress?: string): Promise<void> {
    await this.sessionTokens.revokeAllSessions(userId);
    await this.auditService.record({
      actorId: userId,
      action: 'ALL_SESSIONS_REVOKED',
      resourceType: 'user',
      resourceId: userId,
      ipAddress: ipAddress ?? null,
    });
  }
}
