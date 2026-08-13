import type { PowerPlatformClient } from '../api/powerPlatformClient';
import type { PowerPlatformEnvironmentTransport } from '../models/powerPlatform';
import { parseCollectionResponse } from '../utils/collection';
import { getErrorMessage } from '../utils/errors';
import { InventoryError } from '../utils/inventoryErrors';
import { normalizeDomainName, normalizeUrlHostname } from '../utils/url';

export interface ResolvedEnvironment {
  id: string;
  displayName?: string;
  domainName?: string;
}

export interface EnvironmentResolutionResult {
  environment: ResolvedEnvironment | null;
  warning?: string;
  code?: 'environment-not-found' | 'environment-ambiguous';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function parseEnvironment(input: unknown): ResolvedEnvironment & { hostnames: string[] } | null {
  if (!isRecord(input)) return null;
  const transport: PowerPlatformEnvironmentTransport = input;
  const id = nonEmptyString(transport.id) ?? nonEmptyString(transport.environmentId);
  if (!id) return null;

  const hostnames = [
    normalizeUrlHostname(transport.url),
    normalizeDomainName(transport.domainName),
  ].filter((value): value is string => value !== null);

  return {
    id,
    displayName: nonEmptyString(transport.displayName),
    domainName: nonEmptyString(transport.domainName),
    hostnames: [...new Set(hostnames)],
  };
}

export async function resolveEnvironment(
  connection: ToolBoxAPI.DataverseConnection,
  client: PowerPlatformClient,
): Promise<EnvironmentResolutionResult> {
  const connectionHostname = normalizeUrlHostname(connection.url);
  if (!connectionHostname) {
    return {
      environment: null,
      code: 'environment-not-found',
      warning: 'The active connection URL is not a valid absolute URL.',
    };
  }

  let response: unknown;
  try {
    response = await client.listEnvironments();
  } catch (error: unknown) {
    if (error instanceof InventoryError) throw error;
    throw new InventoryError(
      'environment-list-failed',
      'The Power Platform environment list could not be retrieved.',
      getErrorMessage(error),
    );
  }

  const parsed = parseCollectionResponse<PowerPlatformEnvironmentTransport>(response);
  if (!parsed.ok) {
    throw new InventoryError('response-invalid', 'The environment response was malformed.', parsed.error);
  }

  const matches = parsed.value
    .map(parseEnvironment)
    .filter((environment): environment is NonNullable<typeof environment> => environment !== null)
    .filter((environment) => environment.hostnames.includes(connectionHostname));

  if (matches.length === 0) {
    return {
      environment: null,
      code: 'environment-not-found',
      warning: 'No environment had an exact Dataverse hostname match.',
    };
  }

  if (matches.length > 1) {
    return {
      environment: null,
      code: 'environment-ambiguous',
      warning: 'Multiple environments had the same exact Dataverse hostname match.',
    };
  }

  const match = matches[0];
  return {
    environment: {
      id: match.id,
      displayName: match.displayName,
      domainName: match.domainName,
    },
  };
}
