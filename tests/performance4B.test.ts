import { expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import type { FlowInventoryItem } from '../src/models/flow';
import { EMPTY_FLOW_FILTERS } from '../src/models/filters';
import { aggregateConnectorUsage } from '../src/services/connectorUsage';
import { clearConnectorMetadataCache, loadConnectorMetadata } from '../src/services/connectorMetadataService';
import { buildFlowIndex, filterFlows, sortFlows } from '../src/services/flowQuery';

it('benchmarks 10,000 flows and 500 connector metadata lookups', async () => {
  const flows: FlowInventoryItem[] = Array.from({ length: 10_000 }, (_, index) => ({
    id: `flow-${index}`, workflowId: `workflow-${index}`, name: `Generated flow ${index}`, environmentId: 'env',
    status: index % 2 ? 'Started' : 'Suspended', analysisStatus: 'complete', analysisWarnings: [], modifiedTime: '2026-07-20T00:00:00Z',
    connectors: [{ connectorId: `shared_${index % 500}`, displayName: `Connector ${index % 500}`, publisher: 'Microsoft', tier: index % 3 ? 'standard' : 'premium', isCustom: false, metadataStatus: 'resolved', actionCount: 10, triggerCount: 1 }],
  }));
  const timings: Record<string, number> = {};
  let start = performance.now(); const searched = filterFlows(flows, { ...EMPTY_FLOW_FILTERS, query: 'generated flow 99' }); timings.searchMs = performance.now() - start;
  start = performance.now(); const filtered = filterFlows(flows, { ...EMPTY_FLOW_FILTERS, statuses: ['Started'], tiers: ['premium'] }); timings.filterMs = performance.now() - start;
  start = performance.now(); const sorted = sortFlows(flows, { column: 'name', direction: 'descending' }); timings.sortMs = performance.now() - start;
  start = performance.now(); const usage = aggregateConnectorUsage(flows); timings.aggregationMs = performance.now() - start;
  start = performance.now(); const found = buildFlowIndex(flows).get('flow-9999'); timings.detailsLookupMs = performance.now() - start;
  clearConnectorMetadataCache();
  const getConnector = vi.fn(async (_environment: string, id: string) => ({ id, properties: { displayName: id, tier: 'Standard', isCustomApi: false } }));
  const client: PowerPlatformClient = { listEnvironments: vi.fn(), listCloudFlows: vi.fn(), listFlowActions: vi.fn(), getConnector };
  start = performance.now(); const metadata = await loadConnectorMetadata('env', new Set(Array.from({ length: 500 }, (_, index) => `shared_${index}`)), client, { shouldContinue: () => true }); timings.metadataMs = performance.now() - start;
  console.info(`MILESTONE_4B_TIMINGS ${JSON.stringify(Object.fromEntries(Object.entries(timings).map(([key, value]) => [key, Number(value.toFixed(2))])))}`);
  expect(searched.length).toBeGreaterThan(0); expect(filtered.length).toBeGreaterThan(0); expect(sorted).toHaveLength(10_000);
  expect(usage).toHaveLength(500); expect(found?.id).toBe('flow-9999'); expect(metadata.connectors.size).toBe(500);
  for (const timing of Object.values(timings)) expect(timing).toBeLessThan(2_000);
});
