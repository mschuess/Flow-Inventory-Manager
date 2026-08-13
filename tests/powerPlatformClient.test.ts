import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPowerPlatformClient } from '../src/api/powerPlatformClient';

function installBridge() {
  const environmentGet = vi.fn().mockResolvedValue({ value: [] });
  const flowGet = vi.fn().mockResolvedValue({ value: [] });
  const connectivityGet = vi.fn().mockResolvedValue({});
  Object.defineProperty(window, 'powerplatformAPI', {
    configurable: true,
    value: {
      EnvironmentManagement: { Get: environmentGet },
      PowerAutomate: { Get: flowGet },
      Connectivity: { Get: connectivityGet },
    },
  });
  return { environmentGet, flowGet, connectivityGet };
}

afterEach(() => {
  Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
});

describe('Power Platform client', () => {
  it('uses the supported environment path', async () => {
    const { environmentGet } = installBridge();
    await createPowerPlatformClient().listEnvironments();
    expect(environmentGet).toHaveBeenCalledWith('environments?api-version=2024-10-01');
  });

  it('encodes the environment ID in the cloud-flow path', async () => {
    const { flowGet } = installBridge();
    await createPowerPlatformClient().listCloudFlows('environment / one');
    expect(flowGet).toHaveBeenCalledWith(
      'environments/environment%20%2F%20one/cloudFlows?api-version=2024-10-01',
    );
  });

  it('converts a validated absolute nextLink into a Power Automate bridge path', async () => {
    const { flowGet } = installBridge();
    await createPowerPlatformClient().listCloudFlows('env-1', {
      kind: 'absolute-url',
      value: 'https://api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01&%24skiptoken=opaque%2Btoken',
    });
    expect(flowGet).toHaveBeenCalledWith(
      'environments/env-1/cloudFlows?api-version=2024-10-01&%24skiptoken=opaque%2Btoken',
    );
  });

  it('rejects an unsafe continuation before calling the bridge', async () => {
    const { flowGet } = installBridge();
    await expect(createPowerPlatformClient().listCloudFlows('env-1', {
      kind: 'absolute-url',
      value: 'https://example.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01',
    })).rejects.toMatchObject({ code: 'continuation-invalid' });
    expect(flowGet).not.toHaveBeenCalled();
  });

  it('rejects an empty environment ID', async () => {
    installBridge();
    await expect(createPowerPlatformClient().listCloudFlows('  ')).rejects.toMatchObject({
      code: 'environment-not-found',
    });
  });

  it('reports a missing bridge', async () => {
    Object.defineProperty(window, 'powerplatformAPI', { configurable: true, value: undefined });
    await expect(createPowerPlatformClient().listEnvironments()).rejects.toMatchObject({
      code: 'power-platform-api-unavailable',
    });
    await expect(createPowerPlatformClient().getConnector('environment', 'shared_test')).rejects.toMatchObject({
      code: 'connectivity-api-unavailable',
    });
    await expect(createPowerPlatformClient().listFlowActions('environment', 'workflow')).rejects.toMatchObject({
      code: 'power-platform-api-unavailable',
    });
  });

  it('uses the Flow Actions endpoint with encoded identifiers', async () => {
    const { flowGet } = installBridge();
    await createPowerPlatformClient().listFlowActions('environment / one', 'workflow / one');
    expect(flowGet).toHaveBeenCalledWith(
      'environments/environment%20%2F%20one/flowActions?workflowId=workflow%20%2F%20one&api-version=2024-10-01',
    );
  });

  it('rejects missing Flow Actions identifiers', async () => {
    installBridge();
    await expect(createPowerPlatformClient().listFlowActions('', 'workflow')).rejects.toMatchObject({ code: 'environment-not-found' });
    await expect(createPowerPlatformClient().listFlowActions('environment', '')).rejects.toMatchObject({ code: 'flow-action-not-supported' });
  });

  it('converts a confirmed Flow Actions nextLink into a bridge path', async () => {
    const { flowGet } = installBridge();
    const value = 'https://api.powerplatform.com/powerautomate/environments/env-1/flowActions?workflowId=workflow-1&api-version=2024-10-01&%24skiptoken=opaque%2Btoken';
    await createPowerPlatformClient().listFlowActions('env-1', 'workflow-1', { kind: 'absolute-url', value });
    expect(flowGet).toHaveBeenCalledWith(
      'environments/env-1/flowActions?workflowId=workflow-1&api-version=2024-10-01&%24skiptoken=opaque%2Btoken',
    );
  });

  it('uses the Connectivity lookup path without inventing a filter', async () => {
    const { connectivityGet } = installBridge();
    await createPowerPlatformClient().getConnector('environment / one', 'shared_test');
    expect(connectivityGet).toHaveBeenCalledWith('environments/environment%20%2F%20one/connectors/shared_test?api-version=2024-10-01');
  });

  it('rejects invalid connector lookup identifiers', async () => {
    installBridge();
    await expect(createPowerPlatformClient().getConnector('', 'shared_test')).rejects.toMatchObject({ code: 'environment-not-found' });
    await expect(createPowerPlatformClient().getConnector('env', 'providers/test')).rejects.toMatchObject({ code: 'connector-response-invalid' });
  });

  it('reports a missing Connectivity bridge', async () => {
    installBridge();
    Object.defineProperty(window.powerplatformAPI, 'Connectivity', { configurable: true, value: undefined });
    await expect(createPowerPlatformClient().getConnector('env', 'shared_test')).rejects.toMatchObject({ code: 'connectivity-api-unavailable' });
  });
});
