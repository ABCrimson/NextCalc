import messages from '../messages/en.json';

/** Values for the `{name}` placeholders of a catalogue message. */
type Values = Readonly<Record<string, string | number>>;

/** Reads the raw message at a dotted path, failing loudly when the catalogue lacks it. */
function lookup(path: string): string {
  let node: unknown = messages;
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, part)) {
      throw new Error(`messages/en.json has no key "${path}"`);
    }
    node = Reflect.get(node, part);
  }
  if (typeof node !== 'string') throw new Error(`messages/en.json key "${path}" is not a string`);
  return node;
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
