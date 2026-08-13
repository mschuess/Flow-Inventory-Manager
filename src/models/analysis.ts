import type { ConnectorReference, FlowAction, FlowTrigger } from './flow';
import type { InventoryError } from '../utils/inventoryErrors';

export interface FlowAnalysisWarningSummary {
  missingWorkflowId: number;
  noActionsReturned: number;
  malformedActionRecord: number;
  missingConnectorIdentity: number;
  unknownTriggerIndicator: number;
  multipleTriggers: number;
  pagingFailure: number;
}

export interface FlowAnalysisResult {
  flowId: string;
  workflowId?: string;
  status: 'complete' | 'partial' | 'failed' | 'not-supported';
  trigger?: FlowTrigger;
  connectors: ConnectorReference[];
  actionCount: number;
  triggerCount: number;
  skippedActionRecords: number;
  warnings: string[];
  warningSummary: FlowAnalysisWarningSummary;
  actions: FlowAction[];
  error?: InventoryError;
}

export interface FlowAnalysisProgress {
  totalFlows: number;
  queuedFlows: number;
  activeFlows: number;
  completedFlows: number;
  successfulFlows: number;
  partialFlows: number;
  failedFlows: number;
  unsupportedFlows: number;
  cancelled: boolean;
}
