import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import type { FlowInventoryItem } from '../src/models/flow';
import { useFlowAnalysis } from '../src/hooks/useFlowAnalysis';

function flow(id: string, workflowId: string | undefined = `workflow-${id}`): FlowInventoryItem {
  return { id, workflowId, name: `Flow ${id}`, environmentId: 'env-1', status: 'Started', connectors: [], analysisStatus: 'pending', analysisWarnings: [] };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

function client(listFlowActions: PowerPlatformClient['listFlowActions']): PowerPlatformClient {
  return { listEnvironments: vi.fn(), listCloudFlows: vi.fn(), listFlowActions };
}

afterEach(() => cleanup());

describe('useFlowAnalysis', () => {
  it('updates a flow from analyzing to complete progressively', async () => {
    const request = deferred<unknown>();
    const value = client(vi.fn().mockReturnValue(request.promise));
    const { result } = renderHook(() => useFlowAnalysis(value));
    act(() => { void result.current.start([flow('one')], 'env-1'); });
    await waitFor(() => expect(result.current.activeFlowIds.has('one')).toBe(true));
    expect(result.current.status).toBe('analyzing');
    await act(async () => request.resolve({ value: [{ stageName: 'Trigger', connector: 'shared_x', isTrigger: true }] }));
    await waitFor(() => expect(result.current.status).toBe('complete'));
    expect(result.current.results.get('one')).toMatchObject({ status: 'complete', trigger: { name: 'Trigger' } });
  });

  it('tracks failed and unsupported flows without stopping the run', async () => {
    const listFlowActions = vi.fn(async (_environmentId: string, workflowId: string) => {
      if (workflowId === 'workflow-failed') throw new Error('Denied');
      return { value: [] };
    });
    const { result } = renderHook(() => useFlowAnalysis(client(listFlowActions)));
    await act(() => result.current.start([flow('ok'), flow('failed'), { ...flow('unsupported'), workflowId: undefined }], 'env-1'));
    expect(result.current.status).toBe('partial');
    expect(result.current.results.get('failed')?.status).toBe('failed');
    expect(result.current.results.get('unsupported')?.status).toBe('not-supported');
    expect(result.current.progress).toMatchObject({ completedFlows: 3, failedFlows: 1, unsupportedFlows: 1 });
  });

  it('cancels analysis without clearing completed inventory context', async () => {
    const requests: Array<ReturnType<typeof deferred<unknown>>> = [];
    const listFlowActions = vi.fn(() => {
      const request = deferred<unknown>();
      requests.push(request);
      return request.promise;
    });
    const { result } = renderHook(() => useFlowAnalysis(client(listFlowActions)));
    act(() => { void result.current.start(Array.from({ length: 10 }, (_, index) => flow(String(index))), 'env-1'); });
    await waitFor(() => expect(listFlowActions).toHaveBeenCalledTimes(5));
    act(() => result.current.cancel());
    expect(result.current.cancellationRequested).toBe(true);
    await act(async () => requests.forEach((request) => request.resolve({ value: [] })));
    await waitFor(() => expect(result.current.status).toBe('cancelled'));
    expect(listFlowActions).toHaveBeenCalledTimes(5);
  });

  it('retries only failed and partial flows while retaining successful results', async () => {
    let fail = true;
    const listFlowActions = vi.fn(async (_environmentId: string, workflowId: string) => {
      if (workflowId === 'workflow-bad' && fail) throw new Error('Temporary');
      return { value: [] };
    });
    const { result } = renderHook(() => useFlowAnalysis(client(listFlowActions)));
    await act(() => result.current.start([flow('good'), flow('bad')], 'env-1'));
    expect(result.current.status).toBe('partial');
    fail = false;
    await act(() => result.current.retryFailed());
    expect(result.current.status).toBe('complete');
    expect(result.current.results.get('good')?.status).toBe('complete');
    expect(result.current.results.get('bad')?.status).toBe('complete');
    expect(listFlowActions).toHaveBeenCalledTimes(3);
  });

  it('supersedes stale analysis runs', async () => {
    const stale = deferred<unknown>();
    const listFlowActions = vi.fn((_environmentId: string, workflowId: string) =>
      workflowId === 'workflow-old' ? stale.promise : Promise.resolve({ value: [{ stageName: 'New', isTrigger: false }] }),
    );
    const { result } = renderHook(() => useFlowAnalysis(client(listFlowActions)));
    act(() => { void result.current.start([flow('old')], 'env-1'); });
    await waitFor(() => expect(listFlowActions).toHaveBeenCalledTimes(1));
    await act(() => result.current.start([flow('new')], 'env-1'));
    expect(result.current.results.has('new')).toBe(true);
    await act(async () => stale.resolve({ value: [{ stageName: 'Old', isTrigger: false }] }));
    expect(result.current.results.has('old')).toBe(false);
  });

  it('reset clears analysis tied to an old connection', async () => {
    const { result } = renderHook(() => useFlowAnalysis(client(vi.fn().mockResolvedValue({ value: [] }))));
    await act(() => result.current.start([flow('one')], 'env-1'));
    expect(result.current.results.size).toBe(1);
    act(() => result.current.reset());
    expect(result.current.status).toBe('idle');
    expect(result.current.results.size).toBe(0);
  });

  it('unmount invalidates an active analysis run', async () => {
    const request = deferred<unknown>();
    const value = client(vi.fn().mockReturnValue(request.promise));
    const { result, unmount } = renderHook(() => useFlowAnalysis(value));
    act(() => { void result.current.start([flow('one')], 'env-1'); });
    await waitFor(() => expect(value.listFlowActions).toHaveBeenCalledTimes(1));
    unmount();
    await act(async () => request.resolve({ value: [] }));
    expect(value.listFlowActions).toHaveBeenCalledTimes(1);
  });
});
