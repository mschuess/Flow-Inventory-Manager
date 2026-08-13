import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../utils/errors';

export type ActiveConnectionStatus = 'loading' | 'connected' | 'disconnected' | 'error';

export interface ActiveConnectionState {
  connection: ToolBoxAPI.DataverseConnection | null;
  status: ActiveConnectionStatus;
  error: string | null;
  toolboxAvailable: boolean;
  refreshVersion: number;
  refresh: () => Promise<void>;
}

interface InternalConnectionState {
  connection: ToolBoxAPI.DataverseConnection | null;
  status: ActiveConnectionStatus;
  error: string | null;
  toolboxAvailable: boolean;
  refreshVersion: number;
}

const relevantConnectionEvents = new Set<ToolBoxAPI.ToolBoxEvent>([
  'connection:created',
  'connection:updated',
  'connection:deleted',
]);

function isToolboxApiAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.toolboxAPI !== 'undefined';
}

export function useActiveConnection(): ActiveConnectionState {
  const [state, setState] = useState<InternalConnectionState>({
    connection: null,
    status: 'loading',
    error: null,
    toolboxAvailable: isToolboxApiAvailable(),
    refreshVersion: 0,
  });
  const mountedRef = useRef(false);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback((): Promise<void> => {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const request = (async () => {
      const toolboxAvailable = isToolboxApiAvailable();

      if (mountedRef.current) {
        setState((current) => ({
          ...current,
          status: 'loading',
          error: null,
          toolboxAvailable,
        }));
      }

      if (!toolboxAvailable) {
        if (mountedRef.current) {
          setState((current) => ({
            connection: null,
            status: 'disconnected',
            error: null,
            toolboxAvailable: false,
            refreshVersion: current.refreshVersion + 1,
          }));
        }
        return;
      }

      try {
        const connection = await window.toolboxAPI.connections.getActiveConnection();
        if (!mountedRef.current) {
          return;
        }

        setState((current) => ({
          connection,
          status: connection ? 'connected' : 'disconnected',
          error: null,
          toolboxAvailable: true,
          refreshVersion: current.refreshVersion + 1,
        }));
      } catch (error: unknown) {
        if (!mountedRef.current) {
          return;
        }

        setState((current) => ({
          connection: null,
          status: 'error',
          error: getErrorMessage(error),
          toolboxAvailable: true,
          refreshVersion: current.refreshVersion + 1,
        }));
      }
    })();

    const wrappedRequest = request.finally(() => {
      if (inFlightRef.current === wrappedRequest) {
        inFlightRef.current = null;
      }
    });
    inFlightRef.current = wrappedRequest;
    return wrappedRequest;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();

    const toolboxApi = isToolboxApiAvailable() ? window.toolboxAPI : null;
    const handleToolboxEvent = (
      _event: unknown,
      payload: ToolBoxAPI.ToolBoxEventPayload,
    ): void => {
      if (relevantConnectionEvents.has(payload.event)) {
        void refresh();
      }
    };

    toolboxApi?.events.on(handleToolboxEvent);

    return () => {
      mountedRef.current = false;
      toolboxApi?.events.off(handleToolboxEvent);
    };
  }, [refresh]);

  return { ...state, refresh };
}
