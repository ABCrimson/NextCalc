import { afterEach, describe, expect, it, vi } from 'vitest';

// The suite-wide next-intl stub echoes keys; this test renders through the real provider.
vi.unmock('next-intl');

import { renderWithIntl } from '@/test/renderWithIntl';
import { VariableSliders } from './variable-sliders';

const messages = {
  plots: {
    sliders: {
      parameters: 'Parameters',
      dragToAdjust: 'drag to adjust',
      min: 'min',
      max: 'max',
      value: 'value',
      editRangeHint: 'Click the min/max labels to edit the range.',
      play: 'Play animation for {name}',
      pause: 'Pause animation for {name}',
      animationMode: 'Animation mode for {name}',
      modeLoop: 'Loop',
      modeBounce: 'Bounce',
      modeOnce: 'Once',
      speed: 'Animation speed for {name}: {speed}x',
      minFor: 'minimum for {name}',
      maxFor: 'maximum for {name}',
      editBound: 'Edit {label} (currently {value})',
      editBoundTitle: 'Click to edit {label}',
      sliderAria: 'Parameter {name}, current value {value}, range {min} to {max}',
      panelLabel: 'Variable parameter sliders',
      detected: '{count, plural, one {# parameter detected} other {# parameters detected}}',
    },
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('VariableSliders rendering', () => {
  it('keeps every element id unique when two panels render side by side', () => {
    const { container } = renderWithIntl(
      <>
        <VariableSliders expressions={['a*x + b']} onChange={() => {}} />
        <VariableSliders expressions={['a*x + b']} onChange={() => {}} />
      </>,
      { messages },
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('renders repeated parameter names across expressions without a duplicate-key warning', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { getByLabelText } = renderWithIntl(
      <VariableSliders expressions={['a*x + b', 'a*x^2 + b', 'a + b']} onChange={() => {}} />,
      { messages },
    );
    expect(getByLabelText('2 parameters detected')).toBeTruthy();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
