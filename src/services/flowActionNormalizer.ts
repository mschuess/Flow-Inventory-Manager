import type { FlowAction } from '../models/flow';
import type { FlowActionTransport } from '../models/powerPlatform';
import { formatConnectorDisplayName, normalizeConnectorIdentity } from './connectorNormalizer';

export type FlowActionDiagnostic = 'missing-connector' | 'unknown-trigger-indicator';

export type FlowActionNormalizationResult =
  | { ok: true; action: FlowAction; diagnostics: FlowActionDiagnostic[] }
  | { ok: false; warning: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function normalizeFlowAction(input: unknown): FlowActionNormalizationResult {
  if (!isRecord(input)) return { ok: false, warning: 'A Flow Actions record was not an object.' };
  const transport: FlowActionTransport = input;
  const id = nonEmptyString(transport.processStageId) ?? nonEmptyString(transport.id) ?? nonEmptyString(transport.actionId);
  const displayName = nonEmptyString(transport.stageName) ?? nonEmptyString(transport.displayName);
  const name = displayName ?? nonEmptyString(transport.name) ?? id;
  if (!name) return { ok: false, warning: 'A Flow Actions record had no usable stage name or identifier.' };

  const diagnostics: FlowActionDiagnostic[] = [];
  const connectorId = normalizeConnectorIdentity(transport.connector);
  if (!connectorId) diagnostics.push('missing-connector');
  let isTrigger = false;
  if (typeof transport.isTrigger === 'boolean') {
    isTrigger = transport.isTrigger;
  } else {
    diagnostics.push('unknown-trigger-indicator');
  }

  return {
    ok: true,
    action: {
      id,
      name,
      displayName,
      workflowId: nonEmptyString(transport.workflowId),
      connectorId: connectorId ?? undefined,
      connectorName: connectorId ?? undefined,
      connectorDisplayName: connectorId ? formatConnectorDisplayName(connectorId) : undefined,
      operationId: nonEmptyString(transport.operationId),
      operationKind: nonEmptyString(transport.operationKind),
      operationType: nonEmptyString(transport.operationType),
      type: nonEmptyString(transport.operationType) ?? nonEmptyString(transport.operationKind),
      isTrigger,
    },
    diagnostics,
  };
}
