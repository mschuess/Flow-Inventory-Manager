import { validateFlowActionContinuation, type FlowActionContinuation } from './continuation';

export type FlowActionPageParseResult<T> =
  | { ok: true; page: { items: T[]; continuation: FlowActionContinuation | null; noContent: boolean } }
  | { ok: false; error: string };

const unsupportedFields = ['@odata.nextLink', '@odata.nextlink', 'continuationLink', 'continuationToken', 'nextPageToken'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseFlowActionCollectionPage<T = unknown>(
  response: unknown,
  environmentId: string,
  workflowId: string,
): FlowActionPageParseResult<T> {
  if (response === null || response === undefined) {
    return { ok: true, page: { items: [], continuation: null, noContent: true } };
  }
  if (!isRecord(response) || !Array.isArray(response.value)) {
    return { ok: false, error: 'The Flow Actions response did not contain a value array.' };
  }
  const unsupported = unsupportedFields.filter((field) => Object.prototype.hasOwnProperty.call(response, field));
  const hasNextLink = Object.prototype.hasOwnProperty.call(response, 'nextLink');
  if (unsupported.length) {
    return { ok: false, error: hasNextLink ? 'The Flow Actions response contained conflicting continuation fields.' : 'The Flow Actions response contained unsupported continuation metadata.' };
  }
  let continuation: FlowActionContinuation | null = null;
  if (hasNextLink) {
    const validated = validateFlowActionContinuation(response.nextLink, environmentId, workflowId);
    if (!validated.ok) return validated;
    continuation = validated.continuation;
  }
  return { ok: true, page: { items: response.value as T[], continuation, noContent: false } };
}
