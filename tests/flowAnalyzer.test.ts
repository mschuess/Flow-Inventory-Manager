import { describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import type { FlowInventoryItem } from '../src/models/flow';
import { analyzeFlow } from '../src/services/flowAnalyzer';

const flow: FlowInventoryItem = {
  id: 'ui-flow', workflowId: 'workflow-1', resourceId: 'resource-1', name: 'Flow', environmentId: 'env-1',
  status: 'Started', connectors: [], analysisStatus: 'pending', analysisWarnings: [],
};
const nextLink = 'https://api.powerplatform.com/powerautomate/environments/env-1/flowActions?workflowId=workflow-1&api-version=2024-10-01&%24skiptoken=two';

function client(...pages: unknown[]): PowerPlatformClient {
  const listFlowActions = vi.fn();
  for (const page of pages) listFlowActions.mockResolvedValueOnce(page);
  return { listEnvironments: vi.fn(), listCloudFlows: vi.fn(), listFlowActions };
}

describe('analyzeFlow', () => {
  it('identifies one trigger and action', async () => {
    const result = await analyzeFlow(flow, 'env-1', client({ value: [
      { processStageId: 'trigger', stageName: 'Recurrence', connector: 'shared_schedule', isTrigger: true, operationId: 'Recurrence' },
      { processStageId: 'action', stageName: 'Create item', connector: 'shared_sharepointonline', isTrigger: false },
    ] }), { shouldContinue: () => true });
    expect(result).toMatchObject({ status: 'complete', triggerCount: 1, actionCount: 1, trigger: { name: 'Recurrence' } });
    expect(result.connectors).toHaveLength(2);
  });

  it('deduplicates connectors and counts trigger/action usage', async () => {
    const result = await analyzeFlow(flow, 'env-1', client({ value: [
      { stageName: 'Trigger', connector: 'SHARED_X', isTrigger: true },
      { stageName: 'One', connector: '/providers/Microsoft.PowerApps/apis/shared_x', isTrigger: false },
      { stageName: 'Two', connector: 'shared_x', isTrigger: false },
      { stageName: 'Three', connector: 'shared_y', isTrigger: false },
    ] }), { shouldContinue: () => true });
    expect(result.connectors).toHaveLength(2);
    expect(result.connectors.find((connector) => connector.connectorId === 'shared_x')).toMatchObject({ actionCount: 2, triggerCount: 1 });
  });

  it('keeps the first of multiple triggers and warns', async () => {
    const result = await analyzeFlow(flow, 'env-1', client({ value: [
      { stageName: 'First', isTrigger: true }, { stageName: 'Second', isTrigger: true },
    ] }), { shouldContinue: () => true });
    expect(result.trigger?.name).toBe('First');
    expect(result.triggerCount).toBe(2);
    expect(result.warningSummary.multipleTriggers).toBe(1);
  });

  it('allows a complete result without a trigger', async () => {
    const result = await analyzeFlow(flow, 'env-1', client({ value: [{ stageName: 'Compose', isTrigger: false }] }), { shouldContinue: () => true });
    expect(result).toMatchObject({ status: 'complete', trigger: undefined, triggerCount: 0, actionCount: 1 });
  });

  it('skips malformed records while preserving usable actions', async () => {
    const result = await analyzeFlow(flow, 'env-1', client({ value: [null, {}, { stageName: 'Valid', isTrigger: false }] }), { shouldContinue: () => true });
    expect(result).toMatchObject({ status: 'complete', skippedActionRecords: 2, actionCount: 1 });
  });

  it('treats confirmed no-content as complete with a warning', async () => {
    const result = await analyzeFlow(flow, 'env-1', client(undefined), { shouldContinue: () => true });
    expect(result).toMatchObject({ status: 'complete', actionCount: 0, triggerCount: 0 });
    expect(result.warningSummary.noActionsReturned).toBe(1);
  });

  it('isolates a first-page failure', async () => {
    const value = client();
    vi.mocked(value.listFlowActions).mockRejectedValueOnce({ status: 403, message: 'Denied' });
    const result = await analyzeFlow(flow, 'env-1', value, { shouldContinue: () => true });
    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('flow-action-failed');
  });

  it('returns partial data after a later-page failure', async () => {
    const value = client({ value: [{ stageName: 'First', connector: 'shared_x', isTrigger: false }], nextLink });
    vi.mocked(value.listFlowActions).mockRejectedValueOnce(new Error('Later page failed'));
    const result = await analyzeFlow(flow, 'env-1', value, { shouldContinue: () => true });
    expect(result).toMatchObject({ status: 'partial', actionCount: 1 });
    expect(result.warningSummary.pagingFailure).toBe(1);
  });

  it('follows the confirmed action nextLink', async () => {
    const value = client(
      { value: [{ stageName: 'First', isTrigger: false }], nextLink },
      { value: [{ stageName: 'Second', isTrigger: false }] },
    );
    const result = await analyzeFlow(flow, 'env-1', value, { shouldContinue: () => true });
    expect(result).toMatchObject({ status: 'complete', actionCount: 2 });
    expect(value.listFlowActions).toHaveBeenNthCalledWith(2, 'env-1', 'workflow-1', { kind: 'absolute-url', value: nextLink });
  });

  it('checks cooperative cancellation', async () => {
    const value = client({ value: [{ stageName: 'Never', isTrigger: false }] });
    const result = await analyzeFlow(flow, 'env-1', value, { shouldContinue: () => false });
    expect(result.status).toBe('failed');
    expect(value.listFlowActions).not.toHaveBeenCalled();
  });

  it('marks a missing workflow ID unsupported without substituting the UI ID', async () => {
    const value = client({ value: [] });
    const result = await analyzeFlow({ ...flow, workflowId: undefined }, 'env-1', value, { shouldContinue: () => true });
    expect(result.status).toBe('not-supported');
    expect(value.listFlowActions).not.toHaveBeenCalled();
  });
});
