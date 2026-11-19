/**
 * i18n coverage for the line namespace (spec 4.4, P14, acceptance 10), driven by the runtime lists of
 * @nextcalc/math-engine/intent, lib/workers/line-protocol.ts and lib/line/messages.ts, in the pattern of
 * witness-keys.test.ts.
 */
import {
  LINE_ERROR_CODES,
  REWRITE_REASONS,
  UNSUPPORTED_REASONS,
  VIEW_IDS,
} from '@nextcalc/math-engine/intent';
import { renderHook } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LINE_EXTRA_KEYS, TRY_CHIP_INPUTS, useLineTranslator } from '@/lib/line/messages';
import { WITHHELD_REASONS } from '@/lib/workers/line-protocol';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

// test/setup.ts mocks next-intl; these checks need the real createTranslator and provider.
vi.unmock('next-intl');

const LOCALES = { en, de, es, fr, ja, ru, uk, zh } as const;

/** The two home keys the Line's section adds (ruling 91, E16); they live outside the line namespace. */
const HOME_KEYS = ['line.caption', 'keypad.summary'] as const;

function lookup(root: unknown, dotted: string): unknown {
  return dotted.split('.').reduce<unknown>((node, segment) => {
    if (typeof node === 'object' && node !== null && Object.hasOwn(node, segment)) {
      return (node as Readonly<Record<string, unknown>>)[segment];
    }
    return undefined;
  }, root);
}

/** ICU argument names, `{name}` or `{name, …`; a word that opens a branch text is not one. */
function args(message: string): string[] {
  return [
    ...new Set([...message.matchAll(/[{]\s*([A-Za-z_]\w*)\s*[,}]/g)].map((m) => m[1] ?? '')),
  ].sort();
}

function requiredKeys(): string[] {
  const keys: string[] = [];
  for (const reason of REWRITE_REASONS) keys.push(`rewrites.${reason}`);
  for (const code of LINE_ERROR_CODES) keys.push(`errors.${code}`);
  for (const reason of UNSUPPORTED_REASONS) keys.push(`unsupported.${reason}`);
  for (const id of VIEW_IDS) keys.push(`views.${id}.title`);
  for (const reason of WITHHELD_REASONS) keys.push(`withheld.${reason}`);
  for (let n = 1; n <= TRY_CHIP_INPUTS.length; n++) keys.push(`tryChips.${n}.label`);
  keys.push(...LINE_EXTRA_KEYS);
  return keys;
}

