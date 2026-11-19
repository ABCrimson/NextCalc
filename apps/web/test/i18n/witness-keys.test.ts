/**
 * i18n coverage for the witness namespace (spec 4.4, P5, P14), driven by the runtime id lists of
 * @nextcalc/math-engine/verify in the pattern of test/i18n/solver-step-rules.test.ts.
 */
import {
  ASSUMPTION_IDS,
  CHECK_IDS,
  OBLIGATION_IDS,
  SKIP_REASONS,
  VERDICTS,
  WITNESS_KINDS,
} from '@nextcalc/math-engine/verify';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

// test/setup.ts mocks next-intl; the ICU check below needs the real createTranslator.
vi.unmock('next-intl');

const LOCALES = { en, de, es, fr, ja, ru, uk, zh } as const;

/** The sampling checks of P5 that S1 and S3 ship; S4 appends its own. */
const SAMPLING_CHECKS: readonly string[] = [
  'roots.allRealsProbe',
  'roots.signScan',
  'graph.samples',
  'graph.relationSigns',
  'derivative.dualNumber',
];

/** The checks whose fail line has a sentence for a point the expression is not defined at (WI-3). */
const UNDEFINED_FAIL_KEYS = [
  'checks.roots.substitute.failUndefined',
  'checks.roots.allRealsProbe.failUndefined',
] as const;

function lookup(root: unknown, dotted: string): unknown {
  return dotted.split('.').reduce<unknown>((node, segment) => {
    if (typeof node === 'object' && node !== null && Object.hasOwn(node, segment)) {
      return (node as Readonly<Record<string, unknown>>)[segment];
    }
    return undefined;
  }, root);
}

