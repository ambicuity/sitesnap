import { describe, expect, test } from 'vitest';
import { buildLocalSuggestions, normalizeRemoteSuggestions } from '../src/shared/agent.js';

describe('buildLocalSuggestions', () => {
  test('returns high severity suggestion for risky patterns', () => {
    const suggestions = buildLocalSuggestions({
      hostname: 'example.com',
      title: 'Urgent wire transfer request',
      url: 'https://example.com/security',
      signals: { hasFormFields: false, paragraphCount: 2, suspiciousFormCount: 0 }
    });

    expect(suggestions[0].id).toBe('security-check');
    expect(suggestions[0].severity).toBe('high');
  });

  test('returns a fallback suggestion when no signals match', () => {
    const suggestions = buildLocalSuggestions({
      hostname: 'example.com',
      title: 'Home',
      url: 'https://example.com',
      signals: { hasFormFields: false, paragraphCount: 2, suspiciousFormCount: 0 }
    });

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].id).toBe('context-refresh');
  });
});

describe('normalizeRemoteSuggestions', () => {
  test('falls back when remote payload is invalid', () => {
    const fallback = [{ id: 'local', label: 'Local', priority: 70 }];
    expect(normalizeRemoteSuggestions(null, fallback)).toEqual(fallback);
  });

  test('normalizes remote payload shape', () => {
    const result = normalizeRemoteSuggestions(
      [{ label: 'Remote Action', reason: 'Because context.', priority: 90, severity: 'high' }],
      [{ id: 'local', label: 'Local', priority: 70 }]
    );

    expect(result[0].id).toBe('remote-0');
    expect(result[0].severity).toBe('high');
  });
});
