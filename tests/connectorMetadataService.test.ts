import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import { clearConnectorMetadataCache, loadConnectorMetadata } from '../src/services/connectorMetadataService';
import { InventoryError } from '../src/utils/inventoryErrors';

const response = (id: string, tier = 'Standard') => ({ id, name: id, properties: { displayName: `Display ${id}`, tier, isCustomApi: false } });
function client(getConnector: PowerPlatformClient['getConnector']): PowerPlatformClient {
  return { listEnvironments: vi.fn(), listCloudFlows: vi.fn(), listFlowActions: vi.fn(), getConnector };
}

beforeEach(() => clearConnectorMetadataCache());

describe('connector metadata service', () => {
  it('deduplicates connector IDs and resolves through lookup only', async () => {
    const getConnector = vi.fn(async (_environment: string, id: string) => response(id));
    const result = await loadConnectorMetadata('env', new Set(['SHARED_A', 'shared_a', 'shared_b']), client(getConnector), { shouldContinue: () => true });
    expect(getConnector).toHaveBeenCalledTimes(2);
    expect(result.connectors.size).toBe(2);
    expect(result.completion).toBe('complete');
  });

  it('isolates not-found and transient lookup failures', async () => {
    const getConnector = vi.fn(async (_environment: string, id: string) => {
      if (id === 'shared_missing') throw { status: 404 };
      if (id === 'shared_failed') throw { status: 403 };
      return response(id);
    });
    const result = await loadConnectorMetadata('env', new Set(['shared_ok', 'shared_missing', 'shared_failed']), client(getConnector), { shouldContinue: () => true });
    expect(result.connectors.size).toBe(1);
    expect(result.unresolvedIds).toEqual(['shared_missing']);
    expect(result.failedIds).toEqual(['shared_failed']);
    expect(result.completion).toBe('partial');
  });

  it('does not let a mismatched response classify another connector', async () => {
    const result = await loadConnectorMetadata('env', new Set(['shared_expected']), client(vi.fn(async () => response('shared_other'))), { shouldContinue: () => true });
    expect(result.connectors.size).toBe(0);
    expect(result.unresolvedIds).toEqual(['shared_expected']);
  });

  it('enforces the metadata concurrency limit of five and emits progress', async () => {
    let active = 0; let maximum = 0;
    const resolvers: Array<() => void> = [];
    const getConnector = vi.fn(async (_environment: string, id: string) => {
      active += 1; maximum = Math.max(maximum, active);
      await new Promise<void>((resolve) => resolvers.push(resolve));
      active -= 1; return response(id);
    });
    const progress = vi.fn();
    const pending = loadConnectorMetadata('env', new Set(Array.from({ length: 12 }, (_, index) => `shared_${index}`)), client(getConnector), { shouldContinue: () => true, onProgress: progress });
    await vi.waitFor(() => expect(getConnector).toHaveBeenCalledTimes(5));
    while (resolvers.length) { resolvers.shift()?.(); await new Promise((resolve) => setTimeout(resolve, 0)); }
    await pending;
    expect(maximum).toBe(5);
    expect(progress).toHaveBeenCalled();
  });

  it('stops scheduling after cooperative cancellation', async () => {
    let current = true;
    const resolvers: Array<() => void> = [];
    const getConnector = vi.fn(async (_environment: string, id: string) => { await new Promise<void>((resolve) => resolvers.push(resolve)); return response(id); });
    const pending = loadConnectorMetadata('env', new Set(Array.from({ length: 20 }, (_, index) => `shared_${index}`)), client(getConnector), { shouldContinue: () => current });
    await vi.waitFor(() => expect(getConnector).toHaveBeenCalledTimes(5));
    current = false; resolvers.splice(0).forEach((resolve) => resolve());
    const result = await pending;
    expect(getConnector).toHaveBeenCalledTimes(5);
    expect(result.completion).toBe('partial');
  });

  it('uses an environment-scoped cache and does not cache transient failures', async () => {
    const getConnector = vi.fn(async (_environment: string, id: string) => response(id));
    const value = client(getConnector);
    await loadConnectorMetadata('env-a', new Set(['shared_a']), value, { shouldContinue: () => true });
    await loadConnectorMetadata('env-a', new Set(['shared_a']), value, { shouldContinue: () => true });
    await loadConnectorMetadata('env-b', new Set(['shared_a']), value, { shouldContinue: () => true });
    expect(getConnector).toHaveBeenCalledTimes(2);

    const transient = vi.fn().mockRejectedValueOnce({ status: 500 }).mockResolvedValueOnce(response('shared_b'));
    const transientClient = client(transient);
    await loadConnectorMetadata('env-a', new Set(['shared_b']), transientClient, { shouldContinue: () => true });
    await loadConnectorMetadata('env-a', new Set(['shared_b']), transientClient, { shouldContinue: () => true });
    expect(transient).toHaveBeenCalledTimes(2);
  });

  it('reserves a disappearing Connectivity bridge as a global failure', async () => {
    await expect(loadConnectorMetadata('env', new Set(['shared_a']), client(vi.fn(async () => { throw new InventoryError('connectivity-api-unavailable', 'missing'); })), { shouldContinue: () => true })).rejects.toMatchObject({ code: 'connectivity-api-unavailable' });
  });
});
