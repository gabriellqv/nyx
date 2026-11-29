import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { isUniqueConstraintError } from '../../common/application/request-hash';

export type InternalLedgerAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

/**
 * Returns the id of an internal ledger account, creating it on first use.
 * Runs outside the posting transaction so that two first-time postings racing on the same
 * account code cannot abort each other with a unique violation.
 */
export async function ensureLedgerAccount(
  prisma: PrismaService,
  params: { code: string; name: string; currency: string; accountType: InternalLedgerAccountType },
): Promise<string> {
  const where = { code_currency: { code: params.code, currency: params.currency } };
  const existing = await prisma.ledgerAccount.findUnique({ where, select: { id: true } });
  if (existing) {
    return existing.id;
  }

  try {
    const created = await prisma.ledgerAccount.create({
      data: { id: randomUUID(), ...params },
      select: { id: true },
    });
    return created.id;
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    const raced = await prisma.ledgerAccount.findUniqueOrThrow({ where, select: { id: true } });
    return raced.id;
  }
}
