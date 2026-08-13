import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { FlowInventoryItem } from '../models/flow';
import type { FlowSort, FlowSortColumn } from '../models/filters';
import FlowDetailsPanel from './FlowDetailsPanel';

interface FlowTableProps {
  flows: FlowInventoryItem[];
  sort?: FlowSort;
  selectedFlowId?: string | null;
  onSort?: (column: FlowSortColumn) => void;
  onOpen?: (flow: FlowInventoryItem, origin: HTMLElement) => void;
}

const sortable: Array<{ column: FlowSortColumn; label: string }> = [
  { column: 'name', label: 'Name' }, { column: 'status', label: 'Status' },
  { column: 'created', label: 'Created' }, { column: 'modified', label: 'Modified' },
];

function dateCell(value?: string) {
  return value ? <time dateTime={value} title={value}>{new Date(value).toLocaleString()}</time> : '—';
}

function connectorLabel(flow: FlowInventoryItem) {
  const visible = flow.connectors.slice(0, 3);
  if (!visible.length) return 'No connectors identified';
  return <div className="connector-chips">{visible.map((connector) => (
    <span className="connector-chip" key={connector.connectorId}>
      {connector.displayName ?? connector.connectorName ?? connector.connectorId}
      {connector.tier === 'premium' ? <small>Premium</small> : connector.tier === 'standard' ? <small>Standard</small> : null}
      {connector.isCustom === true ? <small>Custom</small> : null}
    </span>
  ))}{flow.connectors.length > visible.length ? <span>+{flow.connectors.length - visible.length} more</span> : null}</div>;
}

function analysisLabel(status: FlowInventoryItem['analysisStatus']) {
  return status === 'not-supported' ? 'unsupported' : status;
}

export default function FlowTable({ flows, sort, selectedFlowId, onSort, onOpen }: FlowTableProps) {
  const [localSelection, setLocalSelection] = useState<FlowInventoryItem | null>(null);
  const localOrigin = useRef<HTMLElement | null>(null);
  const activate = (flow: FlowInventoryItem, origin: HTMLElement) => {
    if (onOpen) onOpen(flow, origin);
    else { localOrigin.current = origin; setLocalSelection(flow); }
  };
  const rowKey = (event: KeyboardEvent<HTMLTableRowElement>, flow: FlowInventoryItem) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(flow, event.currentTarget); }
  };
  const rowClick = (event: MouseEvent<HTMLTableRowElement>, flow: FlowInventoryItem) => {
    if ((event.target as HTMLElement).closest('button')) return;
    activate(flow, event.currentTarget);
  };
  const sortHeader = ({ column, label }: typeof sortable[number]) => (
    <th key={column} scope="col" aria-sort={sort?.column === column ? sort.direction : 'none'}>
      {onSort ? <button className="sort-button" type="button" onClick={() => onSort(column)}>{label}</button> : label}
    </th>
  );
  return (
    <><div className="table-scroll" tabIndex={0} aria-label="Cloud flow inventory table">
      <table className="flow-table">
        <thead><tr>
          {sortable.slice(0, 2).map(sortHeader)}<th scope="col">Flow ID</th>
          {sortable.slice(2).map(sortHeader)}<th scope="col">Trigger</th><th scope="col">Connectors</th>
          <th scope="col" aria-sort={sort?.column === 'connectorCount' ? sort.direction : 'none'}>{onSort ? <button className="sort-button" type="button" onClick={() => onSort('connectorCount')}>Connector count</button> : 'Connector count'}</th>
          <th scope="col" aria-sort={sort?.column === 'analysisStatus' ? sort.direction : 'none'}>{onSort ? <button className="sort-button" type="button" onClick={() => onSort('analysisStatus')}>Analysis</button> : 'Analysis'}</th>
          <th scope="col">Details</th>
        </tr></thead>
        <tbody>{flows.map((flow) => (
          <tr key={flow.id} tabIndex={0} aria-selected={(selectedFlowId ?? localSelection?.id) === flow.id} onKeyDown={(event) => rowKey(event, flow)} onClick={(event) => rowClick(event, flow)}>
            <th scope="row">{flow.name}</th>
            <td><span className={`status-badge status-badge--${flow.status.toLowerCase()}`}>{flow.status}</span></td>
            <td className="flow-id" title={flow.id}>{flow.id}</td>
            <td>{dateCell(flow.createdTime)}</td><td>{dateCell(flow.modifiedTime)}</td>
            <td>{flow.trigger?.displayName ?? flow.trigger?.name ?? flow.trigger?.connectorName ?? '—'}</td>
            <td className="connector-list">{connectorLabel(flow)}</td>
            <td>{flow.connectors.length}</td>
            <td><span className={`analysis-badge analysis-badge--${flow.analysisStatus}`}>{analysisLabel(flow.analysisStatus)}</span></td>
            <td><button className="details-button" type="button" onClick={(event) => activate(flow, event.currentTarget)}>View details</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>{localSelection ? <FlowDetailsPanel flow={localSelection} origin={localOrigin.current} onClose={() => setLocalSelection(null)} onRetryAnalysis={() => undefined} onRetryMetadata={() => undefined} /> : null}</>
  );
}
