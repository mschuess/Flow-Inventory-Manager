import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import { useConnectorMetadata } from '../src/hooks/useConnectorMetadata';
import { clearConnectorMetadataCache } from '../src/services/connectorMetadataService';
import { InventoryError } from '../src/utils/inventoryErrors';

const response = (id: string) => ({ id, properties: { displayName: id, tier: 'Premium', isCustomApi: true } });
function client(getConnector: PowerPlatformClient['getConnector']): PowerPlatformClient { return { listEnvironments: vi.fn(), listCloudFlows: vi.fn(), listFlowActions: vi.fn(), getConnector }; }
beforeEach(() => clearConnectorMetadataCache());

describe('useConnectorMetadata', () => {
  it('updates progressively and completes', async () => {
    const value = client(vi.fn(async (_environment, id) => response(id)));
    const { result } = renderHook(() => useConnectorMetadata(value));
    await act(async () => result.current.start('env', new Set(['a', 'b'])));
    expect(result.current.status).toBe('complete');
    expect(result.current.progress.resolvedConnectors).toBe(2);
  });
  it('preserves resolved metadata while retrying unresolved IDs', async () => {
    const get = vi.fn(async (_environment: string, id: string) => { if (id === 'b' && get.mock.calls.length <= 2) throw { status: 500 }; return response(id); });
    const { result } = renderHook(() => useConnectorMetadata(client(get)));
    await act(async () => result.current.start('env', new Set(['a', 'b'])));
    expect(result.current.status).toBe('partial');
    await act(async () => result.current.retryFailed());
    expect(result.current.connectors.has('a')).toBe(true);
    expect(result.current.connectors.has('b')).toBe(true);
  });
  it('cancels without accepting late responses', async () => {
    let resolve: ((value: unknown) => void) | undefined;
    const get = vi.fn(() => new Promise((done) => { resolve = done; }));
    const { result } = renderHook(() => useConnectorMetadata(client(get)));
    act(() => { void result.current.start('env', new Set(['a'])); });
    await waitFor(() => expect(get).toHaveBeenCalled());
    act(() => result.current.cancel());
    await act(async () => resolve?.(response('a')));
    await waitFor(() => expect(result.current.status).toBe('cancelled'));
    expect(result.current.connectors.size).toBe(0);
  });
  it('supersedes stale runs', async () => {
    let first: ((value: unknown) => void) | undefined;
    const get = vi.fn((_environment: string, id: string) => id === 'a' ? new Promise((resolve) => { first = resolve; }) : Promise.resolve(response(id)));
    const { result } = renderHook(() => useConnectorMetadata(client(get)));
    act(() => { void result.current.start('env', new Set(['a'])); });
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    await act(async () => result.current.start('env', new Set(['b'])));
    await act(async () => first?.(response('a')));
    expect(result.current.connectors.has('b')).toBe(true);
    expect(result.current.connectors.has('a')).toBe(false);
  });
  it('reset clears environment-specific state', async () => {
    const { result } = renderHook(() => useConnectorMetadata(client(vi.fn(async (_environment, id) => response(id)))));
    await act(async () => result.current.start('env', new Set(['a'])));
    act(() => result.current.reset());
    expect(result.current.status).toBe('idle'); expect(result.current.connectors.size).toBe(0);
  });
  it('reports a global bridge failure without throwing from the hook', async () => {
    const { result } = renderHook(() => useConnectorMetadata(client(vi.fn(async () => { throw new Error('bridge failed'); }))));
    await act(async () => result.current.start('env', new Set(['a'])));
    expect(result.current.status).toBe('partial');
    expect(result.current.progress.failedConnectors).toBe(1);
  });
  it('classifies a disappearing Connectivity bridge as a global metadata error', async () => {
    const { result } = renderHook(() => useConnectorMetadata(client(vi.fn(async () => { throw new InventoryError('connectivity-api-unavailable', 'bridge missing'); }))));
    await act(async () => result.current.start('env', new Set(['a', 'b'])));
    expect(result.current.status).toBe('error');
    expect(result.current.error).toContain('bridge missing');
  });
});
