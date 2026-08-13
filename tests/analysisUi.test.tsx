import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import AnalysisProgress from '../src/components/AnalysisProgress';
import FlowTable from '../src/components/FlowTable';
import type { FlowAnalysisState } from '../src/hooks/useFlowAnalysis';
import type { FlowInventoryItem } from '../src/models/flow';

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: undefined });
  Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
});

function analysis(overrides: Partial<FlowAnalysisState> = {}): FlowAnalysisState {
  return {
    status: 'complete',
    progress: { totalFlows: 4, queuedFlows: 0, activeFlows: 0, completedFlows: 4, successfulFlows: 1, partialFlows: 1, failedFlows: 1, unsupportedFlows: 1, cancelled: false },
    results: new Map(), activeFlowIds: new Set(), error: null, cancellationRequested: false,
    start: vi.fn(), cancel: vi.fn(), retryFailed: vi.fn(), reanalyze: vi.fn(), reset: vi.fn(),
    ...overrides,
  };
}

const enrichedFlow: FlowInventoryItem = {
  id: 'ui-id', workflowId: 'workflow-id', resourceId: 'resource-id', name: 'Enriched flow', environmentId: 'env-1',
  status: 'Started', analysisStatus: 'complete', analysisWarnings: ['Sanitized warning'], actionCount: 4, triggerCount: 1, skippedActionRecords: 1,
  trigger: { name: 'Recurrence', displayName: 'Every morning', connectorId: 'shared_schedule', connectorName: 'shared_schedule', operationId: 'Recurrence' },
  connectors: Array.from({ length: 4 }, (_, index) => ({ connectorId: `shared_${index}`, displayName: `Connector ${index}`, actionCount: index, triggerCount: index === 0 ? 1 : 0 })),
};

describe('flow analysis UI', () => {
  it('shows trigger, compact connectors, status, and accessible sanitized details', () => {
    render(<FlowTable flows={[enrichedFlow]} />);
    const row = screen.getByRole('row', { name: /Enriched flow/ });
    expect(within(row).getByText('Every morning', { selector: 'td' })).toBeVisible();
    expect(within(row).getByText('Connector 0')).toBeVisible();
    expect(within(row).getByText('+1 more')).toBeVisible();
    expect(within(row).getByText('4', { selector: 'td' })).toBeVisible();
    expect(within(row).getByText('complete', { selector: '.analysis-badge' })).toBeVisible();
    fireEvent.click(within(row).getByText('View details'));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByText('workflow-id')).toBeVisible();
    expect(screen.getByText('Sanitized warning')).toBeVisible();
    expect(screen.queryByText(/parameters|authentication|secret/i)).not.toBeInTheDocument();
  });

  it('renders analysis progress and control behavior', () => {
    const cancel = vi.fn();
    const retryFailed = vi.fn();
    const reanalyze = vi.fn();
    const { rerender } = render(<AnalysisProgress analysis={analysis({
      status: 'analyzing', cancel,
      progress: { totalFlows: 423, queuedFlows: 291, activeFlows: 5, completedFlows: 127, successfulFlows: 120, partialFlows: 2, failedFlows: 3, unsupportedFlows: 2, cancelled: false },
    })} />);
    expect(screen.getByRole('status')).toHaveTextContent('Completed: 127 of 423');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel analysis' }));
    expect(cancel).toHaveBeenCalled();
    rerender(<AnalysisProgress analysis={analysis({ status: 'partial', retryFailed, reanalyze })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry failed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reanalyze' }));
    expect(retryFailed).toHaveBeenCalled();
    expect(reanalyze).toHaveBeenCalled();
  });

  it('renders partial, failed, and unsupported flow states independently', () => {
    const states: FlowInventoryItem[] = [
      { ...enrichedFlow, id: 'partial', name: 'Partial flow', analysisStatus: 'partial' },
      { ...enrichedFlow, id: 'failed', name: 'Failed flow', analysisStatus: 'failed' },
      { ...enrichedFlow, id: 'unsupported', name: 'Unsupported flow', workflowId: undefined, analysisStatus: 'not-supported' },
    ];
    render(<FlowTable flows={states} />);
    expect(within(screen.getByRole('row', { name: /Partial flow/ })).getByText('partial', { selector: '.analysis-badge' })).toBeVisible();
    expect(within(screen.getByRole('row', { name: /Failed flow/ })).getByText('failed', { selector: '.analysis-badge' })).toBeVisible();
    expect(within(screen.getByRole('row', { name: /Unsupported flow/ })).getByText('unsupported', { selector: '.analysis-badge' })).toBeVisible();
  });

  it('automatically starts analysis only after inventory completion and enriches the row progressively', async () => {
    const connection = { id: 'connection', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production' } satisfies ToolBoxAPI.DataverseConnection;
    let resolveActions: ((value: unknown) => void) | undefined;
    const actionResponse = new Promise((resolve) => { resolveActions = resolve; });
    const powerAutomateGet = vi.fn((path: string) => {
      if (path.includes('/cloudFlows?')) return Promise.resolve({ value: [{ workflowId: 'workflow-1', resourceId: 'resource-1', name: 'Progressive flow', state: 'Started' }] });
      if (path.includes('/flowActions?')) return actionResponse;
      throw new Error(`Unexpected path ${path}`);
    });
    Object.defineProperty(window, 'toolboxAPI', { configurable: true, value: {
      connections: { getActiveConnection: vi.fn().mockResolvedValue(connection) }, events: { on: vi.fn(), off: vi.fn() },
    } });
    Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: {
      EnvironmentManagement: { Get: vi.fn().mockResolvedValue({ value: [{ id: 'env-1', url: connection.url }] }) },
      PowerAutomate: { Get: powerAutomateGet },
    } });

    render(<App />);
    await waitFor(() => expect(screen.getByText('analyzing', { selector: '.analysis-badge' })).toBeVisible());
    expect(powerAutomateGet).toHaveBeenNthCalledWith(1, 'environments/env-1/cloudFlows?api-version=2024-10-01');
    expect(powerAutomateGet).toHaveBeenNthCalledWith(2, 'environments/env-1/flowActions?workflowId=workflow-1&api-version=2024-10-01');
    await act(async () => resolveActions?.({ value: [
      { processStageId: 'trigger', stageName: 'Scheduled trigger', connector: 'shared_schedule', isTrigger: true },
      { processStageId: 'action', stageName: 'Create item', connector: 'shared_sharepointonline', isTrigger: false },
    ] }));
    await waitFor(() => expect(screen.getByText('Flow analysis complete')).toBeVisible());
    const row = screen.getByRole('row', { name: /Progressive flow/ });
    expect(within(row).getByText('Scheduled trigger', { selector: 'td' })).toBeVisible();
    expect(within(row).getByText(/SharePoint Online/, { selector: '.connector-list span' })).toBeVisible();
    expect(within(row).getByText('complete', { selector: '.analysis-badge' })).toBeVisible();
  });
});
