import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildEnv, stackEnv } from '../../lib/stack-env';
import { formatVersion, STACK_MANIFEST_KEYS } from '../../lib/stack-versions';
import { ROOT_LAYOUT } from '../../scripts/root-layout';

/**
 * Guards the homepage hero badges against version drift.
 *
 * History: the badges were hardcoded JSX literals and shipped "TypeScript 6.0"
 * / "Tailwind 4.3.2" to production while the manifest had moved on. No existing
 * gate could catch it — a stale string typechecks, lints and passes every test.
 * These tests close that hole.
 */

const WEB_ROOT = resolve(import.meta.dirname, '../..');

// JSON.parse returns any; each read below is typed by annotating its const, never by a cast.
const pkg: {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
} = JSON.parse(readFileSync(resolve(WEB_ROOT, 'package.json'), 'utf8'));

const pin = (name: string): string | undefined =>
  pkg.dependencies[name] ?? pkg.devDependencies[name];

/** The `version` field of the installed package's own manifest. */
const installedVersion = (name: string): string => {
  const manifest: { version: string } = JSON.parse(
    readFileSync(resolve(WEB_ROOT, 'node_modules', name, 'package.json'), 'utf8'),
  );
  return manifest.version;
};

describe('formatVersion', () => {
  it('keeps a stable pin verbatim, patch included', () => {
    expect(formatVersion('4.3.3')).toBe('4.3.3');
    expect(formatVersion('19.2.0')).toBe('19.2.0');
  });

  it('collapses a prerelease pin to major.minor-channel', () => {
    expect(formatVersion('7.1.0-dev.20260826.1')).toBe('7.1-dev');
    expect(formatVersion('19.3.0-canary-a1124489-20260826')).toBe('19.3-canary');
    expect(formatVersion('16.4.0-canary.9')).toBe('16.4-canary');
    expect(formatVersion('5.0.0-rc.2')).toBe('5.0-rc');
    expect(formatVersion('8.0.0-beta.3')).toBe('8.0-beta');
  });

  it('never claims a prerelease is stable', () => {
    for (const raw of ['7.1.0-dev.20260826.1', '16.4.0-canary.9', '5.0.0-rc.2']) {
      expect(formatVersion(raw)).toMatch(/-(dev|canary|rc|beta|alpha)$/);
    }
  });

  it('degrades safely on missing or unparseable input', () => {
    expect(formatVersion(undefined)).toBe('');
    expect(formatVersion('')).toBe('');
    expect(formatVersion('workspace:*')).toBe('workspace:*');
  });
});

