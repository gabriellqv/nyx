import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../app.module';
import { PrismaService } from '../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../common/filters/http-exception.filter';
import { createTestAccessToken } from '../testing/auth-test-helper';
import { createFundedAccount, createTestCustomer } from '../testing/financial-fixtures';
import { OUTBOX_SETTINGS, type OutboxSettings } from '../modules/outbox/outbox-settings';
import { OutboxService } from '../modules/outbox/outbox.service';
import { WebhookDispatcher } from '../modules/webhooks/webhook-dispatcher.service';
import { OUTBOX_RETRY_BASE_DELAY_MS } from '../modules/outbox/outbox-backoff';
import { WorkerModule } from './worker.module';
import { OutboxWorker } from './outbox-worker.service';

const workerSettings: OutboxSettings = {
  pollIntervalMs: 50,
  batchSize: 10,
  leaseMs: 120_000,
  maxAttempts: 3,
  retryMaxDelayMs: 60_000,
  shutdownTimeoutMs: 5_000,
};

async function waitFor<T>(
  probe: () => Promise<T>,
  accept: (value: T) => boolean,
  timeoutMs = 5_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await probe();
  while (!accept(value)) {
    if (Date.now() > deadline) {
      throw new Error(
        `Condition not met within ${timeoutMs}ms; last value: ${JSON.stringify(value)}`,
      );
    }
    await new Promise(resolve => setTimeout(resolve, 25));
    value = await probe();
  }
  return value;
}

