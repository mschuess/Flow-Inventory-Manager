const connectorDisplayNames: Record<string, string> = {
  shared_sharepointonline: 'SharePoint Online',
  shared_office365: 'Microsoft 365 Outlook',
  shared_commondataserviceforapps: 'Microsoft Dataverse',
};

export function normalizeConnectorIdentity(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const pathMatch = trimmed.match(/^\/providers\/Microsoft\.PowerApps\/apis\/([^/?#]+)\/?$/i);
  const identity = (pathMatch?.[1] ?? trimmed).trim().toLowerCase();
  if (!identity || /[/?#]/.test(identity)) return null;
  return identity;
}

export function formatConnectorDisplayName(connectorId: string): string {
  const mapped = connectorDisplayNames[connectorId];
  if (mapped) return mapped;
  const withoutSharedPrefix = connectorId.replace(/^shared_/, '');
  return withoutSharedPrefix
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ') || connectorId;
}