describe.each(Object.entries(LOCALES))('line messages: %s', (locale, messages) => {
  const line = lookup(messages, 'line');
  const home = lookup(messages, 'home');

  it('has every line key and the two home keys, non-empty, with no ASCII apostrophe', () => {
    const missing = [
      ...requiredKeys().filter((key) => {
        const value = lookup(line, key);
        return typeof value !== 'string' || value.trim() === '';
      }),
      ...HOME_KEYS.filter((key) => {
        const value = lookup(home, key);
        return typeof value !== 'string' || value.trim() === '';
      }).map((key) => `home.${key}`),
    ];
    expect(missing).toEqual([]);
    // An ASCII apostrophe starts an ICU quote; French elisions use U+2019.
    expect(requiredKeys().filter((key) => String(lookup(line, key)).includes("'"))).toEqual([]);
  });

  it('uses the ICU argument names of en.json in every key', () => {
    const enLine = lookup(en, 'line');
    for (const key of requiredKeys()) {
      expect({ key, args: args(String(lookup(line, key))) }).toEqual({
        key,
        args: args(String(lookup(enLine, key))),
      });
    }
  });

  it('puts {position} in every error message but decimal-comma, {hint} only there, a select only in generic', () => {
    for (const code of LINE_ERROR_CODES) {
      const names = args(String(lookup(line, `errors.${code}`)));
      if (code === 'decimal-comma') expect({ code, names }).toEqual({ code, names: ['hint'] });
      else expect({ code, names }).toEqual({ code, names: ['position'] });
    }
    const withHint = requiredKeys().filter((key) =>
      args(String(lookup(line, key))).includes('hint'),
    );
    expect(withHint).toEqual(['errors.decimal-comma']);
    // Ruling 108 f: generic is the one select; the Line passes position 'none' when the error has no position.
    const withSelect = requiredKeys().filter((key) =>
      /[{]\s*\w+\s*,\s*select\s*,/.test(String(lookup(line, key))),
    );
    expect(withSelect).toEqual(['errors.generic']);
    // Reason for the cast: Object.entries widens the LOCALES keys to string; they are the locales.
    const t = createTranslator({
      locale: locale as keyof typeof LOCALES,
      messages,
      namespace: 'line',
      onError: (error) => {
        throw error;
      },
    });
    const none = t('errors.generic', { position: 'none' });
    const placed = t('errors.generic', { position: 7 });
    expect({
      none: /none|\d|[{}]/.test(none),
      placed: placed.includes('7'),
      differ: none !== placed,
    }).toEqual({
      none: false,
      placed: true,
      differ: true,
    });
  });

  it('formats every message; plural branches start with # and use the CLDR categories of the locale', () => {
    // Reason for the cast: Object.entries widens the LOCALES keys to string; they are the locales.
    const typedLocale = locale as keyof typeof LOCALES;
    const t = createTranslator({
      locale: typedLocale,
      messages,
      namespace: 'line',
      onError: (error) => {
        throw error;
      },
    });
    const params = {
      from: '×',
      to: '*',
      position: 3,
      hint: '1.5',
      count: 2,
      names: 'Value, Graph',
      link: (chunks: string) => chunks,
    };
    const cldr = new Set(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
    // CLDR 'many' selects only millions and compact forms in es and fr; no count the Line shows reaches it.
    if (locale === 'es' || locale === 'fr') cldr.delete('many');
    for (const key of requiredKeys()) {
      // Reason for the casts: the key is a runtime string from the lists, and next-intl types keys and
      // values from en.json, which a dynamic key and a shared params bag cannot satisfy.
      expect(() => t.markup(key as never, params as never)).not.toThrow();
      const message = String(lookup(line, key));
      if (!message.includes(', plural,')) continue;
      for (const m of message.matchAll(/(?:zero|one|two|few|many|other)[ ]*[{]([^}]{0,1})/g)) {
        expect({ key, branchStart: m[1] }).toEqual({ key, branchStart: '#' });
      }
      const categories = new Set(
        [...message.matchAll(/(zero|one|two|few|many|other)[ ]*[{]/g)].map((m) => m[1]),
      );
      expect({ key, categories: [...categories].sort() }).toEqual({
        key,
        categories: [...cldr].sort(),
      });
    }
    const tHome = createTranslator({
      locale: typedLocale,
      messages,
      namespace: 'home',
      onError: (error) => {
        throw error;
      },
    });
    for (const key of HOME_KEYS) expect(() => tHome(key as never)).not.toThrow();
  });
});

describe('lib/line/messages', () => {
  it('pins the three try-chip inputs of spec 4.3 and lists each extra key once', () => {
    expect(TRY_CHIP_INPUTS).toEqual(['x^3 - 3x^2 + 2x', 'sin(30)', 'x(x-1) ?= x^2 - x']);
    expect(new Set(LINE_EXTRA_KEYS).size).toBe(LINE_EXTRA_KEYS.length);
    expect(LINE_EXTRA_KEYS).toHaveLength(12);
  });

  it('useLineTranslator translates a runtime-built key with its values and returns an unknown key unchanged', () => {
    const wrapper = ({ children }: { readonly children: ReactNode }) =>
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en,
        timeZone: 'UTC',
        children,
      });
    const { result } = renderHook(() => useLineTranslator(), { wrapper });
    expect(result.current('rewrites.implicit-multiply', { from: 'x(x-1)', to: 'x*(x-1)' })).toBe(
      'x(x-1) is read as the product x*(x-1)',
    );
    expect(result.current('views.noSuchView.title')).toBe('views.noSuchView.title');
    // Ruling 108 f: the two branches of the generic select, as the Line (Task 18) calls them.
    expect(result.current('errors.generic', { position: 'none' })).toBe(
      'This input cannot be read',
    );
    expect(result.current('errors.generic', { position: 5 })).toBe(
      'This input cannot be read (position 5)',
    );
  });
});
