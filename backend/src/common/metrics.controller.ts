import { Controller, Get, Header, Optional } from '@nestjs/common';
import { AiFinOpsService } from '../ai/ai-finops.service';
import { ResilienceService } from './resilience.service';
import { DurableJobQueueService } from '../queues/durable-job-queue.service';

@Controller('metrics')
export class MetricsController {
  constructor(
    @Optional() private readonly aiFinOps?: AiFinOpsService,
    @Optional() private readonly resilience?: ResilienceService,
    @Optional() private readonly durableJobQueue?: DurableJobQueueService,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async getMetrics(): Promise<string> {
    const lines: string[] = [];

    lines.push('# HELP isml_uptime_seconds Process uptime in seconds');
    lines.push('# TYPE isml_uptime_seconds gauge');
    lines.push(`isml_uptime_seconds ${Math.floor(process.uptime())}`);

    if (this.aiFinOps) {
      const summary = await this.aiFinOps.getSummary();
      lines.push('# HELP isml_ai_calls_total Total AI calls');
      lines.push('# TYPE isml_ai_calls_total counter');
      lines.push(`isml_ai_calls_total ${summary.totalCalls ?? 0}`);

      lines.push('# HELP isml_ai_cache_hits_total Total AI cache hits');
      lines.push('# TYPE isml_ai_cache_hits_total counter');
      lines.push(`isml_ai_cache_hits_total ${summary.cacheHits ?? 0}`);

      lines.push('# HELP isml_ai_failovers_total Total AI failovers');
      lines.push('# TYPE isml_ai_failovers_total counter');
      lines.push(`isml_ai_failovers_total ${summary.failoverCalls ?? 0}`);

      lines.push('# HELP isml_ai_errors_total Total AI errors');
      lines.push('# TYPE isml_ai_errors_total counter');
      lines.push(`isml_ai_errors_total ${summary.errorCalls ?? 0}`);

      lines.push('# HELP isml_ai_cost_usd_total Total estimated AI cost in USD');
      lines.push('# TYPE isml_ai_cost_usd_total counter');
      lines.push(`isml_ai_cost_usd_total ${summary.totalCostUsd ?? 0}`);
    }

    if (this.resilience) {
      const snapshots = this.resilience.getCircuitSnapshots();
      lines.push(
        '# HELP isml_circuit_state Circuit breaker state (0=CLOSED, 1=OPEN, 2=HALF_OPEN)',
      );
      lines.push('# TYPE isml_circuit_state gauge');
      lines.push(
        '# HELP isml_circuit_failures Consecutive circuit breaker failures',
      );
      lines.push('# TYPE isml_circuit_failures gauge');

      const stateMap: Record<string, number> = {
        CLOSED: 0,
        OPEN: 1,
        HALF_OPEN: 2,
      };

      for (const snap of snapshots) {
        const provider = String(snap.provider).replace(/"/g, '\\"');
        const stateVal = stateMap[snap.state] ?? 0;
        lines.push(`isml_circuit_state{provider="${provider}"} ${stateVal}`);
        lines.push(
          `isml_circuit_failures{provider="${provider}"} ${snap.failures ?? 0}`,
        );
      }
    }

    if (this.durableJobQueue) {
      const stats = await this.durableJobQueue.getStats();
      lines.push('# HELP isml_queue_jobs Number of durable queue jobs by status');
      lines.push('# TYPE isml_queue_jobs gauge');
      lines.push(`isml_queue_jobs{status="pending"} ${stats.pending ?? 0}`);
      lines.push(`isml_queue_jobs{status="processing"} ${stats.processing ?? 0}`);
      lines.push(`isml_queue_jobs{status="completed"} ${stats.completed ?? 0}`);
      lines.push(`isml_queue_jobs{status="dead_letter"} ${stats.deadLetter ?? 0}`);
    }

    return lines.join('\n') + '\n';
  }
}
