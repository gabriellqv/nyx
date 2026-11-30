import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { OutboxEventPageResponse, OutboxEventResponse } from '@nyx/contracts';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';
import { createTestAccessToken } from '../../testing/auth-test-helper';

describe('Outbox event administration (dead letter and replay)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let userToken: string;
  let receiver: http.Server;
  let receiverBaseUrl: string;
  const requestCounts = new Map<string, number>();

  beforeAll(async () => {
    receiver = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        requestCounts.set(path, (requestCounts.get(path) ?? 0) + 1);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ received: true }));
      });
    });
    await new Promise<void>(resolve => {
      receiver.listen(0, '127.0.0.1', () => {
        receiverBaseUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`;
        resolve();
      });
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await new Promise<void>(resolve => receiver.close(() => resolve()));
    await prisma.$disconnect();
    await app.close();
  });

  beforeEach(async () => {
    requestCounts.clear();
    await prisma.webhookDelivery.deleteMany();
    await prisma.webhookEndpoint.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.auditLog.deleteMany();
    adminToken = await createTestAccessToken(app, { role: 'admin' });
    userToken = await createTestAccessToken(app, { role: 'user' });
  });

  async function createEvent(
    status: 'pending' | 'processing' | 'published' | 'failed',
    createdAt: Date,
    overrides: { retryCount?: number; maxRetries?: number; errorMessage?: string | null } = {},
  ): Promise<string> {
    const id = randomUUID();
    await prisma.outboxEvent.create({
      data: {
        id,
        eventType: 'transfer.posted',
        aggregateType: 'transfer',
        aggregateId: randomUUID(),
        payload: JSON.stringify({ secret: 'not exposed in listings' }),
        status,
        retryCount: overrides.retryCount ?? (status === 'failed' ? 3 : 0),
        maxRetries: overrides.maxRetries ?? 3,
        errorMessage:
          overrides.errorMessage !== undefined
            ? overrides.errorMessage
            : status === 'failed'
              ? 'One or more webhook deliveries failed'
              : null,
        createdAt,
        processedAt: status === 'published' ? createdAt : null,
        lockedAt: status === 'processing' ? new Date() : null,
        lockedBy: status === 'processing' ? 'some-worker' : null,
      },
    });
    return id;
  }

  describe('GET /webhooks/events', () => {
    it('should filter by status and paginate newest first with a cursor', async () => {
      const base = Date.now() - 60_000;
      const failedIds = [
        await createEvent('failed', new Date(base + 1_000)),
        await createEvent('failed', new Date(base + 2_000)),
        await createEvent('failed', new Date(base + 3_000)),
      ];
      await createEvent('published', new Date(base + 4_000));
      await createEvent('pending', new Date(base + 5_000));

      const firstPage = await request(app.getHttpServer())
        .get('/webhooks/events')
        .query({ status: 'failed', limit: 2 })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const first = firstPage.body as OutboxEventPageResponse;

      expect(first.items.map(item => item.id)).toEqual([failedIds[2], failedIds[1]]);
      expect(first.hasMore).toBe(true);
      expect(first.nextCursor).toBe(failedIds[1]);

      const item = first.items[0] as OutboxEventResponse & { payload?: unknown };
      expect(item).toEqual({
        id: failedIds[2],
        eventType: 'transfer.posted',
        aggregateType: 'transfer',
        aggregateId: expect.any(String),
        status: 'failed',
        attempts: 3,
        maxAttempts: 3,
        nextRetryAt: expect.any(String),
        lastError: 'One or more webhook deliveries failed',
        createdAt: new Date(base + 3_000).toISOString(),
        processedAt: null,
      });
      expect(item.payload).toBeUndefined();

      const secondPage = await request(app.getHttpServer())
        .get('/webhooks/events')
        .query({ status: 'failed', limit: 2, cursor: first.nextCursor })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const second = secondPage.body as OutboxEventPageResponse;

      expect(second.items.map(event => event.id)).toEqual([failedIds[0]]);
      expect(second.hasMore).toBe(false);
      expect(second.nextCursor).toBeNull();
    });

    it('should list every status when no filter is given', async () => {
      await createEvent('failed', new Date(Date.now() - 3_000));
      await createEvent('published', new Date(Date.now() - 2_000));
      await createEvent('processing', new Date(Date.now() - 1_000));

      const response = await request(app.getHttpServer())
        .get('/webhooks/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect((response.body as OutboxEventPageResponse).items.map(item => item.status)).toEqual([
        'processing',
        'published',
        'failed',
      ]);
    });

    it('should reject an unknown status or an invalid limit', async () => {
      await request(app.getHttpServer())
        .get('/webhooks/events')
        .query({ status: 'dead' })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get('/webhooks/events')
        .query({ limit: 0 })
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);
    });

    it('should be restricted to administrators', async () => {
      await request(app.getHttpServer())
        .get('/webhooks/events')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);

      await request(app.getHttpServer()).get('/webhooks/events').expect(401);
    });
  });

  describe('POST /webhooks/events/:id/retry', () => {
    it('should return 404 for an unknown event', async () => {
      await request(app.getHttpServer())
        .post(`/webhooks/events/${randomUUID()}/retry`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });

    it.each(['pending', 'processing', 'published'] as const)(
      'should return 409 for a %s event and leave it unchanged',
      async status => {
        const id = await createEvent(status, new Date());
        const before = await prisma.outboxEvent.findUniqueOrThrow({ where: { id } });

        await request(app.getHttpServer())
          .post(`/webhooks/events/${id}/retry`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(409);

        expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id } })).toEqual(before);
        expect(await prisma.auditLog.count()).toBe(0);
      },
    );

    it('should be restricted to administrators', async () => {
      const id = await createEvent('failed', new Date());

      await request(app.getHttpServer())
        .post(`/webhooks/events/${id}/retry`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);

      expect((await prisma.outboxEvent.findUniqueOrThrow({ where: { id } })).status).toBe('failed');
    });

    it('should requeue a failed event, audit it, and not resend to endpoints that already succeeded', async () => {
      const deliveredEndpoint = await prisma.webhookEndpoint.create({
        data: {
          id: randomUUID(),
          url: `${receiverBaseUrl}/already-delivered`,
          secret: 'test-secret-1',
          events: ['transfer.posted'],
          status: 'active',
        },
      });
      const failingEndpoint = await prisma.webhookEndpoint.create({
        data: {
          id: randomUUID(),
          url: `${receiverBaseUrl}/recovered`,
          secret: 'test-secret-2',
          events: ['transfer.posted'],
          status: 'active',
        },
      });

      const eventId = await createEvent('failed', new Date(Date.now() - 60_000));
      await prisma.webhookDelivery.create({
        data: {
          id: randomUUID(),
          endpointId: deliveredEndpoint.id,
          outboxEventId: eventId,
          status: 'success',
          statusCode: 200,
          attempts: 1,
        },
      });
      const failedDelivery = await prisma.webhookDelivery.create({
        data: {
          id: randomUUID(),
          endpointId: failingEndpoint.id,
          outboxEventId: eventId,
          status: 'failed',
          statusCode: 503,
          attempts: 3,
        },
      });

      const before = Date.now();
      const response = await request(app.getHttpServer())
        .post(`/webhooks/events/${eventId}/retry`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Correlation-ID', 'replay-correlation-id')
        .expect(200);

      const body = response.body as OutboxEventResponse;
      expect(body.id).toBe(eventId);
      expect(body.status).toBe('pending');
      expect(body.attempts).toBe(0);
      expect(body.lastError).toBeNull();

      const requeued = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
      expect(requeued.status).toBe('pending');
      expect(requeued.retryCount).toBe(0);
      expect(requeued.errorMessage).toBeNull();
      expect(requeued.lockedAt).toBeNull();
      expect(requeued.lockedBy).toBeNull();
      expect(requeued.nextRetryAt.getTime()).toBeGreaterThanOrEqual(before - 1_000);
      expect(requeued.nextRetryAt.getTime()).toBeLessThanOrEqual(Date.now() + 1_000);

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'OUTBOX_EVENT_REQUEUED', resourceId: eventId },
      });
      expect(audit.resourceType).toBe('outbox_event');
      expect(audit.correlationId).toBe('replay-correlation-id');
      const actor = await prisma.user.findUniqueOrThrow({ where: { id: audit.actorId ?? '' } });
      expect(actor.role).toBe('admin');
      expect(JSON.parse(audit.details ?? '{}')).toMatchObject({
        eventType: 'transfer.posted',
        previousAttempts: 3,
        previousError: 'One or more webhook deliveries failed',
      });

      await request(app.getHttpServer())
        .post('/webhooks/dispatch')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(requestCounts.get('/already-delivered')).toBeUndefined();
      expect(requestCounts.get('/recovered')).toBe(1);

      const published = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
      expect(published.status).toBe('published');
      const recovered = await prisma.webhookDelivery.findUniqueOrThrow({
        where: { id: failedDelivery.id },
      });
      expect(recovered.status).toBe('success');
      expect(recovered.attempts).toBe(4);

      // Once published the event can no longer be replayed.
      await request(app.getHttpServer())
        .post(`/webhooks/events/${eventId}/retry`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
    });
  });

  describe('GET /metrics', () => {
    it('should report dead-lettered events separately from pending ones', async () => {
      await createEvent('failed', new Date());
      await createEvent('failed', new Date());
      await createEvent('pending', new Date());

      const response = await request(app.getHttpServer()).get('/metrics').expect(200);

      expect(response.text).toContain('# TYPE nyx_outbox_failed_events gauge');
      expect(response.text).toMatch(/^nyx_outbox_failed_events 2$/m);
      expect(response.text).toMatch(/^nyx_outbox_pending_events 1$/m);
    });
  });
});
