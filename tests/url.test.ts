import { describe, expect, it } from 'vitest';
import { normalizeUrlHostname } from '../src/utils/url';

describe('normalizeUrlHostname', () => {
  it.each([
    ['https://contoso.crm.dynamics.com', 'contoso.crm.dynamics.com'],
    ['https://CONTOSO.CRM.DYNAMICS.COM', 'contoso.crm.dynamics.com'],
    ['https://contoso.crm.dynamics.com/', 'contoso.crm.dynamics.com'],
    ['https://contoso.crm.dynamics.com/main.aspx', 'contoso.crm.dynamics.com'],
    ['https://contoso.crm.dynamics.com.', 'contoso.crm.dynamics.com'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeUrlHostname(input)).toBe(expected);
  });
  it('returns null for malformed input', () => {
    expect(normalizeUrlHostname('not a url')).toBeNull();
  });
});
