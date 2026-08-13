import type { ConnectorMetadataState } from '../hooks/useConnectorMetadata';

export default function MetadataProgress({ metadata }: { metadata: ConnectorMetadataState }) {
  if (metadata.status === 'idle') return null;
  const retryable = metadata.progress.unresolvedConnectors + metadata.progress.failedConnectors;
  return <section className="analysis-progress" aria-labelledby="metadata-progress-heading">
    <div role="status" aria-live="polite" aria-atomic="true"><strong id="metadata-progress-heading">{
      metadata.status === 'loading' ? 'Resolving connector metadata' : metadata.status === 'error' ? 'Connector metadata unavailable'
        : metadata.status === 'partial' ? 'Some connector details could not be resolved' : metadata.status === 'cancelled' ? 'Connector metadata cancelled' : 'Connector metadata complete'
    }</strong><span>Completed: {metadata.progress.completedConnectors} of {metadata.progress.totalConnectors}</span></div>
    <dl><div><dt>Active</dt><dd>{metadata.progress.activeRequests}</dd></div><div><dt>Resolved</dt><dd>{metadata.progress.resolvedConnectors}</dd></div>
      <div><dt>Unresolved</dt><dd>{metadata.progress.unresolvedConnectors}</dd></div><div><dt>Failed</dt><dd>{metadata.progress.failedConnectors}</dd></div></dl>
    {metadata.error ? <p>Flow and action information is still available, but connector classification could not be loaded.</p> : null}
    {metadata.warnings.length ? <ul>{metadata.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
    <div className="analysis-controls">{metadata.status === 'loading' ? <button type="button" onClick={metadata.cancel} disabled={metadata.cancellationRequested}>{metadata.cancellationRequested ? 'Cancelling…' : 'Cancel metadata'}</button> : null}
      {retryable && metadata.status !== 'loading' ? <button type="button" onClick={() => void metadata.retryFailed()}>Retry metadata</button> : null}</div>
  </section>;
}
