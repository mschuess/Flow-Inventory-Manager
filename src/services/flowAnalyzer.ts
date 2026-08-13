import { parseFlowActionCollectionPage } from '../api/flowActionCollectionParser';
import { validateFlowActionContinuation, type FlowActionContinuation } from '../api/continuation';
import type { PowerPlatformClient } from '../api/powerPlatformClient';
import type { FlowAnalysisResult, FlowAnalysisWarningSummary } from '../models/analysis';
import type { ConnectorReference, FlowAction, FlowInventoryItem, FlowTrigger } from '../models/flow';
import { classifyFlowActionError, InventoryError } from '../utils/inventoryErrors';
import { normalizeFlowAction } from './flowActionNormalizer';

export const MAX_FLOW_ANALYSIS_WARNINGS = 50;
export const MAX_FLOW_ACTION_PAGES = 10_000;

export interface FlowAnalysisOptions {
  shouldContinue: () => boolean;
}

function emptySummary(): FlowAnalysisWarningSummary {
  return {
    missingWorkflowId: 0, noActionsReturned: 0, malformedActionRecord: 0,
    missingConnectorIdentity: 0, unknownTriggerIndicator: 0, multipleTriggers: 0, pagingFailure: 0,
  };
}

function warningStrings(summary: FlowAnalysisWarningSummary, cancelled = false): string[] {
  const warnings: string[] = [];
  if (summary.missingWorkflowId) warnings.push('No workflow ID was available for Flow Actions analysis.');
  if (summary.noActionsReturned) warnings.push('No accessible action records were returned.');
  if (summary.malformedActionRecord) warnings.push(`${summary.malformedActionRecord} malformed action record(s) were skipped.`);
  if (summary.missingConnectorIdentity) warnings.push(`${summary.missingConnectorIdentity} action record(s) had no reliable connector identity.`);
  if (summary.unknownTriggerIndicator) warnings.push(`${summary.unknownTriggerIndicator} action record(s) had no valid boolean isTrigger value.`);
  if (summary.multipleTriggers) warnings.push('Multiple trigger records were returned; the first valid trigger is displayed.');
  if (summary.pagingFailure) warnings.push('Flow Actions paging did not complete.');
  if (cancelled) warnings.push('Flow Actions analysis was cancelled.');
  return warnings.slice(0, MAX_FLOW_ANALYSIS_WARNINGS);
}

function makeTrigger(action: FlowAction): FlowTrigger {
  return {
    name: action.name,
    displayName: action.displayName,
    type: action.type,
    connectorId: action.connectorId,
    connectorName: action.connectorName,
    connectorDisplayName: action.connectorDisplayName,
    operationId: action.operationId,
    operationKind: action.operationKind,
    operationType: action.operationType,
  };
}

export async function analyzeFlow(
  flow: FlowInventoryItem,
  environmentId: string,
  client: PowerPlatformClient,
  options: FlowAnalysisOptions,
): Promise<FlowAnalysisResult> {
  const summary = emptySummary();
  if (!flow.workflowId || !client.listFlowActions) {
    summary.missingWorkflowId = flow.workflowId ? 0 : 1;
    return {
      flowId: flow.id, workflowId: flow.workflowId, status: 'not-supported', connectors: [],
      actionCount: 0, triggerCount: 0, skippedActionRecords: 0,
      warnings: warningStrings(summary), warningSummary: summary, actions: [],
    };
  }

  const actions: FlowAction[] = [];
  const connectors = new Map<string, ConnectorReference>();
  const seenContinuations = new Set<string>();
  let continuation: FlowActionContinuation | undefined;
  let pagesLoaded = 0;
  let skippedActionRecords = 0;
  let trigger: FlowTrigger | undefined;
  let triggerCount = 0;
  let actionCount = 0;

  const result = (
    status: FlowAnalysisResult['status'],
    error?: InventoryError,
    cancelled = false,
  ): FlowAnalysisResult => ({
    flowId: flow.id,
    workflowId: flow.workflowId,
    status,
    trigger,
    connectors: [...connectors.values()].sort((a, b) =>
      (a.displayName ?? a.connectorName ?? a.connectorId).localeCompare(
        b.displayName ?? b.connectorName ?? b.connectorId, undefined, { sensitivity: 'base' },
      )),
    actionCount,
    triggerCount,
    skippedActionRecords,
    warnings: warningStrings(summary, cancelled),
    warningSummary: { ...summary },
    actions,
    error,
  });

  while (options.shouldContinue()) {
    let response: unknown;
    try {
      response = await client.listFlowActions(environmentId, flow.workflowId, continuation);
    } catch (error: unknown) {
      const classified = classifyFlowActionError(error);
      if (pagesLoaded > 0 && actions.length > 0) {
        summary.pagingFailure += 1;
        return result('partial', classified);
      }
      return result('failed', classified);
    }
    if (!options.shouldContinue()) return result(actions.length ? 'partial' : 'failed', undefined, true);

    const parsed = parseFlowActionCollectionPage(response, environmentId, flow.workflowId);
    if (!parsed.ok) {
      const error = new InventoryError('flow-action-response-invalid', 'The Flow Actions response was malformed.', parsed.error);
      if (pagesLoaded > 0 && actions.length > 0) {
        summary.pagingFailure += 1;
        return result('partial', error);
      }
      return result('failed', error);
    }
    pagesLoaded += 1;
    if (parsed.page.noContent || (parsed.page.items.length === 0 && pagesLoaded === 1 && !parsed.page.continuation)) {
      summary.noActionsReturned += 1;
    }

    for (const record of parsed.page.items) {
      const normalized = normalizeFlowAction(record);
      if (!normalized.ok) {
        skippedActionRecords += 1;
        summary.malformedActionRecord += 1;
        continue;
      }
      actions.push(normalized.action);
      for (const diagnostic of normalized.diagnostics) {
        summary[diagnostic === 'missing-connector' ? 'missingConnectorIdentity' : 'unknownTriggerIndicator'] += 1;
      }
      if (normalized.action.isTrigger) {
        triggerCount += 1;
        if (!trigger) trigger = makeTrigger(normalized.action);
      } else {
        actionCount += 1;
      }
      if (normalized.action.connectorId) {
        const current = connectors.get(normalized.action.connectorId) ?? {
          connectorId: normalized.action.connectorId,
          connectorName: normalized.action.connectorName,
          displayName: normalized.action.connectorDisplayName,
          actionCount: 0,
          triggerCount: 0,
          metadataStatus: 'pending',
        };
        if (normalized.action.isTrigger) current.triggerCount += 1;
        else current.actionCount += 1;
        connectors.set(current.connectorId, current);
      }
    }
    if (triggerCount > 1) summary.multipleTriggers = 1;
    if (!parsed.page.continuation) return result('complete');
    if (!options.shouldContinue()) return result(actions.length ? 'partial' : 'failed', undefined, true);
    if (pagesLoaded >= MAX_FLOW_ACTION_PAGES) {
      summary.pagingFailure += 1;
      return result('partial', new InventoryError('page-limit-reached', 'The Flow Actions page safety limit was reached.'));
    }
    const validated = validateFlowActionContinuation(parsed.page.continuation.value, environmentId, flow.workflowId);
    if (!validated.ok || seenContinuations.has(validated.ok ? validated.identity : '')) {
      summary.pagingFailure += 1;
      return result('partial', new InventoryError('flow-action-continuation-invalid', 'Flow Actions returned an invalid or repeated continuation.'));
    }
    seenContinuations.add(validated.identity);
    continuation = parsed.page.continuation;
  }
  return result(actions.length ? 'partial' : 'failed', undefined, true);
}
