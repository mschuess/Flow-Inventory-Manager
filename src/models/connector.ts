export type ConnectorTier = 'standard' | 'premium' | 'unknown';
export type ConnectorMetadataStatus = 'pending' | 'resolved' | 'unresolved' | 'failed';

export interface ConnectorMetadata {
  id: string;
  logicalName: string;
  displayName: string;
  description?: string;
  publisher?: string;
  iconUri?: string;
  iconBrandColor?: string;
  tier: ConnectorTier;
  rawTier?: string;
  isCustom: boolean | null;
  capabilities: string[];
  releaseTag?: string;
}

export type ConnectorMetadataErrorCode =
  | 'connectivity-api-unavailable'
  | 'connector-list-failed'
  | 'connector-list-unauthorized'
  | 'connector-list-forbidden'
  | 'connector-response-invalid'
  | 'connector-not-found'
  | 'connector-lookup-failed'
  | 'connector-continuation-invalid';
