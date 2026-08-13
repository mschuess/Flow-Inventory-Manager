import { describe, expect, it, vi } from 'vitest';
import type { PowerPlatformClient } from '../src/api/powerPlatformClient';
import { resolveEnvironment } from '../src/services/environmentResolver';

const connection: ToolBoxAPI.DataverseConnection = {
  id: 'toolbox-connection-id', name: 'Contoso', url: 'https://contoso.crm.dynamics.com', environment: 'Production',
};

function client(value: unknown): PowerPlatformClient {
  return { listEnvironments: vi.fn().mockResolvedValue(value), listCloudFlows: vi.fn() };
}

describe('resolveEnvironment', () => {
  it('resolves a unique exact URL hostname', async () => {
    const result = await resolveEnvironment(connection, client({ value: [{ id: 'env-1', displayName: 'Prod', url: 'https://contoso.crm.dynamics.com/' }] }));
    expect(result.environment).toMatchObject({ id: 'env-1', displayName: 'Prod' });
  });
  it('matches domain names case-insensitively', async () => {
    const result = await resolveEnvironment(connection, client({ value: [{ id: 'env-1', domainName: 'CONTOSO.CRM.DYNAMICS.COM' }] }));
    expect(result.environment?.id).toBe('env-1');
  });
  it('returns no match without an exact hostname', async () => {
    const result = await resolveEnvironment(connection, client({ value: [{ id: 'env-1', url: 'https://other.crm.dynamics.com' }] }));
    expect(result).toMatchObject({ environment: null, code: 'environment-not-found' });
  });
  it('returns ambiguous for multiple exact matches', async () => {
    const result = await resolveEnvironment(connection, client({ value: [
      { id: 'env-1', domainName: 'contoso.crm.dynamics.com' },
      { id: 'env-2', url: 'https://contoso.crm.dynamics.com' },
    ] }));
    expect(result).toMatchObject({ environment: null, code: 'environment-ambiguous' });
  });
  it('ignores records without an environment ID and malformed records', async () => {
    const result = await resolveEnvironment(connection, client({ value: [null, 'bad', { url: connection.url }] }));
    expect(result.environment).toBeNull();
  });
  it('does not match by display name alone', async () => {
    const result = await resolveEnvironment(connection, client({ value: [{ id: 'env-1', displayName: 'Contoso' }] }));
    expect(result.environment).toBeNull();
  });
  it('does not treat the ToolBox connection ID as the environment ID', async () => {
    const result = await resolveEnvironment(connection, client({ value: [{ id: connection.id, url: 'https://other.crm.dynamics.com' }] }));
    expect(result.environment).toBeNull();
  });
});
