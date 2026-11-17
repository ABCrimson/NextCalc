import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareProblemButton } from './share-problem-button';

function stubNavigator(overrides: Partial<Navigator>) {
  vi.stubGlobal('navigator', { ...navigator, share: undefined, canShare: undefined, ...overrides });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ShareProblemButton', () => {
  it('opens the share sheet with the problem title, statement and page URL', async () => {
    const share = vi.fn(async () => {});
    stubNavigator({ share });
    render(<ShareProblemButton title="Derivative of x^2" text="Find d/dx x^2" />);

    fireEvent.click(screen.getByRole('button', { name: 'shareProblem' }));
    await act(async () => {});

    expect(share).toHaveBeenCalledWith({
      title: 'Derivative of x^2',
      text: 'Find d/dx x^2',
      url: window.location.href,
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('copies the link and says so where the Web Share API is missing', async () => {
    const writeText = vi.fn(async () => {});
    stubNavigator({ clipboard: { writeText } as unknown as Clipboard });
    render(<ShareProblemButton title="T" text="S" />);

    fireEvent.click(screen.getByRole('button', { name: 'shareProblem' }));
    await act(async () => {});

    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(await screen.findByText('linkCopied')).toBeInTheDocument();
  });

  it('stays silent when the user dismisses the share sheet', async () => {
    const share = vi.fn(async () => {
      throw new DOMException('cancelled', 'AbortError');
    });
    const writeText = vi.fn(async () => {});
    stubNavigator({ share, clipboard: { writeText } as unknown as Clipboard });
    render(<ShareProblemButton title="T" text="S" />);

    fireEvent.click(screen.getByRole('button', { name: 'shareProblem' }));
    await act(async () => {});

    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('falls back to the clipboard when sharing fails, and reports a failed copy', async () => {
    const share = vi.fn(async () => {
      throw new DOMException('denied', 'NotAllowedError');
    });
    const writeText = vi.fn(async () => {
      throw new Error('no clipboard permission');
    });
    stubNavigator({ share, clipboard: { writeText } as unknown as Clipboard });
    render(<ShareProblemButton title="T" text="S" />);

    fireEvent.click(screen.getByRole('button', { name: 'shareProblem' }));
    await act(async () => {});

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('linkCopyFailed')).toBeInTheDocument();
  });
});
