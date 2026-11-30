import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { MetricsService } from './metrics.service';

function getRoutePattern(req: Request): string {
  if (!req.route?.path || req.route.path === '/{*splat}') {
    return 'unmatched';
  }
  const base = req.baseUrl || '';
  const path = typeof req.route.path === 'string' ? req.route.path : String(req.route.path);
  const full = `${base}${path}`.replace(/\/+/g, '/');
  return full.length > 1 && full.endsWith('/') ? full.slice(0, -1) : full;
}

@Injectable()
export class ObservabilityMiddleware implements NestMiddleware {
  constructor(private readonly metricsService: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const startHrTime = process.hrtime.bigint();

    res.on('finish', () => {
      const endHrTime = process.hrtime.bigint();
      const durationSeconds = Number(endHrTime - startHrTime) / 1e9;
      const route = getRoutePattern(req);

      this.metricsService.recordHttpRequest(
        req.method,
        route,
        String(res.statusCode),
        durationSeconds,
      );
    });

    next();
  }
}
