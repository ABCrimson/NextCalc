import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const captureError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/monitoring/error-tracking', () => ({ captureError }));

import RootGlobalError from './global-error';

describe('RootGlobalError', () => {
  beforeEach(() => {
    captureError.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('calls retry (not reset) from the primary button', () => {
    const retry = vi.fn();
    render(<RootGlobalError error={new Error('boom')} retry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('offers a reload fallback button', () => {
    render(<RootGlobalError error={new Error('boom')} retry={vi.fn()} />);
    expect(screen.getByRole('button', { name: /reload the page/i })).toBeTruthy();
  });

  it('reports the error as fatal with its digest', () => {
    const error = Object.assign(new Error('boom'), { digest: 'abc123' });
    render(<RootGlobalError error={error} retry={vi.fn()} />);
    expect(captureError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ level: 'fatal', digest: 'abc123' }),
    );
  });

  it('renders German copy and html lang when the path starts with /de', () => {
    window.history.pushState({}, '', '/de/plot');
    try {
      render(<RootGlobalError error={new Error('x')} retry={vi.fn()} />);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Kritischer Anwendungsfehler',
      );
      expect(document.documentElement.lang).toBe('de');
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('falls back to English for an unknown path segment', () => {
    window.history.pushState({}, '', '/xx/plot');
    try {
      render(<RootGlobalError error={new Error('x')} retry={vi.fn()} />);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Critical Application Error',
      );
      expect(document.documentElement.lang).toBe('en');
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('styles through CSS, not JS style mutation or hex colours', () => {
    const html = renderToStaticMarkup(<RootGlobalError error={new Error('x')} retry={vi.fn()} />);
    expect(html).toContain('light-dark(');
    expect(html).not.toMatch(/#[0-9a-f]{6}\b/i);
    expect(html).not.toContain('style="');
  });
});
