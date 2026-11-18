import { afterEach, describe, expect, it, vi } from 'vitest';

// The suite-wide next-intl stub echoes keys; this test renders through the real provider.
vi.unmock('next-intl');

import { renderWithIntl } from '@/test/renderWithIntl';
import { PlotAnalysisPanel } from './PlotAnalysisPanel';

const messages = {
  plots: {
    analysisPanel: {
      title: 'Analysis: Intercepts & Critical Points',
      noPoints: '(no points in viewport)',
      panelLabel: 'Function analysis panel',
      functionLabel: 'Analysis for {label}',
      xIntercepts: 'X-intercepts',
      yIntercept: 'Y-intercept',
      localMaxima: 'Local maxima',
      localMinima: 'Local minima',
      inflections: 'Inflections',
      verticalAsymptotes: 'Vertical asymptotes',
      noneInViewport: 'none in viewport',
      noneDetected: 'none detected',
      zeroNotInViewport: 'x=0 not in viewport',
      undefinedAtZero: 'undefined at x=0',
      intersectionsLabel: 'Intersection points',
      intersections: 'Intersections',
      noIntersections: 'No intersections in viewport',
      note: 'Values computed numerically.',
    },
  },
};

const viewport = { xMin: -3, xMax: 3, yMin: -3, yMax: 3 };
const parabola = (x: number) => x * x - 1;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PlotAnalysisPanel rendering', () => {
  it('keeps every element id unique when two panels render side by side', () => {
    const functions = [{ fn: parabola, color: '#f00', label: 'f(x)' }];
    const { container } = renderWithIntl(
      <>
        <PlotAnalysisPanel functions={functions} viewport={viewport} />
        <PlotAnalysisPanel functions={functions} viewport={viewport} />
      </>,
      { messages },
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('renders repeated roots and repeated labels without a duplicate-key warning', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Two functions with the same label and the same roots at x = -1 and x = 1.
    const { getAllByText } = renderWithIntl(
      <PlotAnalysisPanel
        functions={[
          { fn: parabola, color: '#f00', label: 'f(x)' },
          { fn: parabola, color: '#00f', label: 'f(x)' },
        ]}
        viewport={viewport}
      />,
      { messages },
    );
    expect(getAllByText('(-1, 0)')).toHaveLength(2);
    expect(getAllByText('(1, 0)')).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('formats numbers through the locale and never reports a horizontal asymptote', () => {
    const { container, getByText, getAllByText } = renderWithIntl(
      <PlotAnalysisPanel
        functions={[{ fn: (x) => 1 / (1 + x * x), color: '#0f0', label: 'g(x)' }]}
        viewport={viewport}
      />,
      { messages },
    );
    expect(container.textContent?.toLowerCase()).not.toContain('horizontal asymptote');
    // y-intercept g(0) = 1
    expect(getAllByText('(0, 1)').length).toBeGreaterThanOrEqual(1);
    expect(getByText('Vertical asymptotes:')).toBeTruthy();
    expect(getByText('none detected')).toBeTruthy();
  });

  // Ruling 60: series colour marks a series (the swatch), it does not set text
  // (spec P11, 5.6); the intersection heading, chips and the numerical note are ink.
  it('writes the function label, intersections and note in ink', () => {
    const { container, getByText } = renderWithIntl(
      <PlotAnalysisPanel
        functions={[
          { fn: parabola, color: '#2563eb', label: 'f(x)' },
          { fn: (x) => 1 - x * x, color: '#dc2626', label: 'g(x)' },
        ]}
        viewport={viewport}
      />,
      { messages },
    );
    const label = getByText('f(x)', { selector: 'span' });
    expect(label).toHaveClass('text-foreground');
    expect(label.getAttribute('style') ?? '').not.toMatch(/color/);
    expect(getByText('Intersections')).toHaveClass('text-foreground');
    expect(getByText('Intersections').className).not.toMatch(/text-amber-/);
    const chips = container.querySelectorAll('[title="f(x) ∩ g(x)"]');
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip).toHaveClass('bg-muted', 'text-foreground');
      expect(chip.className).not.toMatch(/bg-amber-950|text-amber-/);
    }
    const note = getByText('Values computed numerically.');
    expect(note).toHaveClass('text-muted-foreground');
    expect(note.className).not.toMatch(/text-muted-foreground[/]/);
  });

  it('translates headings and the empty state through the catalogue', () => {
    const { getByLabelText, getByText } = renderWithIntl(
      <PlotAnalysisPanel
        functions={[{ fn: (x) => x * x + 5, color: '#0f0', label: 'h(x)' }]}
        viewport={{ xMin: 1, xMax: 3, yMin: 0, yMax: 40 }}
      />,
      { messages },
    );
    expect(getByLabelText('Function analysis panel')).toBeTruthy();
    expect(getByLabelText('Analysis for h(x)')).toBeTruthy();
    expect(getByText('x=0 not in viewport')).toBeTruthy();
  });
});
