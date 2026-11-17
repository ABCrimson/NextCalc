import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareButton } from './share-button';

const shareCalculation = vi.fn();

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [shareCalculation],
}));

const copyPermalinkUrl = vi.fn(async (_code: string) => true);
const copyShareUrl = vi.fn(async () => true);

vi.mock('@/lib/share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/share')>();
  return {
    ...actual,
    copyPermalinkUrl: (code: string) => copyPermalinkUrl(code),
    copyShareUrl: () => copyShareUrl(),
  };
});

describe('ShareButton', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    shareCalculation.mockReset();
    copyPermalinkUrl.mockClear();
    copyShareUrl.mockClear();
    shareCalculation.mockResolvedValue({
      data: { shareCalculation: { shortCode: 'abc123' } },
    });
  });

  it('does not create a share row when the popover opens', async () => {
    const user = userEvent.setup();
    render(<ShareButton expression="2+2" result="4" />);

    await user.click(screen.getByRole('button', { name: /share this calculation/i }));
    await screen.findByText('Share Calculation');

    expect(shareCalculation).not.toHaveBeenCalled();
  });

  it('creates the share row on Copy and reuses the code for the same calculation', async () => {
    const user = userEvent.setup();
    // user-event installs a ClipboardItem; these cases exercise the writeText fallback path.
    vi.stubGlobal('ClipboardItem', undefined);
    render(<ShareButton expression="2+2" result="4" />);

    await user.click(screen.getByRole('button', { name: /share this calculation/i }));
    const copy = await screen.findByRole('button', { name: /copy link to clipboard/i });

    await user.click(copy);
    await waitFor(() => expect(copyPermalinkUrl).toHaveBeenCalledWith('abc123'));
    expect(shareCalculation).toHaveBeenCalledTimes(1);

    // Re-open and copy again: the same (expression, result) reuses the code.
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /share this calculation/i }));
    await user.click(await screen.findByRole('button', { name: /copy link/i }));
    await waitFor(() => expect(copyPermalinkUrl).toHaveBeenCalledTimes(2));
    expect(shareCalculation).toHaveBeenCalledTimes(1);
  });

  it('falls back to the URL-param link when the mutation fails', async () => {
    shareCalculation.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    // user-event installs a ClipboardItem; these cases exercise the writeText fallback path.
    vi.stubGlobal('ClipboardItem', undefined);
    render(<ShareButton expression="2+2" result="4" />);

    await user.click(screen.getByRole('button', { name: /share this calculation/i }));
    await user.click(await screen.findByRole('button', { name: /copy link to clipboard/i }));

    await waitFor(() => expect(copyShareUrl).toHaveBeenCalledTimes(1));
    expect(copyPermalinkUrl).not.toHaveBeenCalled();
  });

  it('starts the clipboard write inside the click, before the mutation resolves', async () => {
    let resolveMutation: (v: unknown) => void = () => {};
    shareCalculation.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveMutation = resolve;
        }),
    );
    const write = vi.fn(async (_items: unknown[]) => undefined);
    class FakeClipboardItem {
      constructor(readonly data: Record<string, Promise<Blob>>) {}
    }

    const user = userEvent.setup();
    // Installed after user-event's own clipboard stub.
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });
    render(<ShareButton expression="2+2" result="4" />);
    await user.click(screen.getByRole('button', { name: /share this calculation/i }));
    const copy = await screen.findByRole('button', { name: /copy link to clipboard/i });

    fireEvent.click(copy);
    expect(write).toHaveBeenCalledTimes(1);
    expect(shareCalculation).toHaveBeenCalledTimes(1);

    const item = write.mock.calls[0]?.[0][0] as FakeClipboardItem;
    resolveMutation({ data: { shareCalculation: { shortCode: 'abc123' } } });
    const blob = await item.data['text/plain'];
    expect(await blob?.text()).toMatch(/\/share\/abc123$/);
    expect(copyPermalinkUrl).not.toHaveBeenCalled();

    // The code is now cached: a second copy reuses it without another mutation.
    await waitFor(() => expect(screen.getByRole('button', { name: /link copied/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /link copied/i }));
    await waitFor(() => expect(copyPermalinkUrl).toHaveBeenCalledWith('abc123'));
    expect(shareCalculation).toHaveBeenCalledTimes(1);
  });

  it('calls navigator.share synchronously when no code is cached', async () => {
    const share = vi.fn(async (_data: ShareData) => undefined);
    vi.stubGlobal('navigator', { ...navigator, share });

    const user = userEvent.setup();
    render(<ShareButton expression="2+2" result="4" />);
    await user.click(screen.getByRole('button', { name: /share this calculation/i }));
    const shareVia = await screen.findByRole('button', { name: /share via system share sheet/i });

    fireEvent.click(shareVia);
    expect(share).toHaveBeenCalledTimes(1);
    expect(shareCalculation).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0]?.[0].url).toContain('expr=');
  });

  it('leaves popover ARIA to Radix', () => {
    render(<ShareButton expression="2+2" />);
    const trigger = screen.getByRole('button', { name: /share this calculation/i });
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
