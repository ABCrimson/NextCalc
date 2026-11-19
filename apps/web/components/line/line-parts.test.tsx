/** LineInput, ReadAs, ViewList, WithheldNote and TryChips (spec 4.2, 4.3; P7 web half). */
import type { Classification, ViewId, ViewResult } from '@nextcalc/math-engine/intent';
import type { Receipt, Verdict } from '@nextcalc/math-engine/verify';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TRY_CHIP_INPUTS, TRY_CHIPS_SHOWN } from '@/lib/line/messages';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { LineInput } from './line-input';
import { ReadAs } from './read-as';
import { TryChips } from './try-chips';
import { ViewList } from './view-list';
import { WithheldNote } from './withheld-note';

vi.unmock('next-intl');
vi.mock('@/components/math/math', () => ({
  MathTex: ({ tex }: { tex: string }) => <span data-testid="tex">{tex}</span>,
  warmMathFont: vi.fn(),
}));
// No theme, so no plot: jsdom resolves no token colour (the plot engine's "Unrecognised colour" warning);
// the views' plotting is views.test.tsx's.
vi.mock('@/lib/plot/plot-theme', () => ({ usePlotTheme: () => null }));

function receipt(verdict: Verdict): Receipt {
  return {
    v: 1,
    operation: 'graph',
    input: {},
    claim: 'CLAIM-TEXT',
    readAs: 'READ-AS-TEXT',
    verdict,
    obligations: [],
    checks: [],
    assumptions: [],
    seed: 'seed',
    elapsedMs: 0,
  };
}
const view = (id: ViewId, verdict: Verdict, receiptVerdict: Verdict = verdict): ViewResult => ({
  id,
  verdict,
  receipt: receipt(receiptVerdict),
  display: { id: 'value', plain: 'VALUE-TEXT', latex: '42' },
  elapsedMs: 1,
});
const classified = (
  intent: Classification['intent'],
  extra: Partial<Classification> = {},
): Classification => ({
  intent,
  rewrites: [],
  readAs: '',
  ...extra,
});

