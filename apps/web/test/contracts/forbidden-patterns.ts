/**
 * The forbidden-pattern gate of the Cache Components migration (spec 7, second row): text rules
 * over the non-test TypeScript of apps/web, read with comments and string-literal bodies blanked.
 * A text rule needs no parser, so the gate runs in the web Vitest project on every gate run.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { WEB_ROOT } from '../design/colour-math';
import { lineOf, NL, type SourceFile, sourceFiles } from '../design/scan';

/** A file that may match a rule, with the exact number of hits it may have. */
export interface AllowEntry {
  /** Web-root-relative POSIX path, exactly as SourceFile.rel prints it (never a glob). */
  readonly file: string;
  /** The number of hits this file may have; any other count fails the test. */
  readonly hits: number;
  /** Why this file may match: one sentence, never empty. */
  readonly reason: string;
}

export interface RuleHit {
  /** Offset in the file's text (the stripped text keeps every offset). */
  readonly index: number;
  /** The matched text, printed in a failure. */
  readonly text: string;
}

export interface ForbiddenRule {
  /** Kebab-case and unique; the describe title. */
  readonly id: string;
  /** What is forbidden and why, citing the spec. */
  readonly description: string;
  /** The plan task that adds the rule. */
  readonly task: 13 | 19;
  /** A POSIX glob over SourceFile.rel, matched with path.posix.matchesGlob. */
  readonly glob: string;
  /** false: a module whose first statement is the 'use client' directive is skipped. */
  readonly clientModules: boolean;
  /** Finds hits in code whose comments and string-literal bodies are blanked. */
  readonly find: (code: string) => readonly RuleHit[];
  /** One source text that must hit and one that must not: the rule's own red and green. */
  readonly examples: { readonly hit: string; readonly clean: string };
  readonly allow: readonly AllowEntry[];
}

/** The directories of non-test code under apps/web (e2e/ and test/ are test code). */
export const SCAN_DIRS = [
  'app',
  'components',
  'i18n',
  'lib',
  'scripts',
  'styles',
  'types',
] as const;

/** The tracked non-test TypeScript files at the web root (git ls-files at a363840). */
export const ROOT_FILES = [
  'auth-actions.ts',
  'auth.config.ts',
  'auth.ts',
  'codegen.ts',
  'global.d.ts',
  'instrumentation-client.ts',
  'instrumentation.ts',
  'next-env.d.ts',
  'next.config.ts',
  'playwright.config.ts',
  'proxy.ts',
] as const;

const BACKSLASH = String.fromCharCode(92);

/** Every non-test .ts and .tsx file of apps/web, sorted by rel. */
export function webSourceFiles(): SourceFile[] {
  const rootFiles = ROOT_FILES.map((rel) => ({
    rel,
    text: readFileSync(path.join(WEB_ROOT, rel), 'utf8'),
  }));
  return [...sourceFiles(SCAN_DIRS, ['.ts', '.tsx']), ...rootFiles].sort((a, b) =>
    a.rel.localeCompare(b.rel),
  );
}

/** The text with comments and string-literal bodies blanked; same length, every newline kept. */
export function stripCommentsAndStrings(text: string): string {
  const out = text.split('');
  const blank = (from: number, to: number): void => {
    for (let k = from; k < to; k++) if (out[k] !== NL) out[k] = ' ';
  };
  // Scans code from i; inside a template expression it stops at the closing brace.
  const code = (start: number, inExpression: boolean): number => {
    let i = start;
    let depth = 0;
    while (i < text.length) {
      const c = text[i];
      const next = text[i + 1];
      if (inExpression && c === '{') depth++;
      if (inExpression && c === '}') {
        if (depth === 0) return i;
        depth--;
      }
      if (c === '/' && next === '/') {
        const end = text.indexOf(NL, i);
        const stop = end === -1 ? text.length : end;
        blank(i, stop);
        i = stop;
      } else if (c === '/' && next === '*') {
        const end = text.indexOf('*/', i + 2);
        const stop = end === -1 ? text.length : end + 2;
        blank(i, stop);
        i = stop;
      } else if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < text.length && text[j] !== c && text[j] !== NL)
          j += text[j] === BACKSLASH ? 2 : 1;
        if (j < text.length && text[j] === c) {
          blank(i + 1, j);
          i = j + 1;
        } else {
          i++;
        }
      } else if (c === '`') {
        i = template(i + 1);
      } else {
        i++;
      }
    }
    return i;
  };
  // Blanks a template's literal parts; returns the offset after its closing backtick.
  const template = (start: number): number => {
    let i = start;
    let from = start;
    while (i < text.length) {
      const c = text[i];
      if (c === BACKSLASH) {
        i += 2;
      } else if (c === '`') {
        blank(from, i);
        return i + 1;
      } else if (c === '$' && text[i + 1] === '{') {
        blank(from, i);
        i = code(i + 2, true) + 1;
        from = i;
      } else {
        i++;
      }
    }
    blank(from, i);
    return i;
  };
  code(0, false);
  return out.join('');
}

