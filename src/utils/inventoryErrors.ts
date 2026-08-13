import { getErrorMessage } from './errors';

export type InventoryErrorCode =
  | 'toolbox-api-unavailable'
  | 'power-platform-api-unavailable'
  | 'dataverse-api-unavailable'
  | 'dataverse-query-failed'
  | 'environment-list-failed'
  | 'environment-not-found'
  | 'environment-ambiguous'
  | 'flow-list-unauthorized'
  | 'flow-list-forbidden'
  | 'flow-list-not-found'
  | 'flow-list-failed'
  | 'response-invalid'
  | 'continuation-invalid'
  | 'continuation-loop'
  | 'page-limit-reached'
  | 'flow-action-not-supported'
  | 'flow-action-failed'
  | 'flow-action-response-invalid'
  | 'flow-action-continuation-invalid'
  | 'connectivity-api-unavailable'
  | 'connector-list-failed'
  | 'connector-list-unauthorized'
  | 'connector-list-forbidden'
  | 'connector-response-invalid'
  | 'connector-not-found'
  | 'connector-lookup-failed'
  | 'connector-continuation-invalid';

export class InventoryError extends Error {
  constructor(
    public readonly code: InventoryErrorCode,
    message: string,
    public readonly detail: string = message,
  ) {
    super(message);
    this.name = 'InventoryError';
  }
}

function readStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const value = error as Record<string, unknown>;
  const status = value.status ?? value.statusCode;
  return typeof status === 'number' ? status : null;
}

export function classifyFlowListError(error: unknown): InventoryError {
  const detail = getErrorMessage(error);
  const status = readStatus(error);
  const normalized = detail.toLowerCase();

  if (status === 401 || /\b401\b|unauthori[sz]ed/.test(normalized)) {
    return new InventoryError('flow-list-unauthorized', 'Cloud flow access was unauthorized.', detail);
  }
  if (status === 403 || /\b403\b|forbidden/.test(normalized)) {
    return new InventoryError('flow-list-forbidden', 'Cloud flow access was forbidden.', detail);
  }
  if (status === 404 || /\b404\b|not found/.test(normalized)) {
    return new InventoryError('flow-list-not-found', 'The cloud flow endpoint was not found.', detail);
  }
  return new InventoryError('flow-list-failed', 'The cloud flow request failed.', detail);
}

export function classifyFlowActionError(error: unknown): InventoryError {
  if (error instanceof InventoryError) return error;
  const detail = getErrorMessage(error);
  return new InventoryError('flow-action-failed', 'The Flow Actions request failed.', detail);
}

export function toInventoryError(error: unknown): InventoryError {
  return error instanceof InventoryError
    ? error
    : new InventoryError('flow-list-failed', 'The inventory request failed.', getErrorMessage(error));
}
