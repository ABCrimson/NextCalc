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
import { describe, expect, it } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

const LOCALES = { en, de, es, fr, ja, ru, uk, zh } as const;

/** The sampling checks of P5 that S1 ships; S3 and S4 append theirs. */
const SAMPLING_CHECKS: readonly string[] = ['roots.allRealsProbe', 'roots.signScan'];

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
  keys.push('claim.complete', 'claim.completeComplex', 'claim.some', 'answer.noVerified');
  keys.push('receipt.open', 'receipt.close', 'receipt.rejectedOutput', 'receipt.seed');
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
    const SAME_OK = new Set(['fr:verdict.checked.summary']);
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

  it('names x and actual in roots.substitute.fail (4.4)', () => {
    expect(args(String(lookup(witness, 'checks.roots.substitute.fail')))).toEqual(
      expect.arrayContaining(['x', 'actual']),
    );
  });

  it('uses only the params a check emits (Task 9 params table)', () => {
    const lineParams: Readonly<Record<string, readonly string[]>> = {
      'roots.finite': ['count'],
      'roots.identicallyZero': [],
      'roots.allRealsProbe': ['samples', 'lo', 'hi', 'far'],
      'roots.substitute': ['count'],
      'roots.exactIsolation': ['count', 'halfWidth'],
      'roots.sturmCount': ['roots', 'claims'],
      'roots.signScan': ['samples', 'lo', 'hi'],
    };
    const failParams: Readonly<Record<string, readonly string[]>> = {
      'roots.finite': ['value'],
      'roots.identicallyZero': ['x', 'actual'],
      'roots.allRealsProbe': ['x', 'actual'],
      'roots.substitute': ['x', 'actual'],
      'roots.exactIsolation': ['x', 'actual'],
      'roots.sturmCount': [],
      'roots.signScan': ['a', 'b'],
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
});
