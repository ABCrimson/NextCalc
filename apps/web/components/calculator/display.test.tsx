import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Display } from './display';

vi.mock('./share-button', () => ({ ShareButton: () => null }));

describe('Display', () => {
  it('exposes a single live region and translated labels', () => {
    render(<Display expression="2+3" result={5} />);

    // One announcer; expression and result are plain labelled groups.
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'expression' })).toBeTruthy();
    // The test setup resolves keys to themselves, so raw English never reaches the DOM.
    expect(screen.getByRole('region', { name: 'display' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'plain' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'latex' })).toBeTruthy();
    expect(screen.queryByText('Plain')).toBeNull();
  });

  it('announces the empty state through the translated key', () => {
    render(<Display expression="" result={null} />);
    expect(screen.getByRole('status').textContent).toBe('ready');
  });
});
