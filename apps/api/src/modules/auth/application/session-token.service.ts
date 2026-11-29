import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { UserProfile, UserRole } from '@nyx/contracts';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_MS,
  SESSION_MAX_LIFETIME_MS,
  type AccessTokenPayload,
} from '../auth.constants';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  customerId: string | null;
  tokenVersion: number;
}

export interface IssuedSession {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: UserProfile;
}

interface LockedRefreshToken {
  id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  family_expires_at: Date;
  revoked_at: Date | null;
}

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function toProfile(user: SessionUser): UserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserRole,
    customerId: user.customerId,
  };
}

const sessionUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  customerId: true,
  tokenVersion: true,
} as const;

/**
 * Issues access tokens and manages rotating refresh tokens.
 *
 * Refresh tokens are opaque random values; only their SHA-256 hash is stored. Every refresh
 * replaces the presented token with a new one in the same family. Presenting a token that was
 * already rotated means it was copied, so the whole family is revoked.
 */
@Injectable()
export class SessionTokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async startSession(user: SessionUser, ipAddress?: string): Promise<IssuedSession> {
    const familyExpiresAt = new Date(Date.now() + SESSION_MAX_LIFETIME_MS);
    const refreshToken = randomBytes(32).toString('base64url');
    const created = await this.prisma.refreshToken.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: hashToken(refreshToken),
        expiresAt: this.nextExpiry(familyExpiresAt),
        familyExpiresAt,
        createdByIp: ipAddress ?? null,
      },
    });

    return this.buildSession(user, refreshToken, created.expiresAt);
  }

  async rotate(rawToken: string, ipAddress?: string): Promise<IssuedSession> {
    const outcome = await this.prisma.$transaction(async tx => {
      const [current] = await tx.$queryRaw<LockedRefreshToken[]>`
        SELECT id, user_id, family_id, expires_at, family_expires_at, revoked_at
        FROM refresh_tokens
        WHERE token_hash = ${hashToken(rawToken)}
        FOR UPDATE
      `;
      if (!current) {
        return { kind: 'invalid' } as const;
      }

      if (current.revoked_at) {
        await tx.refreshToken.updateMany({
          where: { familyId: current.family_id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return { kind: 'reused', userId: current.user_id, familyId: current.family_id } as const;
      }

      if (current.expires_at.getTime() <= Date.now()) {
        return { kind: 'invalid' } as const;
      }

      const user = await tx.user.findUnique({
        where: { id: current.user_id },
        select: sessionUserSelect,
      });
      if (!user) {
        return { kind: 'invalid' } as const;
      }

      const refreshToken = randomBytes(32).toString('base64url');
      const replacement = await tx.refreshToken.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          familyId: current.family_id,
          tokenHash: hashToken(refreshToken),
          expiresAt: this.nextExpiry(current.family_expires_at),
          familyExpiresAt: current.family_expires_at,
          createdByIp: ipAddress ?? null,
        },
      });
      await tx.refreshToken.update({
        where: { id: current.id },
        data: { revokedAt: new Date(), replacedById: replacement.id },
      });

      return { kind: 'rotated', user, refreshToken, expiresAt: replacement.expiresAt } as const;
    });

    if (outcome.kind === 'reused') {
      await this.auditService.record({
        actorId: outcome.userId,
        action: 'SESSION_REFRESH_REUSE_DETECTED',
        resourceType: 'session',
        resourceId: outcome.familyId,
        ipAddress: ipAddress ?? null,
      });
    }
    if (outcome.kind !== 'rotated') {
      throw new UnauthorizedException('Session expired');
    }

    return this.buildSession(outcome.user, outcome.refreshToken, outcome.expiresAt);
  }

  /**
   * Revokes the session the refresh token belongs to. Unknown tokens are ignored so that logout
   * always succeeds.
   */
  async revokeSession(rawToken: string): Promise<void> {
    const token = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      select: { familyId: true },
    });
    if (!token) {
      return;
    }
    await this.prisma.refreshToken.updateMany({
      where: { familyId: token.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Ends every session of a user and invalidates all access tokens issued so far.
   */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  private nextExpiry(familyExpiresAt: Date): Date {
    return new Date(Math.min(Date.now() + REFRESH_TOKEN_TTL_MS, familyExpiresAt.getTime()));
  }

  private buildSession(
    user: SessionUser,
    refreshToken: string,
    refreshTokenExpiresAt: Date,
  ): IssuedSession {
    const payload: AccessTokenPayload = { sub: user.id, ver: user.tokenVersion };
    return {
      accessToken: this.jwtService.sign(payload),
      accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken,
      refreshTokenExpiresAt,
      user: toProfile(user),
    };
  }
}
