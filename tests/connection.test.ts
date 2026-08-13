import { describe, expect, it } from 'vitest';
import {
  getConnectionDisplayName,
  getConnectionEnvironmentLabel,
} from '../src/utils/connection';

function connection(
  overrides: Partial<ToolBoxAPI.DataverseConnection> = {},
): ToolBoxAPI.DataverseConnection {
  return {
    id: 'connection-1',
    name: 'Contoso Production',
    url: 'https://contoso.crm.dynamics.com',
    environment: 'Production',
    ...overrides,
  };
}

describe('connection presentation utilities', () => {
  it('uses the connection name', () => {
    expect(getConnectionDisplayName(connection())).toBe('Contoso Production');
  });

  it('falls back to the URL hostname', () => {
    expect(getConnectionDisplayName(connection({ name: '  ' }))).toBe(
      'contoso.crm.dynamics.com',
    );
  });

  it('handles malformed URLs', () => {
    expect(getConnectionDisplayName(connection({ name: '', url: 'not a url' }))).toBe(
      'Unknown environment',
    );
  });

  it('handles missing optional fields', () => {
    const value = connection({ category: undefined, environmentColor: undefined });
    expect(getConnectionDisplayName(value)).toBe('Contoso Production');
    expect(getConnectionEnvironmentLabel(value)).toBe('Production');
  });
});
