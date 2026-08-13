import type { FlowAnalysisState } from '../hooks/useFlowAnalysis';

interface AnalysisProgressProps { analysis: FlowAnalysisState }

export default function AnalysisProgress({ analysis }: AnalysisProgressProps) {
  if (analysis.status === 'idle') return null;
  const retryable = analysis.progress.failedFlows + analysis.progress.partialFlows;
  return (
    <section className="analysis-progress" aria-labelledby="analysis-progress-heading">
      <div role="status" aria-live="polite" aria-atomic="true">
        <strong id="analysis-progress-heading">
          {analysis.status === 'analyzing' ? 'Analyzing flow actions' :
            analysis.status === 'cancelled' ? 'Flow analysis cancelled' :
              analysis.status === 'partial' ? 'Flow analysis partially complete' :
                analysis.status === 'error' ? 'Flow analysis unavailable' : 'Flow analysis complete'}
        </strong>
        <span>Completed: {analysis.progress.completedFlows} of {analysis.progress.totalFlows}</span>
      </div>
      <dl>
        <div><dt>Active</dt><dd>{analysis.progress.activeFlows}</dd></div>
        <div><dt>Queued</dt><dd>{analysis.progress.queuedFlows}</dd></div>
        <div><dt>Complete</dt><dd>{analysis.progress.successfulFlows}</dd></div>
        <div><dt>Partial</dt><dd>{analysis.progress.partialFlows}</dd></div>
        <div><dt>Failed</dt><dd>{analysis.progress.failedFlows}</dd></div>
        <div><dt>Unsupported</dt><dd>{analysis.progress.unsupportedFlows}</dd></div>
      </dl>
      {analysis.error ? <span className="technical-detail">{analysis.error}</span> : null}
      <div className="analysis-controls">
        {analysis.status === 'analyzing' ? (
          <button className="cancel-button" type="button" disabled={analysis.cancellationRequested} onClick={analysis.cancel}>
            {analysis.cancellationRequested ? 'Cancelling…' : 'Cancel analysis'}
          </button>
        ) : (
          <button className="retry-button" type="button" onClick={() => void analysis.reanalyze()}>Reanalyze</button>
        )}
        {analysis.status !== 'analyzing' && retryable > 0 ? (
          <button className="secondary-button" type="button" onClick={() => void analysis.retryFailed()}>Retry failed</button>
        ) : null}
      </div>
    </section>
  );
}
