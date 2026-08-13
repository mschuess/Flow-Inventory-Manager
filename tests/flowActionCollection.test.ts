import { describe, expect, it } from 'vitest';
import { parseFlowActionCollectionPage } from '../src/api/flowActionCollectionParser';

const environmentId = 'env-1';
const workflowId = 'workflow-1';
const nextLink = 'https://api.powerplatform.com/powerautomate/environments/env-1/flowActions?workflowId=workflow-1&api-version=2024-10-01&%24skiptoken=two';

describe('parseFlowActionCollectionPage', () => {
  it('parses valid, empty, and no-content collections', () => {
    expect(parseFlowActionCollectionPage({ value: [{ stageName: 'Action' }] }, environmentId, workflowId)).toMatchObject({ ok: true, page: { items: [{ stageName: 'Action' }], continuation: null } });
    expect(parseFlowActionCollectionPage({ value: [] }, environmentId, workflowId)).toMatchObject({ ok: true, page: { items: [] } });
    expect(parseFlowActionCollectionPage(null, environmentId, workflowId)).toEqual({ ok: true, page: { items: [], continuation: null, noContent: true } });
  });
  it('rejects a malformed collection', () => {
    expect(parseFlowActionCollectionPage({ value: {} }, environmentId, workflowId)).toMatchObject({ ok: false });
  });
  it('accepts the confirmed nextLink contract', () => {
    expect(parseFlowActionCollectionPage({ value: [], nextLink }, environmentId, workflowId)).toMatchObject({ ok: true, page: { continuation: { value: nextLink } } });
  });
  it.each(['@odata.nextLink', 'continuationLink', 'continuationToken'])('rejects unsupported field %s', (field) => {
    expect(parseFlowActionCollectionPage({ value: [], [field]: nextLink }, environmentId, workflowId)).toMatchObject({ ok: false });
  });
  it('rejects conflicting continuation fields', () => {
    expect(parseFlowActionCollectionPage({ value: [], nextLink, continuationLink: nextLink }, environmentId, workflowId)).toMatchObject({ ok: false });
  });
  it.each([
    nextLink.replace('api.powerplatform.com', 'example.com'),
    nextLink.replace('/env-1/', '/env-2/'),
    nextLink.replace('workflowId=workflow-1', 'workflowId=workflow-2'),
    nextLink.replace('/flowActions', '/cloudFlows'),
  ])('rejects unsafe continuation %s', (value) => {
    expect(parseFlowActionCollectionPage({ value: [], nextLink: value }, environmentId, workflowId)).toMatchObject({ ok: false });
  });
});
