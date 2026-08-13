import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FlowInventoryItem } from '../models/flow';
import type { FlowSortColumn } from '../models/filters';
import { DEFAULT_FLOW_SORT, EMPTY_FLOW_FILTERS } from '../models/filters';
import { aggregateConnectorUsage } from '../services/connectorUsage';
import { buildFlowIndex, buildFlowSearchText, queryFlows } from '../services/flowQuery';
import FlowDetailsPanel from './FlowDetailsPanel';
import FlowFilters from './FlowFilters';
import FlowTable from './FlowTable';
import ConnectorUsageTable from './ConnectorUsageTable';

interface Props { flows: FlowInventoryItem[]; compatibilityMode?: boolean; onRetryAnalysis?: () => void; onRetryMetadata?: () => void }

export default function FlowExplorer({ flows, compatibilityMode = false, onRetryAnalysis, onRetryMetadata }: Props) {
  const [filters, setFilters] = useState({ ...EMPTY_FLOW_FILTERS });
  const [sort, setSort] = useState(DEFAULT_FLOW_SORT);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const usage = useMemo(() => aggregateConnectorUsage(flows), [flows]);
  const solutions = useMemo(
    () => [...new Set(flows.flatMap((flow) => flow.solutions ?? []))]
      .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' })),
    [flows],
  );
  const searchIndex = useMemo(() => new Map(flows.map((flow) => [flow.id, buildFlowSearchText(flow)])), [flows]);
  const visible = useMemo(() => queryFlows(flows, filters, sort, undefined, searchIndex), [filters, flows, searchIndex, sort]);
  const index = useMemo(() => buildFlowIndex(flows), [flows]);
  const selectedFlow = selectedId ? index.get(selectedId) : undefined;
  useEffect(() => { if (selectedId && !visible.some((flow) => flow.id === selectedId)) setSelectedId(null); }, [selectedId, visible]);
  useEffect(() => {
    const settings = typeof window !== 'undefined' ? window.toolboxAPI?.settings : undefined;
    void settings?.get('flowInventorySort').then((value: unknown) => {
      if (typeof value !== 'object' || value === null) return;
      const record = value as Record<string, unknown>;
      const columns: FlowSortColumn[] = ['name', 'status', 'created', 'modified', 'connectorCount', 'analysisStatus'];
      if (columns.includes(record.column as FlowSortColumn) && (record.direction === 'ascending' || record.direction === 'descending')) {
        setSort({ column: record.column as FlowSortColumn, direction: record.direction });
      }
    }).catch(() => undefined);
  }, []);
  const changeSort = useCallback((column: FlowSortColumn) => {
    setSort((current) => {
      const next = { column, direction: current.column === column && current.direction === 'ascending' ? 'descending' as const : 'ascending' as const };
      void window.toolboxAPI?.settings?.set('flowInventorySort', next).catch(() => undefined);
      return next;
    });
  }, []);
  const open = (flow: FlowInventoryItem, element: HTMLElement) => { origin.current = element; setSelectedId(flow.id); };
  return <>
    <FlowFilters filters={filters} connectors={usage} solutions={solutions} shown={visible.length} total={flows.length} metadataAvailable={!compatibilityMode} onChange={setFilters} />
    <section className="explorer-section flow-results-section" aria-labelledby="flow-results-heading">
      <div className="explorer-section__header"><h3 id="flow-results-heading">Flow results</h3></div>
      {visible.length ? <FlowTable flows={visible} sort={sort} selectedFlowId={selectedId} onSort={changeSort} onOpen={open} /> : <div className="empty-inventory"><strong>No flows match the active filters</strong><span>Clear or adjust filters to show loaded flows.</span></div>}
    </section>
    <ConnectorUsageTable usage={usage} onSelect={(connectorId) => setFilters((current) => ({ ...current, connectorIds: [connectorId] }))} />
    {selectedFlow ? <FlowDetailsPanel flow={selectedFlow} origin={origin.current} onClose={() => setSelectedId(null)} compatibilityMode={compatibilityMode} onRetryAnalysis={onRetryAnalysis} onRetryMetadata={onRetryMetadata} /> : null}
  </>;
}
