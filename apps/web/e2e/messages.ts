import type { Locale } from '../i18n/routing';
import de from '../messages/de.json';
import en from '../messages/en.json';
import es from '../messages/es.json';
import fr from '../messages/fr.json';
import ja from '../messages/ja.json';
import ru from '../messages/ru.json';
import uk from '../messages/uk.json';
import zh from '../messages/zh.json';

/** Every locale's catalogue; the `Locale` key type makes a missing locale a type error. */
const catalogues: Readonly<Record<Locale, unknown>> = { en, ru, es, uk, de, fr, ja, zh };

/** Values for the `{name}` placeholders of a catalogue message. */
type Values = Readonly<Record<string, string | number>>;

/** Reads the raw message at a dotted path, failing loudly when the catalogue lacks it. */
function lookup(path: string, locale: Locale = 'en'): string {
  let node: unknown = catalogues[locale];
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, part)) {
      throw new Error(`messages/${locale}.json has no key "${path}"`);
    }
    node = Reflect.get(node, part);
  }
  if (typeof node !== 'string') {
    throw new Error(`messages/${locale}.json key "${path}" is not a string`);
  }
  return node;
}

/** The raw message at `path` in `locale`'s catalogue, for specs that cover every locale. */
export function localeMessage(locale: Locale, path: string): string {
  return lookup(path, locale);
}

/** Escapes a string for use inside a RegExp. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The English message at `path` with its `{name}` placeholders filled in, so specs
 * name controls from the catalogue instead of hard-coding copy.
 */
export function message(path: string, values: Values = {}): string {
  return lookup(path).replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`message "${path}" needs a value for {${name}}`);
    return String(value);
  });
}

/**
 * An anchored pattern for the message at `path`. Placeholders with a value match it
 * exactly; the rest match any text, so a spec can ignore a position it does not control.
 */
export function messagePattern(path: string, values: Values = {}): RegExp {
  const body = lookup(path)
    .split(/(\{\w+\})/)
    .map((part) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      if (name === undefined) return escapeRegExp(part);
      const value = values[name];
      return value === undefined ? '.+?' : escapeRegExp(String(value));
    })
    .join('');
  return new RegExp(`^${body}$`);
}

/** The English message at `line.<key>` (the Line's namespace, spec 4.4), `{name}` placeholders filled. */
export function lineText(key: string, values: Values = {}): string {
  return message(`line.${key}`, values);
}
