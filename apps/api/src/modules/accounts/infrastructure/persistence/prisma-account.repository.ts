import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { Money } from '../../../common/domain/value-objects/money.vo';
import { Account, AccountType, AccountStatus } from '../../domain/entities/account.entity';
import type { IAccountRepository } from '../../application/ports/account.repository';
import type { CursorPagination } from '../../../common/application/cursor-pagination';
import { makeCursorPage } from '../../../common/application/cursor-pagination';

@Injectable()
export class PrismaAccountRepository implements IAccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<Account | null> {
    const record = await this.prisma.account.findUnique({ where: { id } });
    return record ? this.toDomain(record) : null;
  }

  async findByAccountNumber(accountNumber: string): Promise<Account | null> {
    const record = await this.prisma.account.findUnique({ where: { accountNumber } });
    return record ? this.toDomain(record) : null;
  }

  async findByCustomerId(customerId: string, pagination: CursorPagination) {
    const records = await this.prisma.account.findMany({
      where: { customerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: pagination.limit + 1,
      ...(pagination.cursor ? { cursor: { id: pagination.cursor }, skip: 1 } : {}),
    });
    return makeCursorPage(
      records.map(r => this.toDomain(r)),
      pagination.limit,
    );
  }

  async findAll(pagination: CursorPagination) {
    const records = await this.prisma.account.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: pagination.limit + 1,
      ...(pagination.cursor ? { cursor: { id: pagination.cursor }, skip: 1 } : {}),
    });
    return makeCursorPage(
      records.map(r => this.toDomain(r)),
      pagination.limit,
    );
  }

  private toDomain(record: {
    id: string;
    customerId: string;
    accountNumber: string;
    currency: string;
    type: string;
    status: string;
    balance: bigint;
    version: number;
    createdAt: Date;
    updatedAt: Date;
  }): Account {
    return new Account({
      id: record.id,
      customerId: record.customerId,
      accountNumber: record.accountNumber,
      currency: record.currency,
      type: record.type as AccountType,
      status: record.status as AccountStatus,
      balance: Money.fromMinorUnits(record.balance, record.currency),
      version: record.version,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
}
