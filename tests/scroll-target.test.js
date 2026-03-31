import { describe, expect, test } from 'vitest';
import * as scrollTarget from '../src/shared/scroll-target.js';

describe('scroll-target module contract', () => {
  test('is a placeholder with no adaptive scorer/retry exports in capture engine mode', () => {
    expect(Object.keys(scrollTarget)).toEqual([]);
  });
});
