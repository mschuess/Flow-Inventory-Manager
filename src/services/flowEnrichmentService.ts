import type { PowerPlatformClient } from '../api/powerPlatformClient';
import type { FlowAnalysisProgress, FlowAnalysisResult } from '../models/analysis';
import type { FlowInventoryItem } from '../models/flow';
import { InventoryError } from '../utils/inventoryErrors';
import { analyzeFlow } from './flowAnalyzer';

export const DEFAULT_ANALYSIS_CONCURRENCY = 5;

export interface FlowEnrichmentOptions {
  concurrency?: number;
  shouldContinue: () => boolean;
  onFlowStart?: (flow: FlowInventoryItem) => void;
  onResult?: (result: FlowAnalysisResult) => void;
  onProgress?: (progress: FlowAnalysisProgress) => void;
}

export interface FlowEnrichmentResult {
  results: ReadonlyMap<string, FlowAnalysisResult>;
  progress: FlowAnalysisProgress;
}

function initialProgress(totalFlows: number): FlowAnalysisProgress {
  return {
    totalFlows, queuedFlows: totalFlows, activeFlows: 0, completedFlows: 0,
    successfulFlows: 0, partialFlows: 0, failedFlows: 0, unsupportedFlows: 0, cancelled: false,
  };
}

export async function enrichFlows(
  flows: FlowInventoryItem[],
  environmentId: string,
  client: PowerPlatformClient,
  options: FlowEnrichmentOptions,
): Promise<FlowEnrichmentResult> {
  const concurrency = Math.max(1, Math.min(Math.floor(options.concurrency ?? DEFAULT_ANALYSIS_CONCURRENCY), DEFAULT_ANALYSIS_CONCURRENCY));
  const results = new Map<string, FlowAnalysisResult>();
  const progress = initialProgress(flows.length);
  let nextIndex = 0;
  let fatalError: InventoryError | null = null;
  const emitProgress = () => options.onProgress?.({ ...progress });
  emitProgress();

  const worker = async (): Promise<void> => {
    while (options.shouldContinue() && !fatalError) {
      const index = nextIndex;
      if (index >= flows.length) return;
      nextIndex += 1;
      const flow = flows[index];
      progress.queuedFlows = flows.length - nextIndex;
      progress.activeFlows += 1;
      options.onFlowStart?.(flow);
      emitProgress();

      const analysis = await analyzeFlow(flow, environmentId, client, {
        shouldContinue: () => options.shouldContinue() && !fatalError,
      });
      progress.activeFlows -= 1;
      if (!options.shouldContinue()) return;
      if (analysis.error?.code === 'power-platform-api-unavailable') {
        fatalError = analysis.error;
        return;
      }

      results.set(flow.id, analysis);
      progress.completedFlows += 1;
      if (analysis.status === 'complete') progress.successfulFlows += 1;
      else if (analysis.status === 'partial') progress.partialFlows += 1;
      else if (analysis.status === 'failed') progress.failedFlows += 1;
      else progress.unsupportedFlows += 1;
      options.onResult?.(analysis);
      emitProgress();
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, flows.length) }, () => worker());
  await Promise.all(workers);
  if (fatalError) throw fatalError;
  progress.cancelled = !options.shouldContinue();
  progress.activeFlows = 0;
  emitProgress();
  return { results, progress: { ...progress } };
}
