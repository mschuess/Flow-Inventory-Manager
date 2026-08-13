import { InventoryError } from '../utils/inventoryErrors';
import {
  validateCloudFlowContinuation,
  validateFlowActionContinuation,
  type FlowActionContinuation,
  type PageContinuation,
} from './continuation';
import { POWER_PLATFORM_API_VERSION } from './constants';

export { POWER_PLATFORM_API_VERSION } from './constants';

export interface PowerPlatformClient {
  listEnvironments(): Promise<unknown>;
  listCloudFlows(environmentId: string, continuation?: PageContinuation): Promise<unknown>;
  listFlowActions(environmentId: string, workflowId: string, continuation?: FlowActionContinuation): Promise<unknown>;
  getConnector(environmentId: string, connectorId: string): Promise<unknown>;
}

function requirePowerPlatformApi(): PowerPlatformAPI.API {
  if (typeof window === 'undefined' || typeof window.powerplatformAPI === 'undefined') {
    throw new InventoryError(
      'power-platform-api-unavailable',
      'This version of Power Platform ToolBox does not expose the required Power Platform API bridge.',
    );
  }
  return window.powerplatformAPI;
}

function requireConnectivityApi(): PowerPlatformAPI.Connectivity {
  if (typeof window === 'undefined' || typeof window.powerplatformAPI === 'undefined' || !window.powerplatformAPI.Connectivity?.Get) {
    throw new InventoryError('connectivity-api-unavailable', 'The Connectivity API bridge is unavailable.');
  }
  return window.powerplatformAPI.Connectivity;
}

export function createPowerPlatformClient(): PowerPlatformClient {
  return {
    listEnvironments: async () =>
      requirePowerPlatformApi().EnvironmentManagement.Get(
        `environments?api-version=${POWER_PLATFORM_API_VERSION}`,
      ),
    listCloudFlows: async (environmentId, continuation) => {
      const normalizedId = environmentId.trim();
      if (!normalizedId) {
        throw new InventoryError('environment-not-found', 'A Power Platform environment ID is required.');
      }
      let requestPath = `environments/${encodeURIComponent(normalizedId)}/cloudFlows?api-version=${POWER_PLATFORM_API_VERSION}`;
      if (continuation) {
        const validated = validateCloudFlowContinuation(continuation.value, normalizedId);
        if (!validated.ok) {
          throw new InventoryError('continuation-invalid', 'The cloud-flow continuation was unsafe.', validated.error);
        }
        requestPath = validated.requestPath;
      }
      return requirePowerPlatformApi().PowerAutomate.Get(requestPath);
    },
    listFlowActions: async (environmentId, workflowId, continuation) => {
      const normalizedEnvironmentId = environmentId.trim();
      const normalizedWorkflowId = workflowId.trim();
      if (!normalizedEnvironmentId) {
        throw new InventoryError('environment-not-found', 'A Power Platform environment ID is required.');
      }
      if (!normalizedWorkflowId) {
        throw new InventoryError('flow-action-not-supported', 'A workflow ID is required for Flow Actions.');
      }
      let requestPath = `environments/${encodeURIComponent(normalizedEnvironmentId)}/flowActions?workflowId=${encodeURIComponent(normalizedWorkflowId)}&api-version=${POWER_PLATFORM_API_VERSION}`;
      if (continuation) {
        const validated = validateFlowActionContinuation(
          continuation.value, normalizedEnvironmentId, normalizedWorkflowId,
        );
        if (!validated.ok) {
          throw new InventoryError('flow-action-continuation-invalid', 'The Flow Actions continuation was unsafe.', validated.error);
        }
        requestPath = validated.requestPath;
      }
      return requirePowerPlatformApi().PowerAutomate.Get(requestPath);
    },
    getConnector: async (environmentId, connectorId) => {
      const normalizedEnvironmentId = environmentId.trim();
      const normalizedConnectorId = connectorId.trim();
      if (!normalizedEnvironmentId) {
        throw new InventoryError('environment-not-found', 'A Power Platform environment ID is required.');
      }
      if (!normalizedConnectorId || /[/?#]/.test(normalizedConnectorId)) {
        throw new InventoryError('connector-response-invalid', 'A normalized connector ID is required.');
      }
      return requireConnectivityApi().Get(
        `environments/${encodeURIComponent(normalizedEnvironmentId)}/connectors/${encodeURIComponent(normalizedConnectorId)}?api-version=${POWER_PLATFORM_API_VERSION}`,
      );
    },
  };
}