function args(message: string): string[] {
  return [...message.matchAll(/[{]([A-Za-z0-9_]+)/g)].map((m) => m[1] ?? '');
}

function requiredKeys(): string[] {
  const keys: string[] = [];
  for (const v of VERDICTS) keys.push(`verdict.${v}.label`, `verdict.${v}.summary`);
  for (const id of OBLIGATION_IDS) keys.push(`obligations.${id}`);
  for (const id of CHECK_IDS)
    for (const part of ['title', 'summary', 'line', 'fail']) keys.push(`checks.${id}.${part}`);
  for (const r of SKIP_REASONS) keys.push(`skip.${r}`);
  for (const id of ASSUMPTION_IDS) keys.push(`assumptions.${id}`);
  for (const k of WITNESS_KINDS) keys.push(`witnessKind.${k}`);
  // Controller ruling 88: the engine's roots.finite value witness (expected 'a finite number').
  keys.push('witnessKind.notFinite');
  // Controller ruling 90: the engine's English 'undefined' (the `actual` of a domain or pole point).
  keys.push('witnessKind.undefinedValue');
  keys.push('claim.complete', 'claim.completeComplex', 'claim.some', 'answer.noVerified');
  // Controller ruling 92: the engine's English claim constants (verify/roots.ts claimTextOf).
  keys.push('claim.allReals', 'claim.none', 'claim.noSolution', 'claim.noneFound');
  // The claim qualified inside the summary: lower-case kind words in the locale's own parentheses (WI-4).
  keys.push(
    'claim.qualified',
    'claim.inline.complete',
    'claim.inline.completeComplex',
    'claim.inline.some',
  );
  // A point the equation is not defined at reads as a sentence of its own (WI-3).
  keys.push(...UNDEFINED_FAIL_KEYS);
  // Controller ruling 94: the pending seal shows a word; VERDICTS has no 'pending'.
  keys.push('verdict.pending.label');
  keys.push(
    'receipt.open',
    'receipt.close',
    'receipt.rejectedOutput',
    'receipt.seed',
    'receipt.separator',
  );
  return keys;
}

describe.each(Object.entries(LOCALES))('witness messages: %s', (locale, messages) => {
  const witness = lookup(messages, 'witness');

  it('has every key, non-empty', () => {
    const missing = requiredKeys().filter((key) => {
      const value = lookup(witness, key);
      return typeof value !== 'string' || value.trim() === '';
    });
    expect(missing).toEqual([]);
  });

  it('is translated, not copied, and has no ASCII apostrophe (P14)', () => {
    /** Keys whose correct translation is spelled exactly as in English. */
    const SAME_OK = new Set([
      'fr:verdict.checked.summary',
      // A structural template, '{maths} ({kind})', identical wherever the parentheses are ASCII.
      ...['ru', 'uk', 'es', 'de', 'fr'].map((l) => `${l}:claim.qualified`),
    ]);
    const enWitness = lookup(en, 'witness');
    const copied = requiredKeys().filter((key) => {
      const value = String(lookup(witness, key));
      return (
        locale !== 'en' &&
        !SAME_OK.has(`${locale}:${key}`) &&
        value === String(lookup(enWitness, key)) &&
        /[A-Za-z]{4}/.test(value)
      );
    });
    expect(copied).toEqual([]);
    expect(requiredKeys().filter((key) => String(lookup(witness, key)).includes("'"))).toEqual([]);
  });

  it('states the range of every sampling check (P5)', () => {
    for (const id of SAMPLING_CHECKS) {
      const summary = String(lookup(witness, `checks.${id}.summary`));
      expect(args(summary)).toEqual(expect.arrayContaining(['samples', 'lo', 'hi']));
      // Controller ruling 87: the allRealsProbe range line also names the far probes it checked.
      if (id === 'roots.allRealsProbe') expect(args(summary)).toContain('far');
    }
  });

  it('names the variable, x and actual in roots.substitute.fail (4.4)', () => {
    expect(args(String(lookup(witness, 'checks.roots.substitute.fail')))).toEqual(
      expect.arrayContaining(['variable', 'x', 'actual']),
    );
  });

  it('never hard-codes the variable x in a check message (WI-1)', () => {
    const hardCoded = CHECK_IDS.flatMap((id) =>
      ['summary', 'line', 'fail'].map((part) => `checks.${id}.${part}`),
    )
      .concat(UNDEFINED_FAIL_KEYS)
      .filter((key) => /(^|[^A-Za-z{])x = [{]/.test(String(lookup(witness, key))));
    expect(hardCoded).toEqual([]);
  });

  it('gives the undefined-point sentences exactly the arguments variable and x (WI-3)', () => {
    for (const key of UNDEFINED_FAIL_KEYS)
      expect([...new Set(args(String(lookup(witness, key))))].sort()).toEqual(['variable', 'x']);
  });

  it('pins the arguments of every witnessKind message (WI-5)', () => {
    const want: Readonly<Record<string, readonly string[]>> = {
      point: ['actual', 'at', 'expected'],
      bracket: ['fHi', 'fLo', 'hi', 'lo', 'variable'],
      value: ['actual', 'expected'],
      bound: ['claim', 'max', 'min', 'samples'],
      notFinite: ['actual'],
      undefinedValue: [],
    };
    for (const [kind, names] of Object.entries(want))
      expect({
        kind,
        args: [...new Set(args(String(lookup(witness, `witnessKind.${kind}`))))].sort(),
      }).toEqual({ kind, args: names });
  });

  it('starts every plural branch with # so the argument scan reads no word as an argument (WI-2)', () => {
    const bad: string[] = [];
    for (const key of requiredKeys()) {
      const message = String(lookup(witness, key));
      for (const m of message.matchAll(/(?:zero|one|two|few|many|other)[ ]*[{]([^}]{0,1})/g))
        if (m[1] !== '#') bad.push(key);
    }
    expect(bad).toEqual([]);
  });

  it('uses only the params a check emits (Task 9 params table)', () => {
    const lineParams: Readonly<Record<string, readonly string[]>> = {
      'roots.finite': ['count'],
      'roots.identicallyZero': [],
      'roots.allRealsProbe': ['samples', 'lo', 'hi', 'far', 'variable'],
      'roots.substitute': ['count'],
      'roots.exactIsolation': ['count', 'halfWidth'],
      'roots.sturmCount': ['roots', 'claims'],
      'roots.signScan': ['samples', 'lo', 'hi'],
      // S3 (the Task 2 params table; spec 3.6.2)
      'value.exactRational': ['exact'],
      'value.specialAngle': ['exact'],
      'value.dualEvaluation': ['lo', 'hi'],
      'graph.samples': ['samples', 'lo', 'hi'],
      'graph.relationSigns': ['samples', 'lo', 'hi', 'ylo', 'yhi'],
      'derivative.polynomialIdentity': [],
      'derivative.dualNumber': ['samples', 'lo', 'hi'],
    };
    const failParams: Readonly<Record<string, readonly string[]>> = {
      'roots.finite': ['value'],
      'roots.identicallyZero': ['x', 'actual', 'variable'],
      'roots.allRealsProbe': ['x', 'actual', 'variable'],
      'roots.substitute': ['x', 'actual', 'variable'],
      'roots.exactIsolation': ['x', 'actual', 'variable'],
      'roots.sturmCount': [],
      'roots.signScan': ['a', 'b'],
      // S3: a value check writes the exact value it computed into `actual` (localized by actualText).
      'value.exactRational': ['actual', 'claimed'],
      'value.specialAngle': ['actual', 'claimed'],
      'value.dualEvaluation': ['claimed'],
      'graph.samples': ['x', 'actual', 'claimed', 'variable'],
      'graph.relationSigns': ['x', 'y'],
      'derivative.polynomialIdentity': ['x', 'actual', 'claimed', 'variable'],
      'derivative.dualNumber': ['x', 'variable'],
    };
    for (const id of CHECK_IDS) {
      const line = lineParams[id] ?? [];
      const fail = [...line, ...(failParams[id] ?? [])];
      for (const part of ['summary', 'line']) {
        for (const a of args(String(lookup(witness, `checks.${id}.${part}`))))
          expect({ id, part, a, ok: line.includes(a) }).toEqual({ id, part, a, ok: true });
      }
      for (const a of args(String(lookup(witness, `checks.${id}.fail`))))
        expect({ id, a, ok: fail.includes(a) }).toEqual({ id, a, ok: true });
    }
  });

  it('every message formats, and plurals use exactly the CLDR categories of the locale', () => {
    const t = createTranslator({
      // Reason for the cast: Object.entries widens the LOCALES keys to string; they are the locales.
      locale: locale as keyof typeof LOCALES,
      messages,
      namespace: 'witness',
      onError: (error) => {
        throw error;
      },
    });
    const params = {
      count: 3,
      value: 'NaN',
      x: '1',
      actual: '2',
      halfWidth: '1e-9',
      samples: 2001,
      lo: '-5',
      hi: '5',
      far: '±10^1',
      a: '1',
      b: '2',
      roots: 2,
      claims: 2,
      seed: 's',
      at: 'x = 1',
      expected: '0',
      variable: 'x',
      fLo: '-1',
      fHi: '1',
      min: '0',
      max: '1',
      claim: '2',
      maths: 'x = 1',
      kind: 'k',
      // S3: the value checks' exact and claimed values; graph.relationSigns' y and its y window.
      exact: '7/2 = 3.5',
      claimed: '3.6',
      y: '2',
      ylo: '-5',
      yhi: '5',
    };
    const cldr = new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
    // CLDR 'many' selects only millions and compact forms in es and fr; no sample count reaches it.
    if (locale === 'es' || locale === 'fr') cldr.delete('many');
    for (const key of requiredKeys()) {
      // Reason for the casts: the key is a runtime string from the id lists, and next-intl types
      // keys and values from en.json, which a dynamic key and a shared params bag cannot satisfy.
      expect(() => t(key as never, params as never)).not.toThrow();
      const message = String(lookup(witness, key));
      if (!message.includes(', plural,')) continue;
      const categories = new Set(
        [...message.matchAll(/(zero|one|two|few|many|other)[ ]*[{]/g)].map((m) => m[1]),
      );
      expect({ key, categories: [...categories].sort() }).toEqual({
        key,
        categories: [...cldr].sort(),
      });
    }
  });
});
