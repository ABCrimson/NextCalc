// Run once (spec 6.2, codemod rules for bg-clip-text), review the diff, and
// delete in Task 17 of the S2 plan. Prints "changed <path>" per file it rewrites
// (with --dry-run: per file it would rewrite, writing nothing) and
// "manual <path>" for files that still contain bg-clip-text afterwards. The fix
// wave's heading-gradient class was retired by Task 2 of the S2 plan.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const ALWAYS_DROP = new Set(['animate-gradient']);
// Gradient sizing and position (the hover sweep on the nav brand) die with the gradient.
const ALWAYS_DROP_PREFIX = ['bg-[length:', 'bg-[position:'];
const CLIP_DROP_EXACT = new Set(['bg-clip-text', 'text-transparent']);
const CLIP_DROP_PREFIX = ['bg-gradient-to-', 'bg-linear-', 'from-', 'via-', 'to-'];

function inHeading(source, start) {
  const open = source.lastIndexOf('<', start);
  // <h1>, <h2> and the Motion forms <m.h2> and <motion.h1>.
  return /^<(?:(?:m|motion)[.])?h[12](?![A-Za-z0-9])/.test(source.slice(open, open + 16));
}

const styled = [];

function edit(tokens, { source, start }) {
  const bases = tokens.map(baseOf);
  const clip = bases.includes('bg-clip-text') && bases.includes('text-transparent');
  if (clip === false) return null;
  const drop = new Set();
  bases.forEach((base, k) => {
    if (ALWAYS_DROP.has(base) || ALWAYS_DROP_PREFIX.some((p) => base.startsWith(p))) drop.add(k);
    if (clip && (CLIP_DROP_EXACT.has(base) || CLIP_DROP_PREFIX.some((p) => base.startsWith(p)))) {
      drop.add(k);
    }
  });
  // The three gradients painted through an inline style on 2026-11-17 (complex, problems, stats).
  const tagEnd = source.indexOf('>', start);
  if (source.slice(start, tagEnd).includes('backgroundImage')) styled.push(start);
  const kept = tokens.filter((_token, k) => drop.has(k) === false);
  const add = [];
  if (kept.includes('text-foreground') === false) add.push('text-foreground');
  if (inHeading(source, start) && kept.includes('font-serif') === false) add.push('font-serif');
  return { drop, add };
}

for (const rel of codeFiles(['app', 'components'])) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  styled.length = 0;
  if (source.includes('bg-clip-text') === false) continue;
  const next = rewriteLiterals(source, edit);
  if (next !== null) {
    if (DRY_RUN === false) writeFileSync(file, next);
    console.log(`changed ${rel}`);
  }
  for (const start of styled) {
    const line = source.slice(0, start).split(String.fromCharCode(10)).length;
    console.log(`style ${rel}:${line}`);
  }
  const after = next ?? source;
  if (after.includes('bg-clip-text')) {
    console.log(`manual ${rel}`);
    process.exitCode = 1;
  }
}
