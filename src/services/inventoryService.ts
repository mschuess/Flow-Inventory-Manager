import type { PageContinuation } from '../api/continuation';
import { continuationIdentity } from '../api/continuation';
import { parseCloudFlowCollectionPage } from '../api/collectionParser';
import type { PowerPlatformClient } from '../api/powerPlatformClient';
import type { FlowInventoryItem } from '../models/flow';
import { classifyFlowListError, InventoryError } from '../utils/inventoryErrors';
import { resolveEnvironment, type ResolvedEnvironment } from './environmentResolver';
import { normalizeCloudFlow } from './flowNormalizer';

export const MAX_INVENTORY_PAGES = 10_000;
export const MAX_DETAILED_WARNINGS = 100;

export interface InventoryWarningSummary {
  missingId: number;
  malformedRecord: number;
  duplicateId: number;
  invalidDate: number;
  unknownStatus: number;
}

export interface InventoryPageProgress {
  pageNumber: number;
  receivedRecords: number;
  acceptedRecords: number;
  skippedRecords: number;
  duplicateRecords: number;
  totalLoadedFlows: number;
  totalReceivedRecords: number;
  totalSkippedRecords: number;
  totalDuplicateRecords: number;
  warnings: string[];
  warningSummary: InventoryWarningSummary;
  continuationAvailable: boolean;
}

export interface CompleteInventoryResult {
  environment: ResolvedEnvironment;
  flows: FlowInventoryItem[];
  pagesLoaded: number;
  receivedRecords: number;
  skippedRecords: number;
  duplicateRecords: number;
  warnings: string[];
  detailedWarnings: string[];
  warningSummary: InventoryWarningSummary;
  continuationAvailable: boolean;
  completion: 'complete' | 'cancelled' | 'partial';
  error: InventoryError | null;
}

export interface LoadInventoryOptions {
  shouldContinue: () => boolean;
  onEnvironment?: (environment: ResolvedEnvironment) => void;
  onPage?: (flows: FlowInventoryItem[], progress: InventoryPageProgress) => void;
}

function emptyWarningSummary(): InventoryWarningSummary {
  return { missingId: 0, malformedRecord: 0, duplicateId: 0, invalidDate: 0, unknownStatus: 0 };
}

function warningStrings(summary: InventoryWarningSummary): string[] {
  const warnings: string[] = [];
  const skipped = summary.missingId + summary.malformedRecord;
  if (skipped) warnings.push(`${skipped} malformed cloud flow record(s) were skipped.`);
  if (summary.missingId) warnings.push(`${summary.missingId} record(s) had no usable flow ID.`);
  if (summary.malformedRecord) warnings.push(`${summary.malformedRecord} record(s) were not objects.`);
  if (summary.duplicateId) warnings.push(`${summary.duplicateId} duplicate flow record(s) were ignored.`);
  if (summary.invalidDate) warnings.push(`${summary.invalidDate} flow record(s) contained an invalid date.`);
  if (summary.unknownStatus) warnings.push(`${summary.unknownStatus} flow record(s) had an unknown status.`);
  return warnings;
}

function sortFlows(flows: FlowInventoryItem[]): FlowInventoryItem[] {
  return [...flows].sort((left, right) =>
    left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }),
  );
}

function makeResult(
  environment: ResolvedEnvironment,
  flows: FlowInventoryItem[],
  pagesLoaded: number,
  receivedRecords: number,
  warningSummary: InventoryWarningSummary,
  details: string[],
  completion: CompleteInventoryResult['completion'],
  error: InventoryError | null = null,
  continuationAvailable = false,
): CompleteInventoryResult {
  return {
    environment,
    flows: sortFlows(flows),
    pagesLoaded,
    receivedRecords,
    skippedRecords: warningSummary.missingId + warningSummary.malformedRecord,
    duplicateRecords: warningSummary.duplicateId,
    warnings: warningStrings(warningSummary),
    detailedWarnings: [...new Set(details)].slice(0, MAX_DETAILED_WARNINGS),
    warningSummary: { ...warningSummary },
    continuationAvailable,
    completion,
    error,
  };
}

