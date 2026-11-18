// Run once (spec 5.2 and P11; S2 plan Task 14), review the diff, and delete in
// Task 17 of the S2 plan. Dark-only palette text (a bare text-<hue>-50…400 with
// no variant prefix: light text written for a dark page) fails contrast on light
// paper; this rewrites it to ink tokens by the class map in inkFor(). In a
// literal it rewrites, it also drops variant-prefixed palette text recolours and
// moves a dark fill written for the light text to bg-popover (positioned) or
// bg-muted (in flow). Literals that pick
// a colour per state (a ternary branch, an object value, a `return`, an `&&`
// operand) are left alone and printed as `hand <path>:<line> <classes>`; a person
// rewrites those (Task 14 Step 4). Prints `changed <path>` per rewritten file
// (with --dry-run: per file it would rewrite, writing nothing).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { baseOf, codeFiles, DRY_RUN, rewriteLiterals, WEB_ROOT } from './class-tokens.mjs';

const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone';
const DARK_ONLY = new RegExp(`^text-(${HUES})-(50|100|200|300|400)(?:[/][0-9]+)?$`);
const PALETTE_TEXT = new RegExp(`^text-(?:${HUES})-[0-9]{2,3}(?:[/][0-9]+)?$`);
const DARK_FILL = new RegExp(`^bg-(?:black|(?:${HUES})-(?:900|950))(?:[/][0-9]+)?$`);
const WHITE_RULE = /^border-white(?:[/][0-9]+)?$/;
const WHITESPACE = new Set([
  ' ',
  String.fromCharCode(9),
  String.fromCharCode(10),
  String.fromCharCode(13),
]);

// Overlays on drawing surfaces that are dark in both themes; the same list as
// CANVAS_ISLANDS in apps/web/test/design/raw-colour.ts.
const CANVAS_ISLANDS = new Set([
  'components/chaos/bifurcation-diagram-renderer.tsx',
  'components/chaos/logistic-map-renderer.tsx',
  'components/chaos/lorenz-3d-renderer.tsx',
  'components/fourier/frequency-spectrum-renderer.tsx',
  'components/fourier/time-domain-renderer.tsx',
]);

/**
 * The class map. Red is error text: text-destructive, which spec 5.2 sets to ink
 * (vermilion is reserved for refuted). Shades 50 to 300 were the bright emphasis
 * text: text-foreground. Shade 400 was secondary text and icons:
 * text-muted-foreground. An opacity modifier is dropped: the pairs are measured
 * opaque (colour-evidence.test.ts).
 */
function inkFor(base) {
  const m = DARK_ONLY.exec(base);
  if (m === null) return null;
  if (m[1] === 'red') return 'text-destructive';
  return m[2] === '400' ? 'text-muted-foreground' : 'text-foreground';
}

/** True when the literal whose opening quote is at `start` is chosen per state. */
function conditional(source, start) {
  let k = start - 1;
  while (k >= 0 && WHITESPACE.has(source[k])) k--;
  if (source[k] === '?' || source[k] === ':') return true;
  if (source[k] === '&' && source[k - 1] === '&') return true;
  return source.slice(k - 5, k + 1) === 'return';
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

for (const rel of codeFiles(['app', 'components'], CANVAS_ISLANDS)) {
  const file = path.join(WEB_ROOT, rel);
  const source = readFileSync(file, 'utf8');
  const hand = [];
  const next = rewriteLiterals(source, (tokens, { start }) => {
    const bases = tokens.map(baseOf);
    const hits = tokens.flatMap((token, k) =>
      token === bases[k] && inkFor(token) !== null ? [k] : [],
    );
    if (hits.length === 0) return null;
    if (conditional(source, start)) {
      hand.push(`${lineAt(source, start)} ${hits.map((k) => tokens[k]).join(' ')}`);
      return null;
    }
    const drop = new Set(hits);
    const add = [];
    const gain = (token) => {
      if (tokens.includes(token) === false && add.includes(token) === false) add.push(token);
    };
    for (const k of hits) gain(inkFor(tokens[k]));
    tokens.forEach((token, k) => {
      const variants = token.slice(0, token.length - bases[k].length);
      if (variants !== '' && PALETTE_TEXT.test(bases[k])) {
        drop.add(k);
      } else if (variants === '' && DARK_FILL.test(token)) {
        // Paper-raised is for overlays only (tokens.css): a positioned element
        // floats over a canvas and takes it; an in-flow chip takes the muted tint.
        drop.add(k);
        gain(bases.some((b) => b === 'absolute' || b === 'fixed') ? 'bg-popover' : 'bg-muted');
      } else if (variants === '' && WHITE_RULE.test(token)) {
        drop.add(k);
        gain('border-border');
      }
    });
    return { drop, add };
  });
  for (const entry of hand) console.log(`hand ${rel}:${entry}`);
  if (next === null) continue;
  if (DRY_RUN === false) writeFileSync(file, next);
  console.log(`changed ${rel}`);
}
