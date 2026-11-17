/**
 * DOM audits shared by the calculator panel tests: unique ids across instances,
 * id references that resolve inside their own instance, and theme-blind colours.
 * Test-only; no production module imports it.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID_REF_ATTRIBUTES = ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls'] as const;
const URL_REF = /url\(#([^)]+)\)/g;

/** Ids that occur on more than one element under `root`. */
export function duplicateIds(root: ParentNode): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const el of root.querySelectorAll('[id]')) {
    if (seen.has(el.id)) duplicates.add(el.id);
    seen.add(el.id);
  }
  return [...duplicates];
}

/** Every id an element refers to: `url(#…)` in any attribute, and the label/description attributes. */
function referencedIds(el: Element): string[] {
  const ids: string[] = [];
  for (const attr of el.attributes) {
    for (const match of attr.value.matchAll(URL_REF)) {
      if (match[1] !== undefined) ids.push(match[1]);
    }
  }
  for (const name of ID_REF_ATTRIBUTES) {
    const value = el.getAttribute(name);
    if (value) ids.push(...value.split(/\s+/).filter(Boolean));
  }
  return ids;
}

/** References under `instance` whose target id is not an element inside `instance`. */
export function unresolvedReferences(instance: Element): string[] {
  const own = new Set([...instance.querySelectorAll('[id]')].map((el) => el.id));
  const missing: string[] = [];
  for (const el of instance.querySelectorAll('*')) {
    for (const id of referencedIds(el)) {
      if (!own.has(id)) missing.push(id);
    }
  }
  return missing;
}

/** Count of `url(#…)` references under `instance`, so a test can prove it audited a plot. */
export function urlReferenceCount(instance: Element): number {
  let count = 0;
  for (const el of instance.querySelectorAll('*')) {
    for (const attr of el.attributes) count += [...attr.value.matchAll(URL_REF)].length;
  }
  return count;
}

const DARK_ONLY_OKLCH = /oklch\(0\.1|oklch\(0\.8|oklch\(0\.9/;
const PALE_TEXT = /\btext-\w+-(200|300)\b/;
const COLOUR_ATTRIBUTES = ['style', 'fill', 'stroke', 'stop-color'] as const;

/**
 * Elements whose colour reads in only one theme: an SVG paint or inline style holding a
 * dark surface (`oklch(0.1…)`) or pale ink (`oklch(0.8…)`, `oklch(0.9…)`), or a pale
 * palette text utility (`text-*-200`, `text-*-300`). Returns a short description of each.
 *
 * jsdom's CSS parser drops `oklch()` values from React `style` objects, so an inline style
 * colour never reaches the DOM here; `themeBlindSourceLines` covers those in the source.
 */
export function themeBlindColours(root: ParentNode): string[] {
  const hits: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    for (const name of COLOUR_ATTRIBUTES) {
      const value = el.getAttribute(name);
      if (value && DARK_ONLY_OKLCH.test(value)) hits.push(`<${el.tagName} ${name}="${value}">`);
    }
    const className = el.getAttribute('class') ?? '';
    if (PALE_TEXT.test(className)) hits.push(`<${el.tagName} class="${className}">`);
  }
  return hits;
}

/**
 * Source text of the panel module `fileName` in this directory. Built from a path string,
 * because the DOM test environments replace the global `URL` that `fs` would accept.
 */
export function readPanelSource(fileName: string): string {
  return readFileSync(join(dirname(fileURLToPath(import.meta.url)), fileName), 'utf8');
}

/** Source lines (1-based, trimmed) holding a dark-only or pale `oklch()` value or a pale text utility. */
export function themeBlindSourceLines(source: string): string[] {
  return source
    .split('\n')
    .flatMap((line, i) =>
      DARK_ONLY_OKLCH.test(line) || PALE_TEXT.test(line) ? [`${i + 1}: ${line.trim()}`] : [],
    );
}
