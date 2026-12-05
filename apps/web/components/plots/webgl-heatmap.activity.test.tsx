import { act, render } from '@testing-library/react';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueFrames } from '@/test/activity-kit';
import { WebGLHeatmap } from './webgl-heatmap';

afterEach(() => {
  vi.unstubAllGlobals();
});

function fakeGl(overrides: Record<string, unknown> = {}) {
  const deletes = {
    deleteTexture: vi.fn(),
    deleteVertexArray: vi.fn(),
    deleteProgram: vi.fn(),
    deleteBuffer: vi.fn(),
  };
  const known: Record<string, unknown> = {
    ...deletes,
    getExtension: () => null,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    createShader: () => ({}),
    createProgram: () => ({}),
    createVertexArray: () => ({}),
    createBuffer: () => ({}),
    createTexture: () => ({}),
    ...overrides,
  };
  const gl = new Proxy(known, {
    get: (target, prop: string) => (prop in target ? target[prop] : vi.fn()),
  });
  return { gl, deletes };
}

const data = [
  [0, 1],
  [2, 3],
];

describe('WebGLHeatmap under Activity (E9 A2 row 28)', () => {
  it('releases what it started when hidden under Activity', () => {
    const frames = queueFrames();
    const { gl, deletes } = fakeGl();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => gl as never);
    const heatmap = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WebGLHeatmap data={data} />
      </Activity>
    );
    const { rerender } = render(heatmap('visible'));
    expect(frames.queued('render')).toBe(1);

    act(() => {
      rerender(heatmap('hidden'));
    });

    expect(frames.queued('render')).toBe(0);
    expect(deletes.deleteTexture).toHaveBeenCalledTimes(1);
    expect(deletes.deleteVertexArray).toHaveBeenCalledTimes(1);
    expect(deletes.deleteProgram).toHaveBeenCalledTimes(1);
  });

  it('rebuilds its GPU objects on each show and frees them, vertex buffer included, on each hide', () => {
    queueFrames();
    const { gl, deletes } = fakeGl();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => gl as never);
    const heatmap = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WebGLHeatmap data={data} />
      </Activity>
    );
    const { rerender } = render(heatmap('visible'));

    act(() => {
      rerender(heatmap('hidden'));
    });
    expect(deletes.deleteBuffer).toHaveBeenCalledTimes(1);

    act(() => {
      rerender(heatmap('visible'));
    });
    act(() => {
      rerender(heatmap('hidden'));
    });
    expect(deletes.deleteBuffer).toHaveBeenCalledTimes(2);
    expect(deletes.deleteProgram).toHaveBeenCalledTimes(2);
  });

  it('forgets the GPU objects it freed, so a failed rebuild on show frees none twice', () => {
    queueFrames();
    const first = fakeGl();
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => first.gl as never);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const heatmap = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <WebGLHeatmap data={data} />
      </Activity>
    );
    const { rerender } = render(heatmap('visible'));
    act(() => {
      rerender(heatmap('hidden'));
    });

    // The show's rebuild links a program, then fails at the vertex array: no VAO, buffer
    // or texture.
    const second = fakeGl({ createVertexArray: () => null });
    getContext.mockImplementation(() => second.gl as never);
    act(() => {
      rerender(heatmap('visible'));
    });
    act(() => {
      rerender(heatmap('hidden'));
    });

    expect(consoleError).toHaveBeenCalledWith('WebGL initialization failed:', expect.any(Error));
    expect(first.deletes.deleteVertexArray).toHaveBeenCalledTimes(1);
    expect(first.deletes.deleteTexture).toHaveBeenCalledTimes(1);
    expect(first.deletes.deleteBuffer).toHaveBeenCalledTimes(1);
    // The second hide frees only the program the failed rebuild made, on the context it made it in.
    expect(second.deletes.deleteProgram).toHaveBeenCalledTimes(1);
    expect(second.deletes.deleteVertexArray).not.toHaveBeenCalled();
    expect(second.deletes.deleteTexture).not.toHaveBeenCalled();
    expect(second.deletes.deleteBuffer).not.toHaveBeenCalled();
  });
});
