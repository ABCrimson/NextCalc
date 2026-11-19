/** The legend swatch draws the series dash (spec 5.6, acceptance 9, ruling 98). */
import { type PlotThemeSpec, seriesDash } from '@nextcalc/plot-engine';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlotLegend } from './PlotLegend';

const THEME: PlotThemeSpec = {
  scheme: 'light',
  paper: 'rgb(250, 250, 248)',
  grid: 'rgb(0, 0, 0)',
  gridMajor: 'rgb(0, 0, 0)',
  axisInk: 'rgb(0, 0, 0)',
  labelInk: 'rgb(0, 0, 0)',
  series: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `rgb(${n}0, 0, 0)`),
  fonts: { sans: 'sans-serif', mono: 'monospace' },
};

describe('PlotLegend', () => {
  it('renders nothing for fewer than two entries', () => {
    const { container, rerender } = render(<PlotLegend entries={[]} theme={THEME} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PlotLegend entries={[{ label: 'f', series: 1 }]} theme={THEME} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws each swatch with the dash of its series and the series colour unless a colour is picked', () => {
    const entries = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ label: `f${n}`, series: n }));
    const picked = { label: 'g', series: 2, color: 'rgb(1, 2, 3)' };
    render(<PlotLegend entries={[...entries, picked]} theme={THEME} />);
    const lines = screen.getByTestId('plot-legend').querySelectorAll('svg line');
    expect(lines).toHaveLength(9);
    entries.forEach((entry, i) => {
      const line = lines[i];
      expect(screen.getByText(entry.label)).toBeInTheDocument();
      expect(line?.getAttribute('stroke-dasharray') ?? '').toBe(
        seriesDash(entry.series - 1).join(' '),
      );
      expect(line?.getAttribute('stroke')).toBe(THEME.series[entry.series - 1]);
      expect(line?.closest('svg')?.getAttribute('aria-hidden')).toBe('true');
    });
    expect(lines[8]?.getAttribute('stroke')).toBe('rgb(1, 2, 3)');
    expect(lines[8]?.getAttribute('stroke-dasharray')).toBe('6 3');
  });
});
