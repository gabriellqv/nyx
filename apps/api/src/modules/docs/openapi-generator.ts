import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV3,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  healthResponseSchema,
  createCustomerSchema,
  customerResponseSchema,
  createAccountSchema,
  accountResponseSchema,
  accountLookupResponseSchema,
  accountPageResponseSchema,
  depositRequestSchema,
  ledgerReconciliationResponseSchema,
  createTransferSchema,
  transferResponseSchema,
  transferPageResponseSchema,
  reverseTransferSchema,
  registerUserSchema,
  loginSchema,
  userProfileSchema,
  authResponseSchema,
  registerWebhookEndpointSchema,
  webhookEndpointResponseSchema,
  webhookDeliveryResponseSchema,
  outboxEventListQuerySchema,
  outboxEventResponseSchema,
  outboxEventPageResponseSchema,
  createPaymentSchema,
  paymentResponseSchema,
  paymentPageResponseSchema,
  reconciliationReportSchema,
  runReconciliationSchema,
  cursorPaginationSchema,
  createCardSchema,
  cardResponseSchema,
  cardCredentialsResponseSchema,
  issuedCardResponseSchema,
  updateCardStatusSchema,
  updateCardLimitSchema,
  simulateCardPurchaseSchema,
  cardTransactionResponseSchema,
  createPixKeySchema,
  pixKeyResponseSchema,
  createdPixKeyResponseSchema,
  verifyPixKeySchema,
  resolvePixKeyResponseSchema,
  transferPixSchema,
  onboardingRequestSchema,
  onboardingResponseSchema,
  statementQuerySchema,
  statementPageSchema,
} from '@nyx/contracts';

// Extend zod with openapi properties
extendZodWithOpenApi(z);

