import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import nextConfig from './next.config';

const PUBLIC_DIR = resolve(import.meta.dirname, 'public');

// A source that holds one of the characters path matching treats as special
// (`(`, `)`, `{`, `}`, `:`, `*`, `+`, `?`: a parameter, a modifier or a regex,
// next/dist/docs/app/api-reference/config/next-config-js/headers.md, "Path
// Matching") can match a path with no file behind it.
const isPattern = (source: string): boolean => /[(){}:*+?]/.test(source);

describe('next.config.ts headers()', () => {
  it('pairs an immutable Cache-Control only with an exact source that names a file in public/', async () => {
    const entries = (await nextConfig.headers?.()) ?? [];
    const immutable = entries.filter((entry) =>
      entry.headers.some(
        ({ key, value }) => key.toLowerCase() === 'cache-control' && value.includes('immutable'),
      ),
    );
    const offenders = immutable
      .filter(({ source }) => isPattern(source) || !existsSync(resolve(PUBLIC_DIR, `.${source}`)))
      .map(({ source }) => source);
    expect(offenders).toEqual([]);
  });
});
