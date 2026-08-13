import { describe, expect, it } from 'vitest';
import { normalizeConnectorMetadata, normalizeConnectorTier, normalizeSafeIconUri } from '../src/services/connectorMetadataNormalizer';

const record = (properties: Record<string, unknown> = {}) => ({
  id: '/providers/Microsoft.PowerApps/apis/shared_test', name: 'shared_test',
  properties: { displayName: 'Test Connector', ...properties },
});

describe('connector metadata normalization', () => {
  it.each([['Standard', 'standard'], ['standard', 'standard'], ['PREMIUM', 'premium'], ['Premium', 'premium']])('normalizes confirmed tier %s', (value, expected) => {
    expect(normalizeConnectorTier(value).tier).toBe(expected);
  });
  it('keeps unknown and missing tiers unknown', () => {
    expect(normalizeConnectorTier('enterprise')).toEqual({ tier: 'unknown', rawTier: 'enterprise' });
    expect(normalizeConnectorTier(null)).toEqual({ tier: 'unknown' });
  });
  it('normalizes authoritative standard and custom metadata', () => {
    const result = normalizeConnectorMetadata(record({ tier: 'Standard', isCustomApi: true, publisher: 'Contoso', description: 'Safe description' }));
    expect(result).toMatchObject({ ok: true, connector: { id: 'shared_test', displayName: 'Test Connector', tier: 'standard', isCustom: true, publisher: 'Contoso' } });
  });
  it('normalizes premium metadata', () => expect(normalizeConnectorMetadata(record({ tier: 'Premium', isCustomApi: false }))).toMatchObject({ ok: true, connector: { tier: 'premium', isCustom: false } }));
  it('leaves missing classifications unknown', () => expect(normalizeConnectorMetadata(record())).toMatchObject({ ok: true, connector: { tier: 'unknown', isCustom: null } }));
  it('uses a safe fallback when display name is missing', () => expect(normalizeConnectorMetadata({ id: 'shared_sharepointonline', properties: {} })).toMatchObject({ ok: true, connector: { displayName: 'SharePoint Online' } }));
  it('rejects missing IDs and malformed records', () => {
    expect(normalizeConnectorMetadata({ properties: {} }).ok).toBe(false);
    expect(normalizeConnectorMetadata('bad').ok).toBe(false);
  });
  it('preserves usable identity when properties are malformed', () => expect(normalizeConnectorMetadata({ id: 'shared_test', properties: 'bad' })).toMatchObject({ ok: true, connector: { id: 'shared_test' } }));
  it('accepts only allowlisted safe icon URLs', () => {
    expect(normalizeSafeIconUri('https://connectoricons-prod.azureedge.net/releases/x/icon.png')).toContain('connectoricons-prod.azureedge.net');
    expect(normalizeSafeIconUri('https://prodapiicons.cdn.powerappscdn.net/x/icon.png')).toContain('powerappscdn.net');
    expect(normalizeSafeIconUri('http://connectoricons-prod.azureedge.net/x')).toBeUndefined();
    expect(normalizeSafeIconUri('https://evil.example/x')).toBeUndefined();
    expect(normalizeSafeIconUri('https://user@connectoricons-prod.azureedge.net/x')).toBeUndefined();
    expect(normalizeSafeIconUri('https://connectoricons-prod.azureedge.net/x#fragment')).toBeUndefined();
  });
  it('deduplicates, bounds, and validates capabilities', () => {
    const capabilities = Array.from({ length: 70 }, (_, index) => `Capability ${index}`);
    capabilities.push('Capability 1');
    expect(normalizeConnectorMetadata(record({ capabilities }))).toMatchObject({ ok: true, connector: { capabilities: expect.arrayContaining(['Capability 1']) } });
    const result = normalizeConnectorMetadata(record({ capabilities }));
    if (result.ok) expect(result.connector.capabilities).toHaveLength(50);
  });
  it('does not retain unknown nested metadata', () => {
    const result = normalizeConnectorMetadata(record({ metadata: { secret: 'do not retain' } }));
    if (result.ok) expect(result.connector).not.toHaveProperty('metadata');
  });
});
