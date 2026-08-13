import { describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import { MAX_DETAILED_WARNINGS, MAX_INVENTORY_PAGES, loadCompleteInventory } from '../src/services/inventoryService';

const connection: ToolBoxAPI.DataverseConnection = {
  id: 'connection-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production',
};
const environments = { value: [{ id: 'env-1', displayName: 'Contoso', url: connection.url }] };
const nextLink = (page: number) =>
  `https://api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01&%24skiptoken=page-${page}`;

function client(...pages: unknown[]): PowerPlatformClient {
  const listCloudFlows = vi.fn();
  for (const page of pages) listCloudFlows.mockResolvedValueOnce(page);
  return { listEnvironments: vi.fn().mockResolvedValue(environments), listCloudFlows };
}

const keepGoing = { shouldContinue: () => true };

describe('loadCompleteInventory', () => {
  it('loads one page and sorts its flows', async () => {
    const result = await loadCompleteInventory(connection, client({ value: [
      { id: '2', displayName: 'Zulu' }, { id: '1', displayName: 'alpha' },
    ] }), keepGoing);
    expect(result).toMatchObject({ completion: 'complete', pagesLoaded: 1, receivedRecords: 2 });
    expect(result.flows.map((flow) => flow.name)).toEqual(['alpha', 'Zulu']);
  });

  it('loads multiple pages including an empty final page', async () => {
    const value = client(
      { value: [{ id: '1', displayName: 'One' }], nextLink: nextLink(2) },
      { value: [] },
    );
    const result = await loadCompleteInventory(connection, value, keepGoing);
    expect(result).toMatchObject({ completion: 'complete', pagesLoaded: 2, receivedRecords: 1 });
    expect(value.listCloudFlows).toHaveBeenNthCalledWith(2, 'env-1', { kind: 'absolute-url', value: nextLink(2) });
  });

  it('emits progressive state exactly once per parsed page', async () => {
    const onPage = vi.fn();
    await loadCompleteInventory(connection, client(
      { value: [{ id: '1' }], nextLink: nextLink(2) },
      { value: [{ id: '2' }] },
    ), { shouldContinue: () => true, onPage });
    expect(onPage).toHaveBeenCalledTimes(2);
    expect(onPage.mock.calls[0][0]).toHaveLength(1);
    expect(onPage.mock.calls[1][0]).toHaveLength(2);
    expect(onPage.mock.calls[1][1]).toMatchObject({ pageNumber: 2, totalLoadedFlows: 2, totalReceivedRecords: 2 });
  });

  it('preserves prior pages when a later request fails', async () => {
    const value = client({ value: [{ id: '1' }], nextLink: nextLink(2) });
    vi.mocked(value.listCloudFlows).mockRejectedValueOnce({ status: 503, message: 'Unavailable' });
    const result = await loadCompleteInventory(connection, value, keepGoing);
    expect(result).toMatchObject({ completion: 'partial', pagesLoaded: 1, receivedRecords: 1 });
    expect(result.flows).toHaveLength(1);
    expect(result.error?.code).toBe('flow-list-failed');
  });

  it('treats a first-page failure as fatal', async () => {
    const value = client();
    vi.mocked(value.listCloudFlows).mockRejectedValueOnce({ status: 403, message: 'Forbidden' });
    await expect(loadCompleteInventory(connection, value, keepGoing)).rejects.toMatchObject({ code: 'flow-list-forbidden' });
  });

  it('cancels before the first flow request', async () => {
    const value = client({ value: [{ id: 'never' }] });
    const result = await loadCompleteInventory(connection, value, { shouldContinue: () => false });
    expect(result).toMatchObject({ completion: 'cancelled', pagesLoaded: 0 });
    expect(value.listCloudFlows).not.toHaveBeenCalled();
  });

  it('cancels between pages and preserves the first page', async () => {
    let active = true;
    const value = client(
      { value: [{ id: '1' }], nextLink: nextLink(2) },
      { value: [{ id: 'never' }] },
    );
    const result = await loadCompleteInventory(connection, value, {
      shouldContinue: () => active,
      onPage: () => { active = false; },
    });
    expect(result).toMatchObject({ completion: 'cancelled', pagesLoaded: 1, continuationAvailable: true });
    expect(result.flows).toHaveLength(1);
    expect(value.listCloudFlows).toHaveBeenCalledTimes(1);
  });

  it('cancels after a response but before emitting that page', async () => {
    let resolvePage: ((value: unknown) => void) | undefined;
    let active = true;
    const page = new Promise((resolve) => { resolvePage = resolve; });
    const value: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn().mockReturnValue(page),
    };
    const onPage = vi.fn();
    const pending = loadCompleteInventory(connection, value, { shouldContinue: () => active, onPage });
    await vi.waitFor(() => expect(value.listCloudFlows).toHaveBeenCalledTimes(1));
    active = false;
    resolvePage?.({ value: [{ id: 'not-emitted' }] });
    const result = await pending;
    expect(result).toMatchObject({ completion: 'cancelled', pagesLoaded: 0 });
    expect(onPage).not.toHaveBeenCalled();
  });

  it('stops a repeated continuation loop with partial results', async () => {
    const result = await loadCompleteInventory(connection, client(
      { value: [{ id: '1' }], nextLink: nextLink(2) },
      { value: [{ id: '2' }], nextLink: nextLink(2) },
    ), keepGoing);
    expect(result).toMatchObject({ completion: 'partial', pagesLoaded: 2 });
    expect(result.error?.code).toBe('continuation-loop');
    expect(result.flows).toHaveLength(2);
  });

  it('deduplicates by flow ID and keeps the first occurrence', async () => {
    const result = await loadCompleteInventory(connection, client(
      { value: [{ id: 'same', displayName: 'First' }], nextLink: nextLink(2) },
      { value: [{ id: 'same', displayName: 'Second' }] },
    ), keepGoing);
    expect(result.flows).toHaveLength(1);
    expect(result.flows[0].name).toBe('First');
    expect(result.duplicateRecords).toBe(1);
    expect(result.warningSummary.duplicateId).toBe(1);
  });

  it('continues after malformed records and resolves the environment only once', async () => {
    const value = client(
      { value: [null, { displayName: 'missing ID' }, { id: '1' }], nextLink: nextLink(2) },
      { value: [{ id: '2' }] },
    );
    const result = await loadCompleteInventory(connection, value, keepGoing);
    expect(result).toMatchObject({ completion: 'complete', pagesLoaded: 2, skippedRecords: 2 });
    expect(result.flows).toHaveLength(2);
    expect(value.listEnvironments).toHaveBeenCalledTimes(1);
  });

  it('treats records returned but all malformed as partial', async () => {
    const result = await loadCompleteInventory(connection, client({ value: [null, {}] }), keepGoing);
    expect(result).toMatchObject({ completion: 'partial', pagesLoaded: 1, receivedRecords: 2, skippedRecords: 2 });
    expect(result.error?.code).toBe('response-invalid');
  });

  it('enforces the defensive maximum page limit', async () => {
    let request = 0;
    const value: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn().mockImplementation(() => {
        request += 1;
        return Promise.resolve({ value: [], nextLink: nextLink(request + 1) });
      }),
    };
    const result = await loadCompleteInventory(connection, value, keepGoing);
    expect(result).toMatchObject({ completion: 'partial', pagesLoaded: MAX_INVENTORY_PAGES });
    expect(result.error?.code).toBe('page-limit-reached');
    expect(value.listCloudFlows).toHaveBeenCalledTimes(MAX_INVENTORY_PAGES);
  }, 15_000);

  it('processes 10,000 records efficiently with bounded diagnostics', async () => {
    const records = Array.from({ length: 10_000 }, (_, index) => ({
      id: `flow-${index}`,
      displayName: `Flow ${String(index).padStart(5, '0')}`,
      state: index % 7 === 0 ? 'unexpected' : 'Started',
    }));
    const started = Date.now();
    const result = await loadCompleteInventory(connection, client({ value: records }), keepGoing);
    const elapsed = Date.now() - started;
    expect(result.flows).toHaveLength(10_000);
    expect(result.detailedWarnings.length).toBeLessThanOrEqual(MAX_DETAILED_WARNINGS);
    expect(elapsed).toBeLessThan(5_000);
  });
});
