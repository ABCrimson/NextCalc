/**
 * Dedicated module worker that paints the procedural HDR environment cubemap
 * off the main thread. Protocol: receives one {@link CubemapWorkerRequest},
 * answers with six `{ face, data }` messages (each face's buffer transferred)
 * and then `{ done: true }`. Started by `createProceduralHDRCubeMapAsync` in
 * `webgl-3d.ts`.
 *
 * @module renderers/cubemap.worker
 */

import { type CubemapWorkerRequest, paintCubemapFaces } from './cubemap-painter';

self.addEventListener('message', (event: MessageEvent<CubemapWorkerRequest>) => {
  paintCubemapFaces(event.data, (message, transfer) => {
    self.postMessage(message, { transfer });
  });
});
