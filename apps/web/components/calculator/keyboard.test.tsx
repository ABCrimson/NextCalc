/**
 * Accessible names of the calculator keypad, rendered through the real
 * next-intl provider and the shipped English catalogue.
 *
 * WCAG 2.5.3 (Label in Name): a key whose face shows text has an accessible
 * name that starts with that text, so a speech-input user can say what they
 * see. The description from the `calc` messages follows the face.
 *
 * Also the keypad's key scope (ruling 106, E19): with a scope provided, page-wide keys act only
 * when their target lies inside it.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, screen, within } from '@testing-library/react';
import { type ReactNode, useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { Keyboard } from './keyboard';
import { KeypadScopeContext } from './keypad-scope';

vi.unmock('next-intl');

const calc = en.calc;

describe('Keyboard accessible names', () => {
  it('starts every described key name with its visible face text', () => {
    renderWithIntl(<Keyboard onInput={vi.fn()} angleMode="deg" memory={2} />);

    const expected: readonly (readonly [face: string, description: string])[] = [
      ['DEG', calc.angleDeg],
      ['M+', calc.memoryAdd],
      ['MR', calc.memoryRecall],
      ['MC', calc.memoryClear],
      ['sin', calc.sine],
      ['cos', calc.cosine],
      ['tan', calc.tangent],
      ['log', calc.log],
      ['ln', calc.ln],
      ['exp', calc.exp],
      ['√', calc.sqrt],
      ['x²', calc.square],
      ['|x|', calc.abs],
      ['n!', calc.factorial],
      ['nCr', calc.combinations],
      ['mod', calc.modulo],
      ['/', calc.divide],
      ['^', calc.power],
      ['*', calc.multiply],
      ['π', calc.pi],
      ['-', calc.minus],
      ['e', calc.euler],
      ['.', calc.decimalPoint],
      ['=', calc.equals],
      ['+', calc.plus],
      ['C', calc.clearAll],
    ];

    for (const [face, description] of expected) {
      const key = screen.getByRole('button', { name: `${face}, ${description}` });
      expect(key).toHaveTextContent(face);
    }
  });

  it('names digit and bracket keys by their face alone', () => {
    renderWithIntl(<Keyboard onInput={vi.fn()} />);

    for (const face of ['0', '1', '7', '(', ')', ',']) {
      expect(screen.getByRole('button', { name: face })).toHaveTextContent(face);
    }
  });

  it('names the angle toggle after the current mode in radians', () => {
    renderWithIntl(<Keyboard onInput={vi.fn()} angleMode="rad" />);

    expect(screen.getByRole('button', { name: `RAD, ${calc.angleRad}` })).toBeInTheDocument();
  });

  it('labels the groups, instructions and memory status from the catalogue', () => {
    renderWithIntl(<Keyboard onInput={vi.fn()} memory={42} />);

    const keypad = screen.getByRole('group', { name: calc.keyboard });
    expect(keypad).toHaveAccessibleDescription(calc.keyboardSrInstructions);
    expect(within(keypad).getByRole('group', { name: calc.utilityControls })).toBeInTheDocument();
    expect(
      within(keypad).getByRole('group', { name: calc.scientificFunctions }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('status', { name: calc.memoryContains.replace('{value}', '42') }),
    ).toBeInTheDocument();
  });

  it('translates the names in another locale', async () => {
    const ru = (await import('@/messages/ru.json')).default;
    renderWithIntl(<Keyboard onInput={vi.fn()} />, { locale: 'ru', messages: ru });

    expect(screen.getByRole('button', { name: `ln, ${ru.calc.ln}` })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: ru.calc.keyboard })).toBeInTheDocument();
  });
});

describe('Keyboard key colours (spec 5.2: the primary, destructive and calculator fills are ink)', () => {
  it('puts no white text on a key filled with an ink token', () => {
    const source = readFileSync(resolve(import.meta.dirname, 'keyboard.tsx'), 'utf8');
    expect(source).not.toMatch(
      /(?:from|bg)-(?:calculator-(?:equals|operator|special)|destructive)\b[^`]*\btext-white\b/,
    );
  });
});

/** The home Keypad disclosure in miniature: a scope element around the keypad (E19). */
function Scoped({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);
  return (
    <KeypadScopeContext value={scope}>
      <div ref={scope}>{children}</div>
    </KeypadScopeContext>
  );
}

describe('Keyboard key scope (ruling 106, E19)', () => {
  it('ignores a key whose target lies outside the provided scope', () => {
    const onInput = vi.fn();
    renderWithIntl(
      <Scoped>
        <Keyboard onInput={onInput} />
      </Scoped>,
    );
    // fireEvent returns false when a handler called preventDefault.
    expect(fireEvent.keyDown(document.body, { key: '7' })).toBe(true);
    expect(onInput).not.toHaveBeenCalled();
  });

  it('acts on a key typed with focus inside the scope', () => {
    const onInput = vi.fn();
    renderWithIntl(
      <Scoped>
        <Keyboard onInput={onInput} />
      </Scoped>,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: '7' }), { key: '7' });
    expect(onInput).toHaveBeenCalledWith({ type: 'KEY_PRESS', payload: '7' });
  });

  it('acts on a body key as before when no scope is provided', () => {
    const onInput = vi.fn();
    renderWithIntl(<Keyboard onInput={onInput} />);
    expect(fireEvent.keyDown(document.body, { key: '7' })).toBe(false);
    expect(onInput).toHaveBeenCalledWith({ type: 'KEY_PRESS', payload: '7' });
  });
});
