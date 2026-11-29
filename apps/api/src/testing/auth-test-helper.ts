import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { UserRole } from '@nyx/contracts';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../infrastructure/database/prisma.service';
import type { AccessTokenPayload } from '../modules/auth/auth.constants';

/**
 * Creates a user with the given role and customer link and returns an access token for it.
 * The API loads the user on every request, so tokens are only valid for users that exist.
 */
export async function createTestAccessToken(
  app: INestApplication,
  params: {
    role: UserRole;
    customerId?: string | null;
    email?: string;
    name?: string;
  },
): Promise<string> {
  const id = randomUUID();
  await app.get(PrismaService).user.create({
    data: {
      id,
      email: params.email ?? `${params.role}-${id}@nyx.test`,
      name: params.name ?? `${params.role} test user`,
      passwordHash: 'not-used-by-token-based-tests',
      role: params.role,
      customerId: params.customerId ?? null,
    },
  });

  const payload: AccessTokenPayload = { sub: id, ver: 0 };
  return app.get(JwtService).sign(payload);
}
