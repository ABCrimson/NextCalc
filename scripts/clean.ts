/**
 * `pnpm clean`: removes everything the repository's tools write (all of it git-ignored except `.wrangler/`, which
 * wrangler creates on demand), including `node_modules`.
 *
 * Run by Node directly (`node scripts/clean.ts`): Node strips the types, so this file uses erasable
 * syntax only, and the root tsconfig (`erasableSyntaxOnly`) checks that. There is no shell syntax and
 * no rimraf, so it behaves the same in Git Bash, PowerShell and CI.
 *
 *   node scripts/clean.ts [--dry-run] [--root <dir>]
 *
 *   --dry-run     print the targets and delete nothing
 *   --root <dir>  clean <dir> instead of the repository this script lives in (for a scratch copy)
 *
 * Reinstall afterwards with `pnpm install`: its `postinstall` regenerates the Prisma client.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/**
 * What the tools write today, relative to the root. Each line names its writer.
 * Never listed: `.env*` (secrets), `.vercel/` (the project link), `.claude*` (agent state), and
 * `packages/math-engine/src/wasm/compiled/` (an Emscripten build that is slow to reproduce).
 */
const TARGET_PATTERNS = [
  '**/node_modules', // pnpm install
  '**/.next', // next build and next dev (apps/web)
  '**/.turbo', // turbo run logs and task caches (the root and every workspace)
  '**/.wrangler', // wrangler dev state (the three Workers)
  '**/coverage', // vitest run --coverage (the root report and stale per-package ones)
  '**/*.tsbuildinfo', // tsc -b / incremental typechecks (math-engine, plot-engine, graphql, database, ...)
  '**/playwright-report', // playwright HTML reporter (apps/web)
  '**/test-results', // playwright artifacts (apps/web)
  'apps/web/public/sw.js', // Serwist service worker, built from apps/web/app/sw.ts
  'apps/web/public/sw.js.map',
  'packages/database/src/generated', // prisma generate (the postinstall of @nextcalc/database)
] as const;

/**
 * Directories the glob never enters. Anything inside `node_modules`, `.next`, `.turbo` or `.wrangler`
 * goes away with its parent, and walking `node_modules` is the slow part; the rest is not build output.
 */
const NEVER_ENTER =
  /(^|\/)(node_modules|\.next|\.turbo|\.wrangler)\/|^(\.git|\.claude|\.claude-tmp|\.worktrees|\.vercel)(\/|$)/;

const toPosix = (path: string): string => path.replaceAll('\\', '/');

/** Drops a target when an ancestor of it is also a target. */
function withoutNested(targets: readonly string[]): string[] {
  const sorted = [...targets].sort();
  return sorted.filter(
    (target) => !sorted.some((other) => other !== target && target.startsWith(`${other}/`)),
  );
}

/**
 * Fails when git tracks any file at or under a target. The patterns only name ignored output, so this
 * is a second lock: a tracked file means a pattern is wrong, and nothing is deleted. A tree with no
 * `.git` has nothing to ask.
 */
function assertNothingTracked(root: string, targets: readonly string[]): void {
  if (!existsSync(join(root, '.git'))) return;
  const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z'], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);
  const hits = tracked.filter((file) =>
    targets.some((target) => file === target || file.startsWith(`${target}/`)),
  );
  if (hits.length > 0) {
    throw new Error(
      `refusing to clean: git tracks ${hits.length} file(s) under a target, first: ${hits[0]}`,
    );
  }
}

const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    root: { type: 'string' },
  },
});

const root = resolve(values.root ?? fileURLToPath(new URL('..', import.meta.url)));
const targets = withoutNested(
  globSync([...TARGET_PATTERNS], {
    cwd: root,
    exclude: (path) => NEVER_ENTER.test(toPosix(path)),
  }).map(toPosix),
);

assertNothingTracked(root, targets);

for (const target of targets) {
  console.log(`${values['dry-run'] ? 'would remove' : 'remove'} ${target}`);
  if (!values['dry-run'])
    rmSync(join(root, target), { recursive: true, force: true, maxRetries: 3 });
}
console.log(
  `${values['dry-run'] ? 'would remove' : 'removed'} ${targets.length} path(s) under ${toPosix(root)}`,
);
