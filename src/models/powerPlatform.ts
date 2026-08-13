export interface PowerPlatformEnvironmentTransport {
  id?: unknown;
  environmentId?: unknown;
  displayName?: unknown;
  domainName?: unknown;
  dataverseId?: unknown;
  url?: unknown;
  properties?: unknown;
}

export interface CloudFlowTransport {
  id?: unknown;
  flowId?: unknown;
  workflowId?: unknown;
  resourceId?: unknown;
  name?: unknown;
  displayName?: unknown;
  state?: unknown;
  status?: unknown;
  createdOn?: unknown;
  createdTime?: unknown;
  modifiedOn?: unknown;
  modifiedTime?: unknown;
}

export interface FlowActionTransport {
  id?: unknown;
  actionId?: unknown;
  processStageId?: unknown;
  parentProcessStageId?: unknown;
  workflowId?: unknown;
  name?: unknown;
  displayName?: unknown;
  stageName?: unknown;
  connector?: unknown;
  connectorName?: unknown;
  connectorId?: unknown;
  apiId?: unknown;
  isTrigger?: unknown;
  operationId?: unknown;
  operationKind?: unknown;
  operationType?: unknown;
  actionType?: unknown;
  type?: unknown;
  parameters?: unknown;
  properties?: unknown;
}

export interface ConnectorTransport {
  id?: unknown;
  name?: unknown;
  type?: unknown;
  properties?: {
    displayName?: unknown;
    description?: unknown;
    iconUri?: unknown;
    iconBrandColor?: unknown;
    publisher?: unknown;
    isCustomApi?: unknown;
    tier?: unknown;
    capabilities?: unknown;
    releaseTag?: unknown;
    createdTime?: unknown;
    changedTime?: unknown;
    apiEnvironment?: unknown;
    apiVersion?: unknown;
    metadata?: unknown;
  } | unknown;
}
