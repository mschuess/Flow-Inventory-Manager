import AppHeader from './components/AppHeader';
import ConnectionState from './components/ConnectionState';
import InventoryPanel from './components/InventoryPanel';
import StatusCard from './components/StatusCard';
import { useActiveConnection } from './hooks/useActiveConnection';
import { useFlowInventory } from './hooks/useFlowInventory';
import { useFlowAnalysis } from './hooks/useFlowAnalysis';
import { useConnectorMetadata } from './hooks/useConnectorMetadata';
import { getConnectionDisplayName } from './utils/connection';
import { aggregateConnectorUsage } from './services/connectorUsage';

export default function App() {
  const { connection, status, error, toolboxAvailable, refreshVersion, refresh } = useActiveConnection();
  const connected = status === 'connected' && connection !== null;
  const inventory = useFlowInventory(connected ? connection : null, refreshVersion);
  const compatibilityMode = inventory.providerKind === 'dataverse-workflow';
  const analysis = useFlowAnalysis();
  const metadata = useConnectorMetadata();
  const analysisStart = analysis.start;
  const analysisReset = analysis.reset;
  useEffect(() => {
    const environmentId = inventory.resolvedEnvironment?.id;
    if (compatibilityMode) {
      analysisReset();
    } else if ((inventory.status === 'success' || inventory.status === 'empty') && environmentId) {
      void analysisStart(inventory.flows, environmentId);
    } else if (inventory.status === 'idle' || inventory.status === 'resolving' || inventory.status === 'error') {
      analysisReset();
    }
  }, [analysisReset, analysisStart, compatibilityMode, inventory.flows, inventory.generation, inventory.status, inventory.resolvedEnvironment?.id]);

  const metadataStart = metadata.start;
  const metadataReset = metadata.reset;
  const metadataRunKey = useRef('');
  useEffect(() => {
    const environmentId = inventory.resolvedEnvironment?.id;
    if (compatibilityMode) {
      metadataRunKey.current = '';
      metadataReset();
    } else if ((analysis.status === 'complete' || analysis.status === 'partial') && environmentId) {
      const connectorIds = new Set<string>();
      for (const result of analysis.results.values()) for (const connector of result.connectors) connectorIds.add(connector.connectorId);
      const key = `${environmentId}:${inventory.generation}:${analysis.progress.completedFlows}:${connectorIds.size}`;
      if (metadataRunKey.current !== key) {
        metadataRunKey.current = key;
        void metadataStart(environmentId, connectorIds);
      }
    } else if (analysis.status === 'idle' || analysis.status === 'analyzing' || analysis.status === 'error') {
      metadataRunKey.current = '';
      metadataReset();
    }
  }, [analysis.progress.completedFlows, analysis.results, analysis.status, compatibilityMode, inventory.generation, inventory.resolvedEnvironment?.id, metadataReset, metadataStart]);

  const displayedFlows = useMemo(() => inventory.flows.map((flow) => {
    const result = analysis.results.get(flow.id);
    const analyzing = analysis.activeFlowIds.has(flow.id);
    if (!result && !analyzing) return flow;
    const connectors = (result?.connectors ?? flow.connectors).map((connector) => {
      const authoritative = metadata.connectors.get(connector.connectorId);
      const metadataStatus = metadata.statuses.get(connector.connectorId) ?? (metadata.status === 'idle' ? 'pending' : 'unresolved');
      return authoritative ? {
        ...connector, displayName: authoritative.displayName, description: authoritative.description,
        publisher: authoritative.publisher, tier: authoritative.tier, isCustom: authoritative.isCustom,
        iconUri: authoritative.iconUri, metadataStatus,
      } : { ...connector, metadataStatus };
    });
    const triggerMetadata = result?.trigger?.connectorId ? metadata.connectors.get(result.trigger.connectorId) : undefined;
    return {
      ...flow,
      trigger: result?.trigger ? { ...result.trigger, connectorDisplayName: triggerMetadata?.displayName } : undefined,
      connectors,
      analysisStatus: analyzing ? 'analyzing' as const : result?.status ?? flow.analysisStatus,
      analysisWarnings: result?.warnings ?? flow.analysisWarnings,
      actionCount: result?.actionCount,
      triggerCount: result?.triggerCount,
      skippedActionRecords: result?.skippedActionRecords,
      analysisError: result?.error?.detail,
    };
  }), [analysis.activeFlowIds, analysis.results, inventory.flows, metadata.connectors, metadata.status, metadata.statuses]);
  const displayedInventory = { ...inventory, flows: displayedFlows };
  const inventoryHasCounts = ['loading', 'success', 'empty', 'partial', 'cancelled'].includes(inventory.status);
  const warningCount = Object.values(inventory.warningSummary).reduce((total, value) => total + value, 0);
  const handleRefresh = async (): Promise<void> => {
    metadata.cancel();
    analysis.cancel();
    inventory.cancel();
    await refresh();
  };
  const connectorUsage = useMemo(() => aggregateConnectorUsage(displayedFlows), [displayedFlows]);
  const summaryCards = [
    { label: 'Loaded flows', value: inventoryHasCounts ? String(inventory.flows.length) : '—', tone: 'neutral' },
    { label: 'Started', value: inventoryHasCounts ? String(inventory.flows.filter((flow) => flow.status === 'Started').length) : '—', tone: 'success' },
    { label: 'Stopped', value: inventoryHasCounts ? String(inventory.flows.filter((flow) => flow.status === 'Stopped').length) : '—', tone: 'muted' },
    { label: 'Suspended', value: inventoryHasCounts ? String(inventory.flows.filter((flow) => flow.status === 'Suspended').length) : '—', tone: 'danger' },
    { label: 'Distinct connectors', value: inventoryHasCounts ? String(connectorUsage.length) : '—', tone: 'neutral' },
    ...(compatibilityMode ? [] : [
      { label: 'Premium connectors', value: inventoryHasCounts ? String(connectorUsage.filter((connector) => connector.tier === 'premium').length) : '—', tone: 'neutral' },
      { label: 'Custom connectors', value: inventoryHasCounts ? String(connectorUsage.filter((connector) => connector.isCustom === true).length) : '—', tone: 'neutral' },
      { label: 'Flows with unresolved metadata', value: inventoryHasCounts ? String(displayedFlows.filter((flow) => flow.connectors.some((connector) => connector.metadataStatus !== 'resolved')).length) : '—', tone: 'danger' },
    ] as const),
    { label: 'Analysis failures', value: inventoryHasCounts ? String(displayedFlows.filter((flow) => flow.analysisStatus === 'failed' || flow.analysisStatus === 'partial').length) : '—', tone: 'danger' },
    { label: 'Inventory warnings', value: inventoryHasCounts ? String(warningCount) : '—', tone: 'danger' },
  ] as const;

  return (
    <div className="app-shell">
      <AppHeader
        connection={connection}
        status={status}
        toolboxAvailable={toolboxAvailable}
        inventoryActive={inventory.status === 'resolving' || inventory.status === 'loading'}
        inventoryCancelling={inventory.cancellationRequested}
        onRefresh={handleRefresh}
      />
      <main className="main-content">
        <section aria-labelledby="summary-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Environment overview</p>
              <h2 id="summary-heading">Flow summary</h2>
            </div>
            <div className="section-heading__actions">
              <span className={`environment-status${connected ? ' environment-status--connected' : ''}`}>
                <span className="environment-status__dot" aria-hidden="true" />
                {connected ? getConnectionDisplayName(connection) : 'No active environment'}
              </span>
            </div>
          </div>
          <div className={`status-grid${connected ? '' : ' status-grid--inactive'}`}>
            {summaryCards.map((card) => (
              <StatusCard key={card.label} label={card.label} value={card.value} tone={card.tone} />
            ))}
          </div>
        </section>
        {connected ? (
          <InventoryPanel inventory={displayedInventory} analysis={analysis} metadata={metadata} compatibilityMode={compatibilityMode} />
        ) : (
          <ConnectionState
            status={status}
            error={error}
            toolboxAvailable={toolboxAvailable}
            onRetry={refresh}
          />
        )}
      </main>
      <footer className="app-footer">
        <span>Flow Inventory</span>
        <span aria-label={`Application version ${__APP_VERSION__}`}>Version {__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
import { useEffect, useMemo, useRef } from 'react';
