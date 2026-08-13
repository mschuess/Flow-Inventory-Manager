import type { ConnectorMetadata, ConnectorTier } from '../models/connector';
import type { ConnectorTransport } from '../models/powerPlatform';
import { formatConnectorDisplayName, normalizeConnectorIdentity } from './connectorNormalizer';

export const MAX_CONNECTOR_CAPABILITIES = 50;
const SAFE_ICON_HOSTS = new Set([
  'connectoricons-prod.azureedge.net',
  'prodapiicons.cdn.powerappscdn.net',
]);

export type ConnectorMetadataNormalizationResult =
  | { ok: true; connector: ConnectorMetadata; warnings: string[] }
  | { ok: false; warning: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeString(value: unknown, maximum = 2_000): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, maximum) : undefined;
}

export function normalizeConnectorTier(value: unknown): { tier: ConnectorTier; rawTier?: string } {
  const rawTier = safeString(value, 100);
  if (!rawTier) return { tier: 'unknown' };
  const normalized = rawTier.toLowerCase();
  return { tier: normalized === 'standard' || normalized === 'premium' ? normalized : 'unknown', rawTier };
}

export function normalizeSafeIconUri(value: unknown): string | undefined {
  const candidate = safeString(value, 2_048);
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.port) return undefined;
    return SAFE_ICON_HOSTS.has(url.hostname.toLowerCase()) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeConnectorMetadata(input: unknown): ConnectorMetadataNormalizationResult {
  if (!isRecord(input)) return { ok: false, warning: 'A connector metadata response was not an object.' };
  const transport: ConnectorTransport = input;
  const id = normalizeConnectorIdentity(transport.id) ?? normalizeConnectorIdentity(transport.name);
  if (!id) return { ok: false, warning: 'A connector metadata record had no reliable connector identity.' };
  const warnings: string[] = [];
  const properties = isRecord(transport.properties) ? transport.properties : {};
  if (transport.properties !== undefined && !isRecord(transport.properties)) warnings.push('Connector properties were malformed.');
  const displayName = safeString(properties.displayName, 300) ?? formatConnectorDisplayName(id);
  const { tier, rawTier } = normalizeConnectorTier(properties.tier);
  if (rawTier && tier === 'unknown') warnings.push(`Connector tier “${rawTier}” was not recognized.`);
  const isCustom = typeof properties.isCustomApi === 'boolean' ? properties.isCustomApi : null;
  if (properties.isCustomApi !== undefined && isCustom === null) warnings.push('Connector custom classification was malformed.');
  const iconUri = normalizeSafeIconUri(properties.iconUri);
  if (properties.iconUri !== undefined && !iconUri) warnings.push('Connector icon URI was not on the approved host allowlist.');
  const capabilities = Array.isArray(properties.capabilities)
    ? [...new Set(properties.capabilities.map((value) => safeString(value, 200)).filter((value): value is string => Boolean(value)))].slice(0, MAX_CONNECTOR_CAPABILITIES)
    : [];
  if (properties.capabilities !== undefined && !Array.isArray(properties.capabilities)) warnings.push('Connector capabilities were malformed.');
  const iconBrandColor = safeString(properties.iconBrandColor, 20);
  return {
    ok: true,
    connector: {
      id,
      logicalName: safeString(transport.name, 300) ?? id,
      displayName,
      description: safeString(properties.description),
      publisher: safeString(properties.publisher, 300),
      iconUri,
      iconBrandColor: iconBrandColor && /^#[0-9a-f]{6}$/i.test(iconBrandColor) ? iconBrandColor : undefined,
      tier,
      rawTier,
      isCustom,
      capabilities,
      releaseTag: safeString(properties.releaseTag, 200),
    },
    warnings,
  };
}
