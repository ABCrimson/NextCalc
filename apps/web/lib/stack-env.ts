import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Build-time `env` maps: the homepage hero badges (`stackEnv`) and the
 * build's own date (`buildEnv`).
 *
 * next.config.ts spreads both into its `env` option, so Next.js inlines
 * each value as a string literal (no package.json ever reaches the client
 * bundle). lib/stack-versions.ts reads the same names and formats them for
 * display. Node-only: this module runs while the config loads, never in the
 * browser.
 *
 * Each version is the `version` field of the installed package's own
 * package.json (node_modules/<name>), not the manifest specifier: the manifest
 * holds `catalog:` for the dependencies on the pnpm catalog, and the specifier
 * is not a version. Config load throws when a package is not installed or its
 * version is not a semver, so a build cannot ship a specifier or a blank badge.
 */

const WEB_ROOT = resolve(import.meta.dirname, '..');

/** The installed version of a dependency, read from its own manifest. */
function installedVersion(name: string): string {
  const manifest = resolve(WEB_ROOT, 'node_modules', name, 'package.json');
  let version: unknown;
  try {
    // JSON.parse returns any; the annotation types the read and the guard below narrows it.
    const parsed: { version?: unknown } = JSON.parse(readFileSync(manifest, 'utf8'));
    version = parsed.version;
  } catch (cause) {
    throw new Error(`stack badge: cannot read the installed ${name} manifest at ${manifest}`, {
      cause,
    });
  }
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version)) {
    throw new Error(
      `stack badge: installed ${name} has no semver version in ${manifest} (got ${JSON.stringify(version)})`,
    );
  }
  return version;
}

export const stackEnv = {
  NEXT_PUBLIC_STACK_TYPESCRIPT: installedVersion('typescript'),
  NEXT_PUBLIC_STACK_TAILWIND: installedVersion('tailwindcss'),
  NEXT_PUBLIC_STACK_REACT: installedVersion('react'),
  NEXT_PUBLIC_STACK_NEXT: installedVersion('next'),
} as const;

/**
 * The build's own date, read once when next.config.ts loads. app/sitemap.ts
 * uses it as `lastModified`, so the sitemap reads no clock at render and stays
 * a static route. Kept apart from stackEnv, whose contract tests require one
 * semver value per badge (test/contracts/stack-versions.test.ts).
 */
export const buildEnv = {
  BUILD_DATE: new Date().toISOString(),
} as const;
