import { describe, expect, it } from 'vitest';
import { normalizeCloudFlow, normalizeFlowStatus } from '../src/services/flowNormalizer';

describe('normalizeCloudFlow', () => {
  it('normalizes a standard record', () => {
    const result = normalizeCloudFlow({ id: 'flow-1', displayName: 'Daily sync', state: 'Started', createdOn: '2026-01-01T12:00:00Z' }, 'env-1');
    expect(result).toMatchObject({ ok: true, flow: { id: 'flow-1', name: 'Daily sync', status: 'Started', environmentId: 'env-1', analysisStatus: 'pending', connectors: [] } });
  });
  it('uses alternate ID candidates', () => {
    expect(normalizeCloudFlow({ flowId: 'alternate' }, 'env-1')).toMatchObject({ ok: true, flow: { id: 'alternate', name: 'alternate', workflowId: undefined } });
  });
  it('keeps UI, workflow, and resource identifiers distinct', () => {
    expect(normalizeCloudFlow({ id: 'ui-id', workflowId: 'workflow-id', resourceId: 'resource-id' }, 'env-1')).toMatchObject({
      ok: true, flow: { id: 'ui-id', workflowId: 'workflow-id', resourceId: 'resource-id' },
    });
  });
  it('may use a documented identifier for UI identity without conflating analysis identifiers', () => {
    expect(normalizeCloudFlow({ resourceId: 'resource-id', workflowId: 'workflow-id' }, 'env-1')).toMatchObject({
      ok: true, flow: { id: 'resource-id', resourceId: 'resource-id', workflowId: 'workflow-id' },
    });
  });
  it('rejects a missing ID', () => {
    expect(normalizeCloudFlow({ displayName: 'No ID' }, 'env-1')).toMatchObject({ ok: false });
  });
  it('falls back to the ID for a missing display name', () => {
    expect(normalizeCloudFlow({ id: 'flow-1' }, 'env-1')).toMatchObject({ ok: true, flow: { name: 'flow-1' } });
  });
  it('drops invalid dates without throwing', () => {
    expect(normalizeCloudFlow({ id: 'flow-1', createdOn: 'not-date', modifiedTime: 42 }, 'env-1')).toMatchObject({ ok: true, flow: { createdTime: undefined, modifiedTime: undefined } });
  });
  it('handles missing optional fields', () => {
    expect(normalizeCloudFlow({ id: 'flow-1' }, 'env-1')).toMatchObject({ ok: true, flow: { status: 'Unknown', analysisWarnings: [] } });
  });
});

describe('normalizeFlowStatus', () => {
  it.each([
    [' running ', 'Started'], ['ENABLED', 'Started'], ['disabled', 'Stopped'], ['Off', 'Stopped'], [' suspended ', 'Suspended'], ['mystery', 'Unknown'], [null, 'Unknown'],
  ])('maps %s to %s', (input, expected) => expect(normalizeFlowStatus(input)).toBe(expected));
});
