import type { ConnectorUsage } from '../services/connectorUsage';

export default function ConnectorUsageTable({ usage, onSelect }: { usage: ConnectorUsage[]; onSelect: (id: string) => void }) {
  if (!usage.length) return <section className="explorer-section connector-usage-section"><div className="explorer-section__header"><h3>Connector usage</h3></div><p>No connectors identified</p></section>;
  return <section className="explorer-section connector-usage-section" aria-labelledby="connector-usage-heading"><div className="explorer-section__header"><h3 id="connector-usage-heading">Connector usage</h3></div><div className="table-scroll" tabIndex={0}><table className="usage-table"><thead><tr><th scope="col">Connector</th><th scope="col">ID</th><th scope="col">Flows</th><th scope="col">Actions</th><th scope="col">Triggers</th></tr></thead>
    <tbody>{usage.map((connector) => <tr key={connector.connectorId}><th scope="row"><button type="button" onClick={() => onSelect(connector.connectorId)}>{connector.displayName}</button></th><td className="flow-id">{connector.connectorId}</td><td>{connector.flowCount}</td><td>{connector.actionCount}</td><td>{connector.triggerCount}</td></tr>)}</tbody></table></div></section>;
}
