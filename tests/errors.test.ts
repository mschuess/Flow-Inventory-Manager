import { describe, expect, it } from 'vitest';
import { getErrorMessage } from '../src/utils/errors';

describe('getErrorMessage', () => {
  it('uses an Error message', () => {
    expect(getErrorMessage(new Error('Connection denied'))).toBe('Connection denied');
  });

  it('uses a string error', () => {
    expect(getErrorMessage('ToolBox unavailable')).toBe('ToolBox unavailable');
  });

  it('uses a safe generic message for unknown values', () => {
    expect(getErrorMessage({ reason: 'internal' })).toBe(
      'An unexpected error occurred while reading the active connection.',
    );
  });
});
