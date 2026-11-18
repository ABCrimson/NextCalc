/** Form controls (input, textarea, select, SelectTrigger) draw their boundary in --color-field, never the decorative rule (spec 5.2, 6.2). */
import { describe, expect, it } from 'vitest';
import { CANVAS_ISLANDS } from './raw-colour';
import { lineOf, sourceFiles } from './scan';

const CONTROL = /<(?:Input|Textarea|textarea|input|select|SelectTrigger)(?![A-Za-z0-9_])/g;
const BARE_BORDER = /(?<![\w:/-])border(?![\w-])/;
const FIELD_BORDER = /border-(?:input|field)\b/;

/** The opening tag from `start` to its closing `>`, skipping `>` inside braces and quotes. */
function openingTag(text: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

function drawsRule(tag: string): boolean {
  return tag.includes('border-border') || (BARE_BORDER.test(tag) && !FIELD_BORDER.test(tag));
}

describe('control boundaries (spec 6.2, acceptance 14)', () => {
  it('no form control draws the rule colour (border-border or a bare border)', () => {
    const found = sourceFiles(['app', 'components'], ['.tsx'])
      .filter((file) => CANVAS_ISLANDS.includes(file.rel) === false)
      .flatMap((file) =>
        [...file.text.matchAll(CONTROL)]
          .filter((m) => drawsRule(openingTag(file.text, m.index)))
          .map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
      );
    expect(found).toEqual([]);
  });

  it('the judge flags a select with a bare border and spares border-input', () => {
    expect(drawsRule('<select className="rounded-md border bg-background">')).toBe(true);
    expect(drawsRule('<SelectTrigger className="border-border/50">')).toBe(true);
    expect(drawsRule('<select className="rounded-md border border-input bg-background">')).toBe(
      false,
    );
  });
});
