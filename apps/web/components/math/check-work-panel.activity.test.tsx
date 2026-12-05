/**
 * CheckWorkPanel under the Activity boundary a client navigation toggles: a check
 * still loading the equivalence engine when the page is hidden finishes while
 * hidden, the return shows the panel at once, and a check in flight holds no
 * other transition (a client navigation is one).
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity, Component, type ReactNode, useState, useTransition } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckWorkPanel } from './check-work-panel';

/**
 * Holds the next dynamic import of the equivalence engine until the returned
 * function is called. The mock is armed after the panel has loaded, as the
 * solver panel's Activity test does.
 */
function holdEngineChunk(): () => void {
  const held = Promise.withResolvers<void>();
  vi.resetModules();
  vi.doMock('@nextcalc/math-engine/equivalence', async (importOriginal) => {
    await held.promise;
    return importOriginal();
  });
  return () => held.resolve();
}

/** The panel as a page renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <CheckWorkPanel canonical="x^2 - 5*x + 6" />
    </Activity>
  );
}

/**
 * A transition outside the panel, as the router's navigation is one: its button reads its count and
 * is busy while the transition is pending.
 */
function Bystander() {
  const [isPending, startTransition] = useTransition();
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      aria-busy={isPending}
      onClick={() => startTransition(() => setCount((c) => c + 1))}
    >
      {`Bystander ${count}`}
    </button>
  );
}

async function rerenderIn(rerender: (ui: ReactNode) => void, mode: 'visible' | 'hidden') {
  await act(async () => {
    rerender(<Route mode={mode} />);
  });
}

// The global next-intl mock echoes keys, so the idle button is named 'check'; while a check runs
// the button shows only a spinner and reads aria-busy.
function startCheck(): void {
  // Query by placeholder: happy-dom cannot resolve label[for] against React 19 useId identifiers.
  fireEvent.change(screen.getByPlaceholderText('inputPlaceholder'), {
    target: { value: '(x - 2)*(x - 3)' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'check' }));
}

async function release(releaseChunk: () => void): Promise<void> {
  await act(async () => {
    releaseChunk();
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}

describe('CheckWorkPanel under Activity', () => {
  afterEach(() => {
    vi.doUnmock('@nextcalc/math-engine/equivalence');
    vi.resetModules();
  });

  it('shows the panel on return while a check is held, then its verdict', async () => {
    const { rerender } = render(<Route mode="visible" />);
    const releaseChunk = holdEngineChunk();

    startCheck();
    expect(await screen.findByRole('button', { busy: true })).toBeDisabled();

    await rerenderIn(rerender, 'hidden');
    await rerenderIn(rerender, 'visible');
    expect(screen.getByRole('button', { busy: true })).toBeVisible();

    await release(releaseChunk);

    expect(await screen.findAllByText('equivalent', {}, { timeout: 5000 })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'check' })).not.toHaveAttribute('aria-busy', 'true');
  });

  it('lets another transition commit while a check is held, then shows the verdict once', async () => {
    render(
      <>
        <Route mode="visible" />
        <Bystander />
      </>,
    );
    const releaseChunk = holdEngineChunk();

    startCheck();
    expect(await screen.findByRole('button', { busy: true })).toBeDisabled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bystander 0' }));
    });
    expect(screen.getByRole('button', { name: 'Bystander 1' })).toHaveAttribute(
      'aria-busy',
      'false',
    );

    await release(releaseChunk);

    expect(await screen.findAllByText('equivalent', {}, { timeout: 5000 })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'check' })).not.toHaveAttribute('aria-busy', 'true');
  });

  it('hands a failed engine chunk to the nearest error boundary, not to unhandledrejection', async () => {
    // happy-dom never dispatches a window 'unhandledrejection' event, so the spy listens on the
    // process, where a rejection nobody handles is reported.
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(
        <Boundary>
          <Route mode="visible" />
        </Boundary>,
      );
      vi.resetModules();
      vi.doMock('@nextcalc/math-engine/equivalence', async () => {
        throw new Error('chunk failed');
      });

      startCheck();

      expect(await screen.findByRole('alert')).toHaveTextContent('chunk failed');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});

/**
 * The nearest error boundary a page gives the panel: it shows the caught error's message. A throwing
 * `vi.doMock` factory reaches the importer wrapped in Vitest's own error, the factory's error as its
 * `cause` (@vitest/mocker dist/chunk-registry.js, `createHelpfulError`), so the boundary shows the
 * cause's message when there is one.
 */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const shown = error.cause instanceof Error ? error.cause : error;
    return <p role="alert">{shown.message}</p>;
  }
}
