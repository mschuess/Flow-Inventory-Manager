import type { PowerPlatformClient } from '../api/powerPlatformClient';
import type { ConnectorMetadata, ConnectorMetadataErrorCode, ConnectorMetadataStatus } from '../models/connector';
import { InventoryError } from '../utils/inventoryErrors';
import { normalizeConnectorIdentity } from './connectorNormalizer';
import { normalizeConnectorMetadata } from './connectorMetadataNormalizer';

export const DEFAULT_CONNECTOR_METADATA_CONCURRENCY = 5;
export const MAX_CONNECTOR_METADATA_WARNINGS = 50;

export interface ConnectorMetadataProgress {
  totalConnectors: number;
  completedConnectors: number;
  resolvedConnectors: number;
  unresolvedConnectors: number;
  failedConnectors: number;
  activeRequests: number;
}

export interface ConnectorMetadataResult {
  connectors: ReadonlyMap<string, ConnectorMetadata>;
  statuses: ReadonlyMap<string, ConnectorMetadataStatus>;
  unresolvedIds: string[];
  failedIds: string[];
  skippedRecords: number;
  warnings: string[];
  completion: 'complete' | 'partial';
  progress: ConnectorMetadataProgress;
}

export interface ConnectorMetadataLoadOptions {
  shouldContinue: () => boolean;
  concurrency?: number;
  onMetadata?: (id: string, metadata: ConnectorMetadata | null, status: ConnectorMetadataStatus) => void;
  onProgress?: (progress: ConnectorMetadataProgress) => void;
}

const sessionCache = new Map<string, ConnectorMetadata>();
const cacheKey = (environmentId: string, connectorId: string) => `${environmentId}:${connectorId}`;

export function clearConnectorMetadataCache(environmentId?: string): void {
  if (!environmentId) return sessionCache.clear();
  const prefix = `${environmentId}:`;
  for (const key of sessionCache.keys()) if (key.startsWith(prefix)) sessionCache.delete(key);
}

function statusCode(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as Record<string, unknown>;
  const value = record.status ?? record.statusCode;
  return typeof value === 'number' ? value : null;
}

function classify(error: unknown): InventoryError {
  if (error instanceof InventoryError) return error;
  const status = statusCode(error);
  const detail = error instanceof Error ? error.message : String(error);
  let code: ConnectorMetadataErrorCode = 'connector-lookup-failed';
  if (status === 401) code = 'connector-list-unauthorized';
  else if (status === 403) code = 'connector-list-forbidden';
  else if (status === 404) code = 'connector-not-found';
  return new InventoryError(code, 'Connector metadata lookup failed.', detail);
}

function progress(totalConnectors: number): ConnectorMetadataProgress {
  return { totalConnectors, completedConnectors: 0, resolvedConnectors: 0, unresolvedConnectors: 0, failedConnectors: 0, activeRequests: 0 };
}

export async function loadConnectorMetadata(
  environmentId: string,
  connectorIds: ReadonlySet<string>,
  client: PowerPlatformClient,
  options: ConnectorMetadataLoadOptions,
): Promise<ConnectorMetadataResult> {
  const ids = [...new Set([...connectorIds].map(normalizeConnectorIdentity).filter((id): id is string => Boolean(id)))];
  const connectors = new Map<string, ConnectorMetadata>();
  const statuses = new Map<string, ConnectorMetadataStatus>();
  const unresolvedIds: string[] = [];
  const failedIds: string[] = [];
  const warnings: string[] = [];
  const current = progress(ids.length);
  const emit = () => options.onProgress?.({ ...current });
  let index = 0;
  let skippedRecords = connectorIds.size - ids.length;
  let globalError: InventoryError | null = null;
  const concurrency = Math.max(1, Math.min(Math.floor(options.concurrency ?? DEFAULT_CONNECTOR_METADATA_CONCURRENCY), DEFAULT_CONNECTOR_METADATA_CONCURRENCY));
  emit();

  const finish = (id: string, metadata: ConnectorMetadata | null, status: ConnectorMetadataStatus) => {
    statuses.set(id, status);
    if (metadata) connectors.set(id, metadata);
    if (status === 'resolved') current.resolvedConnectors += 1;
    else if (status === 'failed') { current.failedConnectors += 1; failedIds.push(id); }
    else { current.unresolvedConnectors += 1; unresolvedIds.push(id); }
    current.completedConnectors += 1;
    options.onMetadata?.(id, metadata, status);
    emit();
  };

  const worker = async () => {
    while (options.shouldContinue() && !globalError) {
      const workIndex = index++;
      if (workIndex >= ids.length) return;
      const id = ids[workIndex];
      const key = cacheKey(environmentId, id);
      if (sessionCache.has(key)) {
        const cached = sessionCache.get(key)!;
        finish(id, cached, 'resolved');
        continue;
      }
      current.activeRequests += 1;
      emit();
      try {
        const response = await client.getConnector(environmentId, id);
        if (!options.shouldContinue()) return;
        const normalized = normalizeConnectorMetadata(response);
        if (!normalized.ok) {
          skippedRecords += 1;
          if (warnings.length < MAX_CONNECTOR_METADATA_WARNINGS) warnings.push(`${id}: ${normalized.warning}`);
          finish(id, null, 'unresolved');
        } else if (normalized.connector.id !== id) {
          skippedRecords += 1;
          if (warnings.length < MAX_CONNECTOR_METADATA_WARNINGS) warnings.push(`${id}: connector identity did not match the lookup.`);
          finish(id, null, 'unresolved');
        } else {
          sessionCache.set(key, normalized.connector);
          for (const warning of normalized.warnings) if (warnings.length < MAX_CONNECTOR_METADATA_WARNINGS) warnings.push(`${id}: ${warning}`);
          finish(id, normalized.connector, 'resolved');
        }
      } catch (error: unknown) {
        if (!options.shouldContinue()) return;
        const classified = classify(error);
        if (classified.code === 'connectivity-api-unavailable') { globalError = classified; return; }
        if (classified.code === 'connector-not-found') {
          if (warnings.length < MAX_CONNECTOR_METADATA_WARNINGS) warnings.push(`${id}: connector metadata was not found.`);
          finish(id, null, 'unresolved');
        } else {
          if (warnings.length < MAX_CONNECTOR_METADATA_WARNINGS) warnings.push(`${id}: connector metadata lookup failed.`);
          finish(id, null, 'failed');
        }
      } finally {
        current.activeRequests -= 1;
        emit();
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  if (globalError) throw globalError;
  return {
    connectors, statuses, unresolvedIds, failedIds, skippedRecords, warnings,
    completion: unresolvedIds.length || failedIds.length || !options.shouldContinue() ? 'partial' : 'complete',
    progress: { ...current, activeRequests: 0 },
  };
}
