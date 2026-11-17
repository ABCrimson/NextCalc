import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { EigenPanel } from './eigen-panel';
import { eigenPanelMessages } from './eigen-panel.test-messages';
import {
  duplicateIds,
  readPanelSource,
  themeBlindColours,
  themeBlindSourceLines,
  unresolvedReferences,
  urlReferenceCount,
} from './test-dom-audit';

vi.unmock('next-intl');

// happy-dom has no `document.compatMode`, so KaTeX (loaded lazily by MathRenderer)
// would take the page for quirks mode and refuse to render. A real page with a
// doctype reports standards mode.
Object.defineProperty(document, 'compatMode', { value: 'CSS1Compat', configurable: true });

const renderPanel = () => renderWithIntl(<EigenPanel />, { messages: eigenPanelMessages });

/** TeX sources of the KaTeX output (its MathML annotation), once KaTeX has rendered. */
async function renderedTex(): Promise<string[]> {
  let tex: string[] = [];
  await waitFor(() => {
    tex = [...document.querySelectorAll('annotation[encoding="application/x-tex"]')].map(
      (a) => a.textContent ?? '',
    );
    expect(tex.length).toBeGreaterThan(0);
  });
  return tex;
}

/** No accessible name may carry raw TeX: it would replace KaTeX's MathML. */
function expectNoTexLabels() {
  for (const el of document.querySelectorAll('[aria-label]')) {
    expect(el.getAttribute('aria-label')).not.toMatch(/\\[a-z]+/);
  }
}

function setCell(row: number, col: number, value: string) {
  fireEvent.change(screen.getByLabelText(`Row ${row}, column ${col}`), {
    target: { value },
  });
}

describe('EigenPanel complex eigenvalues', () => {
  it('reports ±i and λ² + 1 for the 90° rotation matrix instead of an unconverged diagonal', async () => {
    const user = userEvent.setup();
    renderPanel();

    setCell(1, 1, '0');
    setCell(1, 2, '-1');
    setCell(2, 1, '1');
    setCell(2, 2, '0');
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    await screen.findByRole('region', { name: 'Eigendecomposition results' }, { timeout: 15_000 });

    // det(λI − A) = λ² + 1, roots ±i; KaTeX's MathML carries it, no TeX label overrides it.
    expect(await renderedTex()).toContain('p(\\lambda) = \\lambda^{2} + 1');
    expectNoTexLabels();
    expect(screen.getByLabelText('Eigenvalue 1 equals 0 + 1i')).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 2 equals 0 - 1i')).toBeTruthy();
    expect(screen.queryByLabelText('Eigenvalue 1 equals 0')).toBeNull();
    expect(screen.getByText(eigenPanelMessages.eigenPanel.complexNotice)).toBeTruthy();
  });

  it('keeps the real decomposition for [[4,1],[2,3]] (λ = 5, 2)', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    await screen.findByRole('region', { name: 'Eigendecomposition results' }, { timeout: 15_000 });

    const tex = await renderedTex();
    expect(tex).toContain('p(\\lambda) = \\lambda^{2} - 7\\lambda + 10');
    expect(tex).toContain('\\lambda_{1} = 5');
    expectNoTexLabels();
    expect(screen.queryByLabelText(/eigenvector for eigenvalue/i)).toBeNull();
    // Prose labels with numbers stay: v₁ = (1, 1)/√2 for λ = 5.
    expect(screen.getByLabelText('Eigenvector 1: [0.707107, 0.707107]')).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 1 equals 5')).toBeTruthy();
    expect(screen.getByLabelText('Eigenvalue 2 equals 2')).toBeTruthy();
    expect(screen.queryByText(eigenPanelMessages.eigenPanel.complexNotice)).toBeNull();
  });

  it('keeps the components table text in the foreground colour, the series hue on a swatch', async () => {
    const user = userEvent.setup();
    const { container } = renderPanel();
    await user.click(screen.getByRole('radio', { name: '4×4' }));
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
    const table = await screen.findByRole(
      'table',
      { name: eigenPanelMessages.eigenPanel.componentsTableLabel },
      { timeout: 15_000 },
    );
    expect(container.querySelectorAll('th[style],td[style]')).toHaveLength(0);
    // The DOM environment drops oklch() from React style objects, so the class is the
    // assertion that bites: every series cell is foreground text.
    const seriesCells = [...table.querySelectorAll('tr')].flatMap((row) =>
      [...row.querySelectorAll('th,td')].slice(1),
    );
    expect(seriesCells.length).toBeGreaterThan(4);
    for (const cell of seriesCells) {
      expect(cell.classList.contains('text-foreground'), cell.textContent ?? '').toBe(true);
    }
    const seriesHeaders = [...table.querySelectorAll('th')].slice(1);
    expect(seriesHeaders.length).toBe(4);
    for (const th of seriesHeaders) {
      expect(th.querySelectorAll('[aria-hidden="true"][class~="size-2.5"]')).toHaveLength(1);
    }
  });
});

