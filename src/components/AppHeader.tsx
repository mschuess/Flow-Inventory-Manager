import type { ActiveConnectionStatus } from '../hooks/useActiveConnection';
import {
  getConnectionDisplayName,
  getConnectionEnvironmentLabel,
} from '../utils/connection';

interface AppHeaderProps {
  connection: ToolBoxAPI.DataverseConnection | null;
  status: ActiveConnectionStatus;
  toolboxAvailable: boolean;
  inventoryActive: boolean;
  inventoryCancelling: boolean;
  onRefresh: () => Promise<void>;
}

function getEnvironmentStatusText(
  status: ActiveConnectionStatus,
  toolboxAvailable: boolean,
): string {
  if (!toolboxAvailable) return 'ToolBox API unavailable';
  if (status === 'loading') return 'Detecting environment…';
  if (status === 'error') return 'Connection unavailable';
  return 'No active environment';
}

export default function AppHeader({
  connection,
  status,
  toolboxAvailable,
  inventoryActive,
  inventoryCancelling,
  onRefresh,
}: AppHeaderProps) {
  const connected = status === 'connected' && connection !== null;
  const refreshingConnection = status === 'loading';
  const refreshLabel = inventoryActive ? 'Restart scan' : 'Refresh';

  return (
    <header className="app-header">
      <div className="brand-lockup">
        <div className="brand-icon" aria-hidden="true">
          <img src="./icon.svg" alt="" />
        </div>
        <div>
          <h1>Flow Inventory</h1>
          <p>Inventory and analyze Power Automate cloud flows</p>
        </div>
      </div>
      <div className="header-actions">
        <div className="header-environment" aria-live="polite">
          {connected ? (
            <>
              <strong>{getConnectionDisplayName(connection)}</strong>
              <span>
                {getConnectionEnvironmentLabel(connection)}
                {connection.category ? ` · ${connection.category}` : ''}
              </span>
              <span
                className="header-environment__url"
                title={connection.url}
                tabIndex={0}
                aria-label={`Environment URL: ${connection.url}`}
              >
                {connection.url}
              </span>
            </>
          ) : (
            <span>{getEnvironmentStatusText(status, toolboxAvailable)}</span>
          )}
        </div>
        <button
          className="refresh-button"
          type="button"
          disabled={refreshingConnection || inventoryCancelling}
          onClick={() => void onRefresh()}
          aria-label={inventoryCancelling
            ? 'Inventory cancellation in progress'
            : refreshingConnection
              ? 'Refreshing connection and flow inventory'
              : inventoryActive
                ? 'Restart connection and flow inventory scan'
                : 'Refresh connection and flow inventory'}
        >
          <span aria-hidden="true">↻</span>
          {inventoryCancelling ? 'Cancelling…' : refreshingConnection ? 'Refreshing…' : refreshLabel}
        </button>
      </div>
    </header>
  );
}
