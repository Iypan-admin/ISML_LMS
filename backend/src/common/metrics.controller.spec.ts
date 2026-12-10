import { describe, expect, it, vi } from 'vitest';
import { MetricsController } from './metrics.controller';

describe('MetricsController', () => {
  it('outputs Prometheus text format with FinOps, Resilience, and Queue stats', async () => {
    const mockAiFinOps = {
      getSummary: vi.fn().mockResolvedValue({
        totalCalls: 42,
        cacheHits: 10,
        failoverCalls: 3,
        errorCalls: 1,
        totalCostUsd: 0.1234,
      }),
    } as any;

    const mockResilience = {
      getCircuitSnapshots: vi.fn().mockReturnValue([
        { provider: 'gemini', state: 'CLOSED', failures: 0 },
        { provider: 'openai', state: 'OPEN', failures: 5 },
        { provider: 'sarvam', state: 'HALF_OPEN', failures: 2 },
      ]),
    } as any;

    const mockQueue = {
      getStats: vi.fn().mockResolvedValue({
        pending: 4,
        processing: 2,
        completed: 100,
        deadLetter: 1,
        total: 107,
      }),
    } as any;

    const controller = new MetricsController(
      mockAiFinOps,
      mockResilience,
      mockQueue,
    );
    const output = await controller.getMetrics();

    expect(output).toContain('# TYPE isml_uptime_seconds gauge');
    expect(output).toMatch(/isml_uptime_seconds \d+/);

    expect(output).toContain('isml_ai_calls_total 42');
    expect(output).toContain('isml_ai_cache_hits_total 10');
    expect(output).toContain('isml_ai_failovers_total 3');
    expect(output).toContain('isml_ai_errors_total 1');
    expect(output).toContain('isml_ai_cost_usd_total 0.1234');

    expect(output).toContain('isml_circuit_state{provider="gemini"} 0');
    expect(output).toContain('isml_circuit_failures{provider="gemini"} 0');
    expect(output).toContain('isml_circuit_state{provider="openai"} 1');
    expect(output).toContain('isml_circuit_failures{provider="openai"} 5');
    expect(output).toContain('isml_circuit_state{provider="sarvam"} 2');
    expect(output).toContain('isml_circuit_failures{provider="sarvam"} 2');

    expect(output).toContain('isml_queue_jobs{status="pending"} 4');
    expect(output).toContain('isml_queue_jobs{status="processing"} 2');
    expect(output).toContain('isml_queue_jobs{status="completed"} 100');
    expect(output).toContain('isml_queue_jobs{status="dead_letter"} 1');
  });

  it('falls back cleanly when optional services are not provided', async () => {
    const controller = new MetricsController();
    const output = await controller.getMetrics();

    expect(output).toContain('# TYPE isml_uptime_seconds gauge');
    expect(output).toMatch(/isml_uptime_seconds \d+/);
    expect(output).not.toContain('isml_ai_calls_total');
    expect(output).not.toContain('isml_circuit_state');
    expect(output).not.toContain('isml_queue_jobs');
  });
});
