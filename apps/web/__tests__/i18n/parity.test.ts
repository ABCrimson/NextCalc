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

const enFlat = flatten(en);

describe.each(Object.entries(LOCALES))('message key parity: %s', (locale, messages) => {
  const flat = flatten(messages);

  it('contains every key of en.json', () => {
    const missing = Object.keys(enFlat).filter((key) => !(key in flat));
    expect(missing).toEqual([]);
  });

  it('contains no key absent from en.json', () => {
    const extra = Object.keys(flat).filter((key) => !(key in enFlat));
    expect(extra).toEqual([]);
  });

  it('reports strings identical to English (informational, never fails)', () => {
    const identical = Object.keys(enFlat).filter(
      (key) => flat[key] === enFlat[key] && /[A-Za-z]{4}/.test(enFlat[key] ?? ''),
    );
    if (identical.length > 0) {
      console.warn(`[i18n] ${locale}: ${identical.length} strings identical to en`);
    }
    expect(identical.length).toBeLessThanOrEqual(Object.keys(enFlat).length);
  });
});
