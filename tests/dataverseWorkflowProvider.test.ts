import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildDataverseWorkflowFetchXml,
  DATAVERSE_WORKFLOW_FETCH_XML,
  DataverseWorkflowProvider,
  mapDataverseWorkflow,
  mapDataverseWorkflowState,
} from '../src/providers/dataverseWorkflowProvider';
import { selectFlowDataProvider } from '../src/providers/providerSelection';

const connection: ToolBoxAPI.DataverseConnection = {
  id: 'connection-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production',
};

function definition(): string {
  return JSON.stringify({ properties: {
    connectionReferences: { shared_office365: { api: { name: 'shared_office365' } } },
    definition: {
      triggers: { manual: { type: 'Request', kind: 'Button' } },
      actions: { Send_email: { type: 'OpenApiConnection', inputs: { host: { connectionName: 'shared_office365', operationId: 'SendEmailV2' } } } },
    },
  } });
}

function setApi(name: 'powerplatformAPI' | 'dataverseAPI', value: unknown): void {
  Object.defineProperty(window, name, { configurable: true, value });
}

afterEach(() => {
  setApi('powerplatformAPI', undefined);
  setApi('dataverseAPI', undefined);
});

describe('Dataverse workflow mapping', () => {
  it.each([
    [0, 1, 'Stopped'],
    [1, 2, 'Started'],
    [2, 3, 'Suspended'],
    [99, 2, 'Started'],
    [undefined, undefined, 'Unknown'],
  ] as const)('maps statecode %s and statuscode %s to %s', (state, status, expected) => {
    expect(mapDataverseWorkflowState(state, status)).toBe(expected);
  });

  it('maps inventory fields and inline analysis into the shared flow model', () => {
    const mapped = mapDataverseWorkflow({
      workflowid: 'flow-1', name: 'Invoice flow', statecode: 1, statuscode: 2,
      _ownerid_value: 'owner-1',
      '_ownerid_value@OData.Community.Display.V1.FormattedValue': 'Ada Lovelace',
      createdon: '2026-01-02T03:04:05Z', modifiedon: '2026-02-03T04:05:06Z',
      description: 'Processes invoices', ismanaged: true, clientdata: definition(),
    }, 'connection-id');

    expect(mapped).toMatchObject({ ok: true, flow: {
      id: 'flow-1', workflowId: 'flow-1', name: 'Invoice flow', environmentId: 'connection-id',
      status: 'Started', stateCode: 1, statusCode: 2,
      owner: { id: 'owner-1', name: 'Ada Lovelace' },
      description: 'Processes invoices', isManaged: true,
      analysisStatus: 'complete', actionCount: 1, triggerCount: 1,
      trigger: { name: 'manual' },
      connectors: [expect.objectContaining({ connectorId: 'shared_office365', actionCount: 1 })],
    } });
  });

  it('captures the solution name from the aliased solution column', () => {
    const mapped = mapDataverseWorkflow({
      workflowid: 'flow-1', name: 'F', statecode: 1, clientdata: definition(),
      'flowsolution.friendlyname': 'Contoso Core', 'flowsolution.uniquename': 'contoso_core',
    }, 'env');
    expect(mapped).toMatchObject({ ok: true, flow: { solutions: ['Contoso Core'] } });
  });

  it('keeps a malformed definition as a partial flow instead of rejecting its inventory record', () => {
    const mapped = mapDataverseWorkflow({ workflowid: 'flow-1', name: 'Broken flow', statecode: 0, clientdata: '{bad' }, 'env-1');
    expect(mapped).toMatchObject({ ok: true, flow: {
      id: 'flow-1', analysisStatus: 'partial', skippedActionRecords: 1,
      analysisWarnings: ['The flow clientdata definition was missing or malformed.'],
    } });
  });
});

