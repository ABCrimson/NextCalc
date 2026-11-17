/**
 * GraphLegend: one list item per state, each with a swatch drawn from the same
 * style table as the canvas and a translated label.
 */

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GraphLegend } from './GraphLegend';
import { FRONTIER_DASH, NODE_STATE_STYLE, type NodeState } from './UnifiedGraphRenderer';

describe('GraphLegend', () => {
  it('renders one labelled item per state', () => {
    const states: readonly NodeState[] = ['unvisited', 'frontier', 'current', 'visited'];
    render(<GraphLegend states={states} />);

    const list = screen.getByRole('list', { name: 'legend.label' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(states.map((s) => `legend.${s}`));
  });

  it('draws each swatch with the canvas fill and stroke, dashing only the frontier', () => {
    render(<GraphLegend states={['unvisited', 'frontier']} />);
    const [plain, frontier] = screen
      .getAllByRole('listitem')
      .map((item) => item.querySelector('circle'));

    expect(plain?.getAttribute('fill')).toBe(NODE_STATE_STYLE.unvisited.fill);
    expect(plain?.getAttribute('stroke')).toBe(NODE_STATE_STYLE.unvisited.stroke);
    expect(plain?.getAttribute('stroke-dasharray')).toBeNull();
    expect(frontier?.getAttribute('fill')).toBe(NODE_STATE_STYLE.frontier.fill);
    expect(frontier?.getAttribute('stroke')).toBe(NODE_STATE_STYLE.frontier.stroke);
    expect(frontier?.getAttribute('stroke-dasharray')).toBe(FRONTIER_DASH.join(' '));
  });
});
