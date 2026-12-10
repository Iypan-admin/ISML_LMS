import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { LiveClassesModule } from './live-classes/live-classes.module';
import { PortalsDataModule } from './portals/portals.module';
import { SpeakingModule } from './speaking/speaking.module';
import { AiModule } from './ai/ai.module';
import { RateLimitGuard } from './common/rate-limit.guard';
import { TenantInterceptor } from './common/tenant.interceptor';
import { IdempotencyInterceptor } from './common/idempotency.interceptor';
import { HealthController } from './common/health.controller';
import { MetricsController } from './common/metrics.controller';
import { CorrelationMiddleware } from './common/correlation.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    LiveClassesModule,
    PortalsDataModule,
    SpeakingModule,
    AiModule,
  ],
  controllers: [AppController, HealthController, MetricsController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: IdempotencyInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
