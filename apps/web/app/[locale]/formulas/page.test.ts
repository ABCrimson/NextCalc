import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { AbstractIntlMessages } from 'next-intl';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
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
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) =>
    createElement('span', { 'data-testid': 'math' }, expression),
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
