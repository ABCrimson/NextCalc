/**
 * NextCalc Pro Plot Engine
 * GPU-accelerated mathematical visualization library
 * @module @nextcalc/plot-engine
 */

// Controls
export { Plot2DController } from './controls/index';
// Export
export {
  downloadAsCSV2D,
  downloadAsCSV3D,
  downloadAsPNG,
  downloadAsSVG,
  exportToCSV2D,
  exportToCSV3D,
  exportToPNG,
  exportToSVG,
} from './export/index';
export { createAndInitBest2DRenderer, createBest2DRenderer } from './renderers/index';
export { polarViewport } from './renderers/polar-viewport';
// Renderers
export { WebGL2DRenderer } from './renderers/webgl-2d';
// Space cubemap themes
export type {
  CubeMapAsyncOptions,
  CubemapResolution,
  SpaceTheme,
  WebGL3DRenderer,
} from './renderers/webgl-3d';
export {
  createProceduralHDRCubeMap,
  createProceduralHDRCubeMapAsync,
  SPACE_THEMES,
} from './renderers/webgl-3d';
export { WebGPU2DRenderer } from './renderers/webgpu-2d';
// WGSL shaders (WebGPU)
export {
  lineShaderWGSL,
  regionFillShaderWGSL,
  type WGSLShaderSource,
} from './renderers/wgsl-shaders';
// Sampling
export {
  adaptiveSample1D,
  adaptiveSampleParametric2D,
  defaultSamplingConfig,
  isSampleBreak,
  type ParametricSampleView,
  type ParametricSamplingResult,
  type SampleView,
  type SamplingResult,
  splitSampleSegments,
  uniformSample1D,
} from './sampling/index';
// Theme
export {
  DEFAULT_PLOT_FONTS,
  LINE_FEATHER_PX,
  LINE_WIDTHS,
  type PlotFonts,
  type PlotTheme,
  type PlotThemeSpec,
  type ResolvedPlotTheme,
  resolveTheme,
  SERIES_DASHES,
  seriesColor,
  seriesDash,
} from './scene/theme';
// Types
export * from './types/index';

// Utilities
export {
  ColorMaps,
  getColorFromMap,
  interpolateColor,
  parseColor,
  type RGBA,
  rgbaToHex,
  rgbaToString,
} from './utils/color';
export { type DashScale, dashPattern, dashPolyline } from './utils/dash';
export {
  detectBestBackend,
  type GPUCapabilityReport,
  isWebGL2Available,
  isWebGPUAvailable,
  probeGPUCapabilities,
} from './utils/gpu-detection';
export {
  combineIntersectionGrids,
  DEFAULT_FIELD_RESOLUTION,
  type DirectedField,
  type ScalarField,
  ScalarFieldCache,
  type ScalarGrid,
  sampleScalarField,
} from './utils/implicit-field';
export {
  type ContourSegment,
  marchingSquares,
  marchingSquaresFilledTriangles,
} from './utils/marching-squares';
export {
  identity,
  invert,
  lookAt,
  type Mat4,
  multiply,
  ortho,
  perspective,
  rotationX,
  rotationY,
  rotationZ,
  scaling,
  translation,
} from './utils/matrix';

/**
 * Lazy-loads the Three.js 3D renderer
 * This avoids including Three.js in the initial bundle
 */
export async function loadWebGL3DRenderer(): Promise<typeof import('./renderers/webgl-3d')> {
  return import('./renderers/webgl-3d');
}
