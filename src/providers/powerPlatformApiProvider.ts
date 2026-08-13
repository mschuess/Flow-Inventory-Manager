import { createPowerPlatformClient, type PowerPlatformClient } from '../api/powerPlatformClient';
import { loadCompleteInventory, type CompleteInventoryResult, type LoadInventoryOptions } from '../services/inventoryService';
import type { FlowDataProvider } from './flowDataProvider';

export class PowerPlatformApiProvider implements FlowDataProvider {
  readonly kind = 'power-platform-api' as const;
  readonly compatibilityMode = false;
  readonly supportsRemoteAnalysis = true;

  constructor(readonly client: PowerPlatformClient = createPowerPlatformClient()) {}

  loadInventory(
    connection: ToolBoxAPI.DataverseConnection,
    options: LoadInventoryOptions,
  ): Promise<CompleteInventoryResult> {
    return loadCompleteInventory(connection, this.client, options);
  }
}
