import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useActiveConnection } from '../src/hooks/useActiveConnection';

type EventHandler = (event: unknown, payload: ToolBoxAPI.ToolBoxEventPayload) => void;

const activeConnection: ToolBoxAPI.DataverseConnection = {
  id: 'connection-1',
  name: 'Contoso Production',
  url: 'https://contoso.crm.dynamics.com',
  environment: 'Production',
};

function installToolboxApi(getActiveConnection: ReturnType<typeof vi.fn>) {
  const handlers = new Set<EventHandler>();
  const on = vi.fn((handler: EventHandler) => handlers.add(handler));
  const off = vi.fn((handler: EventHandler) => handlers.delete(handler));
  const toolboxApi = {
    connections: { getActiveConnection },
    events: { on, off },
  } as unknown as Window['toolboxAPI'];

  Object.defineProperty(window, 'toolboxAPI', {
    configurable: true,
    value: toolboxApi,
  });

  return { handlers, on, off };
}

function emit(handler: EventHandler, event: ToolBoxAPI.ToolBoxEvent): void {
  handler(event, { event, data: null, timestamp: new Date(0).toISOString() });
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'toolboxAPI', {
    configurable: true,
    value: undefined,
  });
  vi.restoreAllMocks();
});

describe('useActiveConnection', () => {
  it('reports loading while the active connection request is pending', () => {
    installToolboxApi(vi.fn(() => new Promise(() => undefined)));
    const { result } = renderHook(() => useActiveConnection());
    expect(result.current.status).toBe('loading');
  });

  it('maps a null active connection to disconnected', async () => {
    installToolboxApi(vi.fn().mockResolvedValue(null));
    const { result } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('disconnected'));
    expect(result.current.connection).toBeNull();
  });

  it('maps a returned active connection to connected', async () => {
    installToolboxApi(vi.fn().mockResolvedValue(activeConnection));
    const { result } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('connected'));
    expect(result.current.connection).toEqual(activeConnection);
  });

  it('maps a rejected request to a readable error', async () => {
    installToolboxApi(vi.fn().mockRejectedValue(new Error('Permission denied')));
    const { result } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('Permission denied');
  });

  it('refresh invokes getActiveConnection again', async () => {
    const getActiveConnection = vi.fn().mockResolvedValue(null);
    installToolboxApi(getActiveConnection);
    const { result } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('disconnected'));
    await act(() => result.current.refresh());
    expect(getActiveConnection).toHaveBeenCalledTimes(2);
  });

  it.each(['connection:created', 'connection:updated', 'connection:deleted'] as const)(
    'refreshes for %s',
    async (event) => {
      const getActiveConnection = vi.fn().mockResolvedValue(null);
      const { handlers } = installToolboxApi(getActiveConnection);
      const { result } = renderHook(() => useActiveConnection());
      await waitFor(() => expect(result.current.status).toBe('disconnected'));
      act(() => emit([...handlers][0], event));
      await waitFor(() => expect(getActiveConnection).toHaveBeenCalledTimes(2));
    },
  );

  it('ignores unrelated events', async () => {
    const getActiveConnection = vi.fn().mockResolvedValue(null);
    const { handlers } = installToolboxApi(getActiveConnection);
    const { result } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('disconnected'));
    act(() => emit([...handlers][0], 'settings:updated'));
    await Promise.resolve();
    expect(getActiveConnection).toHaveBeenCalledTimes(1);
  });

  it('removes its event handler during cleanup', async () => {
    const { on, off } = installToolboxApi(vi.fn().mockResolvedValue(null));
    const { result, unmount } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('disconnected'));
    const handler = on.mock.calls[0][0];
    unmount();
    expect(off).toHaveBeenCalledWith(handler);
  });

  it('does not crash when the ToolBox API is missing', async () => {
    Object.defineProperty(window, 'toolboxAPI', {
      configurable: true,
      value: undefined,
    });
    const { result } = renderHook(() => useActiveConnection());
    await waitFor(() => expect(result.current.status).toBe('disconnected'));
    expect(result.current.toolboxAvailable).toBe(false);
  });
});
