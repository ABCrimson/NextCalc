/**
 * Run with: pnpm exec tsx --test scripts/env.test.ts (from packages/database).
 * Pins the precedence the database scripts and prisma.config.ts rely on. Env files
 * are temp files outside the repository; process.env keys the tests set are restored.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { DATABASE_ENV_FILES, loadDatabaseEnv } from './env';

describe('DATABASE_ENV_FILES', () => {
  it('lists apps/web/.env.local, the root .env, then packages/database/.env', () => {
    const repoRoot = path.join(import.meta.dirname, '..', '..', '..');
    assert.deepEqual(
      DATABASE_ENV_FILES.map((file) => path.relative(repoRoot, file)),
      [path.join('apps', 'web', '.env.local'), '.env', path.join('packages', 'database', '.env')],
    );
  });
});

describe('loadDatabaseEnv', () => {
  const key = 'NEXTCALC_ENV_TEST_KEY';
  const otherKey = 'NEXTCALC_ENV_TEST_OTHER';
  let dir: string;

  const writeEnv = (name: string, content: string): string => {
    const file = path.join(dir, name);
    writeFileSync(file, content);
    return file;
  };

  before(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'database-env-'));
  });

  afterEach(() => {
    delete process.env[key];
    delete process.env[otherKey];
  });

  after(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('lets the first file win over a later file', () => {
    const first = writeEnv('first.env', `${key}=first\n`);
    const second = writeEnv('second.env', `${key}=second\n${otherKey}=second-only\n`);
    loadDatabaseEnv([first, second]);
    assert.equal(process.env[key], 'first');
    assert.equal(process.env[otherKey], 'second-only');
  });

  it('never overrides a variable that is already set', () => {
    process.env[key] = 'shell';
    const file = writeEnv('shell.env', `${key}=file\n`);
    loadDatabaseEnv([file]);
    assert.equal(process.env[key], 'shell');
  });

  it('skips a missing file and still loads the files after it', () => {
    const file = writeEnv('after-missing.env', `${key}=loaded\n`);
    loadDatabaseEnv([path.join(dir, 'missing.env'), file]);
    assert.equal(process.env[key], 'loaded');
  });

  it('drops a leading byte-order mark instead of keeping it in the first key', () => {
    const file = writeEnv('bom.env', `\uFEFF${key}=with-bom\n`);
    loadDatabaseEnv([file]);
    assert.equal(process.env[key], 'with-bom');
  });

  it('rethrows an error that is not ENOENT', () => {
    // A directory is not a readable env file: Node 26.14.0 on Windows throws EISDIR for it. The
    // assertion pins only the contract (a code other than ENOENT), not the code a Node version picks.
    const folder = path.join(dir, 'folder.env');
    mkdirSync(folder);
    assert.throws(
      () => loadDatabaseEnv([folder]),
      (error: unknown) => error instanceof Error && 'code' in error && error.code !== 'ENOENT',
    );
  });
});
