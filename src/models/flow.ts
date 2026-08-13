export type FlowStatus = 'Started' | 'Stopped' | 'Suspended' | 'Unknown';

export type AnalysisStatus = 'pending' | 'analyzing' | 'complete' | 'partial' | 'failed' | 'not-supported';

export interface ConnectorReference {
  connectorId: string;
  connectorName?: string;
  connectionReference?: string;
  displayName?: string;
  actionCount: number;
  triggerCount: number;
  description?: string;
  publisher?: string;
  tier?: ConnectorTier;
  isCustom?: boolean | null;
  iconUri?: string;
  metadataStatus: ConnectorMetadataStatus;
}

export interface FlowTrigger {
  name: string;
  displayName?: string;
  type?: string;
  connectorId?: string;
  connectorName?: string;
  connectorDisplayName?: string;
  connectionReference?: string;
  operationId?: string;
  operationKind?: string;
  operationType?: string;
}

export interface FlowInventoryItem {
  id: string;
  workflowId?: string;
  resourceId?: string;
  name: string;
  environmentId: string;
  status: FlowStatus;
  createdTime?: string;
  modifiedTime?: string;
  owner?: { id?: string; name?: string };
  description?: string;
  isManaged?: boolean;
  stateCode?: number;
  statusCode?: number;
  connectionReferences?: string[];
  solutionAware?: boolean;
  solutions?: string[];
  trigger?: FlowTrigger;
  connectors: ConnectorReference[];
  analysisStatus: AnalysisStatus;
  analysisWarnings: string[];
  actionCount?: number;
  triggerCount?: number;
  skippedActionRecords?: number;
  analysisError?: string;
  raw?: unknown;
}

export interface FlowAction {
  id?: string;
  name: string;
  displayName?: string;
  workflowId?: string;
  connectorId?: string;
  connectorName?: string;
  connectorDisplayName?: string;
  connectionReference?: string;
  operationId?: string;
  operationKind?: string;
  operationType?: string;
  type?: string;
  isTrigger: boolean;
}
import type { ConnectorMetadataStatus, ConnectorTier } from './connector';
