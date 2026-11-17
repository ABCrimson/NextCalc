/**
 * `pnpm clean`: removes everything the repository's tools write, all of it git-ignored, including `node_modules`.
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
 * Guards (each one refuses or skips before anything is deleted):
 *   - the root must hold a `pnpm-workspace.yaml`, so a mistyped `--root` cannot clean an unrelated folder;
 *   - the root must be inside a git work tree, because git is what proves a target is build output;
 *   - a target that `git check-ignore` does not report as ignored is skipped with a message. Git never
 *     reports a tracked path as ignored, nor a folder that holds one (a force-added file), so tracked
 *     files are never deleted.
 *
 * Reinstall afterwards with `pnpm install`: its `postinstall` regenerates the Prisma client.
 */
import { spawnSync } from 'node:child_process';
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
  'apps/web/public/swe-worker*', // Serwist's runtime chunk (swe-worker-<hash>.js), written next to sw.js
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

/** Prints the reason and exits non-zero; nothing has been deleted when this runs. */
function refuse(message: string): never {
  console.error(`refusing to clean: ${message}`);
  process.exit(1);
}

/**
 * Splits the targets by `git check-ignore`, the proof that a path is build output. Without
 * `--no-index` git never reports a tracked path, or a folder that contains one, as ignored, so a
 * pattern that matches source is skipped here. Exit 0 lists the ignored paths and 1 means none is
 * ignored. Anything else means git cannot answer, so nothing is provably ignored: a null status
 * means git could not run (missing or killed), 128 means the root is not inside a git work tree.
 */
function splitByIgnored(
  root: string,
  targets: readonly string[],
): { ignored: string[]; notIgnored: string[] } {
  if (targets.length === 0) return { ignored: [], notIgnored: [] };
  const result = spawnSync('git', ['-C', root, 'check-ignore', '--stdin', '-z'], {
    encoding: 'utf8',
    input: targets.join('\0'),
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0 && result.status !== 1) {
    refuse(
      result.error
        ? `git could not run: ${result.error.message}`
        : `git check-ignore exited ${result.status} in ${toPosix(root)} (not a git work tree?): ${result.stderr.trim()}`,
    );
  }
  const ignoredSet = new Set(result.stdout.split('\0').filter(Boolean));
  return {
    ignored: targets.filter((target) => ignoredSet.has(target)),
    notIgnored: targets.filter((target) => !ignoredSet.has(target)),
  };
}

const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    root: { type: 'string' },
  },
});

const root = resolve(values.root ?? fileURLToPath(new URL('..', import.meta.url)));
if (!existsSync(join(root, 'pnpm-workspace.yaml'))) {
  refuse(`${toPosix(root)} has no pnpm-workspace.yaml, so it is not a workspace root`);
}

const candidates = withoutNested(
  globSync([...TARGET_PATTERNS], {
    cwd: root,
    exclude: (path) => NEVER_ENTER.test(toPosix(path)),
  }).map(toPosix),
);

const { ignored: targets, notIgnored } = splitByIgnored(root, candidates);
for (const target of notIgnored) console.log(`skip ${target} (not git-ignored)`);

for (const target of targets) {
  console.log(`${values['dry-run'] ? 'would remove' : 'remove'} ${target}`);
  if (!values['dry-run'])
    rmSync(join(root, target), { recursive: true, force: true, maxRetries: 3 });
}
console.log(
  `${values['dry-run'] ? 'would remove' : 'removed'} ${targets.length} path(s) under ${toPosix(root)}`,
);
