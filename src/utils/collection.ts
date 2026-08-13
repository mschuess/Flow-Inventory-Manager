export type ParseResult<T> =
  | { ok: true; value: T[]; hasMore: boolean; noContent: boolean }
  | { ok: false; error: string };

interface CollectionParserOptions {
  allowNoContent?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasContinuation(response: Record<string, unknown>): boolean {
  return ['@odata.nextLink', '@odata.nextlink', 'nextLink'].some((key) => {
    const value = response[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
}

export function parseCollectionResponse<T = unknown>(
  response: unknown,
  options: CollectionParserOptions = {},
): ParseResult<T> {
  if (response === null || response === undefined) {
    return options.allowNoContent
      ? { ok: true, value: [], hasMore: false, noContent: true }
      : { ok: false, error: 'The API returned no collection response.' };
  }

  if (!isRecord(response)) {
    return { ok: false, error: 'The API response was not an object.' };
  }

  if (!Object.prototype.hasOwnProperty.call(response, 'value')) {
    return { ok: false, error: 'The API response did not contain a value collection.' };
  }

  if (!Array.isArray(response.value)) {
    return { ok: false, error: 'The API response value was not an array.' };
  }

  return {
    ok: true,
    value: response.value as T[],
    hasMore: hasContinuation(response),
    noContent: false,
  };
}
