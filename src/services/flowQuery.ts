import type { ConnectorReference, FlowInventoryItem } from '../models/flow';
import type { ConnectorCustomType, FlowFilters, FlowMetadataState, FlowSort } from '../models/filters';
import { UNRESOLVED_CONNECTOR_FILTER } from '../models/filters';

function normalized(value: string | undefined): string { return (value ?? '').trim().toLocaleLowerCase(); }

export function buildFlowSearchText(flow: FlowInventoryItem): string {
  return [
    flow.name, flow.id, flow.workflowId, flow.status, flow.owner?.name, flow.owner?.id, flow.description,
    flow.trigger?.name, flow.trigger?.displayName, flow.trigger?.operationId,
    ...(flow.solutions ?? []),
    ...flow.connectors.flatMap((connector) => [connector.connectorId, connector.connectorName, connector.displayName, connector.publisher]),
  ].filter(Boolean).join('\n').toLocaleLowerCase();
}

function customType(connector: ConnectorReference): ConnectorCustomType {
  return connector.isCustom === true ? 'custom' : connector.isCustom === false ? 'built-in' : 'unknown';
}

export function getFlowMetadataState(flow: FlowInventoryItem): Exclude<FlowMetadataState, 'all'> {
  const statuses = flow.connectors.map((connector) => connector.metadataStatus ?? 'unresolved');
  if (statuses.some((status) => status === 'failed')) return 'failed';
  if (statuses.every((status) => status === 'resolved')) return 'resolved';
  if (statuses.some((status) => status === 'resolved')) return 'partial';
  return 'unresolved';
}

export function filterFlows(
  flows: readonly FlowInventoryItem[], filters: FlowFilters, now = new Date(), searchIndex?: ReadonlyMap<string, string>,
): FlowInventoryItem[] {
  const query = normalized(filters.query);
  const threshold = filters.modifiedWithinDays === null ? null : now.getTime() - filters.modifiedWithinDays * 86_400_000;
  return flows.filter((flow) => {
    if (query && !(searchIndex?.get(flow.id) ?? buildFlowSearchText(flow)).includes(query)) return false;
    if (filters.statuses.length && !filters.statuses.includes(flow.status)) return false;
    if (filters.connectorIds.length && !filters.connectorIds.some((id) => id === UNRESOLVED_CONNECTOR_FILTER
      ? flow.connectors.some((connector) => connector.metadataStatus !== 'resolved')
      : flow.connectors.some((connector) => connector.connectorId === id))) return false;
    if (filters.solutions.length && !(flow.solutions ?? []).some((name) => filters.solutions.includes(name))) return false;
    if (filters.tiers.length && !flow.connectors.some((connector) => filters.tiers.includes(connector.tier ?? 'unknown'))) return false;
    if (filters.customTypes.length && !flow.connectors.some((connector) => filters.customTypes.includes(customType(connector)))) return false;
    if (filters.metadataState !== 'all' && getFlowMetadataState(flow) !== filters.metadataState) return false;
    if (threshold !== null) {
      const modified = flow.modifiedTime ? Date.parse(flow.modifiedTime) : Number.NaN;
      if (!Number.isFinite(modified) || modified < threshold) return false;
    }
    return true;
  });
}

function compareOptionalDates(left: string | undefined, right: string | undefined, descending: boolean): number {
  const leftTime = left ? Date.parse(left) : Number.NaN;
  const rightTime = right ? Date.parse(right) : Number.NaN;
  const leftMissing = !Number.isFinite(leftTime);
  const rightMissing = !Number.isFinite(rightTime);
  if (leftMissing || rightMissing) return leftMissing === rightMissing ? 0 : leftMissing ? 1 : -1;
  const compared = leftTime - rightTime;
  return descending ? -compared : compared;
}

export function sortFlows(flows: readonly FlowInventoryItem[], sort: FlowSort): FlowInventoryItem[] {
  return flows.map((flow, index) => ({ flow, index })).sort((left, right) => {
    let compared = 0;
    switch (sort.column) {
      case 'name': compared = left.flow.name.localeCompare(right.flow.name, undefined, { sensitivity: 'base' }); break;
      case 'status': compared = left.flow.status.localeCompare(right.flow.status); break;
      case 'created': compared = compareOptionalDates(left.flow.createdTime, right.flow.createdTime, sort.direction === 'descending'); break;
      case 'modified': compared = compareOptionalDates(left.flow.modifiedTime, right.flow.modifiedTime, sort.direction === 'descending'); break;
      case 'connectorCount': compared = left.flow.connectors.length - right.flow.connectors.length; break;
      case 'analysisStatus': compared = left.flow.analysisStatus.localeCompare(right.flow.analysisStatus); break;
    }
    if (compared === 0) return left.index - right.index;
    if (sort.column === 'created' || sort.column === 'modified') return compared;
    return sort.direction === 'ascending' ? compared : -compared;
  }).map(({ flow }) => flow);
}

export function queryFlows(flows: readonly FlowInventoryItem[], filters: FlowFilters, sort: FlowSort, now?: Date, searchIndex?: ReadonlyMap<string, string>): FlowInventoryItem[] {
  return sortFlows(filterFlows(flows, filters, now, searchIndex), sort);
}

export function buildFlowIndex(flows: readonly FlowInventoryItem[]): ReadonlyMap<string, FlowInventoryItem> {
  return new Map(flows.map((flow) => [flow.id, flow]));
}
