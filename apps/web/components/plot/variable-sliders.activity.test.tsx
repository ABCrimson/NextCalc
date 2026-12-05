import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';
import { VariableSliders } from './variable-sliders';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('VariableSliders under Activity (E9 A2 row 20)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const sliders = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <VariableSliders expressions={['a*x']} onChange={vi.fn()} />
      </Activity>
    );
    const { rerender } = render(sliders('visible'));
    expect(frames.queued('frame')).toBe(0);

    // Playing the parameter's sweep starts the slider animation loop (variable-sliders.tsx, the hasAnims effect).
    fireEvent.click(screen.getByRole('button', { name: 'play:{"name":"a"}' }));
    expect(frames.queued('frame')).toBe(1);

    act(() => {
      rerender(sliders('hidden'));
    });

    expect(frames.queued('frame')).toBe(0);
  });

  it('keeps a slider animation the visitor started under reduced motion across a hide and show', () => {
    queueFrames();
    vi.mocked(window.matchMedia).mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          onchange: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(() => true),
        }) as unknown as MediaQueryList,
    );
    const sliders = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <VariableSliders expressions={['a*x']} onChange={vi.fn()} />
      </Activity>
    );
    const { rerender } = render(sliders('visible'));

    fireEvent.click(screen.getByRole('button', { name: 'play:{"name":"a"}' }));
    act(() => {
      rerender(sliders('hidden'));
    });
    act(() => {
      rerender(sliders('visible'));
    });

    expect(screen.getByRole('button', { name: 'pause:{"name":"a"}' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
