/**
 * GPU memory accounting for `PerformanceMetrics.memoryUsage`.
 *
 * Browsers expose no portable GPU memory query, and the JS heap size
 * (`performance.memory`) is a Chrome-only, deprecated number that says nothing
 * about the GPU. Each renderer therefore sums the byte sizes of the buffers and
 * textures it allocates, using the helpers below.
 *
 * @module utils/memory
 */

/** The parts of a `THREE.BufferAttribute` that carry its storage size. */
interface AttributeLike {
  readonly array: { readonly byteLength: number };
}

/** The parts of a `THREE.BufferGeometry` that carry its storage size. */
export interface GeometryLike {
  readonly attributes: Readonly<Record<string, AttributeLike>>;
  readonly index: AttributeLike | null;
}

/** The parts of a `THREE.Texture` whose pixel data lives in typed arrays. */
export interface TextureLike {
  readonly image: unknown;
}

/**
 * Bytes of vertex and index data a geometry uploads to the GPU: the sum of
 * every attribute array and the index array.
 */
export function geometryBytes(geometry: GeometryLike): number {
  let bytes = geometry.index?.array.byteLength ?? 0;
  for (const attribute of Object.values(geometry.attributes)) {
    bytes += attribute.array.byteLength;
  }
  return bytes;
}

/**
 * Bytes of typed-array pixel data behind a texture. A cube texture holds one
 * image per face, each of which is itself a data texture, so the walk
 * recurses through arrays and `{ data }` / `{ image }` wrappers. Textures
 * backed by DOM images or canvases carry no typed array and count as 0.
 */
export function textureBytes(texture: TextureLike): number {
  return imageBytes(texture.image);
}

function imageBytes(image: unknown): number {
  if (Array.isArray(image)) {
    return image.reduce((sum: number, item: unknown) => sum + imageBytes(item), 0);
  }
  if (typeof image !== 'object' || image === null) return 0;
  if (ArrayBuffer.isView(image)) return image.byteLength;
  if ('data' in image) return imageBytes(image.data);
  if ('image' in image) return imageBytes(image.image);
  return 0;
}
