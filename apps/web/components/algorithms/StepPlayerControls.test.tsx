/**
 * StepPlayerControls: the timing slider is named for what it sets, the delay
 * between steps, and its value text reports milliseconds per step.
 */

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { StepPlayerControls } from './StepPlayerControls';
import type { StepPlayer } from './use-step-player';

vi.unmock('next-intl');

const messages = {
  algorithms: {
    controls: { stepForward: 'Step forward', reset: 'Reset' },
    player: {
      play: 'Play',
      pause: 'Pause',
      progress: 'Progress',
      stepDelay: 'Step delay',
      stepDelayValue: '{ms} ms per step',
    },
  },
};

const player: StepPlayer = {
  step: 0,
  isPlaying: false,
  play: vi.fn(),
  pause: vi.fn(),
  toggle: vi.fn(),
  stepForward: vi.fn(),
  stepBack: vi.fn(),
  reset: vi.fn(),
  seek: vi.fn(),
};

describe('StepPlayerControls', () => {
  it('names the timing slider "Step delay" and shows milliseconds per step', () => {
    renderWithIntl(
      <StepPlayerControls
        player={player}
        total={5}
        speedMs={300}
        onSpeedChange={vi.fn()}
        speedRange={{ min: 100, max: 1000, step: 100 }}
      />,
      { messages },
    );

    expect(screen.getByRole('slider', { name: 'Step delay' })).toBeTruthy();
    expect(screen.getByText('300 ms per step')).toBeTruthy();
  });
});