/** True when the module's first statement is the 'use client' directive. */
export function isClientModule(text: string): boolean {
  const code = stripCommentsAndStrings(text);
  const first = code.search(/\S/);
  return (
    first !== -1 &&
    (text.startsWith("'use client'", first) || text.startsWith('"use client"', first))
  );
}

/** A finder for a global regular expression (the pattern must carry the g flag). */
export function regexFinder(pattern: RegExp): (code: string) => RuleHit[] {
  return (code) => [...code.matchAll(pattern)].map((m) => ({ index: m.index, text: m[0] }));
}

/** Failures of one rule over the files: `${rel}:${line} ${text}`, and `${rel}: ${n} hits, allowlist says ${m}`. */
export function violations(rule: ForbiddenRule, files: readonly SourceFile[]): string[] {
  const out: string[] = [];
  const counts = new Map<string, number>();
  for (const file of files) {
    if (!path.posix.matchesGlob(file.rel, rule.glob)) continue;
    if (!rule.clientModules && isClientModule(file.text)) continue;
    const code = stripCommentsAndStrings(file.text);
    const hits = rule.find(code);
    if (hits.length === 0) continue;
    counts.set(file.rel, hits.length);
    if (rule.allow.some((entry) => entry.file === file.rel)) continue;
    for (const hit of hits) out.push(`${file.rel}:${lineOf(code, hit.index)} ${hit.text}`);
  }
  for (const entry of rule.allow) {
    const n = counts.get(entry.file) ?? 0;
    if (n !== entry.hits) out.push(`${entry.file}: ${n} hits, allowlist says ${entry.hits}`);
  }
  return out;
}

