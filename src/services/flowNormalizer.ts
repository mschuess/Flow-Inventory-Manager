import type { FlowInventoryItem, FlowStatus } from '../models/flow';
import type { CloudFlowTransport } from '../models/powerPlatform';

export type FlowNormalizationResult =
  | { ok: true; flow: FlowInventoryItem; diagnostics: FlowRecordDiagnostic[] }
  | { ok: false; warning: string; reason: 'missing-id' | 'malformed-record' };

export type FlowRecordDiagnostic = 'invalid-date' | 'unknown-status';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function usableDate(value: unknown): string | undefined {
  const text = nonEmptyString(value);
  return text && !Number.isNaN(Date.parse(text)) ? text : undefined;
}

export function normalizeFlowStatus(value: unknown): FlowStatus {
  if (typeof value !== 'string') return 'Unknown';
  switch (value.trim().toLowerCase()) {
    case 'started':
    case 'running':
    case 'enabled':
      return 'Started';
    case 'stopped':
    case 'disabled':
    case 'off':
      return 'Stopped';
    case 'suspended':
      return 'Suspended';
    default:
      return 'Unknown';
  }
}

export function normalizeCloudFlow(
  input: unknown,
  environmentId: string,
): FlowNormalizationResult {
  if (!isRecord(input)) {
    return { ok: false, warning: 'A cloud flow record was not an object.', reason: 'malformed-record' };
  }

  const transport: CloudFlowTransport = input;
  const workflowId = nonEmptyString(transport.workflowId);
  const resourceId = nonEmptyString(transport.resourceId);
  const id =
    nonEmptyString(transport.id) ??
    nonEmptyString(transport.flowId) ??
    resourceId ??
    workflowId;
  if (!id) {
    return { ok: false, warning: 'A cloud flow record did not contain a usable identifier.', reason: 'missing-id' };
  }

  const name = nonEmptyString(transport.displayName) ?? nonEmptyString(transport.name) ?? id;
  const statusValue = transport.state ?? transport.status;
  const status = normalizeFlowStatus(statusValue);
  const createdTime = usableDate(transport.createdOn) ?? usableDate(transport.createdTime);
  const modifiedTime = usableDate(transport.modifiedOn) ?? usableDate(transport.modifiedTime);
  const suppliedCreatedDate = nonEmptyString(transport.createdOn) ?? nonEmptyString(transport.createdTime);
  const suppliedModifiedDate = nonEmptyString(transport.modifiedOn) ?? nonEmptyString(transport.modifiedTime);
  const diagnostics: FlowRecordDiagnostic[] = [];
  if ((suppliedCreatedDate && !createdTime) || (suppliedModifiedDate && !modifiedTime)) {
    diagnostics.push('invalid-date');
  }
  if (status === 'Unknown') diagnostics.push('unknown-status');

  return {
    ok: true,
    flow: {
      id,
      workflowId,
      resourceId,
      name,
      environmentId,
      status,
      createdTime,
      modifiedTime,
      connectors: [],
      analysisStatus: 'pending',
      analysisWarnings: [],
    },
    diagnostics,
  };
}
