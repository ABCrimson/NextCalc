import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { textureBytes } from './memory';

describe('textureBytes (plot-engine-44)', () => {
  it('counts the typed array behind a data texture', () => {
    const texture = new THREE.DataTexture(new Uint16Array(4 * 4 * 4), 4, 4);
    expect(textureBytes(texture)).toBe(4 * 4 * 4 * 2);
  });

  it('sums the six faces of a cube texture', () => {
    const faces = Array.from(
      { length: 6 },
      () => new THREE.DataTexture(new Uint16Array(2 * 2 * 4), 2, 2),
    );
    expect(textureBytes(new THREE.CubeTexture(faces))).toBe(6 * 2 * 2 * 4 * 2);
  });

  it('counts a DOM-backed or empty texture as 0', () => {
    expect(textureBytes({ image: null })).toBe(0);
    expect(textureBytes({ image: { width: 4, height: 4 } })).toBe(0);
  });
});
