import type { FlowInventoryItem } from '../models/flow';

interface FlowDetailsProps {
  flow: FlowInventoryItem;
  compatibilityMode?: boolean;
  onRetryAnalysis?: () => void;
  onRetryMetadata?: () => void;
}

function date(value?: string) { return value ? new Date(value).toLocaleString() : '—'; }
function custom(value: boolean | null | undefined) { return value === true ? 'Yes' : value === false ? 'No (not marked custom)' : 'Unknown'; }

export default function FlowDetails({ flow, compatibilityMode = false, onRetryAnalysis, onRetryMetadata }: FlowDetailsProps) {
  const resolved = flow.connectors.filter((connector) => connector.metadataStatus === 'resolved').length;
  const failed = flow.connectors.filter((connector) => connector.metadataStatus === 'failed').length;
  const unresolved = flow.connectors.length - resolved - failed;
  return (
    <div className="flow-details">
      <section><h3>Overview</h3><dl>
        <div><dt>Flow name</dt><dd>{flow.name}</dd></div><div><dt>Flow ID</dt><dd className="flow-id">{flow.id}</dd></div>
        <div><dt>Workflow ID</dt><dd className="flow-id">{flow.workflowId ?? '—'}</dd></div>{!compatibilityMode ? <div><dt>Resource ID</dt><dd className="flow-id">{flow.resourceId ?? '—'}</dd></div> : null}
        <div><dt>Environment ID</dt><dd className="flow-id">{flow.environmentId}</dd></div><div><dt>Status</dt><dd>{flow.status}</dd></div>
        <div><dt>Created</dt><dd>{date(flow.createdTime)}</dd></div><div><dt>Modified</dt><dd>{date(flow.modifiedTime)}</dd></div>
        <div><dt>Owner</dt><dd>{flow.owner?.name ?? flow.owner?.id ?? '—'}</dd></div><div><dt>Managed</dt><dd>{flow.isManaged === undefined ? '—' : flow.isManaged ? 'Yes' : 'No'}</dd></div>
        <div><dt>State code</dt><dd>{flow.stateCode ?? '—'}</dd></div><div><dt>Status code</dt><dd>{flow.statusCode ?? '—'}</dd></div>
        <div><dt>Analysis status</dt><dd>{flow.analysisStatus === 'not-supported' ? 'unsupported' : flow.analysisStatus}</dd></div>
      </dl>{flow.description ? <p>{flow.description}</p> : null}</section>
      <section><h3>Trigger</h3>{flow.trigger ? <dl>
        <div><dt>Name</dt><dd>{flow.trigger.name}</dd></div><div><dt>Display name</dt><dd>{flow.trigger.displayName ?? '—'}</dd></div>
        <div><dt>Connector</dt><dd>{flow.trigger.connectorDisplayName ?? flow.trigger.connectorName ?? flow.trigger.connectorId ?? '—'}</dd></div><div><dt>Operation ID</dt><dd>{flow.trigger.operationId ?? '—'}</dd></div>
        <div><dt>Operation kind</dt><dd>{flow.trigger.operationKind ?? '—'}</dd></div><div><dt>Operation type</dt><dd>{flow.trigger.operationType ?? '—'}</dd></div>
        <div><dt>Trigger count</dt><dd>{flow.triggerCount ?? 0}</dd></div>
      </dl> : <p>No trigger returned</p>}</section>
      <section><h3>Connectors</h3>{flow.connectors.length ? <ul className="connector-detail-list">{flow.connectors.map((connector) => <li key={connector.connectorId}>
        <span className="generic-connector-icon" aria-hidden="true">◈</span><div><strong>{connector.displayName ?? connector.connectorName ?? connector.connectorId}</strong>
          <dl><div><dt>Logical ID</dt><dd>{connector.connectorId}</dd></div>
            {!compatibilityMode ? <><div><dt>Description</dt><dd>{connector.description ?? '—'}</dd></div><div><dt>Publisher</dt><dd>{connector.publisher ?? '—'}</dd></div>
              <div><dt>Tier</dt><dd>{connector.tier === 'premium' ? 'Premium' : connector.tier === 'standard' ? 'Standard' : 'Unknown'}</dd></div>
              <div><dt>Custom</dt><dd>{custom(connector.isCustom)}</dd></div><div><dt>Metadata</dt><dd>{connector.metadataStatus ?? 'unresolved'}</dd></div></> : null}
            <div><dt>Actions</dt><dd>{connector.actionCount}</dd></div><div><dt>Triggers</dt><dd>{connector.triggerCount}</dd></div></dl>
        </div></li>)}</ul> : <p>No connectors identified</p>}</section>
      <section><h3>Analysis</h3><dl><div><dt>Actions</dt><dd>{flow.actionCount ?? 0}</dd></div><div><dt>Triggers</dt><dd>{flow.triggerCount ?? 0}</dd></div><div><dt>Skipped records</dt><dd>{flow.skippedActionRecords ?? 0}</dd></div></dl>
        {flow.analysisWarnings.length ? <><strong>Warnings</strong><ul>{flow.analysisWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></> : null}
        {flow.analysisError ? <p className="technical-detail">{flow.analysisError}</p> : null}
        {(flow.analysisStatus === 'failed' || flow.analysisStatus === 'partial') && onRetryAnalysis ? <button type="button" onClick={onRetryAnalysis}>Retry analysis</button> : null}
      </section>
      {!compatibilityMode ? <section><h3>Metadata</h3><p>{resolved} resolved, {unresolved} unresolved, {failed} failed.</p>
        {(unresolved || failed) && onRetryMetadata ? <button type="button" onClick={onRetryMetadata}>Retry metadata</button> : null}
      </section> : null}
    </div>
  );
}
