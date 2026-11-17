import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { AbstractIntlMessages } from 'next-intl';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import de from '@/messages/de.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import fr from '@/messages/fr.json';
import ja from '@/messages/ja.json';
import ru from '@/messages/ru.json';
import uk from '@/messages/uk.json';
import zh from '@/messages/zh.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import FormulasPage from './page';

vi.unmock('next-intl');
vi.mock('motion/react', () => {
  const motionProps = new Set([
    'initial',
    'animate',
    'exit',
    'transition',
    'whileInView',
    'viewport',
  ]);
  const m = new Proxy(
    {},
    {
      get:
        (_target, tag: string) =>
        ({ children, ...props }: Record<string, unknown>) =>
          createElement(
            tag,
            Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key))),
            children as never,
          ),
    },
  );
  return { m, AnimatePresence: ({ children }: { children?: unknown }) => children };
});
// Mirrors the real MathRenderer's focus behaviour: a display-mode equation is focusable.
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression, displayMode }: { expression: string; displayMode?: boolean }) =>
    createElement(
      'span',
      { 'data-testid': 'math', tabIndex: displayMode ? 0 : undefined },
      expression,
    ),
}));

describe('formulas page half-angle entry', () => {
  const source = readFileSync(join(__dirname, 'page.tsx'), 'utf8');

  it('copies both the sin and the cos half-angle identity, matching the latex', () => {
    const entry = source
      .split(/\n {2}\{\n/)
      .find((block) => block.includes(String.raw`\\sin\\tfrac{\\theta}{2}`));
    expect(entry).toBeDefined();
    const expression = /\n\s*expression: ('.*'),?\n/.exec(entry ?? '')?.[1] ?? '';
    expect(expression).toContain('sin(θ/2) = ±√((1-cos θ)/2)');
    expect(expression).toContain('cos(θ/2) = ±√((1+cos θ)/2)');
  });
});

type Tree = { [key: string]: string | Tree };

function setLeaf(tree: Tree, key: string, value: string): void {
  tree[key] = value;
}

/** Returns the child tree under `key`, creating it when absent. */
function child(tree: Tree, key: string): Tree {
  const existing = tree[key];
  if (typeof existing === 'object') return existing;
  const created: Tree = {};
  tree[key] = created;
  return created;
}

/** The `formulas` namespace as `messages/en.json` ships it, or the English column of the i18n request until it is merged. */
function englishFormulas(): Tree {
  if ('formulas' in en) return structuredClone(en.formulas) as Tree;
  const request: { set: Record<string, { en: string }> } = JSON.parse(
    readFileSync(
      join(
        process.cwd(),
        '..',
        '..',
        '.claude',
        'run',
        '2026-11-16',
        'i18n-requests',
        'B-webapp-12.json',
      ),
      'utf8',
    ),
  );
  const root: Tree = {};
  for (const [path, value] of Object.entries(request.set)) {
    const segments = path.split('.').slice(1);
    const leaf = segments.pop();
    if (leaf === undefined) continue;
    let node = root;
    for (const segment of segments) node = child(node, segment);
    node[leaf] = value.en;
  }
  return root;
}

/**
 * Builds a catalogue whose `formulas` namespace holds every key the page reads
 * (a missing key fails the render), then replaces three strings with sentinels
 * to prove they come from messages.
 */
function buildMessages(): AbstractIntlMessages {
  const formulas = englishFormulas();
  setLeaf(child(child(formulas, 'items'), 'quadratic-formula'), 'name', 'SENTINEL quadratic name');
  setLeaf(child(formulas, 'ui'), 'searchPlaceholder', 'SENTINEL search placeholder');
  setLeaf(child(formulas, 'categories'), 'algebra', 'SENTINEL algebra');
  return { formulas };
}

describe('formulas page translations', () => {
  afterEach(cleanup);

  it('takes formula names, category labels and the search placeholder from messages', () => {
    renderWithIntl(createElement(FormulasPage), { messages: buildMessages() });

    expect(screen.getByText('SENTINEL quadratic name')).toBeDefined();
    expect(screen.getByPlaceholderText('SENTINEL search placeholder')).toBeDefined();
    expect(screen.getAllByText('SENTINEL algebra').length).toBeGreaterThan(0);
    expect(screen.queryByText('Quadratic Formula')).toBeNull();
  });

  it('searches the translated name and reports the count through an ICU plural', () => {
    renderWithIntl(createElement(FormulasPage), { messages: buildMessages() });

    fireEvent.change(screen.getByPlaceholderText('SENTINEL search placeholder'), {
      target: { value: 'sentinel quadratic' },
    });

    expect(screen.getByText('SENTINEL quadratic name')).toBeDefined();
    expect(screen.getByRole('status').textContent).toContain('1 formula');
    expect(screen.getByRole('status').textContent).toContain('sentinel quadratic');
  });
});

describe('formulas page theme', () => {
  afterEach(cleanup);

  it('renders cards and chips with theme tokens, not dark-only hues', () => {
    const { container } = renderWithIntl(createElement(FormulasPage), {
      messages: buildMessages(),
    });
    const dark = /from-\w+-950|text-\w+-(100|200|300)\b|oklch\(/;
    const offenders = [...container.querySelectorAll('[class]')].filter((el) =>
      dark.test(el.getAttribute('class') ?? ''),
    );
    expect(offenders).toEqual([]);
    const cards = container.querySelectorAll('article');
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card.className).toContain('bg-card');
  });

  it('marks the selected category filter with aria-pressed and a border cue', () => {
    renderWithIntl(createElement(FormulasPage), { messages: buildMessages() });
    const button = screen
      .getAllByRole('button', { pressed: false })
      .find((b) => b.className.includes('justify-between'));
    expect(button).toBeDefined();
    fireEvent.click(button as HTMLElement);
    const pressed = screen.getAllByRole('button', { pressed: true });
    expect(pressed).toHaveLength(1);
    expect(pressed[0]?.className).toContain('border-foreground');
  });
});

describe('formulas page accessibility', () => {
  afterEach(cleanup);

  const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

  it('names each category filter by its visible text and reports selection through aria-pressed', () => {
    renderWithIntl(createElement(FormulasPage), { messages: buildMessages() });

    const filter = screen.getByRole('button', { name: /^SENTINEL algebra \d+$/, pressed: false });
    fireEvent.click(filter);
    expect(screen.getByRole('button', { name: /^SENTINEL algebra \d+$/, pressed: true })).toBe(
      filter,
    );
  });

  it('keeps the copy cards free of focusable content hidden from assistive technology', () => {
    const { container } = renderWithIntl(createElement(FormulasPage), {
      messages: buildMessages(),
    });

    const cards = [...container.querySelectorAll('article')];
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      // The equation is inert: out of the tab order and the accessibility tree, so the
      // title's copy button is the one control keyboard and screen-reader users meet.
      expect(card).not.toHaveAttribute('role');
      expect(card).not.toHaveAttribute('tabindex');
      const inner = [...card.querySelectorAll<HTMLElement>(FOCUSABLE)];
      expect(inner.filter((element) => !element.closest('[inert]'))).toEqual([
        card.querySelector('h3 > button'),
      ]);
      for (const hidden of card.querySelectorAll('[aria-hidden="true"]')) {
        expect(hidden.querySelector(FOCUSABLE)).toBeNull();
      }
    }
  });
});

