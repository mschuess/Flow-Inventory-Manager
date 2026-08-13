import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FlowExplorer from '../src/components/FlowExplorer';
import type { FlowInventoryItem } from '../src/models/flow';

afterEach(cleanup);
const flows: FlowInventoryItem[] = [
  { id: 'beta-id', workflowId: 'workflow-beta', resourceId: 'resource-beta', name: 'Beta flow', environmentId: 'env', status: 'Stopped', createdTime: '2025-01-01T00:00:00Z', modifiedTime: '2026-07-19T00:00:00Z', analysisStatus: 'partial', analysisWarnings: ['Bounded warning'], actionCount: 2, triggerCount: 1, skippedActionRecords: 1, trigger: { name: 'Recurrence', displayName: 'Every day', connectorId: 'shared_schedule', operationId: 'Schedule' }, connectors: [{ connectorId: 'shared_sharepoint', displayName: 'SharePoint Online', publisher: 'Microsoft', description: 'Lists and files', tier: 'premium', isCustom: false, metadataStatus: 'resolved', actionCount: 2, triggerCount: 0 }] },
  { id: 'alpha-id', workflowId: 'workflow-alpha', name: 'Alpha flow', environmentId: 'env', status: 'Started', analysisStatus: 'complete', analysisWarnings: [], connectors: [{ connectorId: 'custom_invoice', displayName: 'Invoice API', tier: 'unknown', isCustom: true, metadataStatus: 'unresolved', actionCount: 1, triggerCount: 0 }] },
];

describe('FlowExplorer', () => {
  it('searches locally and reports the filtered count', () => {
    render(<FlowExplorer flows={flows} onRetryAnalysis={vi.fn()} onRetryMetadata={vi.fn()} />);
    expect(screen.queryByRole('combobox', { name: 'Trigger' })).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Analysis status' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Flow results' })).toBeVisible();
    fireEvent.change(screen.getByLabelText('Search flows and connectors'), { target: { value: 'sharepoint' } });
    expect(screen.getByText('Showing 1 of 2 loaded flows')).toBeVisible();
    expect(screen.getByRole('rowheader', { name: 'Beta flow' })).toBeVisible();
    expect(screen.queryByRole('rowheader', { name: 'Alpha flow' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Showing 2 of 2 loaded flows')).toBeVisible();
  });

  it('exposes accessible sortable headers and preserves a stable default', () => {
    render(<FlowExplorer flows={flows} onRetryAnalysis={vi.fn()} onRetryMetadata={vi.fn()} />);
    const header = screen.getByRole('columnheader', { name: 'Name' });
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getAllByRole('rowheader').filter((item) => item.closest('.flow-table'))[0]).toHaveTextContent('Beta flow');
  });

  it('opens details by keyboard, closes with Escape, and restores focus', () => {
    render(<FlowExplorer flows={flows} onRetryAnalysis={vi.fn()} onRetryMetadata={vi.fn()} />);
    const row = screen.getByRole('row', { name: /Beta flow/ });
    row.focus(); fireEvent.keyDown(row, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByText('Lists and files')).toBeVisible();
    expect(screen.getByText('Premium', { selector: 'dd' })).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row).toHaveFocus();
  });

  it('closes details when the selected flow is filtered out', () => {
    render(<FlowExplorer flows={flows} onRetryAnalysis={vi.fn()} onRetryMetadata={vi.fn()} />);
    fireEvent.click(within(screen.getByRole('row', { name: /Beta flow/ })).getByRole('button', { name: 'View details' }));
    expect(screen.getByRole('dialog')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Search flows and connectors'), { target: { value: 'Alpha flow' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses connector usage selection to filter the flow table', () => {
    render(<FlowExplorer flows={flows} onRetryAnalysis={vi.fn()} onRetryMetadata={vi.fn()} />);
    const usageHeading = screen.getByRole('heading', { name: 'Connector usage' });
    const usageSection = usageHeading.closest('section') as HTMLElement;
    fireEvent.click(within(usageSection).getByRole('button', { name: 'SharePoint Online' }));
    expect(within(usageSection).queryByRole('columnheader', { name: 'Tier' })).not.toBeInTheDocument();
    expect(within(usageSection).queryByRole('columnheader', { name: 'Custom' })).not.toBeInTheDocument();
    expect(within(usageSection).queryByRole('columnheader', { name: 'Metadata' })).not.toBeInTheDocument();
    expect(within(usageSection).getAllByRole('columnheader')).toHaveLength(5);
    expect(screen.getByText('Showing 1 of 2 loaded flows')).toBeVisible();
    expect(screen.queryByRole('rowheader', { name: 'Alpha flow' })).not.toBeInTheDocument();
  });

  it('shows retry controls only for applicable analysis and metadata states', () => {
    const retryAnalysis = vi.fn(); const retryMetadata = vi.fn();
    render(<FlowExplorer flows={flows} onRetryAnalysis={retryAnalysis} onRetryMetadata={retryMetadata} />);
    fireEvent.click(within(screen.getByRole('row', { name: /Beta flow/ })).getByRole('button', { name: 'View details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry analysis' }));
    expect(retryAnalysis).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close flow details' }));
    fireEvent.click(within(screen.getByRole('row', { name: /Alpha flow/ })).getByRole('button', { name: 'View details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry metadata' }));
    expect(retryMetadata).toHaveBeenCalled();
  });
});