describe('LineInput (spec 4.3 Element)', () => {
  const props = {
    value: '',
    onChange: vi.fn(),
    onCommit: vi.fn(),
    errorAt: null,
    describedBy: 'a b',
    compositionProps: { onCompositionStart: vi.fn(), onCompositionEnd: vi.fn() },
  };

  it('is a one-row Plex Mono textarea with the spec attributes and the field boundary', () => {
    renderWithIntl(<LineInput {...props} />);
    const field = screen.getByRole('textbox', { name: en.line.input.label });
    expect(field.tagName).toBe('TEXTAREA');
    expect(field).toHaveAttribute('id', 'line-input');
    expect(field).toHaveAttribute('rows', '1');
    expect(field).toHaveAttribute('spellcheck', 'false');
    expect(field).toHaveAttribute('autocapitalize', 'off');
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAttribute('enterkeyhint', 'go');
    expect(field).toHaveAttribute('aria-describedby', 'a b');
    expect(field).toHaveAttribute('placeholder', en.line.input.placeholder);
    expect(field).toHaveClass('field-sizing-content', 'border-input', 'font-mono');
    expect(field).not.toHaveAttribute('autofocus');
  });

  it('commits on Enter without a newline, and not while an IME composition confirms', () => {
    const onCommit = vi.fn();
    renderWithIntl(<LineInput {...props} onCommit={onCommit} />);
    const field = screen.getByRole('textbox');
    expect(fireEvent.keyDown(field, { key: 'Enter', isComposing: true })).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('passes every change through, a pasted newline included (classified multiline)', () => {
    const onChange = vi.fn();
    renderWithIntl(<LineInput {...props} onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x+1\ny' } });
    expect(onChange).toHaveBeenCalledWith('x+1\ny');
  });

  it('underlines the input from errorAt to the end', () => {
    const { rerender } = renderWithIntl(<LineInput {...props} value="2+*3" errorAt={2} />);
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    const mirror = screen.getByTestId('line-error-underline');
    expect(mirror).toHaveAttribute('aria-hidden', 'true');
    expect(mirror.querySelector('.decoration-wavy')).toHaveTextContent('*3');
    rerender(<LineInput {...props} value="2+3" errorAt={null} />);
    expect(screen.queryByTestId('line-error-underline')).toBeNull();
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'false');
  });

  // Growth (spec 4.3 Element, spec 0.4, ruling 110 b): one case per branch. happy-dom's `CSS` getter builds a new
  // object on each read and its `supports` always answers true, so each case stubs the global.
  describe('growth', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('leaves the height to field-sizing where the engine supports it', () => {
      const supports = vi.fn(() => true);
      vi.stubGlobal('CSS', { supports });
      const { rerender } = renderWithIntl(<LineInput {...props} value="x" />);
      rerender(<LineInput {...props} value={'x\ny\nz'} />);
      expect(supports).toHaveBeenCalledWith('field-sizing', 'content');
      expect(screen.getByRole('textbox').style.height).toBe('');
    });

    it('sets the height from scrollHeight on each value where the engine lacks field-sizing', () => {
      vi.stubGlobal('CSS', { supports: vi.fn(() => false) });
      let contentHeight = 40;
      vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(
        () => contentHeight,
      );
      const { rerender } = renderWithIntl(<LineInput {...props} value="x" />);
      const field = screen.getByRole('textbox');
      expect(field.style.height).toBe('40px');
      contentHeight = 88;
      rerender(<LineInput {...props} value={'x\ny\nz'} />);
      expect(field.style.height).toBe('88px');
    });
  });
});

describe('ReadAs (spec 4.3 Read as, Error, Unsupported)', () => {
  it('is hidden with no classification and for empty input', () => {
    const { container, rerender } = renderWithIntl(<ReadAs classification={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ReadAs classification={classified({ kind: 'empty' })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the parsed input as maths and each rewrite with its reason', () => {
    renderWithIntl(
      <ReadAs
        classification={classified(
          { kind: 'function', text: 'x*(x-1)*(x-2)', variable: 'x', params: [] },
          {
            readAs: 'x(x-1)(x-2)',
            rewrites: [{ from: ')(', to: ')*(', at: 1, reason: 'implicit-multiply' }],
          },
        )}
      />,
    );
    const readAs = screen.getByTestId('line-read-as');
    expect(readAs).toHaveTextContent(en.line.readAs);
    expect(screen.getByTestId('tex')).toHaveTextContent('x(x-1)(x-2)');
    const rewrite = readAs.querySelector('[data-rewrite-reason="implicit-multiply"]');
    expect(rewrite).toHaveTextContent(')( is read as the product )*(');
  });

  it('names the error code and its 1-based position, with the hint for a decimal comma, never "?"', () => {
    const { rerender } = renderWithIntl(
      <ReadAs classification={classified({ kind: 'error', code: 'unexpected-end', at: 2 })} />,
    );
    const error = screen.getByTestId('line-error');
    expect(error).toHaveAttribute('data-error-code', 'unexpected-end');
    expect(error).toHaveTextContent('The input ends too early (position 3)');
    rerender(
      <ReadAs
        classification={classified({ kind: 'error', code: 'decimal-comma', at: 1, hint: '1.5' })}
      />,
    );
    expect(screen.getByTestId('line-error')).toHaveTextContent('Write decimals with a point: 1.5');
    // Ruling 108 f: generic with no position says so without a position; with one, it names it.
    rerender(<ReadAs classification={classified({ kind: 'error', code: 'generic', at: null })} />);
    expect(screen.getByTestId('line-error')).toHaveTextContent(/^This input cannot be read$/);
    rerender(<ReadAs classification={classified({ kind: 'error', code: 'generic', at: 4 })} />);
    expect(screen.getByTestId('line-error')).toHaveTextContent(
      'This input cannot be read (position 5)',
    );
  });

  it('says why an input is unsupported, with a link to the units and matrix pages', () => {
    const { rerender } = renderWithIntl(
      <ReadAs classification={classified({ kind: 'unsupported', reason: 'units' })} />,
    );
    expect(screen.getByRole('link', { name: 'Units page' })).toHaveAttribute('href', '/units');
    rerender(<ReadAs classification={classified({ kind: 'unsupported', reason: 'matrix' })} />);
    expect(screen.getByRole('link', { name: 'Matrix page' })).toHaveAttribute('href', '/matrix');
    rerender(<ReadAs classification={classified({ kind: 'unsupported', reason: 'complex' })} />);
    expect(screen.getByText(en.line.unsupported.complex)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('ViewList (P7, acceptance 2 web half)', () => {
  it('draws only proved and checked views, in arrival order, with their titles', () => {
    renderWithIntl(
      <ViewList
        views={[
          view('graph', 'checked'),
          view('value', 'unverified'),
          view('roots', 'proved'),
          view('derivative', 'refuted'),
          view('exact', 'proved', 'unverified'), // a verdict that disagrees with its receipt is not drawn
        ]}
        withheld={[]}
      />,
    );
    const items = screen.getByTestId('line-views').querySelectorAll('li[data-view-id]');
    expect(
      [...items].map((li) => [li.getAttribute('data-view-id'), li.getAttribute('data-verdict')]),
    ).toEqual([
      ['graph', 'checked'],
      ['roots', 'proved'],
    ]);
    expect(items[0]).toHaveTextContent(en.line.views.graph.title);
    expect(items[1]).toHaveTextContent(en.line.views.roots.title);
  });

  it('draws nothing when no view may be shown, and never a view that was withheld', () => {
    const { container, rerender } = renderWithIntl(
      <ViewList views={[view('value', 'unverified')]} withheld={[]} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ViewList
        views={[view('roots', 'proved')]}
        withheld={[{ id: 'roots', reason: 'refuted', receipt: receipt('refuted') }]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('WithheldNote (spec 4.3 Withheld)', () => {
  it('is hidden when nothing was withheld', () => {
    const { container } = renderWithIntl(<WithheldNote withheld={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each withheld view by name and reason, never a value', () => {
    renderWithIntl(
      <WithheldNote
        withheld={[
          { id: 'roots', reason: 'refuted', receipt: receipt('refuted') },
          { id: 'derivative', reason: 'budget', receipt: null },
        ]}
      />,
    );
    const note = screen.getByTestId('line-withheld');
    expect(note.tagName).toBe('DETAILS');
    expect(note).toHaveTextContent('2 results withheld');
    const items = note.querySelectorAll('[data-withheld-view]');
    expect(
      [...items].map((li) => [
        li.getAttribute('data-withheld-view'),
        li.getAttribute('data-withheld-reason'),
      ]),
    ).toEqual([
      ['roots', 'refuted'],
      ['derivative', 'budget'],
    ]);
    expect(items[0]).toHaveTextContent(`${en.line.views.roots.title}`);
    expect(items[0]).toHaveTextContent(en.line.withheld.refuted);
    expect(items[1]).toHaveTextContent(en.line.withheld.budget);
    expect(note).not.toHaveTextContent('CLAIM-TEXT');
    expect(note).not.toHaveTextContent('READ-AS-TEXT');
  });
});

describe('TryChips (spec 4.3 Empty)', () => {
  it('offers the first two inputs under their localized labels; the third waits for the check view (S4)', () => {
    const onPick = vi.fn();
    renderWithIntl(<TryChips onPick={onPick} />);
    const chips = screen.getByTestId('line-try-chips').querySelectorAll('button[data-try-chip]');
    expect([...chips].map((chip) => chip.getAttribute('data-try-chip'))).toEqual(['1', '2']);
    expect(TRY_CHIPS_SHOWN).toBe(2);
    expect(chips[0]).toHaveTextContent(en.line.tryChips['1'].label);
    expect(chips[1]).toHaveTextContent(en.line.tryChips['2'].label);
    expect(screen.queryByText(en.line.tryChips['3'].label)).toBeNull();
    for (const [i, chip] of [...chips].entries()) {
      expect(chip).toHaveAttribute('type', 'button');
      fireEvent.click(chip);
      expect(onPick).toHaveBeenLastCalledWith(TRY_CHIP_INPUTS[i]);
    }
  });
});
