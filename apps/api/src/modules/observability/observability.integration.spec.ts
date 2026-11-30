import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';
import { CORRELATION_ID_HEADER } from '../../common/middleware/correlation-id.middleware';

describe('Observability and Metrics Integration Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('1. Prometheus Metrics Endpoint', () => {
    it('should expose operational and financial metrics in Prometheus text format', async () => {
      // Trigger a request to populate request metrics
      await request(app.getHttpServer()).get('/health/live').expect(200);

      const res = await request(app.getHttpServer()).get('/metrics').expect(200);

      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toContain('process_uptime_seconds');
      expect(res.text).toContain('nodejs_heap_used_bytes');
      expect(res.text).toContain('nyx_outbox_pending_events');
      expect(res.text).toContain('nyx_outbox_failed_events');
      expect(res.text).toContain('nyx_financial_transfers_total');
      expect(res.text).toContain('nyx_financial_payments_total');
      expect(res.text).toContain('nyx_accounts_total');
      expect(res.text).toContain('nyx_http_requests_total');
      expect(res.text).toContain('nyx_http_request_duration_seconds');
    });

    it('should record bounded route patterns instead of raw paths with IDs', async () => {
      await request(app.getHttpServer()).get('/health/live').expect(200);
      await request(app.getHttpServer()).get('/unknown-endpoint-random-12345').expect(404);

      const res = await request(app.getHttpServer()).get('/metrics').expect(200);

      expect(res.text).toMatch(
        /nyx_http_requests_total\{method="GET",route="\/health\/live",status="200"\}/,
      );
      expect(res.text).toMatch(
        /nyx_http_requests_total\{method="GET",route="unmatched",status="404"\}/,
      );
      expect(res.text).not.toContain('/unknown-endpoint-random-12345');
    });
  });

  describe('2. Correlation ID Middleware and Tracing', () => {
    it('should attach correlation ID from request header and return it in response', async () => {
      const customTraceId = 'test-trace-id-987654321';
      const res = await request(app.getHttpServer())
        .get('/health/live')
        .set(CORRELATION_ID_HEADER, customTraceId)
        .expect(200);

      expect(res.headers[CORRELATION_ID_HEADER]).toBe(customTraceId);
    });

    it('should generate a valid UUID correlation ID when none is provided', async () => {
      const res = await request(app.getHttpServer()).get('/health/live').expect(200);

      expect(res.headers[CORRELATION_ID_HEADER]).toBeDefined();
      expect(res.headers[CORRELATION_ID_HEADER]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
    });
  });

  describe('3. Operational Health Probes', () => {
    it('should respond with 200 OK on liveness probe', async () => {
      const res = await request(app.getHttpServer()).get('/health/live').expect(200);

      expect(res.body.status).toBe('ok');
      expect(typeof res.body.uptime).toBe('number');
    });

    it('should respond with 200 OK on readiness probe when database is reachable', async () => {
      const res = await request(app.getHttpServer()).get('/health/ready').expect(200);

      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('ok');
    });
  });
});
