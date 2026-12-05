/**
 * zod's eval probe never runs in the browser. zod 4.6.7 tries `new Function("")` when the first
 * object schema is built (zod/v4/core/util.js `allowsEval`); the enforced production CSP
 * (proxy.ts) reports that call as an `eval` violation although zod swallows the throw.
 * `@nextcalc/contracts/zod-config` turns zod's JIT off in the browser before any schema module's
 * body runs; the server keeps it.
 */

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const contracts = resolve(import.meta.dirname, '../../../../packages/contracts');

afterEach(() => {
  vi.unstubAllGlobals();
});

const document = {
  id: 'w1',
  title: 'Untitled Worksheet',
  cells: [
    {
      id: 'c1',
      createdAt: 0,
      updatedAt: 0,
      kind: 'math',
      input: '1+1',
      result: null,
      latex: null,
      variables: [],
      status: 'idle',
      errorMessage: null,
    },
  ],
  createdAt: 0,
  updatedAt: 0,
};

describe('zod in the browser', () => {
  it('builds and parses the worksheet schemas without calling the Function constructor', async () => {
    const functionConstructor = vi.spyOn(globalThis, 'Function');
    // The worksheet route's two schema modules: the contracts and the document schema.
    const { worksheetDocumentSchema } = await import('./worksheet');
    const { z } = await import('zod');

    expect(worksheetDocumentSchema.safeParse(document).success).toBe(true);
    expect(functionConstructor).not.toHaveBeenCalled();
    expect(z.config().jitless).toBe(true);
  });
});

describe('zod on the server', () => {
  it('leaves the JIT on where there is no window', async () => {
    const { z } = await import('zod');
    z.config({ jitless: undefined });
    // Node and workerd have no `window` key at all. stubGlobal records the descriptor that
    // unstubAllGlobals restores; the delete then leaves the key absent, as those realms do.
    vi.stubGlobal('window', undefined);
    Reflect.deleteProperty(globalThis, 'window');
    vi.resetModules();

    await import('@nextcalc/contracts/zod-config');

    expect(z.config().jitless).toBeUndefined();
  });
});

describe('@nextcalc/contracts', () => {
  // The browser and the server both load this package's schema modules, so one that builds a zod
  // object without the switch runs zod's eval probe in the browser, which the enforced production CSP reports.
  it('imports the switch in every module that builds zod schemas', () => {
    const dir = join(contracts, 'src');
    const missing = readdirSync(dir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) => name !== 'zod-config.ts')
      .filter((name) => {
        const source = readFileSync(join(dir, name), 'utf8');
        return (
          /^import \{[^}]*\bz\b[^}]*\} from 'zod';$/m.test(source) &&
          !source.includes("import './zod-config';")
        );
      });
    expect(missing).toEqual([]);
  });

  // packages/graphql compiles this package's source with lib ["ESNext"] and Node's types, no DOM,
  // so the switch's guard may name only what ECMAScript declares. The tsc run is a cold cost, so
  // it is paid in the hook, under the hook's own timeout, and the case asserts only its result.
  let typecheck: ReturnType<typeof spawnSync>;

  beforeAll(() => {
    const typescript = dirname(createRequire(import.meta.url).resolve('typescript/package.json'));
    typecheck = spawnSync(
      process.execPath,
      [
        join(typescript, 'bin/tsc.js'),
        '--ignoreConfig',
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--lib',
        'esnext',
        '--types',
        'node',
        '--module',
        'esnext',
        '--moduleResolution',
        'bundler',
        join(contracts, 'src/zod-config.ts'),
      ],
      { cwd: join(contracts, '../graphql'), encoding: 'utf8' },
    );
  }, 120_000);

  it('typechecks the switch without DOM types', () => {
    expect(typecheck.stdout).toBe('');
    expect(typecheck.status).toBe(0);
  });
});
