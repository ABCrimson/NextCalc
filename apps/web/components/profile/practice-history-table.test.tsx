import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PracticeHistoryTable } from './practice-history-table';

const base = {
  id: 's1',
  topic: 'calculus',
  score: 120,
  accuracy: 80,
  totalTime: 125,
  completedAt: '2026-11-10T12:00:00.000Z',
};

describe('PracticeHistoryTable', () => {
  it('shows a 0-100 drill accuracy as a plain percentage with the >= 70 colour', () => {
    render(<PracticeHistoryTable sessions={[base]} />);
    const cell = screen.getByText('80.0%');
    expect(cell.textContent).not.toContain('0.8%');
    expect(screen.queryByText('8000.0%')).toBeNull();
    expect(cell.className).toContain('text-[oklch(0.65_0.20_200)]');
    expect(screen.getByText('120')).toBeTruthy();
  });

  it.each([
    [95, 'text-[oklch(0.65_0.22_145)]'],
    [70, 'text-[oklch(0.65_0.20_200)]'],
    [50, 'text-[oklch(0.65_0.20_60)]'],
    [49.9, 'text-[oklch(0.60_0.20_15)]'],
  ])('colours accuracy %s with %s', (accuracy, colour) => {
    render(<PracticeHistoryTable sessions={[{ ...base, accuracy }]} />);
    expect(screen.getByText(`${accuracy.toFixed(1)}%`).className).toContain(colour);
  });

  it('renders the all-topics label for a null topic', () => {
    render(<PracticeHistoryTable sessions={[{ ...base, topic: null }]} />);
    expect(screen.getByText('allTopics')).toBeTruthy();
    expect(screen.queryByText('calculus')).toBeNull();
  });

  it('renders a named topic', () => {
    render(<PracticeHistoryTable sessions={[base]} />);
    expect(screen.getByText('calculus')).toBeTruthy();
    expect(screen.queryByText('allTopics')).toBeNull();
  });

  it('paginates ten rows per page', () => {
    const sessions = Array.from({ length: 12 }, (_, i) => ({ ...base, id: `s${i}`, score: i }));
    render(<PracticeHistoryTable sessions={sessions} />);
    expect(screen.getAllByRole('row')).toHaveLength(11);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });
});
