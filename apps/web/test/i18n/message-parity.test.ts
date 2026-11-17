import { describe, expect, it } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';

const LOCALES = { ru, es, uk, de, fr, ja, zh } as const;

function flatten(tree: unknown, prefix = '', out: Record<string, string> = {}) {
  if (typeof tree === 'string') {
    out[prefix] = tree;
  } else if (typeof tree === 'object' && tree !== null) {
    for (const [key, value] of Object.entries(tree)) {
      flatten(value, prefix ? `${prefix}.${key}` : key, out);
    }
  }
  return out;
}

/** Top-level ICU argument names used by a message, e.g. `{count}` or `{n, plural, ...}`. */
function icuArguments(message: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  let start = -1;
  for (let i = 0; i < message.length; i++) {
    const ch = message[i];
    if (ch === '{') {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        const name = message.slice(start, i).split(',')[0]?.trim();
        if (name && /^[A-Za-z_]\w*$/.test(name)) names.add(name);
      }
    }
  }
  return [...names].sort();
}

const enFlat = flatten(en);

describe.each(Object.entries(LOCALES))('ICU argument parity: %s', (_locale, messages) => {
  it('uses the same placeholder names as en.json for every translated key', () => {
    const flat = flatten(messages);
    const mismatched = Object.keys(flat)
      .filter((key) => key in enFlat)
      .filter(
        (key) =>
          JSON.stringify(icuArguments(flat[key] ?? '')) !==
          JSON.stringify(icuArguments(enFlat[key] ?? '')),
      );
    expect(mismatched).toEqual([]);
  });
});
