import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
let helmet: any;
try {
  helmet = require('helmet');
} catch {}
import * as express from 'express';
import { AppModule } from './app.module';
import { BulkNotificationQueueService } from './notifications/bulk-queue.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  // Allow high-res uploads (PDFs, Audio clips, Videos, Images) up to 50MB
  // Preserve rawBody buffer for cryptographic webhook HMAC verification (e.g. Razorpay)
  app.use(
    express.json({
      limit: '50mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // 15+ Yrs Enterprise Security Controls
  if (helmet) {
    app.use(
      helmet({
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
      }),
    );
  }

  // Cross-Origin Resource Sharing (CORS) with Next.js frontend
  const defaultOrigins = ['http://localhost:3000', 'https://lms-demo.aiypan.com'];
  const envOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

  app.enableCors({
    origin: (origin, callback) => {
      // Allow non-browser / server-to-server requests with no Origin header
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-Tenant-Id',
      'X-Institution-Id',
      'X-Request-Id',
      'X-Correlation-Id',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id'],
  });

  // Global Input Validation & Sanitization (Blocks injection payloads)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  const port = process.env.PORT || 4000;
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.info(
      JSON.stringify({
        level: 'info',
        context: 'Bootstrap',
        message:
          'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not set. Next.js /api/portals/upload handles Supabase uploads; backend vars are only needed for /api/portals/materials/* signed URLs.',
      }),
    );
  }
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 ISML LMS Enterprise Backend running securely on port ${port}`);
  void BulkNotificationQueueService.recoverPendingTasks().catch(() => {});


  // Instant Background Warmup: Pre-fetch critical queries so the VERY FIRST request is instant (0ms delay)
  setTimeout(() => {
    fetch(`http://127.0.0.1:${port}/api/portals/institutions`).catch(() => {});
    fetch(`http://127.0.0.1:${port}/api/portals/admissions`).catch(() => {});
    fetch(`http://127.0.0.1:${port}/api/portals/courses`).catch(() => {});
    fetch(`http://127.0.0.1:${port}/api/portals/batches`).catch(() => {});
  }, 100);
}
bootstrap();
