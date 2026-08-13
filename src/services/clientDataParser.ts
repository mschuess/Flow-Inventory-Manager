import type { ConnectorReference, FlowAction, FlowTrigger } from '../models/flow';
import { formatConnectorDisplayName, normalizeConnectorIdentity } from './connectorNormalizer';

export interface ClientDataParseResult {
  status: 'complete' | 'partial';
  trigger?: FlowTrigger;
  actions: FlowAction[];
  connectors: ConnectorReference[];
  connectionReferences: string[];
  actionCount: number;
  triggerCount: number;
  skippedActionRecords: number;
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function makeEmpty(warning?: string): ClientDataParseResult {
  return {
    status: warning ? 'partial' : 'complete', actions: [], connectors: [], connectionReferences: [],
    actionCount: 0, triggerCount: 0, skippedActionRecords: warning ? 1 : 0,
    warnings: warning ? [warning] : [],
  };
}

function parseRoot(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function connectorFromReference(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const api = isRecord(value.api) ? value.api : undefined;
  return normalizeConnectorIdentity(string(api?.name) ?? string(api?.id) ?? string(value.apiId)) ?? undefined;
}

function actionConnector(
  definition: Record<string, unknown>,
  references: Record<string, unknown>,
): { connectorId?: string; connectionReference?: string; operationId?: string } {
  const inputs = isRecord(definition.inputs) ? definition.inputs : undefined;
  const host = isRecord(inputs?.host) ? inputs.host : undefined;
  const connectionReference = string(host?.connectionName)
    ?? string(host?.connectionReferenceName)
    ?? string(definition.connectionReferenceName);
  const referencedConnector = connectionReference
    ? connectorFromReference(references[connectionReference])
    : undefined;
  const connectorId = normalizeConnectorIdentity(
    string(host?.apiId) ?? referencedConnector ?? connectionReference,
  ) ?? undefined;
  return {
    connectorId,
    connectionReference,
    operationId: string(host?.operationId) ?? string(definition.operationId),
  };
}

function toFlowAction(
  name: string,
  definition: Record<string, unknown>,
  isTrigger: boolean,
  references: Record<string, unknown>,
): FlowAction {
  const identity = actionConnector(definition, references);
  const type = string(definition.type);
  const kind = string(definition.kind);
  return {
    name,
    displayName: name.replace(/_/g, ' '),
    connectorId: identity.connectorId,
    connectorName: identity.connectorId,
    connectorDisplayName: identity.connectorId ? formatConnectorDisplayName(identity.connectorId) : undefined,
    connectionReference: identity.connectionReference,
    operationId: identity.operationId,
    operationKind: kind,
    operationType: type,
    type: type ?? kind,
    isTrigger,
  };
}

function nestedActionMaps(definition: Record<string, unknown>): unknown[] {
  const maps: unknown[] = [definition.actions];
  const otherwise = isRecord(definition.else) ? definition.else : undefined;
  const fallback = isRecord(definition.default) ? definition.default : undefined;
  maps.push(otherwise?.actions, fallback?.actions);
  for (const collection of [definition.cases, definition.branches]) {
    if (!isRecord(collection)) continue;
    for (const branch of Object.values(collection)) {
      if (isRecord(branch)) maps.push(branch.actions);
    }
  }
  return maps;
}

export function parseClientData(value: unknown): ClientDataParseResult {
  const root = parseRoot(value);
  if (!root) return makeEmpty('The flow clientdata definition was missing or malformed.');
  const properties = isRecord(root.properties) ? root.properties : root;
  const definition = isRecord(properties.definition) ? properties.definition : undefined;
  if (!definition) return makeEmpty('The flow clientdata did not contain a usable definition.');
  const references = isRecord(properties.connectionReferences) ? properties.connectionReferences : {};
  const connectionReferences = Object.keys(references).filter((key) => key.trim()).sort();
  const actions: FlowAction[] = [];
  const triggerActions: FlowAction[] = [];
  const warnings: string[] = [];
  let skippedActionRecords = 0;

  const triggers = definition.triggers;
  if (triggers !== undefined && !isRecord(triggers)) {
    skippedActionRecords += 1;
    warnings.push('The flow trigger collection was malformed.');
  } else if (isRecord(triggers)) {
    for (const [name, triggerDefinition] of Object.entries(triggers)) {
      if (!isRecord(triggerDefinition)) {
        skippedActionRecords += 1;
        warnings.push(`Trigger ${name} was malformed and was skipped.`);
        continue;
      }
      triggerActions.push(toFlowAction(name, triggerDefinition, true, references));
    }
  }

  const visitActions = (valueToVisit: unknown): void => {
    if (valueToVisit === undefined) return;
    if (!isRecord(valueToVisit)) {
      skippedActionRecords += 1;
      warnings.push('A nested action collection was malformed and was skipped.');
      return;
    }
    for (const [name, actionDefinition] of Object.entries(valueToVisit)) {
      if (!isRecord(actionDefinition)) {
        skippedActionRecords += 1;
        warnings.push(`Action ${name} was malformed and was skipped.`);
        continue;
      }
      actions.push(toFlowAction(name, actionDefinition, false, references));
      for (const nested of nestedActionMaps(actionDefinition)) visitActions(nested);
    }
  };
  visitActions(definition.actions);

  const connectorMap = new Map<string, ConnectorReference>();
  for (const action of [...triggerActions, ...actions]) {
    if (!action.connectorId) continue;
    const connector = connectorMap.get(action.connectorId) ?? {
      connectorId: action.connectorId,
      connectorName: action.connectorName,
      displayName: action.connectorDisplayName,
      connectionReference: action.connectionReference,
      actionCount: 0,
      triggerCount: 0,
      metadataStatus: 'unresolved' as const,
    };
    if (action.isTrigger) connector.triggerCount += 1;
    else connector.actionCount += 1;
    connectorMap.set(action.connectorId, connector);
  }

  if (triggerActions.length > 1) warnings.push('Multiple triggers were found; the first trigger is displayed.');
  const firstTrigger = triggerActions[0];
  const trigger = firstTrigger ? {
    name: firstTrigger.name,
    displayName: firstTrigger.displayName,
    type: firstTrigger.type,
    connectorId: firstTrigger.connectorId,
    connectorName: firstTrigger.connectorName,
    connectorDisplayName: firstTrigger.connectorDisplayName,
    connectionReference: firstTrigger.connectionReference,
    operationId: firstTrigger.operationId,
    operationKind: firstTrigger.operationKind,
    operationType: firstTrigger.operationType,
  } : undefined;

  return {
    status: skippedActionRecords > 0 ? 'partial' : 'complete',
    trigger,
    actions,
    connectors: [...connectorMap.values()].sort((a, b) => a.connectorId.localeCompare(b.connectorId)),
    connectionReferences,
    actionCount: actions.length,
    triggerCount: triggerActions.length,
    skippedActionRecords,
    warnings: warnings.slice(0, 50),
  };
}
