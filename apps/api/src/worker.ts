import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { WorkerModule } from './worker/worker.module';
import { OutboxWorker } from './worker/outbox-worker.service';

/**
 * Bootstrap function for the outbox worker process. It has no HTTP server: it dispatches
 * outbox events to webhook endpoints until it receives SIGTERM or SIGINT.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });
  const logger = app.get(Logger);
  app.useLogger(logger);

  const worker = app.get(OutboxWorker);

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      logger.warn(`Received ${signal} again, exiting without waiting`);
      process.exit(1);
    }
    shuttingDown = true;
    logger.log(`Received ${signal}, stopping the outbox worker`);

    try {
      await worker.stop();
      await app.close();
      process.exit(0);
    } catch (error) {
      logger.error('Outbox worker shutdown failed', error instanceof Error ? error.stack : error);
      process.exit(1);
    }
  };

  process.on('SIGTERM', signal => void shutdown(signal));
  process.on('SIGINT', signal => void shutdown(signal));

  worker.start();
}

bootstrap().catch((error: unknown) => {
  console.error(
    'Outbox worker failed to start',
    error instanceof Error ? error.stack : String(error),
  );
  process.exit(1);
});
