/**
 * Run with: pnpm exec tsx --test scripts/seed-env.test.ts (from packages/database).
 * No test touches a database: the Prisma client connects lazily, on the first query.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { isLocalDatabaseUrl, openSeedDatabase } from './seed-env';

describe('isLocalDatabaseUrl', () => {
  it('accepts loopback hosts', () => {
    for (const url of [
      'postgresql://u:p@localhost:5432/db',
      'postgres://u:p@LOCALHOST/db',
      'postgresql://u:p@db.localhost:5432/db',
      'postgresql://u:p@127.0.0.1:5432/db',
      'postgresql://u:p@127.10.0.2/db',
      'postgresql://u:p@[::1]:5432/db',
    ]) {
      assert.equal(isLocalDatabaseUrl(url), true, url);
    }
  });

  it('rejects remote, look-alike, hostless and unparseable URLs', () => {
    for (const url of [
      'postgresql://u:p@ep-cool-name-123456.us-east-2.aws.neon.tech/neondb?sslmode=require',
      'postgresql://u:p@localhost.evil.example/db',
      'postgresql://u:p@127.0.0.1.evil.example/db',
      'postgresql://u:p@10.0.0.5/db',
      'postgresql:///db?host=/var/run/postgresql',
      'not a url',
      '',
      undefined,
    ]) {
      assert.equal(isLocalDatabaseUrl(url), false, String(url));
    }
  });
});

describe('openSeedDatabase', () => {
  let dir: string;
  const savedUrl = process.env['DATABASE_URL'];

  const writeEnv = (name: string, url: string): string => {
    const file = path.join(dir, name);
    writeFileSync(file, `DATABASE_URL=${url}\n`);
    return file;
  };

  before(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'seed-env-'));
  });

  after(() => {
    rmSync(dir, { recursive: true, force: true });
    if (savedUrl === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = savedUrl;
  });

  it('throws when no env file defines DATABASE_URL', async () => {
    delete process.env['DATABASE_URL'];
    await assert.rejects(
      openSeedDatabase({ envFiles: [path.join(dir, 'missing.env')] }),
      /DATABASE_URL is not set/,
    );
  });

  it('refuses a remote host when requireLocalHost is set', async () => {
    delete process.env['DATABASE_URL'];
    const file = writeEnv('remote.env', 'postgresql://u:p@ep-x.us-east-2.aws.neon.tech/neondb');
    await assert.rejects(
      openSeedDatabase({ envFiles: [file], requireLocalHost: true }),
      /Refusing to seed: DATABASE_URL does not point at a local host/,
    );
  });

  // Runs last: the first import of @nextcalc/database fixes the client singleton.
  it('returns the real client when DATABASE_URL comes only from an env file', async () => {
    delete process.env['DATABASE_URL'];
    const file = writeEnv('local.env', 'postgresql://u:p@localhost:5432/seedtest');
    const { prisma } = await openSeedDatabase({ envFiles: [file], requireLocalHost: true });
    // The mock client throws "Database not configured" on any model access.
    assert.doesNotThrow(() => prisma.user);
    assert.equal(typeof prisma.user.findFirst, 'function');
    await prisma.$disconnect();
  });
});
