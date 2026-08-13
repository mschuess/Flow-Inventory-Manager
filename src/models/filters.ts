import type { ConnectorTier } from './connector';
import type { FlowStatus } from './flow';

export type ConnectorCustomType = 'custom' | 'built-in' | 'unknown';
export type FlowMetadataState = 'all' | 'resolved' | 'partial' | 'unresolved' | 'failed';
export type FlowSortColumn = 'name' | 'status' | 'created' | 'modified' | 'connectorCount' | 'analysisStatus';
export type SortDirection = 'ascending' | 'descending';

export interface FlowFilters {
  query: string;
  statuses: FlowStatus[];
  connectorIds: string[];
  solutions: string[];
  tiers: ConnectorTier[];
  customTypes: ConnectorCustomType[];
  metadataState: FlowMetadataState;
  modifiedWithinDays: number | null;
}

export interface FlowSort {
  column: FlowSortColumn;
  direction: SortDirection;
}

export const EMPTY_FLOW_FILTERS: FlowFilters = {
  query: '', statuses: [], connectorIds: [], solutions: [], tiers: [], customTypes: [],
  metadataState: 'all', modifiedWithinDays: null,
};

export const DEFAULT_FLOW_SORT: FlowSort = { column: 'name', direction: 'ascending' };
export const UNRESOLVED_CONNECTOR_FILTER = '__unresolved_metadata__';
