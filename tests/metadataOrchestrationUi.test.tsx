import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { clearConnectorMetadataCache } from '../src/services/connectorMetadataService';

afterEach(() => { cleanup(); clearConnectorMetadataCache(); Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: undefined }); Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined }); });

function install(connectivityGet: ReturnType<typeof vi.fn>) {
  const connection = { id: 'connection', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production' } satisfies ToolBoxAPI.DataverseConnection;
  const powerAutomateGet = vi.fn((path: string) => path.includes('/cloudFlows?')
    ? Promise.resolve({ value: [{ workflowId: 'workflow-1', name: 'Metadata flow', state: 'Started' }] })
    : Promise.resolve({ value: [{ processStageId: 'action', stageName: 'Create', connector: 'shared_test', isTrigger: false }] }));
  Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: { connections: { getActiveConnection: vi.fn().mockResolvedValue(connection) }, events: { on: vi.fn(), off: vi.fn() } } });
  Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: { EnvironmentManagement: { Get: vi.fn().mockResolvedValue({ value: [{ id: 'env-1', url: connection.url }] }) }, PowerAutomate: { Get: powerAutomateGet }, Connectivity: { Get: connectivityGet } } });
  return { powerAutomateGet };
}

describe('metadata UI orchestration', () => {
  it('starts connector lookup after analysis and progressively enriches the flow', async () => {
    const connectivityGet = vi.fn().mockResolvedValue({ id: 'shared_test', properties: { displayName: 'Friendly Test', tier: 'Premium', isCustomApi: true, publisher: 'Contoso' } });
    install(connectivityGet); render(<App />);
    await waitFor(() => expect(connectivityGet).toHaveBeenCalledWith('environments/env-1/connectors/shared_test?api-version=2024-10-01'));
    await waitFor(() => expect(screen.getByText('Connector metadata complete')).toBeVisible());
    expect(screen.getAllByText('Friendly Test').length).toBeGreaterThan(0);
    expect(screen.getByText('Premium connectors').parentElement).toHaveTextContent('1');
  });

  it('keeps inventory and action information visible when metadata fails', async () => {
    const connectivityGet = vi.fn().mockRejectedValue({ status: 403, message: 'Forbidden' });
    install(connectivityGet); render(<App />);
    await waitFor(() => expect(screen.getByText('Some connector details could not be resolved')).toBeVisible());
    expect(screen.getByRole('rowheader', { name: 'Metadata flow' })).toBeVisible();
    expect(screen.getByText('complete', { selector: '.analysis-badge' })).toBeVisible();
  });
});
