// Run once (ruling 20), review the diff, and delete in Task 17 of the S2 plan.
// Blur glass on content goes. Outside the overlay allow-list, a class string
// loses every backdrop-blur token (any variant), and a translucent paper fill
// in the same string becomes opaque: bg-card/NN -> bg-card, bg-background/NN
// -> bg-background, and a gradient whose stops are all background/NN or
// card/NN -> bg-card. bg-muted/NN stays (a tint, not glass). Prints
// "changed <path>" per rewritten file (with --dry-run: per file it would
// rewrite, writing nothing), "keep <path>:<line>" per allow-listed overlay
// string it leaves alone, and "hand <path>:<line>" per rewritten string whose
// remaining fill it cannot decide (another translucent fill, a hue gradient,
// or no fill in the string): Task 10 Step 4's hand-edit table settles each.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

// Ruling 20's overlay allow-list; test/design/no-gradients.test.ts pins the same files and counts.
const OVERLAY_PRIMITIVES = new Set([
  'components/ui/dialog.tsx',
  'components/layout/command-palette.tsx',
]);
const OVERLAY_HOSTS = new Set([
  'app/[locale]/graphs-full/page.tsx',
  'app/[locale]/plot/page.tsx',
  'app/[locale]/settings/page.tsx',
  'app/[locale]/templates/page.tsx',
  'app/[locale]/worksheets/worksheets-page-client.tsx',
  'components/calculator/export-menu.tsx',
  'components/plots/PlotExportToolbar.tsx',
]);
const BLUR = /^backdrop-blur(?:-|$)/;
const POSITIVE_Z = /^z-(?:[1-9][0-9]*|[[][1-9][0-9]*])$/;
const PAPER_FILL = /^bg-(?:card|background)[/][0-9]+$/;
const PAPER_STOP = /^(?:from|via|to)-(?:card|background)[/][0-9]+$/;
const STOP = /^(?:from|via|to)-/;
const TRANSLUCENT = /^bg-[a-z].*[/][0-9]+$/;
// A surface token has no variant, or only dark: and breakpoints; hover:, focus: and data-[…]: fills are states.
const SURFACE_VARIANTS = /^(?:(?:dark|sm|md|lg|xl|2xl):)*$/;

/** A true overlay: a dialog scrim, a sticky top bar, or a floating popover or menu. */
function isOverlay(bases) {
  const scrim =
    bases.includes('fixed') && bases.includes('inset-0') && bases.some((b) => POSITIVE_Z.test(b));
  const stickyBar = bases.includes('sticky') && bases.includes('top-0');
  const popover = bases.some((b) => b === 'bg-popover' || b.startsWith('bg-popover/'));
  return scrim || stickyBar || popover;
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

for (const rel of codeFiles(['app', 'components'], OVERLAY_PRIMITIVES)) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const keeps = [];
  const hands = [];
  const next = rewriteLiterals(source, (tokens, { start }) => {
    const bases = tokens.map(baseOf);
    if (bases.some((b) => BLUR.test(b)) === false) return null;
    if (OVERLAY_HOSTS.has(rel) && isOverlay(bases)) {
      keeps.push(lineAt(source, start));
      return null;
    }
    const drop = new Set();
    const add = new Set();
    bases.forEach((base, k) => {
      if (BLUR.test(base)) drop.add(k);
      // Only an unprefixed fill is the element's surface; hover: and dark: fills are states.
      if (tokens[k] === base && PAPER_FILL.test(base)) {
        drop.add(k);
        add.add(base.slice(0, base.indexOf('/')));
      }
    });
    const gradient = bases.findIndex((b, k) => tokens[k] === b && b.startsWith('bg-linear-'));
    const stops = bases.flatMap((b, k) => (STOP.test(b) ? [k] : []));
    const paperGradient =
      gradient !== -1 &&
      stops.length > 0 &&
      stops.every((k) => tokens[k] === bases[k] && PAPER_STOP.test(bases[k]));
    if (paperGradient) {
      drop.add(gradient);
      for (const k of stops) drop.add(k);
      add.add('bg-card');
    }
    const kept = bases.filter(
      (b, k) =>
        drop.has(k) === false &&
        SURFACE_VARIANTS.test(tokens[k].slice(0, tokens[k].length - b.length)),
    );
    for (const token of add) if (kept.includes(token)) add.delete(token);
    const undecided =
      kept.some((b) => TRANSLUCENT.test(b) && b.startsWith('bg-muted/') === false) ||
      kept.some((b) => b.startsWith('bg-linear-') || b.startsWith('bg-radial-')) ||
      (kept.some((b) => b.startsWith('bg-')) === false && add.size === 0);
    if (undecided) hands.push(lineAt(source, start));
    return { drop, add: [...add] };
  });
  for (const line of keeps) console.log(`keep ${rel}:${line}`);
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
  for (const line of hands) console.log(`hand ${rel}:${line}`);
}
