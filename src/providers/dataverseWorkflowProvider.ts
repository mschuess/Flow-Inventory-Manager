import type { FlowInventoryItem, FlowStatus } from '../models/flow';
import type {
  CompleteInventoryResult,
  InventoryWarningSummary,
  LoadInventoryOptions,
} from '../services/inventoryService';
import { parseClientData } from '../services/clientDataParser';
import { getErrorMessage } from '../utils/errors';
import { InventoryError } from '../utils/inventoryErrors';
import { normalizeUrlHostname } from '../utils/url';
import type { FlowDataProvider } from './flowDataProvider';

export const DATAVERSE_WORKFLOW_FETCH_XML = `
<fetch distinct="true">
  <entity name="workflow">
    <attribute name="workflowid" />
    <attribute name="name" />
    <attribute name="statecode" />
    <attribute name="statuscode" />
    <attribute name="ownerid" />
    <attribute name="createdon" />
    <attribute name="modifiedon" />
    <attribute name="description" />
    <attribute name="ismanaged" />
    <attribute name="clientdata" />
    <order attribute="name" />
    <filter>
      <condition attribute="category" operator="eq" value="5" />
    </filter>
    <link-entity name="solutioncomponent" from="objectid" to="workflowid" alias="flowcomponent" link-type="outer">
      <filter>
        <condition attribute="componenttype" operator="eq" value="29" />
      </filter>
      <link-entity name="solution" from="solutionid" to="solutionid" alias="flowsolution" link-type="outer">
        <attribute name="uniquename" />
        <attribute name="friendlyname" />
        <filter type="and">
          <condition attribute="isvisible" operator="eq" value="1" />
          <condition attribute="uniquename" operator="not-in">
            <value>Active</value>
            <value>Default</value>
            <value>CommonDataServicesDefaultSolution</value>
          </condition>
        </filter>
      </link-entity>
    </link-entity>
  </entity>
</fetch>`.trim();

/** Dataverse returns at most 5,000 rows per FetchXML page. */
export const DATAVERSE_WORKFLOW_PAGE_SIZE = 5_000;

/** Defensive ceiling on the number of Dataverse pages a single scan will request. */
export const MAX_DATAVERSE_WORKFLOW_PAGES = 500;

/**
 * Inject `page`/`count` paging attributes into the base FetchXML.
 *
 * The base query uses `distinct="true"`, and Dataverse does not reliably return
 * a usable `@Microsoft.Dynamics.CRM.fetchxmlpagingcookie` for distinct queries.
 * Page-number paging with a stable `<order>` is therefore the primary paging
 * mechanism; the paging cookie, when present, is only used as a corroborating
 * "more records remain" signal.
 */
export function buildDataverseWorkflowFetchXml(
  page: number,
  pageSize: number = DATAVERSE_WORKFLOW_PAGE_SIZE,
): string {
  return DATAVERSE_WORKFLOW_FETCH_XML.replace(
    '<fetch distinct="true">',
    `<fetch distinct="true" page="${page}" count="${pageSize}">`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function integer(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value);
  return undefined;
}

function boolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string' && /^(true|false)$/i.test(value.trim())) return value.trim().toLowerCase() === 'true';
  return undefined;
}

function date(value: unknown): string | undefined {
  const text = string(value);
  return text && !Number.isNaN(Date.parse(text)) ? text : undefined;
}

export function mapDataverseWorkflowState(stateCode: unknown, statusCode?: unknown): FlowStatus {
  const state = integer(stateCode);
  if (state === 0) return 'Stopped';
  if (state === 1) return 'Started';
  if (state === 2) return 'Suspended';
  const status = integer(statusCode);
  if (status === 1) return 'Stopped';
  if (status === 2) return 'Started';
  if (status === 3) return 'Suspended';
  return 'Unknown';
}

export type DataverseWorkflowMappingResult =
  | { ok: true; flow: FlowInventoryItem; invalidDate: boolean; unknownStatus: boolean }
  | { ok: false; reason: 'missing-id' | 'malformed-record'; warning: string };

