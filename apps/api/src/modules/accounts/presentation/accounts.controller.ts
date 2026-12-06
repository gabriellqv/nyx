import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  HttpStatus,
  HttpCode,
  BadRequestException,
  Headers,
  Ip,
} from '@nestjs/common';
import {
  createAccountSchema,
  depositRequestSchema,
  type CreateAccountRequest,
  type DepositRequest,
  type AccountLookupResponse,
  type AccountResponse,
  type AccountPageResponse,
  type LedgerReconciliationResponse,
  type UserProfile,
} from '@nyx/contracts';
import { cursorPaginationSchema, statementQuerySchema, type StatementPage } from '@nyx/contracts';
import { GetAccountStatementUseCase } from '../application/use-cases/statement.use-case';
import {
  CreateAccountUseCase,
  GetAccountUseCase,
  ListAccountsUseCase,
  LookupAccountUseCase,
  DepositFundsUseCase,
  ReconcileAccountUseCase,
} from '../application/use-cases/account.use-cases';
import { CurrentUser, Roles } from '../../auth/infrastructure/decorators/auth.decorators';
import { createAuditRequestContext } from '../../audit/audit.service';
import { CORRELATION_ID_HEADER } from '../../../common/middleware/correlation-id.middleware';

@Controller('accounts')
export class AccountsController {
  constructor(
    private readonly createAccountUseCase: CreateAccountUseCase,
    private readonly getAccountUseCase: GetAccountUseCase,
    private readonly listAccountsUseCase: ListAccountsUseCase,
    private readonly lookupAccountUseCase: LookupAccountUseCase,
    private readonly depositFundsUseCase: DepositFundsUseCase,
    private readonly reconcileAccountUseCase: ReconcileAccountUseCase,
    private readonly getAccountStatementUseCase: GetAccountStatementUseCase,
  ) {}

  @Post()
  @Roles('admin')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<AccountResponse> {
    const parseResult = createAccountSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.createAccountUseCase.execute(
      parseResult.data as CreateAccountRequest,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: UserProfile,
    @Query('customerId') customerId?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<AccountPageResponse> {
    const pagination = cursorPaginationSchema.safeParse({ limit, cursor });
    if (!pagination.success) {
      throw new BadRequestException(pagination.error.format());
    }
    return this.listAccountsUseCase.execute(user, customerId, pagination.data);
  }

  @Get('lookup')
  @Roles('user', 'admin')
  async lookup(@Query('accountNumber') accountNumber?: string): Promise<AccountLookupResponse> {
    if (!accountNumber?.trim()) {
      throw new BadRequestException('Query parameter "accountNumber" is required');
    }
    return this.lookupAccountUseCase.execute(accountNumber);
  }

  @Get(':id')
  async getById(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile,
  ): Promise<AccountResponse> {
    return this.getAccountUseCase.execute(id, user);
  }

  @Post(':id/deposit')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async deposit(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<AccountResponse> {
    const parseResult = depositRequestSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.depositFundsUseCase.execute(
      id,
      parseResult.data as DepositRequest,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Get(':id/reconcile')
  async reconcile(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile,
  ): Promise<LedgerReconciliationResponse> {
    return this.reconcileAccountUseCase.execute(id, user);
  }

  @Get(':id/statement')
  async statement(
    @Param('id') id: string,
    @Query() query: Record<string, string | undefined>,
    @CurrentUser() user: UserProfile,
  ): Promise<StatementPage> {
    const parseResult = statementQuerySchema.safeParse(query);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.getAccountStatementUseCase.execute(id, parseResult.data, user);
  }
}
