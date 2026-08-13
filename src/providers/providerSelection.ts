import type { PowerPlatformClient } from '../api/powerPlatformClient';
import { DataverseWorkflowProvider } from './dataverseWorkflowProvider';
import type { FlowDataProvider } from './flowDataProvider';
import { PowerPlatformApiProvider } from './powerPlatformApiProvider';

export function isFlowDataProvider(value: unknown): value is FlowDataProvider {
  return typeof value === 'object' && value !== null && typeof (value as FlowDataProvider).loadInventory === 'function';
}

export function selectFlowDataProvider(
  connection?: ToolBoxAPI.DataverseConnection | null,
): FlowDataProvider {
  // The Power Platform API requires the active connection to be enabled for it.
  // Fall back to the Dataverse workflow provider only when the connection is
  // explicitly not enabled; an absent flag (older ToolBox hosts) keeps the
  // Power Platform path when the bridge is present.
  const powerPlatformEnabled = connection?.enabledForPowerPlatformAPI !== false;
  if (typeof window !== 'undefined' && typeof window.powerplatformAPI !== 'undefined' && powerPlatformEnabled) {
    return new PowerPlatformApiProvider();
  }
  return new DataverseWorkflowProvider();
}

export function resolveFlowDataProvider(
  override?: FlowDataProvider | PowerPlatformClient,
  connection?: ToolBoxAPI.DataverseConnection | null,
): FlowDataProvider {
  if (isFlowDataProvider(override)) return override;
  if (override) return new PowerPlatformApiProvider(override);
  return selectFlowDataProvider(connection);
}