describe('EigenPanel plot text', () => {
  it.each(['2×2', '3×3', '4×4'])(
    'draws every %s plot label in a theme token, never in a series hue',
    async (size) => {
      const user = userEvent.setup();
      const { container } = renderPanel();
      await user.click(screen.getByRole('radio', { name: size }));
      await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));
      await screen.findByRole(
        'region',
        { name: 'Eigendecomposition results' },
        { timeout: 15_000 },
      );
      const texts = [...container.querySelectorAll('svg text')];
      expect(texts.some((t) => /^v\d$/.test(t.textContent ?? ''))).toBe(true);
      for (const text of texts) {
        expect(text.getAttribute('fill'), text.textContent ?? '').toMatch(
          /^var\(--color-(muted-)?foreground\)$/,
        );
      }
    },
  );
});

describe('EigenPanel input validation', () => {
  it('rejects a non-numeric cell such as "1/2" instead of computing with a partial parse', async () => {
    const user = userEvent.setup();
    renderPanel();

    setCell(1, 1, '1/2');
    expect(screen.getByLabelText('Row 1, column 1').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Row 1, column 2').getAttribute('aria-invalid')).toBe('false');
    await user.click(screen.getByRole('button', { name: /compute eigenvalues/i }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Row 1, column 1 is not a number.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Eigendecomposition results' })).toBeNull();
  });
});

describe('EigenPanel keyboard access', () => {
  it('lets Left/Right move the caret inside a cell and leave it only from the edge', async () => {
    const user = userEvent.setup();
    renderPanel();
    const cell = screen.getByLabelText('Row 1, column 1') as HTMLInputElement;
    const right = screen.getByLabelText('Row 1, column 2');

    await user.clear(cell);
    await user.type(cell, '-1.25');
    expect(cell.value).toBe('-1.25');

    cell.setSelectionRange(2, 2);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(cell);

    cell.setSelectionRange(5, 5);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(right);

    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByLabelText('Row 2, column 2'));
  });

  it('exposes the size selector as a radio group with arrow-key selection', async () => {
    const user = userEvent.setup();
    renderPanel();
    const group = screen.getByRole('radiogroup', { name: 'Matrix size:' });
    const two = within(group).getByRole('radio', { name: '2×2' });
    expect(two.getAttribute('aria-checked')).toBe('true');

    two.focus();
    // Hold the key: Radix moves focus on a deferred tick and checks the radio
    // that receives focus while an arrow key is down, as in a real browser.
    await user.keyboard('{ArrowRight>}');
    const three = within(group).getByRole('radio', { name: '3×3' });
    await waitFor(() => {
      expect(document.activeElement).toBe(three);
      expect(three.getAttribute('aria-checked')).toBe('true');
    });
    await user.keyboard('{/ArrowRight}');
    expect(screen.getByLabelText('Row 3, column 3')).toBeTruthy();
  });
});

describe('EigenPanel on a page with another instance', () => {
  it('shares no DOM id and resolves every reference inside its own instance at each size', async () => {
    const user = userEvent.setup();
    const { container } = renderWithIntl(
      <>
        <section aria-label="first">
          <EigenPanel />
        </section>
        <section aria-label="second">
          <EigenPanel />
        </section>
      </>,
      { messages: eigenPanelMessages },
    );
    const instances = ['first', 'second'].map((name) => screen.getByRole('region', { name }));

    const plots = [
      ['2×2', eigenPanelMessages.eigenPanel.vis2dSvgLabel],
      ['3×3', eigenPanelMessages.eigenPanel.vis3dSvgLabel],
      ['4×4', eigenPanelMessages.eigenPanel.vis4dSvgLabel],
    ] as const;
    for (const [size, plotLabel] of plots) {
      for (const instance of instances) {
        await user.click(within(instance).getByRole('radio', { name: size }));
        await user.click(within(instance).getByRole('button', { name: /compute eigenvalues/i }));
      }
      for (const instance of instances) {
        await within(instance).findByRole('img', { name: plotLabel }, { timeout: 15_000 });
        expect(urlReferenceCount(instance)).toBeGreaterThan(0);
        expect(unresolvedReferences(instance)).toEqual([]);
      }
      expect(duplicateIds(container)).toEqual([]);
      expect(themeBlindColours(container)).toEqual([]);
    }
  });

  it('holds no dark-only or pale colour literal in its source', () => {
    expect(themeBlindSourceLines(readPanelSource('eigen-panel.tsx'))).toEqual([]);
  });
});
