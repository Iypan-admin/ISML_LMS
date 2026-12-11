import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AlertingService } from '../common/alerting.service';
import { AuditLogService } from '../common/audit-log.service';
import { RedisService } from '../common/redis.service';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';
import { PromptInjectionGuard } from '../common/prompt-injection.guard';
import { ResilienceService } from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { TelemetryController } from '../common/telemetry.controller';
import { BullMqQueueService } from '../queues/bullmq-queue.service';
import { DurableJobQueueService } from '../queues/durable-job-queue.service';
import { QueuesController } from '../queues/queues.controller';
import { AiFinOpsService } from './ai-finops.service';
import { AiGatewayService } from './ai-gateway.service';
import { OutputGuardrailService } from './output-guardrail.service';
import { TenantAiPolicyService } from './tenant-ai-policy.service';
import { EmbeddingService } from '../rag/embedding.service';
import { RagEvalService } from '../rag/rag-eval.service';
import { RagService } from '../rag/rag.service';
import { RagController } from '../rag/rag.controller';
import { SemanticCacheService } from '../rag/semantic-cache.service';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [QueuesController, RagController, TelemetryController],
  providers: [
    AiFinOpsService,
    AiGatewayService,
    OutputGuardrailService,
    TenantAiPolicyService,
    EmbeddingService,
    SemanticCacheService,
    RagService,
    RagEvalService,
    BullMqQueueService,
    DurableJobQueueService,
    ResilienceService,
    StructuredLoggerService,
    RedisService,
    RealtimeEventBusService,
    PromptInjectionGuard,
    AlertingService,
    AuditLogService,
  ],
  exports: [
    AiFinOpsService,
    AiGatewayService,
    OutputGuardrailService,
    TenantAiPolicyService,
    EmbeddingService,
    SemanticCacheService,
    RagService,
    RagEvalService,
    BullMqQueueService,
    DurableJobQueueService,
    ResilienceService,
    StructuredLoggerService,
    RedisService,
    RealtimeEventBusService,
    PromptInjectionGuard,
    AlertingService,
    AuditLogService,
  ],
})
export class AiModule {}
