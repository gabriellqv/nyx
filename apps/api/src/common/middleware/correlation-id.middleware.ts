import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { RequestContext } from '../context/request-context';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

/**
 * Middleware ensuring every incoming request carries a correlation tracking identifier.
 * If the client does not provide an identifier, a new UUID v4 is generated and attached
 * to both request and response headers for operational tracing.
 *
 * Runs the request inside an AsyncLocalStorage store so all downstream logging and context
 * inherits the correlationId without needing explicit parameter propagation.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const correlationId =
      (req.headers[CORRELATION_ID_HEADER] as string) ||
      (req.headers['x-request-id'] as string) ||
      randomUUID();

    req.headers[CORRELATION_ID_HEADER] = correlationId;
    res.setHeader(CORRELATION_ID_HEADER, correlationId);

    RequestContext.run({ correlationId }, () => next());
  }
}
