// Run once (spec 6.2, codemod rules for shadows), review the diff, and delete
// in Task 17 of the S2 plan. Drops sized, hover and arbitrary (shadow-[…])
// shadows, transition-shadow and orphaned shadow colours outside the five
// overlay files. Prints "changed <path>" per rewritten file (with
// --dry-run: per file it would rewrite, writing nothing) and "review <path>:<line>"
// for each changed literal that positions its element
// (fixed or absolute with a z-index), so a person can decide whether it is an
// overlay that should get shadow-overlay.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const OVERLAY_FILES = new Set([
  'components/ui/dialog.tsx',
  'components/ui/dropdown-menu.tsx',
  'components/ui/select.tsx',
  'components/ui/tooltip.tsx',
  'components/layout/command-palette.tsx',
]);
const SIZES = new Set(['shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl', 'shadow-2xl']);
const COLOUR =
  /^shadow-(?:primary|secondary|accent|destructive|foreground|background|black|white|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|calculator-[a-z]+)(?:-[0-9]{2,3})?(?:[/][0-9]+)?$/;

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

for (const rel of codeFiles(['app', 'components'], OVERLAY_FILES)) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const reviews = [];
  const next = rewriteLiterals(source, (tokens, { start }) => {
    const bases = tokens.map(baseOf);
    const drop = new Set();
    let droppedSized = false;
    bases.forEach((base, k) => {
      const variants = tokens[k].slice(0, tokens[k].length - base.length);
      const sized = SIZES.has(base.split('/')[0]) || base.startsWith('shadow-[');
      if (sized) droppedSized = true;
      if (
        sized ||
        (base.startsWith('shadow-') && variants.includes('hover:')) ||
        base === 'transition-shadow'
      ) {
        drop.add(k);
      }
    });
    if (droppedSized) {
      bases.forEach((base, k) => {
        if (COLOUR.test(base)) drop.add(k);
      });
    }
    if (drop.size === 0) return null;
    const positioned =
      bases.some((b) => b === 'fixed' || b === 'absolute') && bases.some((b) => b.startsWith('z-'));
    if (positioned) reviews.push(lineAt(source, start));
    return { drop, add: [] };
  });
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
  for (const line of reviews) console.log(`review ${rel}:${line}`);
}