const CLOCK = /\bnew\s+Date\s*\(\s*\)|\bDate\.now\s*\(\s*\)/g;
const RANDOM = /\bMath\.random\s*\(\s*\)|\bcrypto\.(?:randomUUID\s*\(\s*\)|getRandomValues\s*\()/g;
/** A `locale` property in object-literal text: `{ locale` or `, locale` before `:`, `,` or `}`; never `${locale}`. */
const LOCALE_KEY = /(?:(?<!\$)\{|,)\s*locale\s*[:,}]/;

/** The text from an opening parenthesis to its balanced closing one. */
function balancedArgs(code: string, open: number): string {
  let depth = 0;
  for (let k = open; k < code.length; k++) {
    if (code[k] === '(') depth++;
    else if (code[k] === ')') {
      depth--;
      if (depth === 0) return code.slice(open, k + 1);
    }
  }
  return code.slice(open);
}

function localeNavigationCalls(code: string): RuleHit[] {
  const calls = /\.(?:push|replace|prefetch)\s*\(|\b(?:redirect|permanentRedirect)\s*\(/g;
  return [...code.matchAll(calls)]
    .filter((m) => LOCALE_KEY.test(balancedArgs(code, m.index + m[0].length - 1)))
    .map((m) => ({ index: m.index, text: m[0] }));
}

function linkLocaleProps(code: string): RuleHit[] {
  const hits: RuleHit[] = [];
  for (const m of code.matchAll(/<Link\b/g)) {
    let depth = 0;
    let end = m.index;
    for (; end < code.length; end++) {
      const c = code[end];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    if (/(?<![\w.-])locale\s*=(?!=)/.test(code.slice(m.index, end))) {
      hits.push({ index: m.index, text: '<Link locale=' });
    }
  }
  return hits;
}

const ROUTE_HANDLER =
  'A Route Handler: no runtime prefetch, and with Cache Components a handler that reads the clock runs per request (spec 6.3; installed route-handlers.md:65).';

/** The rules, in task order. */
export const RULES: readonly ForbiddenRule[] = [
  {
    id: 'no-experimental-use-cache',
    description:
      'next.config.ts sets no experimental.useCache: it is deprecated and cacheComponents replaces it (spec 6.1).',
    task: 13,
    glob: 'next.config.ts',
    clientModules: true,
    find: regexFinder(/\buseCache\b/g),
    examples: {
      hit: 'experimental: { useCache: true },',
      clean: '// experimental.useCache is gone',
    },
    allow: [],
  },
  {
    id: 'no-unstable-cache',
    description:
      'No unstable_cache: cached data is a use cache scope with cacheLife (spec 6.5, 7).',
    task: 13,
    glob: '**/*.{ts,tsx}',
    clientModules: true,
    find: regexFinder(/\bunstable_cache\b/g),
    examples: {
      hit: 'import { unstable_cache } from "next/cache";',
      clean: 'import { cacheLife } from "next/cache";',
    },
    allow: [],
  },
  {
    id: 'no-unstable-no-store',
    description: 'No unstable_noStore: the request-time line is await io() (spec 6.3, 7).',
    task: 13,
    glob: '**/*.{ts,tsx}',
    clientModules: true,
    find: regexFinder(/\bunstable_noStore\b/g),
    examples: { hit: 'unstable_noStore();', clean: 'await io();' },
    allow: [],
  },
  {
    id: 'no-segment-config',
    description:
      'No route segment config export (dynamic, revalidate, fetchCache, runtime, dynamicParams) under Cache Components (spec 7).',
    task: 13,
    glob: '**/*.{ts,tsx}',
    clientModules: true,
    find: regexFinder(
      /\bexport\s+(?:const|let|var)\s+(?:dynamic|revalidate|fetchCache|runtime|dynamicParams)\b/g,
    ),
    examples: {
      hit: 'export const dynamic = "force-dynamic";',
      clean: 'export const instant = false;',
    },
    allow: [],
  },
  {
    id: 'no-render-clock',
    description:
      'No argument-less new Date() or Date.now() in a module under app/ that is not a client module: rendering reads no server clock (spec 6.2, ruling 175).',
    task: 13,
    glob: 'app/**/*.{ts,tsx}',
    clientModules: false,
    find: regexFinder(CLOCK),
    examples: {
      hit: 'const now = new Date();',
      clean: 'const at = new Date(value); // Date.now()',
    },
    allow: [
      {
        file: 'app/api/graphql/stream/route.ts',
        hits: 1,
        reason: `${ROUTE_HANDLER} Date.now() computes the Retry-After of the rate limit.`,
      },
      {
        file: 'app/api/health/route.ts',
        hits: 1,
        reason: `${ROUTE_HANDLER} new Date() is the timestamp of the health response.`,
      },
      {
        file: 'app/api/worksheets/[id]/route.ts',
        hits: 1,
        reason: `${ROUTE_HANDLER} new Date() stamps deletedAt in a DELETE.`,
      },
    ],
  },
  {
    id: 'no-render-random',
    description:
      'No Math.random(), crypto.randomUUID() or crypto.getRandomValues() in a module under app/ that is not a client module: rendering reads no server randomness (ruling 189).',
    task: 13,
    glob: 'app/**/*.{ts,tsx}',
    clientModules: false,
    find: regexFinder(RANDOM),
    examples: {
      hit: 'const id = crypto.randomUUID();',
      clean: 'const id = useId(); // Math.random()',
    },
    allow: [],
  },
  {
    id: 'no-set-request-locale',
    description: 'No setRequestLocale: the locale is the [locale] root parameter (spec 6.4).',
    task: 19,
    glob: '**/*.{ts,tsx}',
    clientModules: true,
    find: regexFinder(/\bsetRequestLocale\b/g),
    examples: { hit: 'setRequestLocale(locale);', clean: 'await localeFromParams(params);' },
    allow: [],
  },
  {
    id: 'no-request-locale',
    description:
      'No requestLocale: i18n/request.ts reads next/root-params; next-intl deprecates requestLocale (spec 6.4).',
    task: 19,
    glob: '**/*.{ts,tsx}',
    clientModules: true,
    find: regexFinder(/\brequestLocale\b/g),
    examples: {
      hit: 'async ({ requestLocale }) => {',
      clean: 'async ({ locale: explicitLocale }) => {',
    },
    allow: [],
  },
  {
    id: 'no-locale-router-call',
    description:
      'No locale option on a router call or a redirect: every in-app change of locale is a document navigation (spec 6.4, ruling 167).',
    task: 19,
    glob: '**/*.{ts,tsx}',
    clientModules: true,
    find: localeNavigationCalls,
    examples: {
      hit: 'router.replace(pathname, { locale: newLocale });',
      clean:
        // biome-ignore lint/suspicious/noTemplateCurlyInString: the text under test is source code
        'const target = getPathname({ href: pathname, locale: newLocale }); window.location.assign(`${target}${window.location.search}${window.location.hash}`); router.push(`/${locale}/forum`);',
    },
    allow: [
      {
        file: 'app/[locale]/forum/new/page.tsx',
        hits: 1,
        reason:
          'The sign-in redirect keeps the request locale (localeFromParams in NewPostPage); it never changes it.',
      },
    ],
  },
  {
    id: 'no-link-locale',
    description:
      'No locale prop on Link: every in-app change of locale is a document navigation (spec 6.4).',
    task: 19,
    glob: '**/*.tsx',
    clientModules: true,
    find: linkLocaleProps,
    examples: {
      hit: '<Link href="/" locale="de">Deutsch</Link>',
      clean: '<Link href="/" className={locale === cur ? "on" : ""}>Home</Link>',
    },
    allow: [],
  },
];
