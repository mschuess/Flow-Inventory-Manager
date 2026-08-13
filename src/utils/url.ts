export function normalizeUrlHostname(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  try {
    return new URL(value).hostname.toLowerCase().replace(/\.$/, '') || null;
  } catch {
    return null;
  }
}

export function normalizeDomainName(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  const fromUrl = normalizeUrlHostname(value);
  if (fromUrl) return fromUrl;

  const domain = value.trim().toLowerCase().replace(/\.$/, '');
  return domain.includes('.') && !/[\s/]/.test(domain) ? domain : null;
}
