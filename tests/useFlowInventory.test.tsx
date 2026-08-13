import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import { useFlowInventory } from '../src/hooks/useFlowInventory';

const connectionA: ToolBoxAPI.DataverseConnection = {
  id: 'connection-a', name: 'A', url: 'https://a.crm.dynamics.com', environment: 'Dev',
};
const connectionB: ToolBoxAPI.DataverseConnection = {
  id: 'connection-b', name: 'B', url: 'https://b.crm.dynamics.com', environment: 'Test',
};
const environments = { value: [
  { id: 'env-a', displayName: 'Environment A', url: connectionA.url },
  { id: 'env-b', displayName: 'Environment B', url: connectionB.url },
] };
const nextA = 'https://api.powerplatform.com/powerautomate/environments/env-a/cloudFlows?api-version=2024-10-01&%24skiptoken=two';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function sequentialClient(...pages: unknown[]): PowerPlatformClient {
  const listCloudFlows = vi.fn();
  for (const page of pages) listCloudFlows.mockResolvedValueOnce(page);
  return { listEnvironments: vi.fn().mockResolvedValue(environments), listCloudFlows };
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
});

describe('useFlowInventory', () => {
  it('stays idle without a connection', () => {
    const client = sequentialClient({ value: [] });
    const { result } = renderHook(() => useFlowInventory(null, 0, client));
    expect(result.current.status).toBe('idle');
    expect(result.current.flows).toEqual([]);
  });

  it('distinguishes environment resolution from page loading', async () => {
    const environmentRequest = deferred<unknown>();
    const pageRequest = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockReturnValue(environmentRequest.promise),
      listCloudFlows: vi.fn().mockReturnValue(pageRequest.promise),
    };
    const { result } = renderHook(() => useFlowInventory(connectionA, 1, client));
    expect(result.current.status).toBe('resolving');
    await act(async () => { environmentRequest.resolve(environments); });
    await waitFor(() => expect(result.current.status).toBe('loading'));
    await act(async () => { pageRequest.resolve({ value: [] }); });
    await waitFor(() => expect(result.current.status).toBe('empty'));
  });

  it('renders progressive pages before completion', async () => {
    const secondPage = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn()
        .mockResolvedValueOnce({ value: [{ id: 'one', displayName: 'One' }], nextLink: nextA })
        .mockReturnValueOnce(secondPage.promise),
    };
    const { result } = renderHook(() => useFlowInventory(connectionA, 1, client));
    await waitFor(() => expect(result.current.progress.pagesLoaded).toBe(1));
    expect(result.current.status).toBe('loading');
    expect(result.current.flows.map((flow) => flow.id)).toEqual(['one']);
    await act(async () => { secondPage.resolve({ value: [{ id: 'two', displayName: 'Two' }] }); });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.progress).toMatchObject({ pagesLoaded: 2, loadedFlows: 2, receivedRecords: 2, hasMore: false });
  });

  it('reports a partial result after a later-page failure', async () => {
    const client = sequentialClient({ value: [{ id: 'one' }], nextLink: nextA });
    vi.mocked(client.listCloudFlows).mockRejectedValueOnce({ status: 503, message: 'Later page unavailable' });
    const { result } = renderHook(() => useFlowInventory(connectionA, 1, client));
    await waitFor(() => expect(result.current.status).toBe('partial'));
    expect(result.current.flows).toHaveLength(1);
    expect(result.current.errorCode).toBe('flow-list-failed');
  });

  it('cancels cooperatively and preserves loaded rows', async () => {
    const secondPage = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn()
        .mockResolvedValueOnce({ value: [{ id: 'one' }], nextLink: nextA })
        .mockReturnValueOnce(secondPage.promise),
    };
    const { result } = renderHook(() => useFlowInventory(connectionA, 1, client));
    await waitFor(() => expect(result.current.progress.pagesLoaded).toBe(1));
    act(() => result.current.cancel());
    expect(result.current.cancellationRequested).toBe(true);
    await act(async () => { secondPage.resolve({ value: [{ id: 'two' }] }); });
    await waitFor(() => expect(result.current.status).toBe('cancelled'));
    expect(result.current.flows.map((flow) => flow.id)).toEqual(['one']);
  });

  it('cancels during environment resolution without starting a flow request', async () => {
    const environmentRequest = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockReturnValue(environmentRequest.promise),
      listCloudFlows: vi.fn(),
    };
    const { result } = renderHook(() => useFlowInventory(connectionA, 1, client));
    expect(result.current.status).toBe('resolving');
    act(() => result.current.cancel());
    await act(async () => { environmentRequest.resolve(environments); });
    await waitFor(() => expect(result.current.status).toBe('cancelled'));
    expect(client.listCloudFlows).not.toHaveBeenCalled();
  });

  it('a new refresh supersedes a stale response without duplicate scans', async () => {
    const oldPage = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn()
        .mockReturnValueOnce(oldPage.promise)
        .mockResolvedValueOnce({ value: [{ id: 'new' }] }),
    };
    const { result } = renderHook(() => useFlowInventory(connectionA, 1, client));
    await waitFor(() => expect(client.listCloudFlows).toHaveBeenCalledTimes(1));
    await act(() => result.current.refresh());
    await waitFor(() => expect(result.current.flows[0]?.id).toBe('new'));
    await act(async () => { oldPage.resolve({ value: [{ id: 'old' }] }); });
    expect(result.current.flows[0]?.id).toBe('new');
    expect(client.listCloudFlows).toHaveBeenCalledTimes(2);
  });

  it('a connection change supersedes the old environment', async () => {
    const oldPage = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn((environmentId: string) =>
        environmentId === 'env-a' ? oldPage.promise : Promise.resolve({ value: [{ id: 'b-flow' }] }),
      ),
    };
    const { result, rerender } = renderHook(
      ({ connection, revision }) => useFlowInventory(connection, revision, client),
      { initialProps: { connection: connectionA as ToolBoxAPI.DataverseConnection | null, revision: 1 } },
    );
    await waitFor(() => expect(client.listCloudFlows).toHaveBeenCalledWith('env-a', undefined));
    rerender({ connection: connectionB, revision: 2 });
    await waitFor(() => expect(result.current.flows[0]?.id).toBe('b-flow'));
    await act(async () => { oldPage.resolve({ value: [{ id: 'a-flow' }] }); });
    expect(result.current.resolvedEnvironment?.id).toBe('env-b');
    expect(result.current.flows[0]?.id).toBe('b-flow');
  });

  it('disconnection clears inventory and invalidates the run', async () => {
    const client = sequentialClient({ value: [{ id: 'one' }] });
    const { result, rerender } = renderHook(
      ({ connection, revision }) => useFlowInventory(connection, revision, client),
      { initialProps: { connection: connectionA as ToolBoxAPI.DataverseConnection | null, revision: 1 } },
    );
    await waitFor(() => expect(result.current.status).toBe('success'));
    rerender({ connection: null, revision: 2 });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.flows).toEqual([]);
    expect(result.current.resolvedEnvironment).toBeNull();
  });

  it('unmount invalidates a pending run', async () => {
    const page = deferred<unknown>();
    const client: PowerPlatformClient = {
      listEnvironments: vi.fn().mockResolvedValue(environments),
      listCloudFlows: vi.fn().mockReturnValue(page.promise),
    };
    const { unmount } = renderHook(() => useFlowInventory(connectionA, 1, client));
    await waitFor(() => expect(client.listCloudFlows).toHaveBeenCalledTimes(1));
    unmount();
    await act(async () => { page.resolve({ value: [{ id: 'ignored' }] }); });
    expect(client.listCloudFlows).toHaveBeenCalledTimes(1);
  });

  it('reports an empty completed inventory and a fatal malformed first page', async () => {
    const emptyClient = sequentialClient({ value: [] });
    const { result, unmount } = renderHook(() => useFlowInventory(connectionA, 1, emptyClient));
    await waitFor(() => expect(result.current.status).toBe('empty'));
    unmount();

    const malformedClient = sequentialClient({ malformed: true });
    const malformed = renderHook(() => useFlowInventory(connectionA, 1, malformedClient));
    await waitFor(() => expect(malformed.result.current.status).toBe('error'));
    expect(malformed.result.current.errorCode).toBe('response-invalid');
  });
});
