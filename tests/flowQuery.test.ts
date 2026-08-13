import { describe, expect, it } from 'vitest';
import type { ConnectorReference, FlowInventoryItem } from '../src/models/flow';
import { EMPTY_FLOW_FILTERS } from '../src/models/filters';
import { filterFlows, getFlowMetadataState, queryFlows, sortFlows } from '../src/services/flowQuery';

function connector(id: string, overrides: Partial<ConnectorReference> = {}): ConnectorReference {
  return { connectorId: id, connectorName: id, displayName: `Display ${id}`, actionCount: 1, triggerCount: 0, metadataStatus: 'resolved', ...overrides };
}
function flow(id: string, overrides: Partial<FlowInventoryItem> = {}): FlowInventoryItem {
  return { id, workflowId: `workflow-${id}`, name: `Flow ${id}`, environmentId: 'env', status: 'Started', connectors: [connector('shared_alpha')], analysisStatus: 'complete', analysisWarnings: [], modifiedTime: '2026-07-18T00:00:00Z', ...overrides };
}
const filters = (overrides = {}) => ({ ...EMPTY_FLOW_FILTERS, ...overrides });

describe('flow search and filtering', () => {
  const rich = flow('one', { solutions: ['Contoso Core'], trigger: { name: 'Recurrence', displayName: 'Every morning', operationId: 'ScheduleNow' }, connectors: [connector('shared_sharepoint', { publisher: 'Microsoft', displayName: 'SharePoint Online', tier: 'premium', isCustom: false })] });
  it.each([
    ['name', 'flow one'], ['flow ID', 'one'], ['workflow ID', 'WORKFLOW-ONE'], ['status', 'started'],
    ['trigger', 'morning'], ['operation', 'schedulenow'], ['connector ID', 'shared_share'], ['connector display', 'point online'], ['publisher', 'microso'], ['solution', 'contoso core'],
  ])('searches by %s', (_field, query) => expect(filterFlows([rich], filters({ query }))).toHaveLength(1));
  it('trims and matches case-insensitively', () => expect(filterFlows([rich], filters({ query: '  SHAREPOINT  ' }))).toHaveLength(1));
  it('treats regular-expression characters literally', () => expect(filterFlows([rich], filters({ query: '.*' }))).toHaveLength(0));
  it('returns all flows for an empty search', () => expect(filterFlows([rich, flow('two')], filters({ query: '  ' }))).toHaveLength(2));

  it('filters every category', () => {
    expect(filterFlows([rich], filters({ statuses: ['Started'] }))).toHaveLength(1);
    expect(filterFlows([rich], filters({ connectorIds: ['shared_sharepoint'] }))).toHaveLength(1);
    expect(filterFlows([rich], filters({ solutions: ['Contoso Core'] }))).toHaveLength(1);
    expect(filterFlows([rich], filters({ solutions: ['Other Solution'] }))).toHaveLength(0);
    expect(filterFlows([rich], filters({ tiers: ['premium'] }))).toHaveLength(1);
    expect(filterFlows([rich], filters({ customTypes: ['built-in'] }))).toHaveLength(1);
    expect(filterFlows([rich], filters({ metadataState: 'resolved' }))).toHaveLength(1);
    expect(filterFlows([rich], filters({ modifiedWithinDays: 7 }), new Date('2026-07-20T00:00:00Z'))).toHaveLength(1);
  });
  it('uses AND between categories and OR within categories', () => {
    const values = [rich, flow('two', { status: 'Suspended', connectors: [connector('shared_other', { tier: 'standard' })] })];
    expect(filterFlows(values, filters({ statuses: ['Started', 'Suspended'], tiers: ['premium'] }))).toEqual([rich]);
  });
  it('handles unknown classification and multiple connectors', () => {
    const value = flow('unknown', { connectors: [connector('a', { tier: 'standard', isCustom: false }), connector('b', { tier: undefined, isCustom: null, metadataStatus: 'unresolved' })] });
    expect(filterFlows([value], filters({ tiers: ['unknown'], customTypes: ['unknown'], connectorIds: ['b'] }))).toHaveLength(1);
  });
  it('applies the modified-date boundary inclusively and rejects missing dates', () => {
    const now = new Date('2026-07-20T00:00:00Z');
    const boundary = flow('boundary', { modifiedTime: '2026-07-13T00:00:00Z' });
    expect(filterFlows([boundary], filters({ modifiedWithinDays: 7 }), now)).toHaveLength(1);
    expect(filterFlows([flow('missing', { modifiedTime: undefined })], filters({ modifiedWithinDays: 7 }), now)).toHaveLength(0);
  });
  it('classifies resolved, partial, unresolved, and failed metadata', () => {
    expect(getFlowMetadataState(flow('r'))).toBe('resolved');
    expect(getFlowMetadataState(flow('p', { connectors: [connector('a'), connector('b', { metadataStatus: 'unresolved' })] }))).toBe('partial');
    expect(getFlowMetadataState(flow('u', { connectors: [connector('a', { metadataStatus: 'unresolved' })] }))).toBe('unresolved');
    expect(getFlowMetadataState(flow('f', { connectors: [connector('a', { metadataStatus: 'failed' })] }))).toBe('failed');
  });
});

describe('flow sorting and large fixtures', () => {
  const values = [flow('b', { name: 'beta', status: 'Stopped', createdTime: undefined }), flow('a', { name: 'Alpha', status: 'Started', createdTime: '2026-01-01T00:00:00Z', connectors: [] })];
  it.each(['name', 'status', 'created', 'modified', 'connectorCount', 'analysisStatus'] as const)('sorts %s ascending and descending', (column) => {
    expect(sortFlows(values, { column, direction: 'ascending' })).toHaveLength(2);
    expect(sortFlows(values, { column, direction: 'descending' })).toHaveLength(2);
  });
  it('uses locale-aware default name sorting', () => expect(sortFlows(values, { column: 'name', direction: 'ascending' }).map((item) => item.id)).toEqual(['a', 'b']));
  it('keeps missing dates last in either direction', () => {
    expect(sortFlows(values, { column: 'created', direction: 'ascending' }).at(-1)?.id).toBe('b');
    expect(sortFlows(values, { column: 'created', direction: 'descending' }).at(-1)?.id).toBe('b');
  });
  it('sorts stably when values compare equally', () => expect(sortFlows([flow('first'), flow('second')], { column: 'status', direction: 'ascending' }).map((item) => item.id)).toEqual(['first', 'second']));
  it('processes 10,000 flows and 500 connectors without quadratic behavior', () => {
    const large = Array.from({ length: 10_000 }, (_, index) => flow(String(index), { name: `Flow ${String(index).padStart(5, '0')}`, connectors: [connector(`shared_${index % 500}`, { tier: index % 2 ? 'premium' : 'standard' })] }));
    const start = performance.now();
    const result = queryFlows(large, filters({ query: 'flow', tiers: ['premium'] }), { column: 'name', direction: 'descending' });
    expect(result).toHaveLength(5_000);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});
