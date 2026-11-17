import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const cleanScript = join(import.meta.dirname, 'clean.ts');

let fixture = '';

/** Writes `contents` to `relativePath` under the fixture, creating the folders on the way. */
function write(relativePath: string, contents = ''): void {
  const path = join(fixture, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

const exists = (relativePath: string): boolean => existsSync(join(fixture, relativePath));

/**
 * Runs scripts/clean.ts the way `pnpm clean` does (Node strips the types), aimed at the fixture.
 * `GIT_CEILING_DIRECTORIES` stops git's upward search at the fixture's parent, so a fixture
 * without its own `.git` is never mistaken for part of some enclosing repository.
 */
function runClean(...flags: string[]): { status: number | null; stdout: string; stderr: string } {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [cleanScript, '--root', fixture, ...flags],
    {
      encoding: 'utf8',
      env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(fixture) },
    },
  );
  return { status, stdout, stderr };
}

/**
 * A scratch workspace in the OS temp directory (never the repository): a git repository whose
 * `.gitignore` covers four clean targets, plus a `.turbo` folder that matches a target pattern but is
 * not ignored here, and a source file that must always survive.
 */
beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), 'nextcalc-clean-'));
  execFileSync('git', ['init', '--quiet', fixture]);
  write('pnpm-workspace.yaml', 'packages:\n  - apps/*\n');
  write(
    '.gitignore',
    ['node_modules/', 'apps/web/public/sw.js', 'apps/web/public/swe-worker*', 'coverage/', ''].join(
      '\n',
    ),
  );
  write('node_modules/pkg/index.js');
  write('coverage/lcov.info');
  write('apps/web/public/sw.js');
  write('apps/web/public/swe-worker-x.js');
  write('apps/web/src/index.ts');
  write('.turbo/run.log');
});

afterEach(() => {
  rmSync(fixture, { recursive: true, force: true });
});

const IGNORED_TARGETS = [
  'node_modules',
  'coverage',
  'apps/web/public/sw.js',
  'apps/web/public/swe-worker-x.js',
];

describe('scripts/clean.ts', () => {
  it('removes the git-ignored targets, including the Serwist worker chunk, and keeps source', () => {
    const { status, stdout } = runClean();

    expect(status).toBe(0);
    for (const target of IGNORED_TARGETS) {
      expect(stdout).toContain(`remove ${target}\n`);
      expect(exists(target)).toBe(false);
    }
    expect(exists('apps/web/src/index.ts')).toBe(true);
    expect(exists('pnpm-workspace.yaml')).toBe(true);
    expect(stdout).toContain(`removed ${IGNORED_TARGETS.length} path(s)`);
  });

  it('skips a target-shaped path that git does not ignore and says so', () => {
    const { status, stdout } = runClean();

    expect(status).toBe(0);
    expect(stdout).toContain('skip .turbo (not git-ignored)');
    expect(exists('.turbo/run.log')).toBe(true);
  });

  it('deletes nothing with --dry-run, and still reports the skipped target', () => {
    const { status, stdout } = runClean('--dry-run');

    expect(status).toBe(0);
    for (const target of IGNORED_TARGETS) {
      expect(stdout).toContain(`would remove ${target}\n`);
      expect(exists(target)).toBe(true);
    }
    expect(stdout).toContain('skip .turbo (not git-ignored)');
    expect(stdout).toContain(`would remove ${IGNORED_TARGETS.length} path(s)`);
  });

  it('refuses a root without pnpm-workspace.yaml and deletes nothing', () => {
    rmSync(join(fixture, 'pnpm-workspace.yaml'));

    const { status, stderr } = runClean();

    expect(status).not.toBe(0);
    expect(stderr).toContain('refusing to clean');
    expect(stderr).toContain('pnpm-workspace.yaml');
    for (const target of IGNORED_TARGETS) expect(exists(target)).toBe(true);
  });

  it('refuses a root outside a git work tree and deletes nothing', () => {
    rmSync(join(fixture, '.git'), { recursive: true, force: true });

    const { status, stderr } = runClean();

    expect(status).not.toBe(0);
    expect(stderr).toContain('not a git work tree?');
    for (const target of IGNORED_TARGETS) expect(exists(target)).toBe(true);
  });

  it('skips an ignored folder that holds a force-added file, so tracked files survive', () => {
    execFileSync('git', ['-C', fixture, 'add', '--force', 'node_modules/pkg/index.js']);

    const { status, stdout } = runClean();

    expect(status).toBe(0);
    expect(stdout).toContain('skip node_modules (not git-ignored)');
    expect(exists('node_modules/pkg/index.js')).toBe(true);
    expect(exists('coverage')).toBe(false);
  });
});
