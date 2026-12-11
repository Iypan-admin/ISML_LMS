import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RedisService } from '../common/redis.service';
import { ResilienceService } from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { DurableJobQueueService } from '../queues/durable-job-queue.service';
import { QueuesController } from '../queues/queues.controller';
import { AiFinOpsService } from './ai-finops.service';
import { AiGatewayService } from './ai-gateway.service';
import { OutputGuardrailService } from './output-guardrail.service';
import { EmbeddingService } from '../rag/embedding.service';
import { RagService } from '../rag/rag.service';
import { RagController } from '../rag/rag.controller';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [QueuesController, RagController],
  providers: [
    AiFinOpsService,
    AiGatewayService,
    OutputGuardrailService,
    EmbeddingService,
    RagService,
    DurableJobQueueService,
    ResilienceService,
    StructuredLoggerService,
    RedisService,
  ],
  exports: [
    AiFinOpsService,
    AiGatewayService,
    OutputGuardrailService,
    EmbeddingService,
    RagService,
    DurableJobQueueService,
    ResilienceService,
    StructuredLoggerService,
    RedisService,
  ],
})
export class AiModule {}
