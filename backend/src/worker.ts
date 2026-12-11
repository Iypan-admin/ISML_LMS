import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { StructuredLoggerService } from './common/structured-logger.service';

async function bootstrapWorker() {
  process.env.BULLMQ_WORKER_ENABLED = 'true';

  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();

  let logger: StructuredLoggerService | undefined;
  try {
    logger = app.get(StructuredLoggerService, { strict: false });
  } catch {
    // Fallback to console.log if StructuredLoggerService is not available
  }

  const log = (message: string, meta?: Record<string, any>) => {
    if (logger) {
      logger.log(message, meta);
    } else {
      console.log(message, meta ?? '');
    }
  };

  log('Standalone BullMQ worker process started', {
    pid: process.pid,
    concurrency: Math.max(1, Number(process.env.BULLMQ_CONCURRENCY || 5)),
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`Received ${signal}, shutting down standalone worker gracefully...`);
    try {
      await app.close();
      log('Standalone worker closed cleanly');
      process.exit(0);
    } catch (err) {
      console.error('Error during standalone worker shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrapWorker().catch((err) => {
  console.error('Failed to start standalone BullMQ worker:', err);
  process.exit(1);
});
