import type { ConnectorMetadataStatus, ConnectorTier } from '../models/connector';
import type { FlowInventoryItem } from '../models/flow';

export interface ConnectorUsage {
  connectorId: string;
  displayName: string;
  tier: ConnectorTier;
  isCustom: boolean | null;
  flowCount: number;
  actionCount: number;
  triggerCount: number;
  metadataStatus: ConnectorMetadataStatus;
}

const statusRank: Record<ConnectorMetadataStatus, number> = { resolved: 0, pending: 1, unresolved: 2, failed: 3 };

export function aggregateConnectorUsage(flows: readonly FlowInventoryItem[]): ConnectorUsage[] {
  const usage = new Map<string, ConnectorUsage>();
  for (const flow of flows) {
    const perFlow = new Map<string, typeof flow.connectors[number]>();
    for (const connector of flow.connectors) {
      const existing = perFlow.get(connector.connectorId);
      perFlow.set(connector.connectorId, existing
        ? { ...existing, actionCount: existing.actionCount + connector.actionCount, triggerCount: existing.triggerCount + connector.triggerCount }
        : connector);
    }
    for (const connector of perFlow.values()) {
      const existing = usage.get(connector.connectorId);
      if (existing) {
        existing.flowCount += 1;
        existing.actionCount += connector.actionCount;
        existing.triggerCount += connector.triggerCount;
        if (statusRank[connector.metadataStatus] > statusRank[existing.metadataStatus]) existing.metadataStatus = connector.metadataStatus;
      } else {
        usage.set(connector.connectorId, {
          connectorId: connector.connectorId,
          displayName: connector.displayName ?? connector.connectorName ?? connector.connectorId,
          tier: connector.tier ?? 'unknown', isCustom: connector.isCustom ?? null,
          flowCount: 1, actionCount: connector.actionCount, triggerCount: connector.triggerCount,
          metadataStatus: connector.metadataStatus ?? 'unresolved',
        });
      }
    }
  }
  return [...usage.values()].sort((left, right) => right.flowCount - left.flowCount
    || left.displayName.localeCompare(right.displayName, undefined, { sensitivity: 'base' }));
}
