import { describe, expect, it } from 'vitest';
import { parseCloudFlowCollectionPage } from '../src/api/collectionParser';
import { continuationIdentity } from '../src/api/continuation';
import { parseCollectionResponse } from '../src/utils/collection';

const environmentId = 'env-1';
const nextLink = 'https://api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01&%24skiptoken=opaque%2Bvalue';

describe('parseCloudFlowCollectionPage', () => {
  it('parses a page without a continuation', () => {
    expect(parseCloudFlowCollectionPage({ value: [{ id: 'one' }] }, environmentId)).toEqual({
      ok: true,
      page: { items: [{ id: 'one' }], continuation: null, noContent: false },
    });
  });
  it('accepts the documented nextLink absolute URL', () => {
    expect(parseCloudFlowCollectionPage({ value: [], nextLink }, environmentId)).toMatchObject({
      ok: true,
      page: { continuation: { kind: 'absolute-url', value: nextLink } },
    });
  });
  it('accepts a no-content bridge result as an empty final page', () => {
    expect(parseCloudFlowCollectionPage(undefined, environmentId)).toEqual({
      ok: true,
      page: { items: [], continuation: null, noContent: true },
    });
  });
  it.each(['', 42])('rejects malformed nextLink value %j', (value) => {
    expect(parseCloudFlowCollectionPage({ value: [], nextLink: value }, environmentId)).toMatchObject({ ok: false });
  });
  it.each(['@odata.nextLink', '@odata.nextlink', 'continuationLink', 'continuationToken', 'nextPageToken'])('rejects unsupported continuation field %s', (field) => {
      expect(parseCloudFlowCollectionPage({ value: [], [field]: nextLink }, environmentId)).toMatchObject({ ok: false });
    });
  it('rejects conflicting continuation fields', () => {
    expect(parseCloudFlowCollectionPage({ value: [], nextLink, continuationLink: nextLink }, environmentId)).toMatchObject({ ok: false });
  });
  it.each([
    'http://api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01',
    'https://user:pass@api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01',
    'https://api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01#fragment',
    '//api.powerplatform.com/powerautomate/environments/env-1/cloudFlows?api-version=2024-10-01',
  ])('rejects unsafe absolute URL %s', (value) => {
    expect(parseCloudFlowCollectionPage({ value: [], nextLink: value }, environmentId)).toMatchObject({ ok: false });
  });
  it('rejects the wrong host', () => {
    expect(parseCloudFlowCollectionPage({ value: [], nextLink: nextLink.replace('api.powerplatform.com', 'example.com') }, environmentId)).toMatchObject({ ok: false });
  });
  it.each([
    nextLink.replace('/powerautomate/', '/environmentmanagement/'),
    nextLink.replace('/env-1/', '/env-2/'),
    nextLink.replace('/cloudFlows', '/../cloudFlows'),
  ])('rejects a wrong environment or service route', (value) => {
    expect(parseCloudFlowCollectionPage({ value: [], nextLink: value }, environmentId)).toMatchObject({ ok: false });
  });
  it('produces a stable identity for repeated continuation detection', () => {
    const parsed = parseCloudFlowCollectionPage({ value: [], nextLink }, environmentId);
    if (!parsed.ok || !parsed.page.continuation) throw new Error('Expected continuation');
    expect(continuationIdentity(parsed.page.continuation, environmentId)).toBe(
      continuationIdentity(parsed.page.continuation, environmentId),
    );
  });
});

describe('parseCollectionResponse', () => {
  it('continues to validate environment-list collection responses', () => {
    expect(parseCollectionResponse({ value: [] })).toMatchObject({ ok: true, value: [] });
    expect(parseCollectionResponse({})).toMatchObject({ ok: false });
  });
});
