import {
  validateCloudFlowContinuation,
  type PageContinuation,
} from './continuation';

export interface CollectionPage<T> {
  items: T[];
  continuation: PageContinuation | null;
  noContent: boolean;
}

export type CollectionPageParseResult<T> =
  | { ok: true; page: CollectionPage<T> }
  | { ok: false; error: string };

const unsupportedContinuationFields = [
  '@odata.nextLink',
  '@odata.nextlink',
  'continuationLink',
  'continuationToken',
  'nextPageToken',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseCloudFlowCollectionPage<T = unknown>(
  response: unknown,
  environmentId: string,
): CollectionPageParseResult<T> {
  if (response === null || response === undefined) {
    return { ok: true, page: { items: [], continuation: null, noContent: true } };
  }
  if (!isRecord(response)) {
    return { ok: false, error: 'The cloud-flow response was not an object.' };
  }
  if (!Object.prototype.hasOwnProperty.call(response, 'value')) {
    return { ok: false, error: 'The cloud-flow response did not contain a value collection.' };
  }
  if (!Array.isArray(response.value)) {
    return { ok: false, error: 'The cloud-flow response value was not an array.' };
  }

  const unsupported = unsupportedContinuationFields.filter((field) =>
    Object.prototype.hasOwnProperty.call(response, field),
  );
  const hasNextLink = Object.prototype.hasOwnProperty.call(response, 'nextLink');
  if (unsupported.length > 0) {
    return {
      ok: false,
      error: hasNextLink
        ? `The response contained conflicting continuation fields: nextLink and ${unsupported.join(', ')}.`
        : `The response contained unsupported continuation metadata: ${unsupported.join(', ')}.`,
    };
  }

  let continuation: PageContinuation | null = null;
  if (hasNextLink) {
    const validated = validateCloudFlowContinuation(response.nextLink, environmentId);
    if (!validated.ok) return validated;
    continuation = validated.continuation;
  }

  return {
    ok: true,
    page: {
      items: response.value as T[],
      continuation,
      noContent: false,
    },
  };
}
