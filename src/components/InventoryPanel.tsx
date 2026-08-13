import type { FlowInventoryState } from '../hooks/useFlowInventory';
import type { FlowAnalysisState } from '../hooks/useFlowAnalysis';
import type { ConnectorMetadataState } from '../hooks/useConnectorMetadata';
import AnalysisProgress from './AnalysisProgress';
import FlowExplorer from './FlowExplorer';
import ProgressIndicator from './ProgressIndicator';
import MetadataProgress from './MetadataProgress';

interface InventoryPanelProps {
  inventory: FlowInventoryState;
  analysis: FlowAnalysisState;
  metadata?: ConnectorMetadataState;
  compatibilityMode?: boolean;
}

function CancelButton({ inventory }: { inventory: FlowInventoryState }) {
  return (
    <button
      className="cancel-button"
      type="button"
      disabled={inventory.cancellationRequested}
      onClick={inventory.cancel}
    >
      {inventory.cancellationRequested ? 'Cancelling…' : 'Cancel scan'}
    </button>
  );
}

function ErrorState({ inventory }: { inventory: FlowInventoryState }) {
  const accessDenied = inventory.errorCode === 'flow-list-unauthorized' || inventory.errorCode === 'flow-list-forbidden';
  const environmentError = inventory.errorCode === 'environment-not-found' || inventory.errorCode === 'environment-ambiguous';
  const bridgeUnavailable = inventory.errorCode === 'power-platform-api-unavailable';
  const heading = bridgeUnavailable
    ? 'Power Platform API unavailable'
    : environmentError
      ? 'Unable to resolve the Power Platform environment'
      : accessDenied
        ? 'Cloud flow access denied'
        : 'Unable to load cloud flows';
  const description = bridgeUnavailable
    ? 'This version of Power Platform ToolBox does not expose the required Power Platform API bridge.'
    : environmentError
      ? 'The active ToolBox connection could not be matched to a unique Power Platform environment.'
      : accessDenied
        ? 'The active identity does not have permission to retrieve cloud flows from this environment.'
        : 'No usable cloud-flow page could be loaded.';

  return (
    <section className="connection-state connection-state--danger" aria-live="polite">
      <p className="eyebrow">Inventory unavailable</p>
      <h2>{heading}</h2>
      <p>{description}</p>
      {inventory.error ? <p className="technical-detail">{inventory.error}</p> : null}
      <button className="retry-button" type="button" onClick={() => void inventory.refresh()}>Retry</button>
    </section>
  );
}

function ResultNotice({ inventory }: { inventory: FlowInventoryState }) {
  if (inventory.status === 'partial') {
    return (
      <div className="result-notice result-notice--danger" role="status">
        <strong>Inventory partially loaded</strong>
        <span>Some cloud flows were loaded, but a later page could not be retrieved.</span>
        {inventory.error ? <span className="technical-detail">{inventory.error}</span> : null}
        <button className="retry-button" type="button" onClick={() => void inventory.refresh()}>Restart inventory</button>
      </div>
    );
  }
  if (inventory.status === 'cancelled') {
    return (
      <div className="result-notice" role="status">
        <strong>Inventory cancelled</strong>
        <span>Loaded results were preserved. No additional pages will be requested.</span>
        <button className="retry-button" type="button" onClick={() => void inventory.refresh()}>Start new scan</button>
      </div>
    );
  }
  if (inventory.status === 'success' || inventory.status === 'empty') {
    return (
      <div className="result-notice result-notice--success" role="status">
        <strong>Inventory complete</strong>
        <span>All pages returned to the active identity were loaded.</span>
      </div>
    );
  }
  return null;
}

export default function InventoryPanel({ inventory, analysis, metadata, compatibilityMode = false }: InventoryPanelProps) {
  if (inventory.status === 'idle' || inventory.status === 'resolving') {
    return (
      <section className="connection-state" aria-busy="true">
        <p className="eyebrow">Inventory scan</p>
        <h2>{compatibilityMode ? 'Preparing Dataverse compatibility mode' : 'Resolving Power Platform environment'}</h2>
        <p>{compatibilityMode
          ? 'Using the active ToolBox connection to retrieve modern flow workflow records.'
          : 'Matching the active ToolBox connection before retrieving cloud flows.'}</p>
        <ProgressIndicator progress={inventory.progress} resolving showDuplicateRecords={!compatibilityMode} />
        {inventory.status === 'resolving' ? <CancelButton inventory={inventory} /> : null}
      </section>
    );
  }
  if (inventory.status === 'error') return <ErrorState inventory={inventory} />;

  const environment = inventory.resolvedEnvironment;
  const resolvedMetadata = metadata ?? {
    status: 'idle' as const,
    progress: { totalConnectors: 0, completedConnectors: 0, resolvedConnectors: 0, unresolvedConnectors: 0, failedConnectors: 0, activeRequests: 0 },
    connectors: new Map(), statuses: new Map(), warnings: [], error: null, cancellationRequested: false,
    start: async () => undefined, cancel: () => undefined, retryFailed: async () => undefined, reset: () => undefined,
  };
  const isLoading = inventory.status === 'loading';
  return (
    <section className="inventory-results" aria-labelledby="inventory-heading" aria-busy={isLoading}>
      <div className="inventory-results__header">
        <div>
          <p className="eyebrow">{isLoading ? 'Progressive inventory' : 'Cloud-flow inventory'}</p>
          <h2 id="inventory-heading">{environment?.displayName ?? 'Resolved Power Platform environment'}</h2>
          <p className="environment-id">Environment ID: <span>{environment?.id}</span></p>
        </div>
        <div className="response-count"><strong>{inventory.progress.loadedFlows}</strong><span>accessible flows loaded</span></div>
      </div>

      {isLoading ? (
        <div className="inventory-progress-row">
          <ProgressIndicator progress={inventory.progress} showDuplicateRecords={!compatibilityMode} />
          <CancelButton inventory={inventory} />
        </div>
      ) : <ResultNotice inventory={inventory} />}

      {inventory.warnings.length ? (
        <div className="warning-banner" role="status">
          <strong>Inventory warnings</strong>
          <ul>{inventory.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </div>
      ) : null}

      {!compatibilityMode && !isLoading && (inventory.status === 'success' || inventory.status === 'empty') ? <AnalysisProgress analysis={analysis} /> : null}
      {!compatibilityMode && !isLoading ? <MetadataProgress metadata={resolvedMetadata} /> : null}

      {inventory.flows.length ? <FlowExplorer flows={inventory.flows} compatibilityMode={compatibilityMode} onRetryAnalysis={compatibilityMode ? undefined : () => void analysis.retryFailed()} onRetryMetadata={compatibilityMode ? undefined : () => void resolvedMetadata.retryFailed()} /> : (
        <div className="empty-inventory">
          <strong>{inventory.status === 'empty' ? 'No accessible cloud flows found' : 'No usable cloud flows loaded'}</strong>
          <span>{inventory.status === 'empty'
            ? 'The API returned no cloud-flow records for this identity.'
            : 'The scan has not produced a usable flow record.'}</span>
        </div>
      )}
    </section>
  );
}
