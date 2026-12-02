import type { Page } from '@playwright/test';

/**
 * Probes for the Content-Security-Policy gate (spec 7 "CSP" row, item 3, K1): the
 * `securitypolicyviolation` events of a document, the nonce of the policy's `script-src`, and the
 * inline scripts of the served HTML, for `e2e/csp.spec.ts` and any spec that checks the policy.
 */

/** One `securitypolicyviolation` event, reduced to the fields that name the offender. */
export type CspViolation = { directive: string; blocked: string; sample: string; source: string };

/** The window key the init script fills: one array per document. */
const VIOLATIONS_KEY = '__cspViolations';

/** Adds an init script that records every `securitypolicyviolation` event of each document; call before the first goto. */
export async function collectCspViolations(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    const list: CspViolation[] = [];
    Reflect.set(window, key, list);
    document.addEventListener('securitypolicyviolation', (event) => {
      list.push({
        directive: event.violatedDirective,
        blocked: event.blockedURI,
        sample: event.sample,
        source: event.sourceFile,
      });
    });
  }, VIOLATIONS_KEY);
}

/** The violations recorded in the current document so far. */
export async function cspViolations(page: Page): Promise<CspViolation[]> {
  return page.evaluate((key) => {
    const list: unknown = Reflect.get(window, key);
    // A missing array means the collector never ran in this document: an empty list would pass
    // the gate without having watched anything.
    if (!Array.isArray(list)) {
      throw new Error(`${key} is missing: call collectCspViolations(page) before the first goto`);
    }
    return list;
  }, VIOLATIONS_KEY);
}

/** A source expression of the `'nonce-<value>'` form (apps/web/proxy.ts, `cspNonce`). */
const NONCE_SOURCE = /^'nonce-([^']+)'$/;

/** The nonce of the `script-src` directive of a `content-security-policy` value, or null when it has none. */
export function scriptNonce(policy: string): string | null {
  for (const directive of policy.split(';')) {
    const text = directive.trim();
    // The trailing space keeps `script-src-elem` and `script-src-attr` out.
    if (!text.startsWith('script-src ')) continue;
    for (const source of text.split(/\s+/).slice(1)) {
      const value = NONCE_SOURCE.exec(source)?.[1];
      if (value !== undefined) return value;
    }
    return null;
  }
  return null;
}

/** An inline script as served: its lower-cased `type` (or `''`), its `nonce` and the first 80 characters of its text. */
export type InlineScript = { type: string; nonce: string | null; head: string };

/**
 * An opening `<script` tag (any case, the name ended by whitespace, `/` or `>`) up to its `>`, then
 * the element's text up to an end tag as the HTML tokenizer ends it: `</script` followed by
 * whitespace, `/` or `>`.
 */
const SCRIPT_ELEMENT = /<script(?=[\s/>])([^>]*)>([\s\S]*?)<\/script[\s/>]/gi;
/** Whitespace or `/`, a name, `=` and a double-quoted value: React serialises every attribute that way. */
const ATTRIBUTE = /[\s/]([^\s"'=<>/]+)="([^"]*)"/g;

/**
 * Every `<script>` element without a `src` attribute in a served HTML document, in document order,
 * ended as the HTML tokenizer ends it (case-insensitive; `</script` followed by whitespace, `/` or
 * `>`). Of a repeated attribute the first is kept, as HTML keeps it.
 * It reads the served text, never the DOM: a browser hides a script's `nonce` attribute from the DOM
 * after parsing.
 */
export function inlineScripts(html: string): InlineScript[] {
  const scripts: InlineScript[] = [];
  for (const [, tag = '', text = ''] of html.matchAll(SCRIPT_ELEMENT)) {
    const attributes = new Map<string, string>();
    for (const [, name = '', value = ''] of tag.matchAll(ATTRIBUTE)) {
      const key = name.toLowerCase();
      if (!attributes.has(key)) attributes.set(key, value);
    }
    if (attributes.has('src')) continue;
    scripts.push({
      type: (attributes.get('type') ?? '').trim().toLowerCase(),
      nonce: attributes.get('nonce') ?? null,
      head: text.slice(0, 80),
    });
  }
  return scripts;
}

/**
 * The types whose inline text script-src governs: none, `module`, the JavaScript MIME types of the
 * HTML standard, `importmap` and `speculationrules`.
 */
const EXECUTABLE_TYPES: ReadonlySet<string> = new Set([
  '',
  'module',
  'importmap',
  'speculationrules',
  'text/javascript',
  'application/javascript',
  'application/ecmascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript',
]);

/**
 * True for a type whose inline text script-src governs: absent or empty, `module`, a JavaScript MIME
 * type, `importmap` or `speculationrules`. A data block such as the JSON-LD script of
 * `app/[locale]/layout.tsx` (`application/ld+json`) is not one, so it needs no nonce (spec 7).
 */
export function isExecutable(type: string): boolean {
  return EXECUTABLE_TYPES.has(type.trim().toLowerCase());
}
