import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPowerPlatformClient, type PowerPlatformClient } from '../api/powerPlatformClient';
import type { FlowAnalysisProgress, FlowAnalysisResult } from '../models/analysis';
import type { FlowInventoryItem } from '../models/flow';
import { enrichFlows } from '../services/flowEnrichmentService';
import { toInventoryError } from '../utils/inventoryErrors';

export type FlowAnalysisStatus = 'idle' | 'analyzing' | 'complete' | 'partial' | 'cancelled' | 'error';

export interface FlowAnalysisState {
  status: FlowAnalysisStatus;
  progress: FlowAnalysisProgress;
  results: ReadonlyMap<string, FlowAnalysisResult>;
  activeFlowIds: ReadonlySet<string>;
  error: string | null;
  cancellationRequested: boolean;
  start: (flows: FlowInventoryItem[], environmentId: string) => Promise<void>;
  cancel: () => void;
  retryFailed: () => Promise<void>;
  reanalyze: () => Promise<void>;
  reset: () => void;
}

interface AnalysisRun { runId: number; cancelled: boolean }
interface AnalysisContext { flows: FlowInventoryItem[]; environmentId: string }

const emptyProgress: FlowAnalysisProgress = {
  totalFlows: 0, queuedFlows: 0, activeFlows: 0, completedFlows: 0,
  successfulFlows: 0, partialFlows: 0, failedFlows: 0, unsupportedFlows: 0, cancelled: false,
};

const idleState = {
  status: 'idle' as const,
  progress: emptyProgress,
  results: new Map<string, FlowAnalysisResult>(),
  activeFlowIds: new Set<string>(),
  error: null,
  cancellationRequested: false,
};

export function useFlowAnalysis(clientOverride?: PowerPlatformClient): FlowAnalysisState {
  const defaultClient = useMemo(() => createPowerPlatformClient(), []);
  const client = clientOverride ?? defaultClient;
  const [state, setState] = useState<Omit<FlowAnalysisState, 'start' | 'cancel' | 'retryFailed' | 'reanalyze' | 'reset'>>(idleState);
  const mountedRef = useRef(false);
  const runCounterRef = useRef(0);
  const activeRunRef = useRef<AnalysisRun | null>(null);
  const contextRef = useRef<AnalysisContext | null>(null);
  const resultsRef = useRef<ReadonlyMap<string, FlowAnalysisResult>>(new Map());

  const isCurrent = useCallback((run: AnalysisRun) =>
    mountedRef.current && activeRunRef.current?.runId === run.runId && !run.cancelled,
  []);

  const execute = useCallback(async (
    flows: FlowInventoryItem[],
    environmentId: string,
    preserveResults: boolean,
  ): Promise<void> => {
    if (activeRunRef.current) activeRunRef.current.cancelled = true;
    const run = { runId: ++runCounterRef.current, cancelled: false };
    activeRunRef.current = run;
    const baseResults = preserveResults ? new Map(resultsRef.current) : new Map<string, FlowAnalysisResult>();
    resultsRef.current = baseResults;
    if (mountedRef.current) {
      setState({
        status: 'analyzing',
        progress: { ...emptyProgress, totalFlows: flows.length, queuedFlows: flows.length },
        results: baseResults,
        activeFlowIds: new Set(),
        error: null,
        cancellationRequested: false,
      });
    }

    try {
      const completed = await enrichFlows(flows, environmentId, client, {
        shouldContinue: () => isCurrent(run),
        onFlowStart: (flow) => {
          if (!isCurrent(run)) return;
          setState((current) => {
            const activeFlowIds = new Set(current.activeFlowIds);
            activeFlowIds.add(flow.id);
            return { ...current, activeFlowIds };
          });
        },
        onResult: (result) => {
          if (!isCurrent(run)) return;
          const results = new Map(resultsRef.current);
          results.set(result.flowId, result);
          resultsRef.current = results;
          setState((current) => {
            const activeFlowIds = new Set(current.activeFlowIds);
            activeFlowIds.delete(result.flowId);
            return { ...current, results, activeFlowIds };
          });
        },
        onProgress: (progress) => {
          if (!isCurrent(run)) return;
          setState((current) => ({ ...current, progress }));
        },
      });
      if (!mountedRef.current || activeRunRef.current?.runId !== run.runId) return;
      if (run.cancelled || completed.progress.cancelled) {
        setState((current) => ({ ...current, status: 'cancelled', progress: completed.progress, activeFlowIds: new Set(), cancellationRequested: false }));
        return;
      }
      const combined = resultsRef.current;
      const partial = [...combined.values()].some((result) => result.status === 'partial' || result.status === 'failed');
      setState((current) => ({
        ...current,
        status: partial ? 'partial' : 'complete',
        progress: completed.progress,
        activeFlowIds: new Set(),
        cancellationRequested: false,
      }));
    } catch (error: unknown) {
      if (!mountedRef.current || activeRunRef.current?.runId !== run.runId) return;
      if (run.cancelled) {
        setState((current) => ({ ...current, status: 'cancelled', activeFlowIds: new Set(), cancellationRequested: false }));
        return;
      }
      const inventoryError = toInventoryError(error);
      setState((current) => ({ ...current, status: 'error', error: inventoryError.detail, activeFlowIds: new Set(), cancellationRequested: false }));
    }
  }, [client, isCurrent]);

  const start = useCallback(async (flows: FlowInventoryItem[], environmentId: string) => {
    contextRef.current = { flows, environmentId };
    await execute(flows, environmentId, false);
  }, [execute]);

  const cancel = useCallback(() => {
    if (!activeRunRef.current || activeRunRef.current.cancelled) return;
    activeRunRef.current.cancelled = true;
    if (mountedRef.current) setState((current) => current.status === 'analyzing' ? { ...current, cancellationRequested: true } : current);
  }, []);

  const retryFailed = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return;
    const retry = context.flows.filter((flow) => {
      const result = resultsRef.current.get(flow.id);
      return result?.status === 'failed' || result?.status === 'partial';
    });
    await execute(retry, context.environmentId, true);
  }, [execute]);

  const reanalyze = useCallback(async () => {
    const context = contextRef.current;
    if (context) await start(context.flows, context.environmentId);
  }, [start]);

  const reset = useCallback(() => {
    if (activeRunRef.current) activeRunRef.current.cancelled = true;
    runCounterRef.current += 1;
    activeRunRef.current = null;
    contextRef.current = null;
    resultsRef.current = new Map();
    if (mountedRef.current) setState(idleState);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (activeRunRef.current) activeRunRef.current.cancelled = true;
      runCounterRef.current += 1;
    };
  }, []);

  return { ...state, start, cancel, retryFailed, reanalyze, reset };
}
