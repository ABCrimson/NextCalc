import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';

// As the module's own test file does (pde-3d-client.test.tsx, its next/dynamic mock): the three.js view
// loads through next/dynamic.
vi.mock('next/dynamic', () => ({ default: () => () => null }));

import { PDE3DClient } from './pde-3d-client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PDE3DClient under Activity (E9 A2 row 2)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const client = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PDE3DClient />
      </Activity>
    );
    const { rerender } = render(client('visible'));
    expect(frames.queued()).toBe(0);

    // Play starts the stepping loop (pde-3d-client.tsx, the "Animation loop" effect).
    fireEvent.click(screen.getByRole('button', { name: 'play' }));
    expect(frames.queued()).toBe(1);

    act(() => {
      rerender(client('hidden'));
    });

    expect(frames.queued()).toBe(0);
  });
});