export function mapDataverseWorkflow(
  input: unknown,
  environmentId: string,
): DataverseWorkflowMappingResult {
  if (!isRecord(input)) {
    return { ok: false, reason: 'malformed-record', warning: 'A Dataverse workflow record was not an object.' };
  }
  const id = string(input.workflowid);
  if (!id) {
    return { ok: false, reason: 'missing-id', warning: 'A Dataverse workflow record did not contain workflowid.' };
  }
  const stateCode = integer(input.statecode);
  const statusCode = integer(input.statuscode);
  const status = mapDataverseWorkflowState(stateCode, statusCode);
  const analysis = parseClientData(input.clientdata);
  const createdTime = date(input.createdon);
  const modifiedTime = date(input.modifiedon);
  const ownerValue = isRecord(input.ownerid) ? input.ownerid : undefined;
  const ownerId = string(input._ownerid_value) ?? string(input.ownerid) ?? string(ownerValue?.id)
    ?? string(ownerValue?.ownerid) ?? string(ownerValue?.systemuserid) ?? string(ownerValue?.teamid);
  const ownerName = string(input['_ownerid_value@OData.Community.Display.V1.FormattedValue'])
    ?? string(input['ownerid@OData.Community.Display.V1.FormattedValue'])
    ?? string(ownerValue?.fullname)
    ?? string(ownerValue?.name);
  const suppliedCreated = string(input.createdon);
  const suppliedModified = string(input.modifiedon);
  const solutionName = string(input['flowsolution.friendlyname']) ?? string(input['flowsolution.uniquename']);

  return {
    ok: true,
    flow: {
      id,
      workflowId: id,
      solutions: solutionName ? [solutionName] : [],
      name: string(input.name) ?? id,
      environmentId,
      status,
      stateCode,
      statusCode,
      createdTime,
      modifiedTime,
      owner: ownerId || ownerName ? { id: ownerId, name: ownerName } : undefined,
      description: string(input.description),
      isManaged: boolean(input.ismanaged),
      solutionAware: boolean(input.ismanaged),
      trigger: analysis.trigger,
      connectors: analysis.connectors,
      connectionReferences: analysis.connectionReferences,
      analysisStatus: analysis.status,
      analysisWarnings: analysis.warnings,
      actionCount: analysis.actionCount,
      triggerCount: analysis.triggerCount,
      skippedActionRecords: analysis.skippedActionRecords,
      analysisError: analysis.status === 'partial' ? analysis.warnings[0] : undefined,
    },
    invalidDate: Boolean((suppliedCreated && !createdTime) || (suppliedModified && !modifiedTime)),
    unknownStatus: status === 'Unknown',
  };
}

function emptyWarningSummary(): InventoryWarningSummary {
  return { missingId: 0, malformedRecord: 0, duplicateId: 0, invalidDate: 0, unknownStatus: 0 };
}

function inventoryWarnings(summary: InventoryWarningSummary): string[] {
  const warnings: string[] = [];
  if (summary.missingId) warnings.push(`${summary.missingId} Dataverse workflow record(s) had no workflow ID.`);
  if (summary.malformedRecord) warnings.push(`${summary.malformedRecord} Dataverse workflow record(s) were malformed.`);
  if (summary.duplicateId) warnings.push(`${summary.duplicateId} duplicate Dataverse workflow record(s) were ignored.`);
  if (summary.invalidDate) warnings.push(`${summary.invalidDate} Dataverse workflow record(s) contained an invalid date.`);
  if (summary.unknownStatus) warnings.push(`${summary.unknownStatus} Dataverse workflow record(s) had an unknown state.`);
  return warnings;
}

function requireDataverseApi(): DataverseAPI.API {
  if (typeof window === 'undefined' || typeof window.dataverseAPI === 'undefined') {
    throw new InventoryError(
      'dataverse-api-unavailable',
      'The Dataverse API bridge is unavailable.',
      'This ToolBox host exposes neither the Power Platform API bridge nor the Dataverse API bridge.',
    );
  }
  return window.dataverseAPI;
}

export class DataverseWorkflowProvider implements FlowDataProvider {
  readonly kind = 'dataverse-workflow' as const;
  readonly compatibilityMode = true;
  readonly supportsRemoteAnalysis = false;

  constructor(readonly pageSize: number = DATAVERSE_WORKFLOW_PAGE_SIZE) {}

