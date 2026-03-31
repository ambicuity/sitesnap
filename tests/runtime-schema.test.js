import { describe, expect, it } from 'vitest';
import { MESSAGE_TYPES } from '../src/shared/constants.js';
import { isSupportedMessageType } from '../src/shared/runtime.js';

describe('runtime schema support', () => {
  it('accepts known message types', () => {
    expect(isSupportedMessageType(MESSAGE_TYPES.GET_CONTEXT)).toBe(true);
    expect(isSupportedMessageType(MESSAGE_TYPES.EDITOR_INIT)).toBe(true);
    expect(isSupportedMessageType(MESSAGE_TYPES.STYLE_SET)).toBe(true);
    expect(isSupportedMessageType(MESSAGE_TYPES.SELECTION_STYLE_SET)).toBe(true);
    expect(isSupportedMessageType(MESSAGE_TYPES.HISTORY_STEP)).toBe(true);
  });

  it('rejects unknown message types', () => {
    expect(isSupportedMessageType('UNKNOWN_TYPE')).toBe(false);
    expect(isSupportedMessageType(null)).toBe(false);
  });
});
