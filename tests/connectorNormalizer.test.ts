import { describe, expect, it } from 'vitest';
import { formatConnectorDisplayName, normalizeConnectorIdentity } from '../src/services/connectorNormalizer';

describe('normalizeConnectorIdentity', () => {
  it.each([
    ['/providers/Microsoft.PowerApps/apis/shared_sharepointonline', 'shared_sharepointonline'],
    ['shared_sharepointonline', 'shared_sharepointonline'],
    [' SHARED_SHAREPOINTONLINE ', 'shared_sharepointonline'],
    ['/providers/microsoft.powerapps/apis/custom_connector_123', 'custom_connector_123'],
  ])('normalizes %s', (value, expected) => expect(normalizeConnectorIdentity(value)).toBe(expected));
  it.each(['', '   ', '/providers/Microsoft.PowerApps/apis/'])('rejects empty or incomplete value %j', (value) => {
    expect(normalizeConnectorIdentity(value)).toBeNull();
  });
  it('rejects object values', () => expect(normalizeConnectorIdentity({ name: 'shared_x' })).toBeNull());
  it('keeps different custom connectors distinct', () => {
    expect(normalizeConnectorIdentity('custom_alpha')).not.toBe(normalizeConnectorIdentity('custom_beta'));
  });
  it('uses a small display fallback without classifying the connector', () => {
    expect(formatConnectorDisplayName('shared_sharepointonline')).toBe('SharePoint Online');
    expect(formatConnectorDisplayName('custom_invoice_api')).toBe('Custom Invoice Api');
  });
});
