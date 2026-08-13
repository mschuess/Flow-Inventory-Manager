import { POWER_PLATFORM_API_HOST, POWER_PLATFORM_API_VERSION } from './constants';

export interface PageContinuation {
  kind: 'absolute-url';
  value: string;
}

export interface FlowActionContinuation {
  kind: 'absolute-url';
  value: string;
}

export type ContinuationValidationResult =
  | { ok: true; continuation: PageContinuation; requestPath: string; identity: string }
  | { ok: false; error: string };

export function validateCloudFlowContinuation(
  value: unknown,
  environmentId: string,
): ContinuationValidationResult {
  if (typeof value !== 'string') {
    return { ok: false, error: 'The nextLink continuation was not a string.' };
  }
  if (!value.trim()) {
    return { ok: false, error: 'The nextLink continuation was empty.' };
  }
  if (value !== value.trim()) {
    return { ok: false, error: 'The nextLink continuation contained surrounding whitespace.' };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'The nextLink continuation was not an absolute URL.' };
  }

  if (url.protocol !== 'https:') {
    return { ok: false, error: 'The nextLink continuation did not use HTTPS.' };
  }
  if (url.hostname.toLowerCase() !== POWER_PLATFORM_API_HOST || url.port) {
    return { ok: false, error: 'The nextLink continuation used an unexpected host.' };
  }
  if (url.username || url.password) {
    return { ok: false, error: 'The nextLink continuation contained embedded credentials.' };
  }
  if (url.hash) {
    return { ok: false, error: 'The nextLink continuation contained a fragment.' };
  }

  const segments = url.pathname.split('/');
  if (
    segments.length !== 5 ||
    segments[0] !== '' ||
    segments[1] !== 'powerautomate' ||
    segments[2] !== 'environments' ||
    segments[4] !== 'cloudFlows'
  ) {
    return { ok: false, error: 'The nextLink continuation used an unexpected service route.' };
  }

  let continuationEnvironmentId: string;
  try {
    continuationEnvironmentId = decodeURIComponent(segments[3]);
  } catch {
    return { ok: false, error: 'The nextLink continuation contained an invalid environment ID.' };
  }
  if (continuationEnvironmentId !== environmentId.trim()) {
    return { ok: false, error: 'The nextLink continuation targeted a different environment.' };
  }

  const versions = url.searchParams.getAll('api-version');
  if (versions.length !== 1 || versions[0] !== POWER_PLATFORM_API_VERSION) {
    return { ok: false, error: 'The nextLink continuation used an unexpected API version.' };
  }

  const requestPath = `environments/${segments[3]}/cloudFlows${url.search}`;
  return {
    ok: true,
    continuation: { kind: 'absolute-url', value },
    requestPath,
    identity: url.href,
  };
}

export function continuationIdentity(
  continuation: PageContinuation,
  environmentId: string,
): string {
  const validated = validateCloudFlowContinuation(continuation.value, environmentId);
  if (!validated.ok) throw new Error(validated.error);
  return validated.identity;
}

export function validateFlowActionContinuation(
  value: unknown,
  environmentId: string,
  workflowId: string,
): ContinuationValidationResult {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
    return { ok: false, error: 'The Flow Actions nextLink was not a non-empty trimmed string.' };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'The Flow Actions nextLink was not an absolute URL.' };
  }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== POWER_PLATFORM_API_HOST || url.port) {
    return { ok: false, error: 'The Flow Actions nextLink used an unexpected protocol or host.' };
  }
  if (url.username || url.password || url.hash) {
    return { ok: false, error: 'The Flow Actions nextLink contained credentials or a fragment.' };
  }
  const segments = url.pathname.split('/');
  if (
    segments.length !== 5 || segments[0] !== '' || segments[1] !== 'powerautomate' ||
    segments[2] !== 'environments' || segments[4] !== 'flowActions'
  ) {
    return { ok: false, error: 'The Flow Actions nextLink used an unexpected service route.' };
  }
  let continuationEnvironmentId: string;
  try {
    continuationEnvironmentId = decodeURIComponent(segments[3]);
  } catch {
    return { ok: false, error: 'The Flow Actions nextLink contained an invalid environment ID.' };
  }
  if (continuationEnvironmentId !== environmentId.trim()) {
    return { ok: false, error: 'The Flow Actions nextLink targeted a different environment.' };
  }
  const versions = url.searchParams.getAll('api-version');
  const workflows = url.searchParams.getAll('workflowId');
  if (versions.length !== 1 || versions[0] !== POWER_PLATFORM_API_VERSION) {
    return { ok: false, error: 'The Flow Actions nextLink used an unexpected API version.' };
  }
  if (workflows.length !== 1 || workflows[0] !== workflowId.trim()) {
    return { ok: false, error: 'The Flow Actions nextLink targeted a different workflow.' };
  }
  return {
    ok: true,
    continuation: { kind: 'absolute-url', value },
    requestPath: `environments/${segments[3]}/flowActions${url.search}`,
    identity: url.href,
  };
}
