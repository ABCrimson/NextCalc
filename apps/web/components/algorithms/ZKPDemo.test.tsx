/**
 * ZKPDemo Pedersen tab: the message input accepts only non-negative integers,
 * m = 0 is a legal message, and nothing throws on decimal input.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ZKPDemo } from './ZKPDemo';

// The global setup mocks motion without SVG elements; the demo draws with m.circle and m.path.
vi.mock('motion/react', async (importOriginal) => importOriginal());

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
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Proof Accepted');
    expect(status.closest('[role="img"]')).toBeNull();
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
