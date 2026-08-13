import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPowerPlatformClient, type PowerPlatformClient } from '../api/powerPlatformClient';
import type { ConnectorMetadata, ConnectorMetadataStatus } from '../models/connector';
import {
  loadConnectorMetadata,
  type ConnectorMetadataProgress,
} from '../services/connectorMetadataService';
import { toInventoryError } from '../utils/inventoryErrors';

export type ConnectorMetadataRunStatus = 'idle' | 'loading' | 'complete' | 'partial' | 'cancelled' | 'error';

export interface ConnectorMetadataState {
  status: ConnectorMetadataRunStatus;
  progress: ConnectorMetadataProgress;
  connectors: ReadonlyMap<string, ConnectorMetadata>;
  statuses: ReadonlyMap<string, ConnectorMetadataStatus>;
  warnings: string[];
  error: string | null;
  cancellationRequested: boolean;
  start: (environmentId: string, connectorIds: ReadonlySet<string>) => Promise<void>;
  cancel: () => void;
  retryFailed: () => Promise<void>;
  reset: () => void;
}

interface MetadataRun { id: number; cancelled: boolean }
interface MetadataContext { environmentId: string; connectorIds: Set<string> }
type MetadataViewState = Omit<ConnectorMetadataState, 'start' | 'cancel' | 'retryFailed' | 'reset'>;

const emptyProgress: ConnectorMetadataProgress = {
  totalConnectors: 0, completedConnectors: 0, resolvedConnectors: 0,
  unresolvedConnectors: 0, failedConnectors: 0, activeRequests: 0,
};

const idleState: MetadataViewState = {
  status: 'idle', progress: emptyProgress,
  connectors: new Map<string, ConnectorMetadata>(), statuses: new Map<string, ConnectorMetadataStatus>(),
  warnings: [], error: null, cancellationRequested: false,
};

export function useConnectorMetadata(clientOverride?: PowerPlatformClient): ConnectorMetadataState {
  const defaultClient = useMemo(() => createPowerPlatformClient(), []);
  const client = clientOverride ?? defaultClient;
  const [state, setState] = useState<MetadataViewState>(idleState);
  const mounted = useRef(false);
  const counter = useRef(0);
  const runRef = useRef<MetadataRun | null>(null);
  const contextRef = useRef<MetadataContext | null>(null);
  const connectorsRef = useRef<ReadonlyMap<string, ConnectorMetadata>>(new Map());
  const statusesRef = useRef<ReadonlyMap<string, ConnectorMetadataStatus>>(new Map());

  const isCurrent = useCallback((run: MetadataRun) => mounted.current && runRef.current?.id === run.id && !run.cancelled, []);

  const execute = useCallback(async (environmentId: string, ids: ReadonlySet<string>, preserve: boolean) => {
    if (runRef.current) runRef.current.cancelled = true;
    const run = { id: ++counter.current, cancelled: false };
    runRef.current = run;
    const connectors = preserve ? new Map(connectorsRef.current) : new Map<string, ConnectorMetadata>();
    const statuses = preserve ? new Map(statusesRef.current) : new Map<string, ConnectorMetadataStatus>();
    for (const id of ids) statuses.set(id, 'pending');
    connectorsRef.current = connectors;
    statusesRef.current = statuses;
    if (mounted.current) setState({
      status: 'loading', progress: { ...emptyProgress, totalConnectors: ids.size },
      connectors, statuses, warnings: [], error: null, cancellationRequested: false,
    });
    if (!ids.size) {
      if (isCurrent(run)) setState((current) => ({ ...current, status: 'complete' }));
      return;
    }
    try {
      const result = await loadConnectorMetadata(environmentId, ids, client, {
        shouldContinue: () => isCurrent(run),
        onMetadata: (id, metadata, status) => {
          if (!isCurrent(run)) return;
          const nextConnectors = new Map(connectorsRef.current);
          const nextStatuses = new Map(statusesRef.current);
          if (metadata) nextConnectors.set(id, metadata);
          nextStatuses.set(id, status);
          connectorsRef.current = nextConnectors;
          statusesRef.current = nextStatuses;
          setState((current) => ({ ...current, connectors: nextConnectors, statuses: nextStatuses }));
        },
        onProgress: (progress) => {
          if (isCurrent(run)) setState((current) => ({ ...current, progress }));
        },
      });
      if (!mounted.current || runRef.current?.id !== run.id) return;
      if (run.cancelled || result.progress.completedConnectors < result.progress.totalConnectors) {
        setState((current) => ({ ...current, status: 'cancelled', progress: result.progress, warnings: result.warnings, cancellationRequested: false }));
        return;
      }
      setState((current) => ({
        ...current, status: result.completion, progress: result.progress,
        connectors: connectorsRef.current, statuses: statusesRef.current,
        warnings: result.warnings, cancellationRequested: false,
      }));
    } catch (error: unknown) {
      if (!mounted.current || runRef.current?.id !== run.id) return;
      if (run.cancelled) {
        setState((current) => ({ ...current, status: 'cancelled', cancellationRequested: false }));
        return;
      }
      setState((current) => ({ ...current, status: 'error', error: toInventoryError(error).detail, cancellationRequested: false }));
    }
  }, [client, isCurrent]);

  const start = useCallback(async (environmentId: string, connectorIds: ReadonlySet<string>) => {
    contextRef.current = { environmentId, connectorIds: new Set(connectorIds) };
    await execute(environmentId, connectorIds, false);
  }, [execute]);

  const cancel = useCallback(() => {
    if (!runRef.current || runRef.current.cancelled) return;
    runRef.current.cancelled = true;
    if (mounted.current) setState((current) => current.status === 'loading' ? { ...current, cancellationRequested: true } : current);
  }, []);

  const retryFailed = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    const retry = new Set([...context.connectorIds].filter((id) => {
      const status = statusesRef.current.get(id);
      return status === 'failed' || status === 'unresolved';
    }));
    await execute(context.environmentId, retry, true);
  }, [execute]);

  const reset = useCallback(() => {
    if (runRef.current) runRef.current.cancelled = true;
    counter.current += 1;
    runRef.current = null;
    contextRef.current = null;
    connectorsRef.current = new Map();
    statusesRef.current = new Map();
    if (mounted.current) setState(idleState);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (runRef.current) runRef.current.cancelled = true;
      counter.current += 1;
    };
  }, []);

  return { ...state, start, cancel, retryFailed, reset };
}
