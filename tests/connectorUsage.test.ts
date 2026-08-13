import { describe, expect, it } from 'vitest';
import type { FlowInventoryItem } from '../src/models/flow';
import { aggregateConnectorUsage } from '../src/services/connectorUsage';

const flow = (id: string, connectors: FlowInventoryItem['connectors']): FlowInventoryItem => ({ id, name: id, environmentId: 'env', status: 'Started', analysisStatus: 'complete', analysisWarnings: [], connectors });
const ref = (connectorId: string, actionCount: number, triggerCount: number): FlowInventoryItem['connectors'][number] => ({ connectorId, displayName: connectorId, actionCount, triggerCount, metadataStatus: 'resolved', tier: 'standard', isCustom: false });

describe('connector usage aggregation', () => {
  it('deduplicates identities, counts each flow once, and sums actions and triggers', () => {
    const result = aggregateConnectorUsage([flow('one', [ref('a', 2, 1), ref('a', 3, 0)]), flow('two', [ref('a', 1, 2), ref('b', 4, 0)])]);
    expect(result.find((item) => item.connectorId === 'a')).toMatchObject({ flowCount: 2, actionCount: 6, triggerCount: 3 });
    expect(result).toHaveLength(2);
  });
  it('keeps unknown connector IDs separate', () => expect(aggregateConnectorUsage([flow('one', [ref('custom_one', 1, 0), ref('custom_two', 1, 0)])])).toHaveLength(2));
  it('sorts by flow usage descending', () => {
    const result = aggregateConnectorUsage([flow('one', [ref('a', 1, 0), ref('b', 1, 0)]), flow('two', [ref('b', 1, 0)])]);
    expect(result[0].connectorId).toBe('b');
  });
  it('retains the least successful metadata status', () => {
    const failed = { ...ref('a', 1, 0), metadataStatus: 'failed' as const };
    expect(aggregateConnectorUsage([flow('one', [ref('a', 1, 0)]), flow('two', [failed])])[0].metadataStatus).toBe('failed');
  });
  it('processes 10,000 flows and 500 connectors quickly', () => {
    const flows = Array.from({ length: 10_000 }, (_, index) => flow(String(index), [ref(`shared_${index % 500}`, 10, 1)]));
    const start = performance.now(); const result = aggregateConnectorUsage(flows);
    expect(result).toHaveLength(500); expect(performance.now() - start).toBeLessThan(2_000);
  });
});