/** Every catalogue description ends with its own sentence mark and never with two. */
const DESCRIPTION_CASES: Array<[locale: string, catalogue: typeof en]> = [
  ['en', en],
  ['ru', ru],
  ['es', es],
  ['uk', uk],
  ['de', de],
  ['fr', fr],
  ['ja', ja],
  ['zh', zh],
];

describe('formulas card names', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each(DESCRIPTION_CASES)(
    '%s: every description ends with a single sentence mark',
    (_locale, catalogue) => {
      const items = Object.values(catalogue.formulas.items);
      expect(items.length).toBeGreaterThan(0);
      for (const { description } of items) {
        expect(description).toMatch(/[.。]$/);
        expect(description).not.toMatch(/(\.|。)(\.|。)$/);
      }
    },
  );

  it('names each copy button by its visible title and describes it by the card text', () => {
    const messages = buildMessages();
    renderWithIntl(createElement(FormulasPage), { messages });
    const formulas = englishFormulas();
    const description = child(child(formulas, 'items'), 'quadratic-formula')['description'];
    const hint = child(formulas, 'ui')['copyHint'];
    const button = screen.getByRole('button', { name: 'SENTINEL quadratic name' });
    expect(button.closest('h3')).not.toBeNull();
    expect(button.textContent).toBe('SENTINEL quadratic name');
    expect(button).toHaveAccessibleDescription(`${String(description)} ${String(hint)}`);
  });

  it('copies the expression when the title button is pressed', () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderWithIntl(createElement(FormulasPage), { messages: buildMessages() });
    fireEvent.click(screen.getByRole('button', { name: 'SENTINEL quadratic name' }));
    expect(writeText).toHaveBeenCalledWith('x = (-b ± sqrt(b² - 4ac)) / (2a)');
  });
});
