// Run once (spec 5.8 and P13), review the diff, and delete in Task 17 of the
// S2 plan. Removes looping animation, glass and noise class tokens. A token is
// removed only from a literal that looks like a class string (more than one
// token, or a token with a hyphen), so a lone 'noise' value is left alone.
// Prints "changed <path>" per rewritten file (with --dry-run: per file it
// would rewrite, writing nothing).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const DROP = new Set([
  'animate-pulse',
  'animate-gradient',
  'animate-mesh',
  'animate-float',
  'animate-pulse-glow',
  'animate-shimmer',
  'animate-spin-slow',
  'glass',
  'glass-light',
  'glass-heavy',
  'noise',
]);

for (const rel of codeFiles(['app', 'components'])) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const next = rewriteLiterals(source, (tokens) => {
    const drop = new Set();
    tokens.forEach((token, k) => {
      const base = baseOf(token);
      const classLike = tokens.length > 1 || base.includes('-');
      if (classLike && DROP.has(base)) drop.add(k);
    });
    return drop.size === 0 ? null : { drop, add: [] };
  });
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
}
