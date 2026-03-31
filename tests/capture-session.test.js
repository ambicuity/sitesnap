import { describe, expect, test } from 'vitest';
import * as captureSession from '../src/shared/capture-session.js';

describe('capture-session module contract', () => {
  test('is a placeholder with no adaptive exports in capture engine mode', () => {
    expect(Object.keys(captureSession)).toEqual([]);
  });
});
