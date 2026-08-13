import { describe, expect, it } from 'vitest';
import { normalizeFlowAction } from '../src/services/flowActionNormalizer';

describe('normalizeFlowAction', () => {
  it('normalizes a documented standard action', () => {
    expect(normalizeFlowAction({
      processStageId: 'stage-1', stageName: 'Create item', workflowId: 'workflow-1',
      connector: '/providers/Microsoft.PowerApps/apis/shared_sharepointonline', isTrigger: false,
      operationId: 'PostItem', operationType: 'OpenApiConnection', parameters: { customer: 'must not persist' },
    })).toMatchObject({ ok: true, action: {
      id: 'stage-1', name: 'Create item', workflowId: 'workflow-1', connectorId: 'shared_sharepointonline',
      operationId: 'PostItem', type: 'OpenApiConnection', isTrigger: false,
    } });
  });
  it('normalizes a boolean trigger', () => {
    expect(normalizeFlowAction({ stageName: 'Recurrence', isTrigger: true, connector: 'shared_schedule' })).toMatchObject({ ok: true, action: { isTrigger: true } });
  });
  it('does not infer a trigger from its name', () => {
    expect(normalizeFlowAction({ stageName: 'When a row changes' })).toMatchObject({ ok: true, action: { isTrigger: false }, diagnostics: ['missing-connector', 'unknown-trigger-indicator'] });
  });
  it('treats unconfirmed string trigger values as unknown', () => {
    expect(normalizeFlowAction({ stageName: 'Trigger', isTrigger: 'true' })).toMatchObject({ ok: true, action: { isTrigger: false }, diagnostics: ['missing-connector', 'unknown-trigger-indicator'] });
  });
  it('keeps a usable record without an action ID or connector', () => {
    expect(normalizeFlowAction({ stageName: 'Compose', isTrigger: false })).toMatchObject({ ok: true, action: { id: undefined, name: 'Compose', connectorId: undefined } });
  });
  it('falls back to the stage identifier when display text is missing', () => {
    expect(normalizeFlowAction({ processStageId: 'stage-only', isTrigger: false })).toMatchObject({ ok: true, action: { name: 'stage-only' } });
  });
  it('rejects an entirely unusable record', () => expect(normalizeFlowAction({ isTrigger: false })).toMatchObject({ ok: false }));
  it('does not retain parameter values', () => {
    const normalized = normalizeFlowAction({ stageName: 'Safe', isTrigger: false, parameters: { secret: 'value' } });
    if (!normalized.ok) throw new Error('Expected action');
    expect(normalized.action).not.toHaveProperty('parameters');
    expect(JSON.stringify(normalized.action)).not.toContain('secret');
  });
});
