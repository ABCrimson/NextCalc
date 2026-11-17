import { afterEach, describe, expect, it, vi } from 'vitest';

// The suite-wide next-intl stub echoes keys; this test renders through the real provider.
vi.unmock('next-intl');

import { renderWithIntl } from '@/test/renderWithIntl';
import { PolarAnalysisPanel } from './PolarAnalysisPanel';

const messages = {
  plots: {
    polarAnalysis: {
      panelLabel: 'Polar analysis panel',
      title: 'Polar Analysis',
      curveTypeLabel: 'Curve Type',
      curveType: {
        circle: 'Circle',
        spiral: 'Spiral',
        lemniscate: 'Lemniscate',
        rose: 'Rose ({count, plural, one {# petal} other {# petals}})',
        cardioid: 'Cardioid',
        limaconInnerLoop: 'Limaçon (inner loop)',
        limaconDimpled: 'Limaçon (dimpled)',
        limaconConvex: 'Limaçon (convex)',
        roseLike: 'Rose-like ({count, plural, one {# lobe} other {# lobes}})',
        twoLobed: 'Two-lobed curve',
        polar: 'Polar curve',
      },
      symmetry: 'Symmetry',
      symmetryXAxis: 'x-axis',
      symmetryYAxis: 'y-axis',
      symmetryOrigin: 'Origin',
      petalsLabel: 'Petals / Loops',
      notAvailable: 'N/A',
      maxRadius: 'Max Radius',
      sweptArea: 'Swept Area',
      note: 'Values computed numerically.',
    },
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PolarAnalysisPanel rendering', () => {
  it('keeps every element id unique when two panels render side by side', () => {
    const functions = [{ fn: (t: number) => Math.cos(3 * t), color: '#f0f' }];
    const { container } = renderWithIntl(
      <>
        <PolarAnalysisPanel functions={functions} />
        <PolarAnalysisPanel functions={functions} />
      </>,
      { messages },
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('renders duplicate curves with identical labels without a duplicate-key warning', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { getAllByText } = renderWithIntl(
      <PolarAnalysisPanel
        functions={[
          { fn: (t) => 1 + Math.cos(t), color: '#f00', label: 'r' },
          { fn: (t) => 1 + Math.cos(t), color: '#00f', label: 'r' },
        ]}
      />,
      { messages },
    );
    expect(getAllByText('Cardioid')).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('translates the rose type with an ICU plural petal count', () => {
    const { getByText } = renderWithIntl(
      <PolarAnalysisPanel functions={[{ fn: (t) => Math.cos(3 * t), color: '#f0f' }]} />,
      { messages },
    );
    expect(getByText('Rose (3 petals)')).toBeTruthy();
  });

  it('formats the swept area through the locale (pi/4 for r = cos 3 theta)', () => {
    const { getByText } = renderWithIntl(
      <PolarAnalysisPanel functions={[{ fn: (t) => Math.cos(3 * t), color: '#f0f' }]} />,
      { messages },
    );
    expect(getByText('0.7854')).toBeTruthy();
  });

  it('shows N/A instead of a petal count for a circle', () => {
    const { getByText } = renderWithIntl(
      <PolarAnalysisPanel functions={[{ fn: () => 2, color: '#0ff' }]} />,
      { messages },
    );
    expect(getByText('Circle')).toBeTruthy();
    expect(getByText('N/A')).toBeTruthy();
  });
});