export async function loadCompleteInventory(
  connection: ToolBoxAPI.DataverseConnection,
  client: PowerPlatformClient,
  options: LoadInventoryOptions,
): Promise<CompleteInventoryResult> {
  const resolution = await resolveEnvironment(connection, client);
  if (!resolution.environment) {
    throw new InventoryError(
      resolution.code ?? 'environment-not-found',
      'The active ToolBox connection could not be matched to a unique Power Platform environment.',
      resolution.warning,
    );
  }

  const environment = resolution.environment;
  options.onEnvironment?.(environment);
  const flows: FlowInventoryItem[] = [];
  const flowIds = new Set<string>();
  const seenContinuations = new Set<string>();
  const warningSummary = emptyWarningSummary();
  const details: string[] = [];
  let continuation: PageContinuation | undefined;
  let continuationAvailable = false;
  let pagesLoaded = 0;
  let receivedRecords = 0;

  const cancelledResult = (): CompleteInventoryResult =>
    makeResult(
      environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'cancelled', null,
      continuationAvailable,
    );

  while (true) {
    if (!options.shouldContinue()) return cancelledResult();

    let response: unknown;
    try {
      response = await client.listCloudFlows(environment.id, continuation);
    } catch (error: unknown) {
      const inventoryError = error instanceof InventoryError ? error : classifyFlowListError(error);
      if (pagesLoaded === 0) throw inventoryError;
      return makeResult(
        environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'partial', inventoryError, true,
      );
    }

    if (!options.shouldContinue()) return cancelledResult();

    const parsed = parseCloudFlowCollectionPage(response, environment.id);
    if (!parsed.ok) {
      const error = new InventoryError('response-invalid', 'The cloud-flow response was malformed.', parsed.error);
      if (pagesLoaded === 0) throw error;
      return makeResult(environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'partial', error, true);
    }
    continuationAvailable = parsed.page.continuation !== null;

    const pageFlows: FlowInventoryItem[] = [];
    let pageSkipped = 0;
    let pageDuplicates = 0;
    for (const record of parsed.page.items) {
      const normalized = normalizeCloudFlow(record, environment.id);
      if (!normalized.ok) {
        pageSkipped += 1;
        warningSummary[normalized.reason === 'missing-id' ? 'missingId' : 'malformedRecord'] += 1;
        if (details.length < MAX_DETAILED_WARNINGS) details.push(normalized.warning);
        continue;
      }
      for (const diagnostic of normalized.diagnostics) {
        warningSummary[diagnostic === 'invalid-date' ? 'invalidDate' : 'unknownStatus'] += 1;
      }
      if (flowIds.has(normalized.flow.id)) {
        pageDuplicates += 1;
        warningSummary.duplicateId += 1;
        continue;
      }
      flowIds.add(normalized.flow.id);
      flows.push(normalized.flow);
      pageFlows.push(normalized.flow);
    }

    pagesLoaded += 1;
    receivedRecords += parsed.page.items.length;
    const sortedFlows = sortFlows(flows);
    if (!options.shouldContinue()) return cancelledResult();

    options.onPage?.(sortedFlows, {
      pageNumber: pagesLoaded,
      receivedRecords: parsed.page.items.length,
      acceptedRecords: pageFlows.length,
      skippedRecords: pageSkipped,
      duplicateRecords: pageDuplicates,
      totalLoadedFlows: flows.length,
      totalReceivedRecords: receivedRecords,
      totalSkippedRecords: warningSummary.missingId + warningSummary.malformedRecord,
      totalDuplicateRecords: warningSummary.duplicateId,
      warnings: warningStrings(warningSummary),
      warningSummary: { ...warningSummary },
      continuationAvailable: parsed.page.continuation !== null,
    });

    if (!parsed.page.continuation) {
      if (receivedRecords > 0 && flows.length === 0) {
        const error = new InventoryError(
          'response-invalid',
          'Cloud-flow records were returned but none could be normalized.',
        );
        return makeResult(environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'partial', error);
      }
      return makeResult(environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'complete');
    }

    if (!options.shouldContinue()) return cancelledResult();
    if (pagesLoaded >= MAX_INVENTORY_PAGES) {
      const error = new InventoryError(
        'page-limit-reached',
        `The inventory stopped at the ${MAX_INVENTORY_PAGES.toLocaleString()}-page safety limit.`,
      );
      return makeResult(environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'partial', error, true);
    }

    let identity: string;
    try {
      identity = continuationIdentity(parsed.page.continuation, environment.id);
    } catch (error: unknown) {
      const inventoryError = new InventoryError(
        'continuation-invalid',
        'The cloud-flow continuation was unsafe.',
        error instanceof Error ? error.message : 'Continuation validation failed.',
      );
      return makeResult(environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'partial', inventoryError, true);
    }
    if (seenContinuations.has(identity)) {
      const error = new InventoryError(
        'continuation-loop',
        'The cloud-flow service returned a repeated continuation link.',
      );
      return makeResult(environment, flows, pagesLoaded, receivedRecords, warningSummary, details, 'partial', error, true);
    }
    seenContinuations.add(identity);
    continuation = parsed.page.continuation;
  }
}
