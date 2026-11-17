import { describe, expect, it } from 'vitest';
import { safeCallbackUrl } from './safe-callback';

const ORIGIN = 'https://nextcalc.example';

describe('safeCallbackUrl', () => {
  it('keeps a same-origin path with its query and hash', () => {
    expect(safeCallbackUrl('/de/settings?tab=a#top')).toBe('/de/settings?tab=a#top');
  });

  it('falls back to / when the value is missing or empty', () => {
    expect(safeCallbackUrl(null)).toBe('/');
    expect(safeCallbackUrl(undefined)).toBe('/');
    expect(safeCallbackUrl('')).toBe('/');
  });

  it.each([
    ['protocol-relative', '//evil.example/path'],
    ['slash + backslash (decoded /%5C)', '/\\evil.example'],
    ['backslash + slash', '\\/evil.example'],
    ['double backslash', '\\\\evil.example'],
    ['tab inside the scheme-relative prefix', '/\t/evil.example'],
    ['absolute foreign URL', 'https://evil.example/'],
    ['javascript: URL', 'javascript:alert(1)'],
    ['data: URL', 'data:text/html,<script>alert(1)</script>'],
    ['dot-segment collapsing to //', '/..//evil.example'],
    ['single-dot segment collapsing to //', '/.//evil.example/x'],
    ['encoded dot-segment collapsing to //', '/%2e%2e//evil.example'],
    ['parent segment collapsing to //', '/a/..//evil.example'],
  ])('rejects the %s form', (_label, raw) => {
    expect(safeCallbackUrl(raw)).toBe('/');
    expect(safeCallbackUrl(raw, ORIGIN)).toBe('/');
  });

  it('rejects the decoded value of the ?callbackUrl=/%5Cevil.example query', () => {
    const raw = new URLSearchParams('callbackUrl=/%5Cevil.example').get('callbackUrl');
    expect(raw).toBe('/\\evil.example');
    expect(safeCallbackUrl(raw)).toBe('/');
  });

  it('keeps a still-encoded %5C inside the path, which stays same-origin', () => {
    expect(safeCallbackUrl('/%5Cevil.example')).toBe('/%5Cevil.example');
  });

  it('accepts an absolute URL on the given origin and returns its path', () => {
    expect(safeCallbackUrl(`${ORIGIN}/en/profile?x=1#y`, ORIGIN)).toBe('/en/profile?x=1#y');
  });

  it('rejects an absolute URL when no origin is given', () => {
    expect(safeCallbackUrl(`${ORIGIN}/en/profile`)).toBe('/');
  });

  it('rejects a lookalike origin', () => {
    expect(safeCallbackUrl('https://nextcalc.example.evil.example/', ORIGIN)).toBe('/');
  });
});