export function buildOpenApiDocument(): ReturnType<OpenApiGeneratorV3['generateDocument']> {
  const registry = new OpenAPIRegistry();

  const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'JWT bearer access token',
  });

  const errorResponseSchema = registry.register(
    'ErrorResponse',
    z
      .object({
        statusCode: z.number(),
        timestamp: z.string(),
        path: z.string(),
        correlationId: z.string().optional(),
        message: z.union([z.string(), z.array(z.string())]),
        error: z.string().optional(),
      })
      .openapi({
        description: 'Standard RFC-compatible error structure emitted by AllExceptionsFilter',
      }),
  );

  const livenessSchema = z.object({
    status: z.string(),
    uptime: z.number(),
  });

  const readinessSchema = z.object({
    status: z.string(),
    database: z.string(),
  });

  const dispatchBatchResultSchema = z.object({
    processedCount: z.number(),
    publishedCount: z.number(),
    failedCount: z.number(),
    deadLetteredCount: z.number(),
    results: z.array(
      z.object({
        endpointId: z.string().uuid(),
        deliveryId: z.string().uuid(),
        statusCode: z.number().nullable(),
        status: z.enum(['success', 'failed']),
        durationMs: z.number(),
        error: z.string().optional(),
      }),
    ),
  });

  const idParam = z.object({
    id: z.string().uuid(),
  });

  // 1. Health
  registry.registerPath({
    method: 'get',
    path: '/health',
    summary: 'Operational health status',
    tags: ['Health'],
    responses: {
      200: {
        description: 'Service operational status',
        content: { 'application/json': { schema: healthResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/health/live',
    summary: 'Process liveness probe',
    tags: ['Health'],
    responses: {
      200: {
        description: 'Process is alive and responding',
        content: { 'application/json': { schema: livenessSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/health/ready',
    summary: 'Database readiness probe',
    tags: ['Health'],
    responses: {
      200: {
        description: 'Database is reachable',
        content: { 'application/json': { schema: readinessSchema } },
      },
      503: {
        description: 'Database is unavailable',
        content: { 'application/json': { schema: readinessSchema } },
      },
    },
  });

  // 2. Metrics
  registry.registerPath({
    method: 'get',
    path: '/metrics',
    summary: 'Prometheus operational and business metrics',
    tags: ['Observability'],
    responses: {
      200: {
        description: 'Prometheus metrics text format',
        content: { 'text/plain': { schema: z.string() } },
      },
    },
  });

  // 3. Documentation
  registry.registerPath({
    method: 'get',
    path: '/openapi.json',
    summary: 'OpenAPI specification JSON',
    tags: ['Documentation'],
    responses: {
      200: {
        description: 'OpenAPI 3.0 specification document',
        content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/docs',
    summary: 'Interactive API reference UI',
    tags: ['Documentation'],
    responses: {
      200: {
        description: 'Interactive documentation HTML',
        content: { 'text/html': { schema: z.string() } },
      },
    },
  });

  // 4. Auth
  registry.registerPath({
    method: 'post',
    path: '/auth/register',
    summary: 'Register a new customer account',
    tags: ['Auth'],
    request: {
      body: { content: { 'application/json': { schema: registerUserSchema } } },
    },
    responses: {
      201: {
        description: 'User registered successfully',
        content: { 'application/json': { schema: authResponseSchema } },
      },
      400: {
        description: 'Validation failed or email already registered',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/login',
    summary: 'Authenticate credentials and obtain session tokens',
    tags: ['Auth'],
    request: {
      body: { content: { 'application/json': { schema: loginSchema } } },
    },
    responses: {
      200: {
        description: 'Credentials authenticated successfully',
        content: { 'application/json': { schema: authResponseSchema } },
      },
      401: {
        description: 'Invalid credentials or account locked',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/refresh',
    summary: 'Refresh expired access token via refresh token',
    tags: ['Auth'],
    request: {
      body: {
        content: {
          'application/json': {
            schema: z.object({ refreshToken: z.string().optional() }),
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Access token refreshed successfully',
        content: { 'application/json': { schema: authResponseSchema } },
      },
      401: {
        description: 'Invalid or revoked refresh token',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/logout',
    summary: 'End current session and revoke refresh token',
    tags: ['Auth'],
    request: {
      body: {
        content: {
          'application/json': {
            schema: z.object({ refreshToken: z.string().optional() }),
          },
        },
      },
    },
    responses: {
      204: { description: 'Session ended successfully' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/logout-all',
    summary: 'Revoke all sessions and invalidate active tokens',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Auth'],
    responses: {
      204: { description: 'All active sessions invalidated' },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/auth/me',
    summary: 'Get currently authenticated user identity',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Auth'],
    responses: {
      200: {
        description: 'Current user profile',
        content: { 'application/json': { schema: userProfileSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  // 5. Onboarding
  registry.registerPath({
    method: 'post',
    path: '/onboarding',
    summary: 'Onboard customer details and open an initial account',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Onboarding'],
    request: {
      body: { content: { 'application/json': { schema: onboardingRequestSchema } } },
    },
    responses: {
      201: {
        description: 'Customer onboarded successfully',
        content: { 'application/json': { schema: onboardingResponseSchema } },
      },
      400: {
        description: 'Validation failed or customer already exists',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  // 6. Customers
  registry.registerPath({
    method: 'post',
    path: '/customers',
    summary: 'Create customer profile (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Customers'],
    request: {
      body: { content: { 'application/json': { schema: createCustomerSchema } } },
    },
    responses: {
      201: {
        description: 'Customer profile created',
        content: { 'application/json': { schema: customerResponseSchema } },
      },
      400: {
        description: 'Validation failed',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/customers',
    summary: 'List customer profiles (admin and auditor only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Customers'],
    responses: {
      200: {
        description: 'Customer profiles list',
        content: { 'application/json': { schema: z.array(customerResponseSchema) } },
      },
      403: {
        description: 'Forbidden: admin or auditor role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/customers/{id}',
    summary: 'Retrieve customer details by ID',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Customers'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Customer details',
        content: { 'application/json': { schema: customerResponseSchema } },
      },
      404: {
        description: 'Customer not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  // 7. Accounts
  registry.registerPath({
    method: 'post',
    path: '/accounts',
    summary: 'Open a new financial account (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: {
      body: { content: { 'application/json': { schema: createAccountSchema } } },
    },
    responses: {
      201: {
        description: 'Account opened successfully',
        content: { 'application/json': { schema: accountResponseSchema } },
      },
      400: {
        description: 'Validation failed',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/accounts',
    summary: 'List financial accounts with pagination',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: {
      query: cursorPaginationSchema.extend({
        customerId: z.string().uuid().optional(),
      }),
    },
    responses: {
      200: {
        description: 'Paginated accounts list',
        content: { 'application/json': { schema: accountPageResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/accounts/lookup',
    summary: 'Lookup an active recipient account by account number',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: {
      query: z.object({
        accountNumber: z.string().min(1),
      }),
    },
    responses: {
      200: {
        description: 'Recipient account preview',
        content: { 'application/json': { schema: accountLookupResponseSchema } },
      },
      404: {
        description: 'Account not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/accounts/{id}',
    summary: 'Retrieve account details and balance',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Account details',
        content: { 'application/json': { schema: accountResponseSchema } },
      },
      404: {
        description: 'Account not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/accounts/{id}/deposit',
    summary: 'Deposit funds into an account (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: {
      params: idParam,
      body: { content: { 'application/json': { schema: depositRequestSchema } } },
    },
    responses: {
      200: {
        description: 'Funds deposited successfully',
        content: { 'application/json': { schema: accountResponseSchema } },
      },
      400: {
        description: 'Invalid deposit payload',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/accounts/{id}/reconcile',
    summary: 'Reconcile account balance against double-entry ledger postings',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Account ledger reconciliation results',
        content: { 'application/json': { schema: ledgerReconciliationResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/accounts/{id}/statement',
    summary: 'Account statement with running ledger balances and cursor pagination',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Accounts'],
    request: {
      params: idParam,
      query: statementQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated statement entries',
        content: { 'application/json': { schema: statementPageSchema } },
      },
    },
  });

  // 8. Transfers
  registry.registerPath({
    method: 'post',
    path: '/transfers',
    summary: 'Execute atomic money transfer between accounts',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Transfers'],
    request: {
      body: { content: { 'application/json': { schema: createTransferSchema } } },
    },
    responses: {
      201: {
        description: 'Transfer executed and posted to ledger',
        content: { 'application/json': { schema: transferResponseSchema } },
      },
      400: {
        description: 'Insufficient funds or validation failed',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/transfers',
    summary: 'List transfers with optional filters and cursor pagination',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Transfers'],
    request: {
      query: cursorPaginationSchema.extend({
        accountId: z.string().uuid().optional(),
        status: z.string().optional(),
      }),
    },
    responses: {
      200: {
        description: 'Paginated transfers list',
        content: { 'application/json': { schema: transferPageResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/transfers/{id}',
    summary: 'Get transfer details by ID',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Transfers'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Transfer details',
        content: { 'application/json': { schema: transferResponseSchema } },
      },
      404: {
        description: 'Transfer not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/transfers/{id}/reverse',
    summary: 'Reverse posted transfer (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Transfers'],
    request: {
      params: idParam,
      body: { content: { 'application/json': { schema: reverseTransferSchema } } },
    },
    responses: {
      200: {
        description: 'Transfer reversal posted to ledger',
        content: { 'application/json': { schema: transferResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      409: {
        description: 'Transfer already reversed or not eligible for reversal',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  // 9. Payments
  registry.registerPath({
    method: 'post',
    path: '/payments',
    summary: 'Process incoming payment deposit (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Payments'],
    request: {
      body: { content: { 'application/json': { schema: createPaymentSchema } } },
    },
    responses: {
      201: {
        description: 'Payment processed and ledger posted',
        content: { 'application/json': { schema: paymentResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/payments',
    summary: 'List account payments with cursor pagination',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Payments'],
    request: {
      query: cursorPaginationSchema.extend({
        accountId: z.string().uuid(),
      }),
    },
    responses: {
      200: {
        description: 'Paginated payments list',
        content: { 'application/json': { schema: paymentPageResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/payments/{id}',
    summary: 'Retrieve payment by ID',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Payments'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Payment details',
        content: { 'application/json': { schema: paymentResponseSchema } },
      },
      404: {
        description: 'Payment not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  // 10. Cards
  registry.registerPath({
    method: 'post',
    path: '/cards',
    summary: 'Issue a new payment card for an account',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: {
      body: { content: { 'application/json': { schema: createCardSchema } } },
    },
    responses: {
      201: {
        description: 'Card issued with credentials',
        content: { 'application/json': { schema: issuedCardResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/cards',
    summary: 'List payment cards for user accounts',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: {
      query: z.object({ accountId: z.string().uuid().optional() }),
    },
    responses: {
      200: {
        description: 'List of issued cards',
        content: { 'application/json': { schema: z.array(cardResponseSchema) } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/cards/{id}/credentials',
    summary: 'Reveal full card number and security code for an active or blocked card',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Card number and security code derived on demand',
        content: { 'application/json': { schema: cardCredentialsResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/cards/{id}/transactions',
    summary: 'List transactions for a specific card',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'List of card transactions',
        content: { 'application/json': { schema: z.array(cardTransactionResponseSchema) } },
      },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/cards/{id}/status',
    summary: 'Lock, unlock, or cancel a card',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: {
      params: idParam,
      body: { content: { 'application/json': { schema: updateCardStatusSchema } } },
    },
    responses: {
      200: {
        description: 'Card status updated',
        content: { 'application/json': { schema: cardResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/cards/{id}/limit',
    summary: 'Update card daily spending limit',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: {
      params: idParam,
      body: { content: { 'application/json': { schema: updateCardLimitSchema } } },
    },
    responses: {
      200: {
        description: 'Card limit updated',
        content: { 'application/json': { schema: cardResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/cards/simulate-purchase',
    summary: 'Simulate point-of-sale card transaction authorization',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Cards'],
    request: {
      body: { content: { 'application/json': { schema: simulateCardPurchaseSchema } } },
    },
    responses: {
      200: {
        description: 'Authorization result (approved or declined)',
        content: { 'application/json': { schema: cardTransactionResponseSchema } },
      },
    },
  });

  // 11. Pix
  registry.registerPath({
    method: 'post',
    path: '/pix/keys',
    summary: 'Register a Pix key for an account',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Pix'],
    request: {
      body: { content: { 'application/json': { schema: createPixKeySchema } } },
    },
    responses: {
      201: {
        description: 'Pix key registered and pending verification if required',
        content: { 'application/json': { schema: createdPixKeyResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/pix/keys/{id}/verify',
    summary: 'Verify pending Pix key registration code',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Pix'],
    request: {
      params: idParam,
      body: { content: { 'application/json': { schema: verifyPixKeySchema } } },
    },
    responses: {
      200: {
        description: 'Pix key verified and activated',
        content: { 'application/json': { schema: pixKeyResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/pix/keys',
    summary: 'List active Pix keys for an account',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Pix'],
    request: {
      query: z.object({ accountId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: 'List of registered Pix keys',
        content: { 'application/json': { schema: z.array(pixKeyResponseSchema) } },
      },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/pix/keys/{id}',
    summary: 'Deregister and delete a Pix key',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Pix'],
    request: { params: idParam },
    responses: {
      204: { description: 'Pix key removed' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/pix/resolve',
    summary: 'Resolve destination Pix key in central directory',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Pix'],
    request: {
      query: z.object({ key: z.string().min(1).max(77) }),
    },
    responses: {
      200: {
        description: 'Resolved recipient account details',
        content: { 'application/json': { schema: resolvePixKeyResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/pix/transfers',
    summary: 'Execute instant Pix payment transfer',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Pix'],
    request: {
      body: { content: { 'application/json': { schema: transferPixSchema } } },
    },
    responses: {
      201: {
        description: 'Pix transfer posted to ledger',
        content: { 'application/json': { schema: transferResponseSchema } },
      },
    },
  });

  // 12. Reconciliation
  registry.registerPath({
    method: 'post',
    path: '/reconciliation/run',
    summary: 'Trigger full balance and ledger reconciliation (admin/auditor only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Reconciliation'],
    request: {
      body: {
        content: {
          'application/json': {
            schema: runReconciliationSchema.optional(),
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Reconciliation report',
        content: { 'application/json': { schema: reconciliationReportSchema } },
      },
      403: {
        description: 'Forbidden: admin or auditor role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/reconciliation/history',
    summary: 'List historical reconciliation audit reports',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Reconciliation'],
    request: {
      query: z.object({ limit: z.coerce.number().optional() }),
    },
    responses: {
      200: {
        description: 'List of past reconciliation reports',
        content: { 'application/json': { schema: z.array(reconciliationReportSchema) } },
      },
    },
  });

  // 13. Webhooks
  registry.registerPath({
    method: 'post',
    path: '/webhooks/endpoints',
    summary: 'Register webhook subscriber endpoint (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    request: {
      body: { content: { 'application/json': { schema: registerWebhookEndpointSchema } } },
    },
    responses: {
      201: {
        description: 'Endpoint registered with returned signing secret',
        content: {
          'application/json': {
            schema: webhookEndpointResponseSchema.extend({ secret: z.string() }),
          },
        },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/webhooks/endpoints',
    summary: 'List configured webhook subscriber endpoints (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    responses: {
      200: {
        description: 'List of webhook subscriber endpoints',
        content: { 'application/json': { schema: z.array(webhookEndpointResponseSchema) } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/webhooks/endpoints/{id}',
    summary: 'Get details for a webhook subscriber endpoint (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Webhook subscriber endpoint details',
        content: { 'application/json': { schema: webhookEndpointResponseSchema } },
      },
      404: {
        description: 'Endpoint not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/webhooks/endpoints/{id}',
    summary: 'Deactivate and delete webhook subscriber endpoint (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    request: { params: idParam },
    responses: {
      204: { description: 'Webhook endpoint deleted' },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/webhooks/deliveries',
    summary: 'Audit log of webhook delivery attempts (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    request: {
      query: z.object({ endpointId: z.string().uuid().optional() }),
    },
    responses: {
      200: {
        description: 'List of webhook delivery attempts',
        content: { 'application/json': { schema: z.array(webhookDeliveryResponseSchema) } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/webhooks/dispatch',
    summary: 'Manually dispatch pending outbox events (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    responses: {
      200: {
        description: 'Batch dispatch summary',
        content: { 'application/json': { schema: dispatchBatchResultSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/webhooks/events',
    summary: 'List transactional outbox events (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    request: {
      query: outboxEventListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated outbox events list',
        content: { 'application/json': { schema: outboxEventPageResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/webhooks/events/{id}/retry',
    summary: 'Requeue a dead-lettered outbox event (admin only)',
    security: [{ [bearerAuth.name]: [] }],
    tags: ['Webhooks'],
    request: { params: idParam },
    responses: {
      200: {
        description: 'Outbox event requeued for worker delivery',
        content: { 'application/json': { schema: outboxEventResponseSchema } },
      },
      403: {
        description: 'Forbidden: admin role required',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      404: {
        description: 'Outbox event not found',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
      409: {
        description: 'Event is not in failed state',
        content: { 'application/json': { schema: errorResponseSchema } },
      },
    },
  });

  const generator = new OpenApiGeneratorV3(registry.definitions);

  return generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Nyx Financial Infrastructure API',
      version: '0.3.0',
      description:
        'Core banking and double-entry ledger platform modeling strict auditability, atomic operations, and transactional outbox event delivery.',
    },
    servers: [
      {
        url: '/',
        description: 'Current environment server',
      },
    ],
  });
}

let cachedDocument: ReturnType<typeof buildOpenApiDocument> | null = null;

export function getOpenApiDocument(): ReturnType<typeof buildOpenApiDocument> {
  if (!cachedDocument) {
    cachedDocument = buildOpenApiDocument();
  }
  return cachedDocument;
}