  async loadInventory(
    connection: ToolBoxAPI.DataverseConnection,
    options: LoadInventoryOptions,
  ): Promise<CompleteInventoryResult> {
    const environment = {
      id: connection.id,
      displayName: connection.name,
      domainName: normalizeUrlHostname(connection.url) ?? undefined,
    };
    const warningSummary = emptyWarningSummary();
    const details: string[] = [];
    const byId = new Map<string, FlowInventoryItem>();
    let pagesLoaded = 0;
    let receivedRecords = 0;

    const sortedFlows = (): FlowInventoryItem[] =>
      [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const snapshot = (
      completion: CompleteInventoryResult['completion'],
      error: InventoryError | null = null,
      continuationAvailable = false,
    ): CompleteInventoryResult => ({
      environment,
      flows: sortedFlows(),
      pagesLoaded,
      receivedRecords,
      skippedRecords: warningSummary.missingId + warningSummary.malformedRecord,
      duplicateRecords: warningSummary.duplicateId,
      warnings: inventoryWarnings(warningSummary),
      detailedWarnings: details,
      warningSummary: { ...warningSummary },
      continuationAvailable,
      completion,
      error,
    });

    options.onEnvironment?.(environment);
    if (!options.shouldContinue()) return snapshot('cancelled');

    let page = 0;
    while (true) {
      page += 1;
      let response: DataverseAPI.FetchXmlResult;
      try {
        response = await requireDataverseApi().fetchXmlQuery(
          buildDataverseWorkflowFetchXml(page, this.pageSize),
        );
      } catch (error: unknown) {
        const queryError = error instanceof InventoryError
          ? error
          : new InventoryError('dataverse-query-failed', 'The Dataverse workflow query failed.', getErrorMessage(error));
        if (pagesLoaded === 0) throw queryError;
        return snapshot('partial', queryError, true);
      }

      if (!options.shouldContinue()) return snapshot('cancelled');

      if (!response || !Array.isArray(response.value)) {
        const invalid = new InventoryError('response-invalid', 'The Dataverse workflow response was malformed.');
        if (pagesLoaded === 0) throw invalid;
        return snapshot('partial', invalid, true);
      }

      const pageRecords = response.value;
      let pageAccepted = 0;
      let pageSkipped = 0;
      for (const record of pageRecords) {
        const mapped = mapDataverseWorkflow(record, environment.id);
        if (!mapped.ok) {
          pageSkipped += 1;
          warningSummary[mapped.reason === 'missing-id' ? 'missingId' : 'malformedRecord'] += 1;
          if (details.length < 100) details.push(mapped.warning);
          continue;
        }
        const existing = byId.get(mapped.flow.id);
        if (existing) {
          // workflowid is a primary key, so repeat rows are outer-join artifacts:
          // one row per custom solution plus a solution-less row. Union the
          // solution names; these are never genuine duplicate records.
          for (const name of mapped.flow.solutions ?? []) {
            if (!existing.solutions?.includes(name)) existing.solutions = [...(existing.solutions ?? []), name];
          }
          continue;
        }
        if (mapped.invalidDate) warningSummary.invalidDate += 1;
        if (mapped.unknownStatus) warningSummary.unknownStatus += 1;
        byId.set(mapped.flow.id, mapped.flow);
        pageAccepted += 1;
      }

      pagesLoaded += 1;
      receivedRecords += pageRecords.length;

      const pagingCookie = response['@Microsoft.Dynamics.CRM.fetchxmlpagingcookie'];
      const moreRecords = pageRecords.length > 0
        && (pageRecords.length >= this.pageSize || Boolean(pagingCookie && pagingCookie.trim()));
      const hitPageLimit = moreRecords && page >= MAX_DATAVERSE_WORKFLOW_PAGES;
      const morePages = moreRecords && !hitPageLimit;

      if (!options.shouldContinue()) return snapshot('cancelled');

      options.onPage?.(sortedFlows(), {
        pageNumber: pagesLoaded,
        receivedRecords: pageRecords.length,
        acceptedRecords: pageAccepted,
        skippedRecords: pageSkipped,
        duplicateRecords: 0,
        totalLoadedFlows: byId.size,
        totalReceivedRecords: receivedRecords,
        totalSkippedRecords: warningSummary.missingId + warningSummary.malformedRecord,
        totalDuplicateRecords: warningSummary.duplicateId,
        warnings: inventoryWarnings(warningSummary),
        warningSummary: { ...warningSummary },
        continuationAvailable: morePages || hitPageLimit,
      });

      if (hitPageLimit) {
        return snapshot(
          'partial',
          new InventoryError(
            'page-limit-reached',
            `The Dataverse workflow inventory stopped at the ${MAX_DATAVERSE_WORKFLOW_PAGES.toLocaleString()}-page safety limit.`,
          ),
          true,
        );
      }
      if (!morePages) break;
      if (!options.shouldContinue()) return snapshot('cancelled');
    }

    const allMalformed = receivedRecords > 0 && byId.size === 0;
    return snapshot(
      allMalformed ? 'partial' : 'complete',
      allMalformed ? new InventoryError('response-invalid', 'No usable Dataverse workflow records were returned.') : null,
    );
  }
}
