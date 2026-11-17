import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSupportsWebGPU } from './use-supports-webgpu';

function Probe() {
  return <span>{useSupportsWebGPU() ? 'gpu' : 'no-gpu'}</span>;
}

describe('useSupportsWebGPU', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders false on the server, hydrates without a mismatch, then reports the client value', async () => {
    vi.stubGlobal('navigator', { gpu: {} });
    const html = renderToString(<Probe />);
    expect(html).toContain('no-gpu');
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <Probe />, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    expect(container.textContent).toBe('gpu');
    container.remove();
  });

  it('reports false in a browser without navigator.gpu', async () => {
    vi.stubGlobal('navigator', {});
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Probe />);
    document.body.append(container);
    await act(async () => {
      hydrateRoot(container, <Probe />);
    });
    expect(container.textContent).toBe('no-gpu');
    container.remove();
  });
});
