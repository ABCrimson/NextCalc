import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/monitoring/error-tracking', () => ({ captureError: vi.fn() }));

import ErrorPage from './error';

describe('locale error boundary', () => {
  it('marks its root with the test id the browser smoke test asserts on', () => {
    render(<ErrorPage error={new Error('boom')} reset={() => {}} />);
    const root = screen.getByTestId('locale-error-boundary');
    expect(root.parentElement).toBe(document.body.firstElementChild);
  });
});
