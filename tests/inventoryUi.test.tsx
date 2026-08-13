import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import InventoryPanel from '../src/components/InventoryPanel';
import type { FlowInventoryState } from '../src/hooks/useFlowInventory';
import type { FlowAnalysisState } from '../src/hooks/useFlowAnalysis';

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: undefined });
  Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
  Object.defineProperty(window, 'dataverseAPI', { configurable: true, value: undefined });
});

function inventory(overrides: Partial<FlowInventoryState> = {}): FlowInventoryState {
  return {
    flows: [],
    resolvedEnvironment: null,
    status: 'idle',
    progress: { pagesLoaded: 0, receivedRecords: 0, loadedFlows: 0, skippedRecords: 0, duplicateRecords: 0, hasMore: false },
    error: null,
    errorCode: null,
    warnings: [],
    warningSummary: { missingId: 0, malformedRecord: 0, duplicateId: 0, invalidDate: 0, unknownStatus: 0 },
    cancellationRequested: false,
    generation: 1,
    refresh: vi.fn(),
    cancel: vi.fn(),
    ...overrides,
  };
}

function analysis(overrides: Partial<FlowAnalysisState> = {}): FlowAnalysisState {
  return {
    status: 'idle',
    progress: { totalFlows: 0, queuedFlows: 0, activeFlows: 0, completedFlows: 0, successfulFlows: 0, partialFlows: 0, failedFlows: 0, unsupportedFlows: 0, cancelled: false },
    results: new Map(), activeFlowIds: new Set(), error: null, cancellationRequested: false,
    start: vi.fn(), cancel: vi.fn(), retryFailed: vi.fn(), reanalyze: vi.fn(), reset: vi.fn(),
    ...overrides,
  };
}

const flow = {
  id: 'flow-1', name: 'Flow one', environmentId: 'env-1', status: 'Suspended' as const,
  connectors: [], analysisStatus: 'pending' as const, analysisWarnings: [],
};

