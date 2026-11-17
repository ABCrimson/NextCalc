/**
 * WebGLHeatmap texture-filter tests. The heatmap uploads R32F data, which is
 * filterable with LINEAR only when OES_texture_float_linear is present; on a
 * GPU without it a LINEAR-filtered R32F texture is incomplete and samples
 * black. Every filter write must therefore fall back to NEAREST there.
 */

import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebGLHeatmap } from './webgl-heatmap';

const GL = {
  LINEAR: 0x2601,
  NEAREST: 0x2600,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_MAG_FILTER: 0x2800,
} as const;

/** A WebGL2 stand-in: records texParameteri, answers the rest permissively. */
function fakeGl(extensions: ReadonlySet<string>) {
  const texParameteri = vi.fn();
  const known: Record<string, unknown> = {
    ...GL,
    texParameteri,
    getExtension: (name: string) => (extensions.has(name) ? {} : null),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getAttribLocation: () => 0,
    createShader: () => ({}),
    createProgram: () => ({}),
    createVertexArray: () => ({}),
    createBuffer: () => ({}),
    createTexture: () => ({}),
  };
  const gl = new Proxy(known, {
    get: (target, prop: string) => (prop in target ? target[prop] : vi.fn()),
  });
  return { gl, texParameteri };
}

function filterWrites(texParameteri: ReturnType<typeof vi.fn>) {
  return texParameteri.mock.calls
    .filter(([, pname]) => pname === GL.TEXTURE_MIN_FILTER || pname === GL.TEXTURE_MAG_FILTER)
    .map(([, , value]) => value);
}

let current: ReturnType<typeof fakeGl>;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => current.gl as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const data = [
  [0, 1],
  [2, 3],
];

describe('WebGLHeatmap texture filtering', () => {
  it('never sets LINEAR on the R32F texture without OES_texture_float_linear', () => {
    current = fakeGl(new Set());
    const { rerender } = render(<WebGLHeatmap data={data} smoothing />);
    rerender(<WebGLHeatmap data={data} smoothing={false} />);
    rerender(<WebGLHeatmap data={data} smoothing />);

    const writes = filterWrites(current.texParameteri);
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.every((value) => value === GL.NEAREST)).toBe(true);
  });

  it('uses LINEAR when float filtering is available and smoothing is on', () => {
    current = fakeGl(new Set(['OES_texture_float_linear']));
    const { rerender } = render(<WebGLHeatmap data={data} smoothing />);
    expect(filterWrites(current.texParameteri).at(-1)).toBe(GL.LINEAR);

    rerender(<WebGLHeatmap data={data} smoothing={false} />);
    expect(filterWrites(current.texParameteri).at(-1)).toBe(GL.NEAREST);
  });
});