describe('Outbox worker integration', () => {
  let app: INestApplication;
  let workerContext: TestingModule;
  let worker: OutboxWorker;
  let prisma: PrismaService;
  let adminToken: string;
  let receiver: http.Server;
  let receiverBaseUrl: string;
  const requestCounts = new Map<string, number>();
  let receivedRequests: Array<{ path: string; headers: http.IncomingHttpHeaders; body: string }> =
    [];

  beforeAll(async () => {
    receiver = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk;
      });
      req.on('end', () => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        receivedRequests.push({ path: url.pathname, headers: req.headers, body });
        requestCounts.set(url.pathname, (requestCounts.get(url.pathname) ?? 0) + 1);
        const statusCode = url.pathname === '/always-fail' ? 503 : 200;
        const delay = Number(url.searchParams.get('delay'));
        setTimeout(
          () => {
            res.writeHead(statusCode, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ received: true }));
          },
          delay > 0 ? delay : 0,
        );
      });
    });
    await new Promise<void>(resolve => {
      receiver.listen(0, '127.0.0.1', () => {
        receiverBaseUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`;
        resolve();
      });
    });

    const appModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = appModule.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    prisma = app.get(PrismaService);

    // The worker runs in its own application context with its own database connection,
    // as it does in production where it is a separate process.
    workerContext = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(OUTBOX_SETTINGS)
      .useValue(workerSettings)
      .compile();
    await workerContext.init();
    worker = workerContext.get(OutboxWorker);
  });

  afterAll(async () => {
    await worker.stop();
    await workerContext.close();
    await new Promise<void>(resolve => receiver.close(() => resolve()));
    await prisma.$disconnect();
    await app.close();
  });

  beforeEach(async () => {
    receivedRequests = [];
    requestCounts.clear();
    await prisma.webhookDelivery.deleteMany();
    await prisma.webhookEndpoint.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.$executeRaw`TRUNCATE TABLE "card_transactions", "cards", "pix_keys", "ledger_entries", "ledger_transactions"`;
    await prisma.transferReversal.deleteMany();
    await prisma.deposit.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.transfer.deleteMany();
    await prisma.account.deleteMany();
    await prisma.customer.deleteMany();
    adminToken = await createTestAccessToken(app, { role: 'admin' });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await worker.stop();
  });

  async function registerEndpoint(path: string, events: string[] = ['*']): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/webhooks/endpoints')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ url: `${receiverBaseUrl}${path}`, events })
      .expect(201);
    return (response.body as { id: string }).id;
  }

  async function createPendingEvent(eventType = 'transfer.posted'): Promise<string> {
    const event = await workerContext.get(OutboxService).recordEvent({
      eventType,
      aggregateType: 'transfer',
      aggregateId: randomUUID(),
      payload: { test: true },
    });
    return event.id;
  }

  function findEvent(id: string) {
    return prisma.outboxEvent.findUniqueOrThrow({ where: { id } });
  }

  it('should deliver an event written by a transfer without calling the dispatch route', async () => {
    await registerEndpoint('/receiver', ['transfer.posted']);
    worker.start();

    const customerId = await createTestCustomer(prisma, {
      name: 'Worker Customer',
      email: 'worker@nyx.local',
      documentNumber: `DOC-WK-${Date.now()}`,
    });
    const sourceId = await createFundedAccount(prisma, {
      customerId,
      currency: 'USD',
      balance: 10_000n,
    });
    const destinationId = await createFundedAccount(prisma, {
      customerId,
      currency: 'USD',
      balance: 0n,
    });

    const transfer = await request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: randomUUID(),
        sourceAccountId: sourceId,
        destinationAccountId: destinationId,
        amount: 1500,
        currency: 'USD',
      })
      .expect(201);

    const created = await prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'transfer.posted', aggregateId: transfer.body.id },
    });
    // The API process uses the default attempt budget from configuration.
    expect(created.maxRetries).toBe(8);

    const published = await waitFor(
      () => findEvent(created.id),
      event => event.status === 'published',
    );
    expect(published.processedAt).not.toBeNull();
    expect(published.lockedBy).toBeNull();
    expect(requestCounts.get('/receiver')).toBe(1);
    expect(receivedRequests[0]?.headers['x-nyx-event']).toBe('transfer.posted');
  });

  it('should let the in-flight batch finish on stop and claim nothing afterwards', async () => {
    await registerEndpoint('/slow?delay=400');
    const firstId = await createPendingEvent();
    worker.start();

    await waitFor(
      async () => requestCounts.get('/slow') ?? 0,
      count => count === 1,
    );

    const drained = await worker.stop();
    expect(drained).toBe(true);
    expect(worker.isRunning()).toBe(false);

    const first = await findEvent(firstId);
    expect(first.status).toBe('published');

    const secondId = await createPendingEvent();
    await new Promise(resolve => setTimeout(resolve, workerSettings.pollIntervalMs * 6));

    const second = await findEvent(secondId);
    expect(second.status).toBe('pending');
    expect(second.lockedBy).toBeNull();
    expect(requestCounts.get('/slow')).toBe(1);
  });

  it('should give up waiting for the in-flight batch after the shutdown timeout', async () => {
    await registerEndpoint('/very-slow?delay=1500');
    const eventId = await createPendingEvent();
    worker.start();

    await waitFor(
      async () => requestCounts.get('/very-slow') ?? 0,
      count => count === 1,
    );

    const startedAt = Date.now();
    const drained = await worker.stop(100);
    expect(drained).toBe(false);
    expect(Date.now() - startedAt).toBeLessThan(1_000);

    // Stopping again waits for the loop that is still finishing its batch.
    expect(await worker.stop(5_000)).toBe(true);
    expect((await findEvent(eventId)).status).toBe('published');
  });

  it('should poll again immediately after a full batch and sleep after a partial one', async () => {
    const batch = (processedCount: number) => ({
      processedCount,
      publishedCount: processedCount,
      failedCount: 0,
      deadLetteredCount: 0,
      results: [],
    });
    const dispatchSpy = jest
      .spyOn(workerContext.get(WebhookDispatcher), 'dispatchPending')
      .mockResolvedValueOnce(batch(workerSettings.batchSize))
      .mockResolvedValueOnce(batch(workerSettings.batchSize))
      .mockResolvedValueOnce(batch(3))
      .mockResolvedValue(batch(0));

    // With a long poll interval, the second and third calls can only happen in time if the
    // worker skips the sleep after each full batch.
    const originalInterval = workerSettings.pollIntervalMs;
    workerSettings.pollIntervalMs = 10_000;
    try {
      worker.start();
      await waitFor(
        async () => dispatchSpy.mock.calls.length,
        calls => calls >= 3,
        2_000,
      );
      await new Promise(resolve => setTimeout(resolve, 300));
    } finally {
      workerSettings.pollIntervalMs = originalInterval;
    }

    // The partial third batch puts the worker to sleep for the poll interval.
    expect(dispatchSpy).toHaveBeenCalledTimes(3);
    expect(dispatchSpy).toHaveBeenCalledWith(workerSettings.batchSize, worker.getWorkerId());
  });

  it('should keep running after an iteration throws', async () => {
    await registerEndpoint('/receiver');
    const eventId = await createPendingEvent();
    jest
      .spyOn(workerContext.get(WebhookDispatcher), 'dispatchPending')
      .mockRejectedValueOnce(new Error('database briefly unavailable'));

    worker.start();

    await waitFor(
      () => findEvent(eventId),
      event => event.status === 'published',
    );
    expect(worker.isRunning()).toBe(true);
  });

  it('should schedule retries with backoff and dead-letter the event after the attempt budget', async () => {
    await registerEndpoint('/always-fail');
    const eventId = await createPendingEvent();
    expect((await findEvent(eventId)).maxRetries).toBe(workerSettings.maxAttempts);

    worker.start();

    for (let attempt = 1; attempt < workerSettings.maxAttempts; attempt += 1) {
      const scheduled = await waitFor(
        () => findEvent(eventId),
        event => event.retryCount === attempt && event.status === 'pending',
      );
      const ceiling = OUTBOX_RETRY_BASE_DELAY_MS * 2 ** attempt;
      expect(scheduled.nextRetryAt.getTime()).toBeLessThanOrEqual(Date.now() + ceiling);
      expect(scheduled.errorMessage).toContain('One or more webhook deliveries failed');
      expect(scheduled.lockedBy).toBeNull();

      // Skip the wait instead of sleeping through the jittered delay.
      await prisma.outboxEvent.updateMany({
        where: { id: eventId, status: 'pending', retryCount: attempt },
        data: { nextRetryAt: new Date(Date.now() - 1_000) },
      });
    }

    const failed = await waitFor(
      () => findEvent(eventId),
      event => event.status === 'failed',
    );
    expect(failed.retryCount).toBe(workerSettings.maxAttempts);
    expect(failed.lockedBy).toBeNull();
    expect(failed.errorMessage).toContain('One or more webhook deliveries failed');

    // A dead-lettered event is never claimed again, even when its retry time has passed.
    await prisma.outboxEvent.update({
      where: { id: eventId },
      data: { nextRetryAt: new Date(Date.now() - 60_000) },
    });
    await new Promise(resolve => setTimeout(resolve, workerSettings.pollIntervalMs * 6));
    expect(requestCounts.get('/always-fail')).toBe(workerSettings.maxAttempts);
    expect((await findEvent(eventId)).status).toBe('failed');
  });
});
