import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareProblemButton } from './share-problem-button';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The share button as the problem route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <ShareProblemButton title="T" text="S" />
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

function stubNavigator(writeText: () => Promise<void>) {
  vi.stubGlobal('navigator', {
    ...navigator,
    share: undefined,
    canShare: undefined,
    clipboard: { writeText },
  });
}

describe('ShareProblemButton under Activity (S12)', () => {
  it('clears the copied status when hidden and shown again', async () => {
    stubNavigator(async () => {});
    const { rerender } = render(<Route mode="visible" />);
    fireEvent.click(screen.getByRole('button', { name: /shareProblem/ }));
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('linkCopied');

    await hideAndShow(rerender);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('clears the copy-failed status when hidden and shown again', async () => {
    stubNavigator(async () => {
      throw new Error('denied');
    });
    const { rerender } = render(<Route mode="visible" />);
    fireEvent.click(screen.getByRole('button', { name: /shareProblem/ }));
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('linkCopyFailed');

    await hideAndShow(rerender);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
