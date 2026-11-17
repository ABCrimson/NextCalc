import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  copyShareUrl,
  createShareUrl,
  decodeCalculation,
  encodeCalculation,
  parseShareParams,
  shareViaWebAPI,
} from './share';

// Chosen so the JSON bytes produce '+' and '/' in standard base64.
const tricky = {
  expression: '>>>???~~~ ü€ 𝔽',
  config: { f: '>>>???~~~', n: [1, 2, 3] },
} as const;

describe('share base64url payload', () => {
  it('encodes without +, /, or = and round-trips non-ASCII', () => {
    const encoded = encodeCalculation(tricky);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCalculation(encoded)).toEqual(tricky);
  });

  it('survives a URLSearchParams round trip via createShareUrl', () => {
    const url = new URL(createShareUrl(tricky));
    const parsed = parseShareParams(url.searchParams);
    expect(parsed.format).toBe('base64');
    if (parsed.format === 'base64') expect(parsed.data).toEqual(tricky);
  });

  it('still decodes legacy standard-base64 links', () => {
    const legacy = btoa(encodeURIComponent(JSON.stringify(tricky)));
    expect(decodeCalculation(legacy)).toEqual(tricky);
  });

  it('decodes legacy links without + or /', () => {
    const p = { expression: 'sin(x)', config: {} };
    const legacy = btoa(encodeURIComponent(JSON.stringify(p)));
    expect(legacy).not.toMatch(/[+/]/);
    expect(decodeCalculation(legacy)).toEqual(p);
  });

  it('returns null for malformed input', () => {
    expect(decodeCalculation('!!!not base64!!!')).toBeNull();
    expect(decodeCalculation('')).toBeNull();
  });
});

describe('clipboard and Web Share', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('copyShareUrl reports clipboard failure', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    expect(await copyShareUrl({ expression: '1+1' })).toBe(false);
  });

  it('shareViaWebAPI returns false on AbortError and true on success', async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
      .mockResolvedValueOnce(undefined);
    vi.stubGlobal('navigator', { share });
    expect(await shareViaWebAPI({ expression: '1+1' })).toBe(false);
    expect(await shareViaWebAPI({ expression: '1+1' })).toBe(true);
  });
});
