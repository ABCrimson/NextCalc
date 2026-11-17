import { render, screen, waitFor } from '@testing-library/react';
import katex from 'katex';
import { Component, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MathRenderer } from './math-renderer';

// KaTeX checks document.compatMode once, at module load, and refuses to render
// outside standards mode; happy-dom reports quirks mode, so report standards
// mode before any import evaluates.
vi.hoisted(() => {
  Object.defineProperty(document, 'compatMode', { configurable: true, value: 'CSS1Compat' });
});

const XSS_PAYLOAD = '<img src=x onerror=alert(1)>';

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    return this.state.error ? (
      <p data-testid="boundary">{this.state.error.message}</p>
    ) : (
      this.props.children
    );
  }
}

describe('MathRenderer', () => {
  it('renders KaTeX output with its MathML and no raw-TeX label', async () => {
    const { container } = render(<MathRenderer expression="x^2" />);
    await waitFor(() => expect(container.querySelector('.katex')).not.toBeNull());
    const host = container.querySelector('.math-renderer');
    expect(host?.querySelector('math')).not.toBeNull();
    expect(host).not.toHaveAttribute('role');
    expect(host).not.toHaveAttribute('aria-label');
  });

  it('labels the expression with caller prose when ariaLabel is given', async () => {
    const { container } = render(<MathRenderer expression="x^2" ariaLabel="x squared" />);
    await waitFor(() => expect(container.querySelector('.katex')).not.toBeNull());
    expect(screen.getByRole('math', { name: 'x squared' })).toBeInTheDocument();
  });

  it('writes a thrown error message as text, never as HTML', async () => {
    vi.spyOn(katex, 'render').mockImplementation(() => {
      throw new Error(XSS_PAYLOAD);
    });
    const { container } = render(<MathRenderer expression="x" />);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(`Math Error: ${XSS_PAYLOAD}`);
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders a KaTeX parse error carrying markup without creating elements', async () => {
    const { container } = render(<MathRenderer expression={`\\color{${XSS_PAYLOAD}}x`} />);
    await waitFor(() => expect(container.querySelector('.katex-error')).not.toBeNull());
    expect(container.querySelector('img')).toBeNull();
  });

  it('rethrows to the nearest error boundary when throwOnError is set', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <Boundary>
        <MathRenderer expression={`\\color{${XSS_PAYLOAD}}x`} throwOnError />
      </Boundary>,
    );
    const fallback = await screen.findByTestId('boundary');
    expect(fallback).toHaveTextContent("Invalid color: '<img src=x onerror=alert(1)>'");
    expect(document.querySelector('img')).toBeNull();
  });

  it('renders again only when the macros content changes', async () => {
    const renderSpy = vi.spyOn(katex, 'render');
    const { container, rerender } = render(
      <MathRenderer expression="\RR" macros={{ '\\RR': '\\mathbb{R}' }} />,
    );
    await waitFor(() => expect(container.querySelector('.katex')).not.toBeNull());
    await waitFor(() => expect(renderSpy).toHaveBeenCalledTimes(1));
    rerender(<MathRenderer expression="\RR" macros={{ '\\RR': '\\mathbb{R}' }} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(renderSpy).toHaveBeenCalledTimes(1);
    rerender(<MathRenderer expression="\RR" macros={{ '\\RR': '\\mathbb{Z}' }} />);
    await waitFor(() => expect(renderSpy).toHaveBeenCalledTimes(2));
  });
});