describe('inventory UI', () => {
  it('renders an accessible indeterminate progress status without a fake percentage', () => {
    render(<InventoryPanel inventory={inventory({ status: 'loading', resolvedEnvironment: { id: 'env-1' } })} analysis={analysis()} />);
    const status = screen.getByRole('status');
    expect(within(status).getByText('Loading cloud flows')).toBeVisible();
    expect(within(status).getByText('Pages loaded')).toBeVisible();
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument();
  });

  it('supports cancellation and shows the cancelling state', () => {
    const cancel = vi.fn();
    const { rerender } = render(<InventoryPanel inventory={inventory({ status: 'loading', resolvedEnvironment: { id: 'env-1' }, cancel })} analysis={analysis()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel scan' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    rerender(<InventoryPanel inventory={inventory({ status: 'loading', resolvedEnvironment: { id: 'env-1' }, cancel, cancellationRequested: true })} analysis={analysis()} />);
    expect(screen.getByRole('button', { name: 'Cancelling…' })).toBeDisabled();
  });

  it('preserves and explains partial and cancelled results', () => {
    const populated = { flows: [flow], resolvedEnvironment: { id: 'env-1', displayName: 'Test' }, progress: { pagesLoaded: 2, receivedRecords: 3, loadedFlows: 1, skippedRecords: 1, duplicateRecords: 1, hasMore: true } };
    const { rerender } = render(<InventoryPanel inventory={inventory({ ...populated, status: 'partial', error: 'Later page failed.' })} analysis={analysis()} />);
    expect(screen.getByText('Inventory partially loaded')).toBeVisible();
    expect(screen.getByText('Some cloud flows were loaded, but a later page could not be retrieved.')).toBeVisible();
    expect(screen.getByRole('rowheader', { name: 'Flow one' })).toBeVisible();
    rerender(<InventoryPanel inventory={inventory({ ...populated, status: 'cancelled' })} analysis={analysis()} />);
    expect(screen.getByText('Inventory cancelled')).toBeVisible();
    expect(screen.getByRole('rowheader', { name: 'Flow one' })).toBeVisible();
  });

  it('shows completion and empty notices without the Milestone 3A limitation text', () => {
    const { rerender } = render(<InventoryPanel inventory={inventory({
      status: 'success', flows: [flow], resolvedEnvironment: { id: 'env-1' },
      progress: { pagesLoaded: 2, receivedRecords: 1, loadedFlows: 1, skippedRecords: 0, duplicateRecords: 0, hasMore: false },
    })} analysis={analysis()} />);
    expect(screen.getByText('Inventory complete')).toBeVisible();
    expect(screen.getByText('All pages returned to the active identity were loaded.')).toBeVisible();
    expect(screen.queryByText(/Pagination is not implemented yet/)).not.toBeInTheDocument();
    rerender(<InventoryPanel inventory={inventory({
      status: 'empty', resolvedEnvironment: { id: 'env-1' },
      progress: { pagesLoaded: 1, receivedRecords: 0, loadedFlows: 0, skippedRecords: 0, duplicateRecords: 0, hasMore: false },
    })} analysis={analysis()} />);
    expect(screen.getByText('No accessible cloud flows found')).toBeVisible();
  });

  it('updates summary cards progressively and completes after the final page', async () => {
    const connection = { id: 'toolbox-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production' } satisfies ToolBoxAPI.DataverseConnection;
    let resolveSecond: ((value: unknown) => void) | undefined;
    const secondPage = new Promise((resolve) => { resolveSecond = resolve; });
    const nextLink = 'https://api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01&%24skiptoken=two';
    const flowGet = vi.fn()
      .mockResolvedValueOnce({ value: [{ id: 'one', displayName: 'One', state: 'Started' }], nextLink })
      .mockReturnValueOnce(secondPage);
    Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: {
      connections: { getActiveConnection: vi.fn().mockResolvedValue(connection) },
      events: { on: vi.fn(), off: vi.fn() },
    } });
    Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: {
      EnvironmentManagement: { Get: vi.fn().mockResolvedValue({ value: [{ id: 'env-1', displayName: 'Contoso environment', url: connection.url }] }) },
      PowerAutomate: { Get: flowGet },
    } });

    render(<App />);
    await waitFor(() => {
      const loadedCard = screen.getByText('Loaded flows').closest('article');
      expect(loadedCard && within(loadedCard).getByText('1')).toBeVisible();
    });
    expect(screen.getByText('More pages are available.')).toBeVisible();
    await act(async () => { resolveSecond?.({ value: [{ id: 'two', displayName: 'Two', state: 'Stopped' }] }); });
    await waitFor(() => expect(screen.getByText('Inventory complete')).toBeVisible());
    const loadedCard = screen.getByText('Loaded flows').closest('article');
    const startedCard = screen.getByText('Started', { selector: 'p' }).closest('article');
    const stoppedCard = screen.getByText('Stopped', { selector: 'p' }).closest('article');
    expect(loadedCard && within(loadedCard).getByText('2')).toBeVisible();
    expect(startedCard && within(startedCard).getByText('1')).toBeVisible();
    expect(stoppedCard && within(stoppedCard).getByText('1')).toBeVisible();
    expect(flowGet).toHaveBeenNthCalledWith(2, 'environments/env-1/cloudFlows?api-version=2024-10-01&%24skiptoken=two');
  });

  it('header refresh rereads the connection and starts exactly one superseding scan', async () => {
    const connection = { id: 'toolbox-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production' } satisfies ToolBoxAPI.DataverseConnection;
    let resolveOld: ((value: unknown) => void) | undefined;
    const oldPage = new Promise((resolve) => { resolveOld = resolve; });
    const getActiveConnection = vi.fn().mockResolvedValue(connection);
    const flowGet = vi.fn()
      .mockReturnValueOnce(oldPage)
      .mockResolvedValueOnce({ value: [{ id: 'replacement', displayName: 'Replacement' }] });
    Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: {
      connections: { getActiveConnection }, events: { on: vi.fn(), off: vi.fn() },
    } });
    Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: {
      EnvironmentManagement: { Get: vi.fn().mockResolvedValue({ value: [{ id: 'env-1', url: connection.url }] }) },
      PowerAutomate: { Get: flowGet },
    } });

    render(<App />);
    await waitFor(() => expect(flowGet).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Restart connection and flow inventory scan' }));
    await waitFor(() => expect(screen.getByRole('rowheader', { name: 'Replacement' })).toBeVisible());
    expect(getActiveConnection).toHaveBeenCalledTimes(2);
    expect(flowGet).toHaveBeenCalledTimes(2);
    await act(async () => { resolveOld?.({ value: [{ id: 'stale', displayName: 'Stale' }] }); });
    expect(screen.queryByText('Stale')).not.toBeInTheDocument();
  });


  it('surfaces a Solution filter listing the solutions found on Dataverse flows', async () => {
    const connection = { id: 'toolbox-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production' } satisfies ToolBoxAPI.DataverseConnection;
    const clientdata = JSON.stringify({ properties: { definition: {
      triggers: { manual: { type: 'Request', kind: 'Button' } }, actions: {},
    } } });
    const fetchXmlQuery = vi.fn().mockResolvedValue({ value: [
      { workflowid: 'w1', name: 'Alpha', statecode: 1, clientdata, 'flowsolution.friendlyname': 'Sales Ops' },
      { workflowid: 'w2', name: 'Bravo', statecode: 1, clientdata, 'flowsolution.friendlyname': 'HR Toolkit' },
    ] });
    Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: {
      connections: { getActiveConnection: vi.fn().mockResolvedValue(connection) },
      events: { on: vi.fn(), off: vi.fn() },
    } });
    Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
    Object.defineProperty(window, 'dataverseAPI', { configurable: true, value: { fetchXmlQuery } });

    render(<App />);
    await waitFor(() => expect(screen.getByRole('rowheader', { name: 'Alpha' })).toBeVisible());
    const solutionFilter = screen.getByRole('listbox', { name: 'Solution' });
    expect(within(solutionFilter).getByRole('option', { name: 'Sales Ops' })).toBeInTheDocument();
    expect(within(solutionFilter).getByRole('option', { name: 'HR Toolkit' })).toBeInTheDocument();
  });

  it('uses inline workflow analysis without a compatibility-mode banner when the Power Platform bridge is absent', async () => {
    const connection = { id: 'toolbox-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production' } satisfies ToolBoxAPI.DataverseConnection;
    const fetchXmlQuery = vi.fn().mockResolvedValue({ value: [{
      workflowid: 'workflow-1', name: 'Compatibility flow', statecode: 1, statuscode: 2,
      clientdata: JSON.stringify({ properties: {
        connectionReferences: { shared_office365: { api: { name: 'shared_office365' } } },
        definition: {
          triggers: { manual: { type: 'Request', kind: 'Button' } },
          actions: { Send_email: { type: 'OpenApiConnection', inputs: { host: { connectionName: 'shared_office365', operationId: 'SendEmailV2' } } } },
        },
      } }),
    }] });
    Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: {
      connections: { getActiveConnection: vi.fn().mockResolvedValue(connection) },
      events: { on: vi.fn(), off: vi.fn() },
    } });
    Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
    Object.defineProperty(window, 'dataverseAPI', { configurable: true, value: { fetchXmlQuery } });

    render(<App />);
    await waitFor(() => expect(screen.getByRole('rowheader', { name: 'Compatibility flow' })).toBeVisible());
    expect(screen.queryByText('Dataverse compatibility mode')).not.toBeInTheDocument();
    expect(screen.queryByText('Connector metadata')).not.toBeInTheDocument();
    expect(screen.queryByText('Premium connectors')).not.toBeInTheDocument();
    expect(screen.queryByText('Custom connectors')).not.toBeInTheDocument();
    expect(screen.queryByText('Flows with unresolved metadata')).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Connector tier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Connector type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Metadata status' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('listbox', { name: 'Connector' })).queryByRole('option', { name: 'Unresolved metadata' })).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Analysis status' })).not.toBeInTheDocument();

    const flowRow = screen.getByRole('rowheader', { name: 'Compatibility flow' }).closest('tr') as HTMLElement;
    fireEvent.click(within(flowRow).getByRole('button', { name: 'View details' }));
    const dialog = screen.getByRole('dialog');
    for (const label of ['Resource ID', 'Description', 'Publisher', 'Tier', 'Custom', 'Metadata']) {
      expect(within(dialog).queryByText(label)).not.toBeInTheDocument();
    }
    expect(within(dialog).getByText('Workflow ID')).toBeVisible();
    expect(within(dialog).getByText('Logical ID')).toBeVisible();
    expect(within(dialog).getAllByText('Actions', { selector: 'dt' })).toHaveLength(2);
    expect(screen.getByText('complete', { selector: '.analysis-badge' })).toBeVisible();
    expect(fetchXmlQuery).toHaveBeenCalledTimes(1);
  });
});
