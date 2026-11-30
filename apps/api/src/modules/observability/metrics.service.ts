import { Injectable } from '@nestjs/common';
import { Registry, collectDefaultMetrics, Counter, Histogram, Gauge } from 'prom-client';
import { PrismaService } from '../../infrastructure/database/prisma.service';

@Injectable()
export class MetricsService {
  private readonly registry: Registry;
  private readonly httpRequestsTotal: Counter<string>;
  private readonly httpRequestDurationSeconds: Histogram<string>;
  private readonly outboxPendingEvents: Gauge<string>;
  private readonly outboxFailedEvents: Gauge<string>;
  private readonly financialTransfersTotal: Gauge<string>;
  private readonly financialPaymentsTotal: Gauge<string>;
  private readonly accountsTotal: Gauge<string>;

  constructor(private readonly prisma: PrismaService) {
    this.registry = new Registry();

    // Default Node.js and process runtime metrics
    collectDefaultMetrics({ register: this.registry });

    // Explicit gauges matching initial baseline metrics
    new Gauge({
      name: 'process_uptime_seconds',
      help: 'The total uptime of the process in seconds.',
      registers: [this.registry],
      collect() {
        this.set(process.uptime());
      },
    });

    new Gauge({
      name: 'nodejs_heap_used_bytes',
      help: 'Total heap memory currently in use in bytes.',
      registers: [this.registry],
      collect() {
        this.set(process.memoryUsage().heapUsed);
      },
    });

    this.httpRequestsTotal = new Counter({
      name: 'nyx_http_requests_total',
      help: 'Total HTTP requests handled by the API by method, route, and status.',
      labelNames: ['method', 'route', 'status'],
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram({
      name: 'nyx_http_request_duration_seconds',
      help: 'HTTP request duration in seconds histogram.',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });

    this.outboxPendingEvents = new Gauge({
      name: 'nyx_outbox_pending_events',
      help: 'Number of pending transactional outbox events awaiting dispatch.',
      registers: [this.registry],
    });

    this.outboxFailedEvents = new Gauge({
      name: 'nyx_outbox_failed_events',
      help: 'Number of outbox events that used every delivery attempt and await an admin replay.',
      registers: [this.registry],
    });

    this.financialTransfersTotal = new Gauge({
      name: 'nyx_financial_transfers_total',
      help: 'Total number of posted financial transfers.',
      registers: [this.registry],
    });

    this.financialPaymentsTotal = new Gauge({
      name: 'nyx_financial_payments_total',
      help: 'Total number of processed incoming payments.',
      registers: [this.registry],
    });

    this.accountsTotal = new Gauge({
      name: 'nyx_accounts_total',
      help: 'Total number of registered customer financial accounts.',
      registers: [this.registry],
    });
  }

  recordHttpRequest(method: string, route: string, status: string, durationSeconds: number): void {
    const labels = {
      method: method.toUpperCase(),
      route: route || 'unmatched',
      status: String(status),
    };
    this.httpRequestsTotal.inc(labels);
    this.httpRequestDurationSeconds.observe(labels, durationSeconds);
  }

  incrementHttpRequest(method: string, statusCode: number): void {
    this.recordHttpRequest(method, 'unmatched', String(statusCode), 0.001);
  }

  async getPrometheusMetrics(): Promise<string> {
    const [pendingOutbox, failedOutbox, transfers, payments, accounts] = await Promise.all([
      this.prisma.outboxEvent.count({ where: { status: 'pending' } }),
      this.prisma.outboxEvent.count({ where: { status: 'failed' } }),
      this.prisma.transfer.count(),
      this.prisma.payment.count(),
      this.prisma.account.count(),
    ]);

    this.outboxPendingEvents.set(pendingOutbox);
    this.outboxFailedEvents.set(failedOutbox);
    this.financialTransfersTotal.set(transfers);
    this.financialPaymentsTotal.set(payments);
    this.accountsTotal.set(accounts);

    return this.registry.metrics();
  }

  get contentType(): string {
    return this.registry.contentType;
  }
}
