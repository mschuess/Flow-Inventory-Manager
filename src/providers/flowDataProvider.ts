import type { CompleteInventoryResult, LoadInventoryOptions } from '../services/inventoryService';

export type FlowDataProviderKind = 'power-platform-api' | 'dataverse-workflow';

export interface FlowDataProvider {
  readonly kind: FlowDataProviderKind;
  readonly compatibilityMode: boolean;
  readonly supportsRemoteAnalysis: boolean;
  loadInventory(
    connection: ToolBoxAPI.DataverseConnection,
    options: LoadInventoryOptions,
  ): Promise<CompleteInventoryResult>;
}
