import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PowerPlatformClient } from '../api/powerPlatformClient';
import type { FlowInventoryItem } from '../models/flow';
import type { FlowDataProvider, FlowDataProviderKind } from '../providers/flowDataProvider';
import { resolveFlowDataProvider } from '../providers/providerSelection';
import type { ResolvedEnvironment } from '../services/environmentResolver';
import type { InventoryWarningSummary } from '../services/inventoryService';
import { toInventoryError, type InventoryErrorCode } from '../utils/inventoryErrors';

export type FlowInventoryStatus =
  | 'idle'
  | 'resolving'
  | 'loading'
  | 'success'
  | 'empty'
  | 'partial'
  | 'cancelled'
  | 'error';

export interface FlowInventoryProgress {
  pagesLoaded: number;
  receivedRecords: number;
  loadedFlows: number;
  skippedRecords: number;
  duplicateRecords: number;
  hasMore: boolean;
}

export interface FlowInventoryState {
  flows: FlowInventoryItem[];
  resolvedEnvironment: ResolvedEnvironment | null;
  status: FlowInventoryStatus;
  progress: FlowInventoryProgress;
  error: string | null;
  errorCode: InventoryErrorCode | null;
  warnings: string[];
  warningSummary: InventoryWarningSummary;
  cancellationRequested: boolean;
  generation: number;
  providerKind?: FlowDataProviderKind;
  refresh: () => Promise<void>;
  cancel: () => void;
}

interface InventoryRunController {
  runId: number;
  cancelled: boolean;
}

const emptyProgress: FlowInventoryProgress = {
  pagesLoaded: 0,
  receivedRecords: 0,
  loadedFlows: 0,
  skippedRecords: 0,
  duplicateRecords: 0,
  hasMore: false,
};

const emptyWarningSummary: InventoryWarningSummary = {
  missingId: 0,
  malformedRecord: 0,
  duplicateId: 0,
  invalidDate: 0,
  unknownStatus: 0,
};

const idleState = {
  flows: [],
  resolvedEnvironment: null,
  status: 'idle' as const,
  progress: emptyProgress,
  error: null,
  errorCode: null,
  warnings: [],
  warningSummary: emptyWarningSummary,
  cancellationRequested: false,
  generation: 0,
};

export function useFlowInventory(
  connection: ToolBoxAPI.DataverseConnection | null,
  connectionRevision: number,
  providerOverride?: FlowDataProvider | PowerPlatformClient,
): FlowInventoryState {
  const provider = useMemo(
    () => {
      void connectionRevision;
      return resolveFlowDataProvider(providerOverride, connection);
    },
    [connection, connectionRevision, providerOverride],
  );
  const [state, setState] = useState<Omit<FlowInventoryState, 'refresh' | 'cancel'>>(idleState);
  const mountedRef = useRef(false);
  const runCounterRef = useRef(0);
  const activeRunRef = useRef<InventoryRunController | null>(null);

  const isCurrent = useCallback((run: InventoryRunController): boolean =>
    mountedRef.current && activeRunRef.current?.runId === run.runId && !run.cancelled,
  []);

  const cancel = useCallback((): void => {
    const run = activeRunRef.current;
    if (!run || run.cancelled) return;
    run.cancelled = true;
    if (mountedRef.current) {
      setState((current) =>
        current.status === 'resolving' || current.status === 'loading'
          ? { ...current, cancellationRequested: true }
          : current,
      );
    }
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    if (activeRunRef.current) activeRunRef.current.cancelled = true;
    const run: InventoryRunController = { runId: ++runCounterRef.current, cancelled: false };
    activeRunRef.current = run;

    if (!connection) {
      if (mountedRef.current && activeRunRef.current?.runId === run.runId) setState(idleState);
      return;
    }

    if (mountedRef.current) setState({ ...idleState, status: 'resolving', generation: run.runId });

    try {
      const result = await provider.loadInventory(connection, {
        shouldContinue: () => isCurrent(run),
        onEnvironment: (environment) => {
          if (!isCurrent(run)) return;
          setState((current) => ({
            ...current,
            resolvedEnvironment: environment,
            status: 'loading',
          }));
        },
        onPage: (flows, progress) => {
          if (!isCurrent(run)) return;
          setState((current) => ({
            ...current,
            flows,
            status: 'loading',
            progress: {
              pagesLoaded: progress.pageNumber,
              receivedRecords: progress.totalReceivedRecords,
              loadedFlows: progress.totalLoadedFlows,
              skippedRecords: progress.totalSkippedRecords,
              duplicateRecords: progress.totalDuplicateRecords,
              hasMore: progress.continuationAvailable,
            },
            warnings: progress.warnings,
            warningSummary: progress.warningSummary,
          }));
        },
      });

      if (!mountedRef.current || activeRunRef.current?.runId !== run.runId) return;
      const status: FlowInventoryStatus = result.completion === 'cancelled'
        ? 'cancelled'
        : result.completion === 'partial'
          ? 'partial'
          : result.flows.length === 0
            ? 'empty'
            : 'success';
      setState({
        flows: result.flows,
        resolvedEnvironment: result.environment,
        status,
        progress: {
          pagesLoaded: result.pagesLoaded,
          receivedRecords: result.receivedRecords,
          loadedFlows: result.flows.length,
          skippedRecords: result.skippedRecords,
          duplicateRecords: result.duplicateRecords,
          hasMore: result.continuationAvailable,
        },
        error: result.error?.detail ?? null,
        errorCode: result.error?.code ?? null,
        warnings: result.warnings,
        warningSummary: result.warningSummary,
        cancellationRequested: false,
        generation: run.runId,
      });
    } catch (error: unknown) {
      if (!mountedRef.current || activeRunRef.current?.runId !== run.runId) return;
      if (run.cancelled) {
        setState((current) => ({ ...current, status: 'cancelled', cancellationRequested: false }));
        return;
      }
      const inventoryError = toInventoryError(error);
      setState((current) => ({
        ...idleState,
        resolvedEnvironment: current.resolvedEnvironment,
        status: 'error',
        error: inventoryError.detail,
        errorCode: inventoryError.code,
      }));
    }
  }, [connection, isCurrent, provider]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (activeRunRef.current) activeRunRef.current.cancelled = true;
      runCounterRef.current += 1;
    };
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      if (activeRunRef.current) activeRunRef.current.cancelled = true;
    };
  }, [connectionRevision, refresh]);

  return { ...state, providerKind: provider.kind, refresh, cancel };
}
