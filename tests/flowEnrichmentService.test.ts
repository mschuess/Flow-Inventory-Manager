import { describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import type { FlowInventoryItem } from '../src/models/flow';
import { enrichFlows } from '../src/services/flowEnrichmentService';

function flows(count: number): FlowInventoryItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `flow-${index}`, workflowId: `workflow-${index}`, name: `Flow ${index}`, environmentId: 'env-1',
    status: 'Started', connectors: [], analysisStatus: 'pending', analysisWarnings: [],
  }));
}

function makeClient(listFlowActions: PowerPlatformClient['listFlowActions']): PowerPlatformClient {
  return { listEnvironments: vi.fn(), listCloudFlows: vi.fn(), listFlowActions };
}

describe('enrichFlows', () => {
  it('enforces concurrency five and emits progressively', async () => {
    let active = 0;
    let maximum = 0;
    const listFlowActions = vi.fn(async (_environmentId: string, workflowId: string) => {
      active += 1;
      maximum = Math.max(maximum, active);
      await Promise.resolve();
      active -= 1;
      return { value: [{ stageName: workflowId, isTrigger: false }] };
    });
    const onResult = vi.fn();
    const result = await enrichFlows(flows(25), 'env-1', makeClient(listFlowActions), {
      shouldContinue: () => true, onResult,
    });
    expect(maximum).toBe(5);
    expect(onResult).toHaveBeenCalledTimes(25);
    expect(result.progress).toMatchObject({ completedFlows: 25, successfulFlows: 25, activeFlows: 0 });
  });

  it('isolates individual failures and keeps workers running', async () => {
    const listFlowActions = vi.fn(async (_environmentId: string, workflowId: string) => {
      if (workflowId === 'workflow-2') throw new Error('Specific flow denied');
      return { value: [] };
    });
    const result = await enrichFlows(flows(6), 'env-1', makeClient(listFlowActions), { shouldContinue: () => true });
    expect(result.results.get('flow-2')?.status).toBe('failed');
    expect(result.progress).toMatchObject({ completedFlows: 6, successfulFlows: 5, failedFlows: 1 });
  });

  it('stops scheduling new flows after cancellation', async () => {
    let active = true;
    const resolvers: Array<(value: unknown) => void> = [];
    const listFlowActions = vi.fn(() => new Promise((resolve) => resolvers.push(resolve)));
    const pending = enrichFlows(flows(20), 'env-1', makeClient(listFlowActions), { shouldContinue: () => active });
    await vi.waitFor(() => expect(listFlowActions).toHaveBeenCalledTimes(5));
    active = false;
    resolvers.forEach((resolve) => resolve({ value: [] }));
    const result = await pending;
    expect(listFlowActions).toHaveBeenCalledTimes(5);
    expect(result.progress.cancelled).toBe(true);
    expect(result.progress.completedFlows).toBe(0);
  });

  it('handles an empty flow collection', async () => {
    const client = makeClient(vi.fn());
    const result = await enrichFlows([], 'env-1', client, { shouldContinue: () => true });
    expect(result.progress).toMatchObject({ totalFlows: 0, completedFlows: 0 });
    expect(client.listFlowActions).not.toHaveBeenCalled();
  });

  it('processes 1,000 flows with ten mocked actions each without exceeding concurrency', async () => {
    let active = 0;
    let maximum = 0;
    const actions = Array.from({ length: 10 }, (_, index) => ({ stageName: `Action ${index}`, connector: `shared_${index % 3}`, isTrigger: index === 0 }));
    const listFlowActions = vi.fn(async () => {
      active += 1;
      maximum = Math.max(maximum, active);
      await Promise.resolve();
      active -= 1;
      return { value: actions };
    });
    const started = Date.now();
    const result = await enrichFlows(flows(1_000), 'env-1', makeClient(listFlowActions), { shouldContinue: () => true });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(maximum).toBe(5);
    expect(result.results).toHaveLength(1_000);
    expect(listFlowActions).toHaveBeenCalledTimes(1_000);
  }, 10_000);
});
