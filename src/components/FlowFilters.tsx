import type { ChangeEvent } from 'react';
import type { ConnectorUsage } from '../services/connectorUsage';
import type { FlowStatus } from '../models/flow';
import type { ConnectorTier } from '../models/connector';
import type { ConnectorCustomType, FlowFilters as FilterModel } from '../models/filters';
import { EMPTY_FLOW_FILTERS, UNRESOLVED_CONNECTOR_FILTER } from '../models/filters';

interface Props { filters: FilterModel; connectors: ConnectorUsage[]; solutions: string[]; shown: number; total: number; metadataAvailable?: boolean; onChange: (filters: FilterModel) => void }
const selected = (event: ChangeEvent<HTMLSelectElement>) => {
  const values = [...event.target.selectedOptions].map((option) => option.value);
  return values.includes('') ? [] : values;
};

export default function FlowFilters({ filters, connectors, solutions, shown, total, metadataAvailable = true, onChange }: Props) {
  const update = <K extends keyof FilterModel>(key: K, value: FilterModel[K]) => onChange({ ...filters, [key]: value });
  return <section className="explorer-section flow-filter-panel" aria-labelledby="filter-heading"><div className="filter-heading"><div><h3 id="filter-heading">Search and filters</h3><p>Categories combine with AND; selections within a category use OR.</p></div><button type="button" onClick={() => onChange({ ...EMPTY_FLOW_FILTERS })}>Clear filters</button></div>
    <div className="filter-grid"><label className="search-field">Search flows and connectors<input type="search" value={filters.query} onChange={(event) => update('query', event.target.value)} /></label>
      <label>Flow status<select multiple value={filters.statuses} onChange={(event) => update('statuses', selected(event) as FlowStatus[])}><option value="">All statuses</option><option value="Started">Started</option><option value="Stopped">Stopped</option><option value="Suspended">Suspended</option><option value="Unknown">Unknown</option></select></label>
      <label>Connector<select multiple value={filters.connectorIds} onChange={(event) => update('connectorIds', selected(event))}><option value="">All connectors</option>{metadataAvailable ? <option value={UNRESOLVED_CONNECTOR_FILTER}>Unresolved metadata</option> : null}{connectors.map((connector) => <option key={connector.connectorId} value={connector.connectorId}>{connector.displayName}</option>)}</select></label>
      {solutions.length ? <label>Solution<select multiple value={filters.solutions} onChange={(event) => update('solutions', selected(event))}><option value="">All solutions</option>{solutions.map((solution) => <option key={solution} value={solution}>{solution}</option>)}</select></label> : null}
      {metadataAvailable ? <label>Connector tier<select multiple value={filters.tiers} onChange={(event) => update('tiers', selected(event) as ConnectorTier[])}><option value="">All tiers</option><option value="standard">Standard</option><option value="premium">Premium</option><option value="unknown">Unknown</option></select></label> : null}
      {metadataAvailable ? <label>Connector type<select multiple value={filters.customTypes} onChange={(event) => update('customTypes', selected(event) as ConnectorCustomType[])}><option value="">All types</option><option value="built-in">Not marked custom</option><option value="custom">Custom</option><option value="unknown">Unknown</option></select></label> : null}
      {metadataAvailable ? <label>Metadata status<select value={filters.metadataState} onChange={(event) => update('metadataState', event.target.value as FilterModel['metadataState'])}><option value="all">All</option><option value="resolved">Fully resolved</option><option value="partial">Partially resolved</option><option value="unresolved">Unresolved</option><option value="failed">Failed</option></select></label> : null}
      <label>Modified<select value={filters.modifiedWithinDays ?? ''} onChange={(event) => update('modifiedWithinDays', event.target.value ? Number(event.target.value) : null)}><option value="">Any time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option></select></label>
    </div><p className="filtered-count" role="status">Showing {shown} of {total} loaded flows</p>
  </section>;
}
