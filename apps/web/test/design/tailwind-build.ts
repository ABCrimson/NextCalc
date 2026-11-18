/**
 * Compiles app/globals.css in-process with Tailwind's own compiler
 * (tailwindcss 4.3.5 `compile`, typed in node_modules/tailwindcss/dist/lib.d.mts),
 * so design tests see the CSS the build ships without running a build: the CI
 * Test job runs no build (spec 5.2).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { compile } from 'tailwindcss';
import { stripComments, WEB_ROOT } from './colour-math';

const GLOBALS = path.join(WEB_ROOT, 'app', 'globals.css');
const TAILWIND_INDEX = path.join(WEB_ROOT, 'node_modules', 'tailwindcss', 'index.css');

interface Stylesheet {
  readonly path: string;
  readonly base: string;
  readonly content: string;
}

function read(file: string): Stylesheet {
  return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') };
}

async function loadStylesheet(id: string, base: string): Promise<Stylesheet> {
  if (id === 'tailwindcss') return read(TAILWIND_INDEX);
  // KaTeX's stylesheet declares no theme token; the design tests do not need its bytes.
  if (id.startsWith('katex/')) return { path: id, base, content: '' };
  return read(path.resolve(base, id));
}

export async function buildGlobalsCss(candidates: readonly string[]): Promise<string> {
  const compiler = await compile(readFileSync(GLOBALS, 'utf8'), {
    base: path.dirname(GLOBALS),
    from: GLOBALS,
    loadStylesheet,
  });
  return compiler.build([...candidates]);
}

/**
 * Every declaration of a listed property whose enclosing at-rule and selector
 * stack does not include `@layer <layer>`. An unlayered declaration beats the
 * layered theme variables (spec 5.2), so any hit ships an old colour.
 */
export function declarationsOutsideLayer(
  css: string,
  layer: string,
  properties: ReadonlySet<string>,
): string[] {
  const text = stripComments(css);
  const hits: string[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const ch of text) {
    if (ch === '{') {
      stack.push(buffer.trim());
      buffer = '';
      continue;
    }
    if (ch === ';' || ch === '}') {
      const declaration = buffer.trim();
      const colon = declaration.indexOf(':');
      if (colon > 0) {
        const name = declaration.slice(0, colon).trim();
        if (properties.has(name) && stack.includes(`@layer ${layer}`) === false) {
          hits.push(`${stack.join(' > ')} :: ${declaration}`);
        }
      }
      buffer = '';
      if (ch === '}') stack.pop();
      continue;
    }
    buffer += ch;
  }
  return hits;
}
