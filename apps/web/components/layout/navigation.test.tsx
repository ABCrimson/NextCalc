import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLEAR_USER_CACHES_MESSAGE } from '@/lib/sw/messages';

const { signOutMock, order } = vi.hoisted(() => ({
  signOutMock: vi.fn(),
  order: [] as string[],
}));

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/plot',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  Link: ({
    href,
    children,
    ...rest
  }: { href: string; children?: ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/auth/hooks', () => ({
  signIn: vi.fn(),
  signOut: signOutMock,
  useSession: () => ({
    session: { user: { name: 'Ada', email: 'ada@example.com' } },
    status: 'authenticated',
  }),
}));

vi.mock('./command-palette', () => ({ CommandPalette: () => null }));
vi.mock('./theme-toggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => null,
  DropdownMenuItem: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { Navigation } from './navigation';

function stubController(postMessage: (message: unknown, transfer: MessagePort[]) => void) {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller: { postMessage } },
  });
}

describe('Navigation', () => {
  beforeEach(() => {
    order.length = 0;
    signOutMock.mockReset();
    signOutMock.mockImplementation(async () => {
      order.push('signOut');
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('marks only the current page link with aria-current', () => {
    render(<Navigation />);
    const plot = screen.getAllByRole('link').filter((a) => a.getAttribute('href') === '/plot');
    const calculator = screen.getAllByRole('link').filter((a) => a.getAttribute('href') === '/');
    expect(plot.length).toBeGreaterThan(0);
    for (const link of plot) expect(link).toHaveAttribute('aria-current', 'page');
    for (const link of calculator) expect(link).not.toHaveAttribute('aria-current');
  });

  it('clears service-worker caches before signing out', async () => {
    stubController((message, transfer) => {
      order.push(`post:${(message as { type: string }).type}`);
      transfer[0]?.postMessage({ cleared: true });
    });
    render(<Navigation />);
    await act(async () => {
      fireEvent.click(screen.getByText('nav.signOut'));
    });
    await vi.waitFor(() => expect(signOutMock).toHaveBeenCalledWith('/'));
    expect(order).toEqual([`post:${CLEAR_USER_CACHES_MESSAGE}`, 'signOut']);
  });

  it('still signs out after the timeout when the worker never answers', async () => {
    vi.useFakeTimers();
    stubController((message) => {
      order.push(`post:${(message as { type: string }).type}`);
    });
    render(<Navigation />);
    await act(async () => {
      fireEvent.click(screen.getByText('nav.signOut'));
    });
    expect(signOutMock).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(order).toEqual([`post:${CLEAR_USER_CACHES_MESSAGE}`, 'signOut']);
  });

  it('signs out immediately when no service worker controls the page', async () => {
    render(<Navigation />);
    await act(async () => {
      fireEvent.click(screen.getByText('nav.signOut'));
    });
    expect(signOutMock).toHaveBeenCalledWith('/');
  });

  it('is the one overlay surface outside the overlay primitives, with a page-gutter column (Tasks 4, 10)', () => {
    render(<Navigation />);
    const nav = screen.getByRole('navigation', { name: 'accessibility.mainNavigation' });
    expect(nav).toHaveClass('sticky', 'overlay', 'border-b', 'border-border');
    expect(nav).not.toHaveClass('glass-heavy');
    expect(nav.querySelector(':scope > .page-gutter')).not.toBeNull();
    expect(nav.querySelector(':scope > .container')).toBeNull();
  });
});
