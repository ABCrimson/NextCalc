import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AnalyticsCharts } from './analytics-charts';

const topicMastery = [
  { topic: 'Algebra', mastery: 45, problemsSolved: 9 },
  { topic: 'Calculus', mastery: 85, problemsSolved: 31 },
];
const accuracyTrend = [
  { date: '2026-11-10', accuracy: 60 },
  { date: '2026-11-11', accuracy: 75.5 },
  { date: '2026-11-12', accuracy: 90 },
];
const streakHistory = [
  { date: '2026-11-10', streak: 1 },
  { date: '2026-11-11', streak: 2 },
  { date: '2026-11-12', streak: 5 },
];

describe('AnalyticsCharts with data', () => {
  it('renders the three cards, mastery rows sorted descending, and chart labels', () => {
    render(
      <AnalyticsCharts
        topicMastery={topicMastery}
        accuracyTrend={accuracyTrend}
        streakHistory={streakHistory}
      />,
    );
    expect(screen.getByText('Topic Mastery')).toBeTruthy();
    expect(screen.getByText('Accuracy Trend')).toBeTruthy();
    expect(screen.getByText('Streak History')).toBeTruthy();

    const items = screen.getByRole('list', { name: 'Topic mastery levels' }).querySelectorAll('li');
    expect(items[0]?.textContent).toContain('Calculus');
    expect(items[0]?.textContent).toContain('85% · 31 solved');
    expect(items[1]?.textContent).toContain('Algebra');
    const bar = screen.getByRole('progressbar', { name: 'Calculus mastery: 85%' });
    expect(bar.getAttribute('aria-valuenow')).toBe('85');

    const trend = screen.getByRole('img', { name: 'Accuracy trend over time' });
    expect(trend.textContent).toContain('Nov 10');
    expect(trend.textContent).toContain('Nov 12');
    for (const tick of ['0%', '25%', '50%', '75%', '100%']) {
      expect(trend.textContent).toContain(tick);
    }
    expect(trend.querySelectorAll('circle')).toHaveLength(3);
    expect(trend.querySelector('circle')?.getAttribute('aria-label')).toBe('2026-11-10: 60.0%');

    const streak = screen.getByRole('img', { name: 'Streak history chart' });
    expect(streak.querySelectorAll('rect')).toHaveLength(3);
    expect(streak.textContent).toContain('5');
    const bars = streak.querySelectorAll('rect');
    expect(bars[0]?.getAttribute('class')).toContain('dark:fill-[oklch(0.60_0.18_264)]');
  });

  it('draws theme-paired colours with no dark-only inline literals', () => {
    const { container } = render(
      <AnalyticsCharts
        topicMastery={[]}
        accuracyTrend={accuracyTrend}
        streakHistory={streakHistory}
      />,
    );
    const trend = container.querySelector('svg[aria-label="Accuracy trend over time"]');
    expect(trend?.getAttribute('class')).toContain('dark:text-[oklch(0.65_0.25_264)]');
    const html = container.innerHTML;
    expect(html).not.toContain('stroke="oklch');
    expect(html).not.toContain('fill="oklch');
    expect(container.querySelector('line')?.getAttribute('class')).toContain('dark:stroke-');
  });
});

describe('AnalyticsCharts empty states', () => {
  it('shows an empty message in each card', () => {
    render(<AnalyticsCharts topicMastery={[]} accuracyTrend={[]} streakHistory={[]} />);
    expect(screen.getByText('No topic data available yet.')).toBeTruthy();
    expect(screen.getByText('Not enough data for accuracy trend.')).toBeTruthy();
    expect(screen.getByText('No streak data available.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('needs two points for a trend line', () => {
    render(
      <AnalyticsCharts
        topicMastery={[]}
        accuracyTrend={[{ date: '2026-11-10', accuracy: 1 }]}
        streakHistory={[]}
      />,
    );
    expect(screen.getByText('Not enough data for accuracy trend.')).toBeTruthy();
  });
});
