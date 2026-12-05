/**
 * ZKPDemo Pedersen tab: the message input accepts only non-negative integers,
 * m = 0 is a legal message, and nothing throws on decimal input.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ZKPDemo } from './ZKPDemo';

// The demo's m.path and m.text come from the real motion so a test can read their variants and animate props.
// The m.path wrapper records its variants so a test can read the transition durations.
type PathVariants = {
  visible: { transition: { pathLength?: { duration: number }; opacity?: { duration: number } } };
};
const pathVariants = vi.hoisted(() => ({ seen: [] as unknown[] }));
const textProps = vi.hoisted(() => ({ seen: [] as { animate?: unknown; children?: unknown }[] }));
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  const RealPath = actual.m.path;
  const RecordingPath = (props: ComponentProps<typeof RealPath>) => {
    pathVariants.seen.push(props.variants);
    return <RealPath {...props} />;
  };
  const RealText = actual.m.text;
  const RecordingText = (props: ComponentProps<typeof RealText>) => {
    textProps.seen.push({ animate: props.animate, children: props.children });
    return <RealText {...props} />;
  };
  return {
    ...actual,
    m: new Proxy(actual.m, {
      get: (t, k) => {
        if (k === 'path') return RecordingPath;
        if (k === 'text') return RecordingText;
        return Reflect.get(t, k);
      },
    }),
  };
});

function hasPathLength(v: unknown): v is PathVariants {
  const transition = (v as PathVariants | undefined)?.visible?.transition;
  return transition !== undefined && 'pathLength' in transition;
}

async function openPedersen() {
  const user = userEvent.setup();
  render(<ZKPDemo showExplanations={false} />);
  await user.click(screen.getByRole('tab', { name: 'Pedersen' }));
  return { user, input: screen.getByLabelText('Value to Commit (m)') as HTMLInputElement };
}

describe('ZKPDemo Pedersen commitment input', () => {
  it('ignores a decimal instead of throwing from BigInt', async () => {
    const { input } = await openPedersen();
    expect(() => fireEvent.change(input, { target: { value: '1.5' } })).not.toThrow();
    expect(screen.getByRole('button', { name: /generate commitment/i })).toBeDisabled();
  });

  it('rejects a negative message', async () => {
    const { input } = await openPedersen();
    fireEvent.change(input, { target: { value: '-5' } });
    expect(screen.getByRole('button', { name: /generate commitment/i })).toBeDisabled();
  });

  it('commits to m = 0', async () => {
    const { user, input } = await openPedersen();
    fireEvent.change(input, { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: /generate commitment/i }));
    // A commitment moves the flow on to the Open step, which shows it.
    expect(screen.getByText('Commitment to Open')).toBeInTheDocument();
  });

  it('restricts the field to non-negative integers', async () => {
    const { input } = await openPedersen();
    expect(input.min).toBe('0');
    expect(input.step).toBe('1');
  });
});

async function openRange() {
  const user = userEvent.setup();
  render(<ZKPDemo showExplanations={false} />);
  await user.click(screen.getByRole('tab', { name: 'Range Proof' }));
  return user;
}

describe('ZKPDemo range proof sliders', () => {
  it('drops the decomposition and returns to setup when the value slider moves', async () => {
    const user = await openRange();
    await user.click(screen.getByRole('button', { name: /start range proof/i }));
    await user.click(screen.getByRole('button', { name: /decompose into bits/i }));
    expect(screen.getByText(/Binary: 00011001 = 25/)).toBeInTheDocument();

    const [valueSlider] = screen.getAllByRole('slider');
    fireEvent.keyDown(valueSlider!, { key: 'ArrowRight' });

    expect(screen.queryByText(/Binary:/)).toBeNull();
    expect(screen.getByRole('button', { name: /start range proof/i })).toBeInTheDocument();
  });

  it('drops the proof and verdict when the bit length slider moves', async () => {
    const user = await openRange();
    await user.click(screen.getByRole('button', { name: /start range proof/i }));
    await user.click(screen.getByRole('button', { name: /decompose into bits/i }));
    await user.click(screen.getByRole('button', { name: /generate range proof/i }));
    await user.click(screen.getByRole('button', { name: /verify range proof/i }));
    expect(screen.getByText('Range Proof Verified')).toBeInTheDocument();

    const sliders = screen.getAllByRole('slider');
    fireEvent.keyDown(sliders[1]!, { key: 'ArrowRight' });

    expect(screen.queryByText('Range Proof Verified')).toBeNull();
    expect(screen.queryByText(/elements/)).toBeNull();
    expect(screen.getByRole('button', { name: /start range proof/i })).toBeInTheDocument();
  });

  it('verifies a proof of the value 0', async () => {
    const user = await openRange();
    const [valueSlider] = screen.getAllByRole('slider');
    fireEvent.keyDown(valueSlider!, { key: 'Home' });
    await user.click(screen.getByRole('button', { name: /start range proof/i }));
    await user.click(screen.getByRole('button', { name: /decompose into bits/i }));
    expect(screen.getByText(/Binary: 00000000 = 0/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /generate range proof/i }));
    await user.click(screen.getByRole('button', { name: /verify range proof/i }));
    expect(screen.getByText('Range Proof Verified')).toBeInTheDocument();
  });
});

describe('ZKPDemo accessibility', () => {
  it('labels the secret toggle and reports its pressed state', async () => {
    const user = userEvent.setup();
    render(<ZKPDemo showExplanations={false} />);
    await user.click(screen.getByRole('button', { name: /generate secret/i }));
    const toggle = screen.getByRole('button', { name: 'toggleSecret' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('announces the Schnorr verdict from a status region outside the diagram image', async () => {
    const user = userEvent.setup();
    render(<ZKPDemo showExplanations={false} />);
    await user.click(screen.getByRole('button', { name: /generate secret/i }));
    await user.click(screen.getByRole('button', { name: /create commitment/i }));
    await user.click(screen.getByRole('button', { name: /send challenge/i }));
    await user.click(screen.getByRole('button', { name: /compute response/i }));
    await user.click(screen.getByRole('button', { name: /verify proof/i }));
    const status = screen.getAllByRole('status').find((el) => el.classList.contains('sr-only'));
    expect(status).toHaveTextContent('Proof Accepted');
    expect(status?.closest('[role="img"]')).toBeNull();
  });

  it('switches protocol from a keyboard-reachable button in the comparison table', async () => {
    const user = userEvent.setup();
    render(<ZKPDemo showExplanations={false} />);
    await user.click(screen.getByRole('tab', { name: 'Properties' }));
    const button = screen.getByRole('button', { name: 'Pedersen' });
    await user.click(button);
    expect(screen.getByRole('tab', { name: 'Pedersen' })).toHaveAttribute('data-state', 'active');
  });
});

async function reachCommitment(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /generate secret/i }));
  await user.click(screen.getByRole('button', { name: /create commitment/i }));
}

describe('ZKPDemo result alerts and diagram', () => {
  it('announces the Schnorr result Alert as a polite status', async () => {
    const user = userEvent.setup();
    render(<ZKPDemo showExplanations={false} />);
    await reachCommitment(user);
    await user.click(screen.getByRole('button', { name: /send challenge/i }));
    await user.click(screen.getByRole('button', { name: /compute response/i }));
    await user.click(screen.getByRole('button', { name: /verify proof/i }));
    const alert = screen.getByText('Proof Verified!').closest('[data-slot="alert"]');
    expect(alert).toHaveAttribute('role', 'status');
  });

  it('labels the response with the real modulus and the challenge range', async () => {
    const user = userEvent.setup();
    const { container } = render(<ZKPDemo showExplanations={false} />);
    await reachCommitment(user);
    await user.click(screen.getByRole('button', { name: /send challenge/i }));
    await user.click(screen.getByRole('button', { name: /compute response/i }));
    expect(container.textContent).toContain('mod (p-1)');
    expect(container.textContent).not.toContain('mod q');
    expect(container.textContent).toContain('c ∈ [1, 10⁶]');
  });

  it('draws the diagram arrows with zero duration at animationSpeed instant', async () => {
    const user = userEvent.setup();
    pathVariants.seen.length = 0;
    render(<ZKPDemo showExplanations={false} animationSpeed="instant" />);
    await reachCommitment(user);
    const variants = pathVariants.seen.filter(hasPathLength).at(-1);
    expect(variants?.visible.transition.pathLength?.duration).toBe(0);
    expect(variants?.visible.transition.opacity?.duration).toBe(0);
  });

  it('scales the arrow duration with the speed preset', async () => {
    const user = userEvent.setup();
    pathVariants.seen.length = 0;
    render(<ZKPDemo showExplanations={false} animationSpeed="slow" />);
    await reachCommitment(user);
    const variants = pathVariants.seen.filter(hasPathLength).at(-1);
    expect(variants?.visible.transition.pathLength?.duration).toBe(1);
  });

  it('fades the idle hint with zero duration at animationSpeed instant', () => {
    textProps.seen.length = 0;
    render(<ZKPDemo showExplanations={false} animationSpeed="instant" />);
    const hint = textProps.seen.find(
      (p) => p.children === 'Run the protocol steps above to see message flow',
    );
    const animate = hint?.animate as { transition?: { duration?: number } } | undefined;
    expect(animate?.transition?.duration).toBe(0);
  });
});

describe('ZKPDemo range proof slider names', () => {
  it('names both slider thumbs after their visible labels', async () => {
    await openRange();
    expect(screen.getByRole('slider', { name: /^Secret Value: \d+/ })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /^Bit Length: \d+$/ })).toBeInTheDocument();
  });
});

describe('ZKPDemo range proof label (spec 5.8)', () => {
  it('labels the range proof a simulation, not zero-knowledge', async () => {
    await openRange();
    expect(screen.getByText('rangeSimulationNote')).toBeInTheDocument();
  });
});