describe('DataverseWorkflowProvider', () => {
  it('queries all category 5 cloud flows, tagging custom-solution membership via outer joins', async () => {
    const fetchXmlQuery = vi.fn().mockResolvedValue({ value: [
      { workflowid: 'flow-2', name: 'Zulu', statecode: 0, clientdata: '{bad' },
      { workflowid: 'flow-1', name: 'Alpha', statecode: 1, clientdata: definition() },
    ] });
    setApi('dataverseAPI', { fetchXmlQuery });
    const onEnvironment = vi.fn();
    const onPage = vi.fn();
    const result = await new DataverseWorkflowProvider().loadInventory(connection, {
      shouldContinue: () => true, onEnvironment, onPage,
    });

    expect(fetchXmlQuery).toHaveBeenCalledWith(buildDataverseWorkflowFetchXml(1));
    expect(buildDataverseWorkflowFetchXml(1)).toContain('<fetch distinct="true" page="1" count="5000">');
    expect(DATAVERSE_WORKFLOW_FETCH_XML).toContain('<condition attribute="category" operator="eq" value="5" />');
    expect(DATAVERSE_WORKFLOW_FETCH_XML).toContain('<condition attribute="componenttype" operator="eq" value="29" />');
    expect(DATAVERSE_WORKFLOW_FETCH_XML).toContain('<link-entity name="solution"');
    expect(DATAVERSE_WORKFLOW_FETCH_XML).toContain('<condition attribute="isvisible" operator="eq" value="1" />');
    // Both solution joins must be outer so flows outside custom solutions are still returned.
    expect(DATAVERSE_WORKFLOW_FETCH_XML.match(/link-type="outer"/g)?.length).toBe(2);
    expect(DATAVERSE_WORKFLOW_FETCH_XML).not.toContain('solutiontype');
    for (const systemSolution of ['Active', 'Default', 'CommonDataServicesDefaultSolution']) {
      expect(DATAVERSE_WORKFLOW_FETCH_XML).toContain(`<value>${systemSolution}</value>`);
    }
    for (const field of ['workflowid', 'name', 'statecode', 'statuscode', 'ownerid', 'createdon', 'modifiedon', 'description', 'ismanaged', 'clientdata', 'uniquename', 'friendlyname']) {
      expect(DATAVERSE_WORKFLOW_FETCH_XML).toContain(`<attribute name="${field}" />`);
    }
    expect(result).toMatchObject({ completion: 'complete', pagesLoaded: 1, receivedRecords: 2 });
    expect(result.flows.map((flow) => flow.name)).toEqual(['Alpha', 'Zulu']);
    expect(result.flows.find((flow) => flow.id === 'flow-2')?.analysisStatus).toBe('partial');
    expect(onEnvironment).toHaveBeenCalledWith(expect.objectContaining({ id: 'connection-id', displayName: 'Contoso' }));
    expect(onPage).toHaveBeenCalledTimes(1);
  });

  it('merges a flow found in multiple custom solutions into one row without a duplicate warning', async () => {
    const fetchXmlQuery = vi.fn().mockResolvedValue({ value: [
      { workflowid: 'flow-1', name: 'Shared', statecode: 1, clientdata: definition(), 'flowsolution.friendlyname': 'Solution A' },
      { workflowid: 'flow-1', name: 'Shared', statecode: 1, clientdata: definition(), 'flowsolution.friendlyname': 'Solution B' },
    ] });
    setApi('dataverseAPI', { fetchXmlQuery });

    const result = await new DataverseWorkflowProvider().loadInventory(connection, { shouldContinue: () => true });

    expect(result.flows).toHaveLength(1);
    expect(result.flows[0]?.solutions).toEqual(['Solution A', 'Solution B']);
    expect(result.duplicateRecords).toBe(0);
    expect(result).toMatchObject({ completion: 'complete' });
  });

  it('returns flows outside any custom solution and merges the solution-less outer-join row', async () => {
    const fetchXmlQuery = vi.fn().mockResolvedValue({ value: [
      { workflowid: 'flow-1', name: 'Standalone', statecode: 1, clientdata: definition() },
      { workflowid: 'flow-2', name: 'InSolution', statecode: 1, clientdata: definition(), 'flowsolution.friendlyname': 'Ops' },
      { workflowid: 'flow-2', name: 'InSolution', statecode: 1, clientdata: definition() },
    ] });
    setApi('dataverseAPI', { fetchXmlQuery });

    const result = await new DataverseWorkflowProvider().loadInventory(connection, { shouldContinue: () => true });

    expect(result.flows).toHaveLength(2);
    expect(result.flows.find((flow) => flow.id === 'flow-1')?.solutions).toEqual([]);
    expect(result.flows.find((flow) => flow.id === 'flow-2')?.solutions).toEqual(['Ops']);
    expect(result.duplicateRecords).toBe(0);
    expect(result.completion).toBe('complete');
  });

  it('pages through Dataverse results until a short page and accumulates flows across pages', async () => {
    const fullPage = Array.from({ length: 2 }, (_, index) => ({
      workflowid: `p1-flow-${index}`, name: `A-${index}`, statecode: 1, clientdata: definition(),
    }));
    const shortPage = [{ workflowid: 'p2-flow-0', name: 'B-0', statecode: 1, clientdata: definition() }];
    const fetchXmlQuery = vi.fn()
      .mockResolvedValueOnce({ value: fullPage, '@Microsoft.Dynamics.CRM.fetchxmlpagingcookie': '<cookie page="1" />' })
      .mockResolvedValueOnce({ value: shortPage });
    setApi('dataverseAPI', { fetchXmlQuery });
    const onPage = vi.fn();

    const result = await new DataverseWorkflowProvider(2).loadInventory(connection, {
      shouldContinue: () => true, onPage,
    });

    expect(fetchXmlQuery).toHaveBeenCalledTimes(2);
    expect(fetchXmlQuery).toHaveBeenNthCalledWith(1, buildDataverseWorkflowFetchXml(1, 2));
    expect(fetchXmlQuery).toHaveBeenNthCalledWith(2, buildDataverseWorkflowFetchXml(2, 2));
    expect(result).toMatchObject({ completion: 'complete', pagesLoaded: 2, receivedRecords: 3, continuationAvailable: false });
    expect(result.flows.map((flow) => flow.id)).toEqual(['p1-flow-0', 'p1-flow-1', 'p2-flow-0']);
    expect(onPage).toHaveBeenCalledTimes(2);
  });

  it('stops at the page safety limit and reports a partial result', async () => {
    const { MAX_DATAVERSE_WORKFLOW_PAGES } = await import('../src/providers/dataverseWorkflowProvider');
    const fetchXmlQuery = vi.fn(async (fetchXml: string) => ({
      value: [{ workflowid: `flow-${fetchXml.match(/page="(\d+)"/)?.[1]}`, name: 'F', statecode: 1, clientdata: definition() }],
      '@Microsoft.Dynamics.CRM.fetchxmlpagingcookie': '<cookie />',
    }));
    setApi('dataverseAPI', { fetchXmlQuery });

    const result = await new DataverseWorkflowProvider(1).loadInventory(connection, { shouldContinue: () => true });

    expect(fetchXmlQuery).toHaveBeenCalledTimes(MAX_DATAVERSE_WORKFLOW_PAGES);
    expect(result).toMatchObject({ completion: 'partial', continuationAvailable: true });
    expect(result.error?.code).toBe('page-limit-reached');
  });

  it('stops paging when cancelled between pages, preserving loaded flows', async () => {
    let calls = 0;
    const fetchXmlQuery = vi.fn(async () => ({
      value: [{ workflowid: `flow-${calls}`, name: `F-${calls}`, statecode: 1, clientdata: definition() }],
      '@Microsoft.Dynamics.CRM.fetchxmlpagingcookie': '<cookie />',
    }));
    setApi('dataverseAPI', { fetchXmlQuery });

    const result = await new DataverseWorkflowProvider(1).loadInventory(connection, {
      shouldContinue: () => { calls += 1; return calls <= 2; },
    });

    expect(result.completion).toBe('cancelled');
    expect(result.flows.length).toBeGreaterThan(0);
  });

  it('selects PowerPlatformApiProvider first and otherwise selects DataverseWorkflowProvider', () => {
    setApi('dataverseAPI', {});
    expect(selectFlowDataProvider().kind).toBe('dataverse-workflow');
    setApi('powerplatformAPI', {});
    expect(selectFlowDataProvider().kind).toBe('power-platform-api');
  });

  it('falls back to the Dataverse provider when the connection is not enabled for the Power Platform API', () => {
    setApi('dataverseAPI', {});
    setApi('powerplatformAPI', {});
    expect(selectFlowDataProvider({ ...connection, enabledForPowerPlatformAPI: false }).kind).toBe('dataverse-workflow');
    expect(selectFlowDataProvider({ ...connection, enabledForPowerPlatformAPI: true }).kind).toBe('power-platform-api');
    expect(selectFlowDataProvider(connection).kind).toBe('power-platform-api');
  });
});
