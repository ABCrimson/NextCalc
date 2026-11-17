/**
 * QuantumSimulator presets: loading one installs its circuit on a fresh |0…0⟩
 * register of the preset's width, whatever the current qubit count.
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANIMATION_DURATIONS } from './types';

// The global setup mocks motion without SVG elements; the circuit draws with m.g and m.rect.
vi.mock('motion/react', async (importOriginal) => importOriginal());

const { QuantumSimulator } = await import('./QuantumSimulator');

const presetButton = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name}`) }) as HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('QuantumSimulator presets', () => {
  it('Bell State on a 3-qubit simulator loads its two gates on 2 qubits', () => {
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Bell State'));

    expect(screen.getByText(/1\. H\(q0\)/)).toBeInTheDocument();
    expect(screen.getByText(/2\. CNOT\(q0→q1\)/)).toBeInTheDocument();
    // |00⟩ only, out of 2^2 basis states.
    expect(screen.getByText('1/4')).toBeInTheDocument();
  });

  it('a preset of the same width starts from |0…0⟩, not the previous run', () => {
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Superposition'));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 5);
    });
    expect(screen.getByText('8/8')).toBeInTheDocument();

    fireEvent.click(presetButton('GHZ State'));
    expect(screen.getByText('1/8')).toBeInTheDocument();
  });
});

describe('QuantumSimulator measurement', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('collapses the register onto the measured basis state', () => {
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Bell State'));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 4);
    });
    // (|00> + |11>) / sqrt(2): two non-zero amplitudes, max probability 1/2.
    expect(screen.getByText('2/4')).toBeInTheDocument();
    expect(screen.getAllByText('0.500').length).toBeGreaterThan(0);

    vi.spyOn(Math, 'random').mockReturnValue(0.9); // lands in |11>
    fireEvent.click(screen.getByRole('button', { name: 'Measure quantum state' }));

    expect(screen.getByText('1/4')).toBeInTheDocument();
    expect(screen.getAllByText('1.000').length).toBeGreaterThan(0);
    expect(screen.queryByText('0.500')).toBeNull();
    expect(screen.getByText(/Measurement Result/)).toBeInTheDocument();
  });

  it('keeps the measured state when the circuit ticks again afterwards', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Bell State'));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Measure quantum state' }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
    });
    expect(screen.getByText('1/4')).toBeInTheDocument();
  });
});

describe('QuantumSimulator circuit diagram', () => {
  it('anchors each CNOT connector inside its control gate cell with the row span as length', () => {
    const { container } = render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('GHZ State'));

    const connectors = Array.from(container.querySelectorAll<HTMLElement>('[data-cnot-connector]'));
    // CNOT(q0->q1) at gate 1 and CNOT(q1->q2) at gate 2, one row apart each.
    expect(connectors).toHaveLength(2);
    expect(
      connectors.map((c) => c.closest('[data-gate-index]')?.getAttribute('data-gate-index')),
    ).toEqual(['1', '2']);
    for (const connector of connectors) expect(connector.style.height).toBe('64px');
    // The control box shares the connector's cell, so both move together when wires grow.
    for (const connector of connectors) {
      expect(connector.parentElement?.children.length).toBeGreaterThan(1);
    }
  });
});

describe('QuantumSimulator Shor demo', () => {
  it('offers only odd composite numbers', async () => {
    vi.useRealTimers();
    render(<QuantumSimulator initialQubits={3} showExplanations />);
    const user = (await import('@testing-library/user-event')).default.setup();
    await user.click(screen.getByRole('tab', { name: /shor/i }));
    const slider = within(document.getElementById('shor-number')!).getByRole('slider');
    const readN = () => Number(/N = (\d+)/.exec(document.body.textContent ?? '')?.[1]);
    fireEvent.keyDown(slider, { key: 'Home' });
    const seen = [readN()];
    for (let i = 0; i < 60; i++) {
      fireEvent.keyDown(slider, { key: 'ArrowRight' });
      const n = readN();
      if (n === seen.at(-1)) break;
      seen.push(n);
    }
    const isComposite = (n: number) => {
      for (let d = 2; d * d <= n; d++) if (n % d === 0) return true;
      return false;
    };
    expect(seen[0]).toBe(9);
    expect(seen).toContain(15);
    expect(seen.at(-1)).toBe(99);
    for (const n of seen) {
      expect(n % 2).toBe(1);
      expect(isComposite(n)).toBe(true);
    }
  });
});

describe('QuantumSimulator timers', () => {
  it('Stop halts circuit playback: the register no longer changes', () => {
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Superposition'));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal);
    });
    // One Hadamard applied: 2 of 8 basis states populated.
    expect(screen.getByText('2/8')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    act(() => {
      vi.advanceTimersByTime(ANIMATION_DURATIONS.normal * 10);
    });
    expect(screen.getByText('2/8')).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a second Play after Stop runs a single timer', () => {
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Superposition'));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    expect(vi.getTimerCount()).toBe(1);
  });

  it('unmounting during playback leaves no timers', () => {
    const { unmount } = render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    fireEvent.click(presetButton('Superposition'));
    fireEvent.click(screen.getByRole('button', { name: 'Run circuit' }));
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('unmounting during the Shor animation leaves no timers', () => {
    const { unmount } = render(<QuantumSimulator initialQubits={3} showExplanations />);
    fireEvent.mouseDown(screen.getByRole('tab', { name: /shor/i }));
    fireEvent.click(screen.getByRole('button', { name: /Run Shor/ }));
    // The 100 ms compute delay is pending.
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);

    const second = render(<QuantumSimulator initialQubits={3} showExplanations />);
    fireEvent.mouseDown(screen.getByRole('tab', { name: /shor/i }));
    fireEvent.click(screen.getByRole('button', { name: /Run Shor/ }));
    // Past the delay, the step interval is running.
    act(() => {
      vi.advanceTimersByTime(100 + ANIMATION_DURATIONS.normal);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('QuantumSimulator slider names', () => {
  it('names the qubit-count slider thumb after its visible label', () => {
    render(<QuantumSimulator initialQubits={3} showExplanations={false} />);
    expect(screen.getByRole('slider', { name: 'Number of Qubits' })).toBeInTheDocument();
  });
});
