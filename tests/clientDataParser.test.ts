import { describe, expect, it } from 'vitest';
import { parseClientData } from '../src/services/clientDataParser';

const connectionReferences = {
  shared_dataverse: {
    runtimeSource: 'embedded',
    connection: { connectionReferenceLogicalName: 'new_shared_dataverse' },
    api: { name: 'shared_commondataserviceforapps' },
  },
  shared_office365: { api: { name: 'shared_office365' } },
};

function clientData(actions: Record<string, unknown>, triggers: Record<string, unknown> = {}): string {
  return JSON.stringify({ properties: { connectionReferences, definition: { triggers, actions } } });
}

describe('parseClientData', () => {
  it('extracts triggers, actions, connectors, connection references, and operation IDs', () => {
    const parsed = parseClientData(clientData({
      List_rows: {
        type: 'OpenApiConnection',
        inputs: { host: {
          apiId: '/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps',
          connectionName: 'shared_dataverse',
          operationId: 'ListRecords',
        } },
      },
    }, {
      When_email_arrives: {
        type: 'OpenApiConnectionNotification',
        inputs: { host: { connectionName: 'shared_office365', operationId: 'OnNewEmail' } },
      },
    }));

    expect(parsed).toMatchObject({
      status: 'complete', actionCount: 1, triggerCount: 1, skippedActionRecords: 0,
      connectionReferences: ['shared_dataverse', 'shared_office365'],
      trigger: {
        name: 'When_email_arrives', connectorId: 'shared_office365',
        connectionReference: 'shared_office365', operationId: 'OnNewEmail',
      },
    });
    expect(parsed.actions[0]).toMatchObject({
      name: 'List_rows', connectorId: 'shared_commondataserviceforapps',
      connectionReference: 'shared_dataverse', operationId: 'ListRecords', isTrigger: false,
    });
    expect(parsed.connectors).toEqual(expect.arrayContaining([
      expect.objectContaining({ connectorId: 'shared_commondataserviceforapps', actionCount: 1, triggerCount: 0 }),
      expect.objectContaining({ connectorId: 'shared_office365', actionCount: 0, triggerCount: 1 }),
    ]));
  });

  it('walks nested scope, condition, else, case, and default action collections', () => {
    const parsed = parseClientData(clientData({
      Scope: {
        type: 'Scope',
        actions: {
          Compose: { type: 'Compose' },
          Condition: {
            type: 'If',
            actions: { Send_yes: { type: 'OpenApiConnection', inputs: { host: { connectionName: 'shared_office365', operationId: 'SendEmailV2' } } } },
            else: { actions: { Send_no: { type: 'OpenApiConnection', inputs: { host: { connectionName: 'shared_office365', operationId: 'SendEmailV2' } } } } },
          },
          Switch: {
            type: 'Switch',
            cases: { One: { actions: { Case_action: { type: 'Compose' } } } },
            default: { actions: { Default_action: { type: 'Compose' } } },
          },
        },
      },
    }));

    expect(parsed.actions.map((action) => action.name)).toEqual([
      'Scope', 'Compose', 'Condition', 'Send_yes', 'Send_no', 'Switch', 'Default_action', 'Case_action',
    ]);
    expect(parsed.actionCount).toBe(8);
    expect(parsed.connectors).toEqual([
      expect.objectContaining({ connectorId: 'shared_office365', actionCount: 2 }),
    ]);
  });

  it('returns a per-flow partial result for malformed JSON', () => {
    const parsed = parseClientData('{not-json');
    expect(parsed).toMatchObject({ status: 'partial', actionCount: 0, triggerCount: 0, skippedActionRecords: 1 });
    expect(parsed.warnings).toContain('The flow clientdata definition was missing or malformed.');
  });

  it('preserves valid actions while marking malformed nested definitions partial', () => {
    const parsed = parseClientData(clientData({
      Valid: { type: 'Compose' },
      Invalid: null,
      Broken_scope: { type: 'Scope', actions: ['not', 'an', 'object'] },
    }));
    expect(parsed.status).toBe('partial');
    expect(parsed.actions.map((action) => action.name)).toEqual(['Valid', 'Broken_scope']);
    expect(parsed.skippedActionRecords).toBe(2);
  });
});