describe('badge wiring', () => {
  const envName = (badge: string) =>
    `NEXT_PUBLIC_STACK_${badge.toUpperCase()}` as keyof typeof stackEnv;

  it('sources every badge from a dependency that actually exists', () => {
    for (const [badge, manifestKey] of Object.entries(STACK_MANIFEST_KEYS)) {
      expect(
        pin(manifestKey),
        `${badge} -> ${manifestKey} missing from package.json`,
      ).toBeDefined();
    }
  });

  it('injects each badge from the installed version of its documented manifest key', () => {
    for (const [badge, manifestKey] of Object.entries(STACK_MANIFEST_KEYS)) {
      // The manifest holds either the exact version or a `catalog:` specifier
      // (the versions then live in pnpm-workspace.yaml); the badge never shows
      // the specifier, only the installed package's own version.
      const specifier = pin(manifestKey);
      expect(
        specifier === installedVersion(manifestKey) || specifier?.startsWith('catalog:'),
        `${manifestKey} specifier ${specifier}`,
      ).toBe(true);
      expect(stackEnv[envName(badge)], `${badge} env value`).toBe(installedVersion(manifestKey));
    }
  });

  it('every badge value is a version, never a specifier such as catalog:', () => {
    for (const [name, value] of Object.entries(stackEnv)) {
      expect(value, name).toMatch(/^\d+\.\d+\.\d+/);
    }
  });

  it('defines exactly one env name per badge', () => {
    expect(Object.keys(stackEnv).sort()).toEqual(
      Object.keys(STACK_MANIFEST_KEYS)
        .map((badge) => envName(badge))
        .sort(),
    );
  });

  it('the client module reads the env names that stackEnv defines', async () => {
    for (const [name, value] of Object.entries(stackEnv)) vi.stubEnv(name, value);
    vi.resetModules();
    try {
      const fresh = await import('../../lib/stack-versions');
      for (const [badge, manifestKey] of Object.entries(STACK_MANIFEST_KEYS)) {
        expect(fresh.STACK_VERSIONS[badge as keyof typeof fresh.STACK_VERSIONS]).toBe(
          formatVersion(installedVersion(manifestKey)),
        );
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('next.config.ts spreads stackEnv into its env option', () => {
    const nextConfig = readFileSync(resolve(WEB_ROOT, 'next.config.ts'), 'utf8');
    expect(nextConfig).toContain('...stackEnv');
  });

  it('buildEnv holds only the ISO build date, and next.config.ts spreads it', () => {
    expect(Object.keys(buildEnv)).toEqual(['BUILD_DATE']);
    expect(new Date(buildEnv.BUILD_DATE).toISOString()).toBe(buildEnv.BUILD_DATE);
    const nextConfig = readFileSync(resolve(WEB_ROOT, 'next.config.ts'), 'utf8');
    expect(nextConfig).toContain('...buildEnv');
  });
});

describe('no hardcoded versions in user-facing copy', () => {
  const HOMEPAGE = resolve(WEB_ROOT, 'app/[locale]/page.tsx');
  const LAYOUT = resolve(WEB_ROOT, ROOT_LAYOUT);
  const VERSION_LITERAL = /(TypeScript|Tailwind|React|Next\.js|Turbopack)\s+v?\d+\.\d+/g;

  it('the SEO metadata never hardcodes a stack version literal', () => {
    // layout.tsx feeds search results and social cards — it shipped "Next.js 16.2.0"
    // while 16.4 canary was live, invisible to every gate.
    const offenders = [...readFileSync(LAYOUT, 'utf8').matchAll(VERSION_LITERAL)].map((m) => m[0]);
    expect(
      offenders,
      `Hardcoded version literal(s) in ${ROOT_LAYOUT}: ${offenders.join(', ')}. ` +
        'Build the string from STACK_VERSIONS instead.',
    ).toEqual([]);
  });

  it('no locale message hardcodes a stack version literal', () => {
    const dir = resolve(WEB_ROOT, 'messages');
    const offenders: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      for (const m of readFileSync(resolve(dir, file), 'utf8').matchAll(VERSION_LITERAL)) {
        offenders.push(`${file}: ${m[0]}`);
      }
    }
    expect(
      offenders,
      `Hardcoded version literal(s) in messages/: ${offenders.join(', ')}. ` +
        'Translation copy must not carry version numbers — they go stale in every language at once.',
    ).toEqual([]);
  });

  it('the hero subtitle uses rich-text TAGS, not simple arguments', () => {
    // next-intl only accepts a function for a <tag>. When the message used {react}
    // and the code passed a function, the value rendered as NOTHING and the live
    // sentence read "powered by  + " with two blank gaps.
    const dir = resolve(WEB_ROOT, 'messages');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const messages: { home?: { hero?: { subtitle?: string } } } = JSON.parse(
        readFileSync(resolve(dir, file), 'utf8'),
      );
      const subtitle = messages.home?.hero?.subtitle ?? '';
      expect(subtitle, `${file} hero.subtitle must not use {react}`).not.toMatch(/\{react\}/);
      expect(subtitle, `${file} hero.subtitle must not use {nextjs}`).not.toMatch(/\{nextjs\}/);
      expect(subtitle, `${file} hero.subtitle must use <react> tag`).toMatch(/<react>/);
      expect(subtitle, `${file} hero.subtitle must use <nextjs> tag`).toMatch(/<nextjs>/);
    }
  });

  it('the homepage never hardcodes a stack version literal', () => {
    const source = readFileSync(HOMEPAGE, 'utf8');
    const offenders = [...source.matchAll(VERSION_LITERAL)].map((m) => m[0]);

    expect(
      offenders,
      `Hardcoded version literal(s) in app/[locale]/page.tsx: ${offenders.join(', ')}. ` +
        'Render STACK_VERSIONS from lib/stack-versions.ts instead — hardcoded strings ' +
        'silently shipped a stale major version to production once already.',
    ).toEqual([]);
  });

  it('the homepage renders the derived constants', () => {
    const source = readFileSync(HOMEPAGE, 'utf8');
    for (const key of Object.keys(STACK_MANIFEST_KEYS)) {
      expect(source).toContain(`STACK_VERSIONS.${key}`);
    }
  });
});
