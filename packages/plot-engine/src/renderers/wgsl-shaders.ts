/**
 * WGSL Shader Library for WebGPU 2D Mathematical Plot Rendering
 *
 * Only shaders actually compiled and drawn by WebGPU2DRenderer live here: a
 * thick-line shader that strokes every line (curves, relation boundaries,
 * grid, axes, arrows), and a region-fill shader for relation plots (per-pixel
 * sign(F) shading). Polar curves are converted to Cartesian points on the CPU
 * in f64 and drawn with the line shader.
 *
 * Vertex positions are relative to the viewport centre: the renderer
 * subtracts the centre in f64 before narrowing to f32 and the scene matrix
 * only scales, so deep zoom keeps full precision.
 *
 * Each shader module defines:
 *   - Struct definitions for vertex input/output and uniform blocks
 *   - @group(0) @binding(N) declarations for bind group layout consistency
 *   - Proper WGSL built-in decorators and stage entry points
 *
 * Bind group layout convention (matches WebGPU2DRenderer):
 *   @group(0) @binding(0) - SceneUniforms (per-frame, cached)
 *   @group(1) @binding(0) - DrawUniforms (per-draw-call, dynamic-offset ring)
 *   (region-fill uses its own @group(1): RegionUniforms + field texture array)
 *
 * @module renderers/wgsl-shaders
 */

/** Identifies a complete WGSL render pipeline source */
export interface WGSLShaderSource {
  /** WGSL source for the vertex stage */
  readonly vertex: string;
  /** WGSL source for the fragment stage */
  readonly fragment: string;
  /** Human-readable name used as pipeline cache key */
  readonly name: string;
}

// ---------------------------------------------------------------------------
// Shared uniform struct definitions (inlined into each shader that needs them)
// ---------------------------------------------------------------------------

/**
 * The WGSL struct text for the per-scene uniform block.
 * Bind: @group(0) @binding(0)
 * Layout: mvpMatrix (mat4x4), resolution (vec2, canvas pixels), time, padding.
 */
const SCENE_UNIFORMS_STRUCT = /* wgsl */ `
struct SceneUniforms {
  mvpMatrix  : mat4x4<f32>,
  resolution : vec2<f32>,
  time       : f32,
  _pad0      : f32,
}
@group(0) @binding(0) var<uniform> scene : SceneUniforms;
`;

/**
 * The WGSL struct text for the per-draw block (32 bytes):
 *   color     : vec4<f32> (offset  0)
 *   lineWidth : f32       (offset 16) line width in canvas pixels
 *   feather   : f32       (offset 20) half-width of the anti-aliased edge in pixels
 *   _pad      : vec2<f32> (offset 24)
 * Bind: @group(1) @binding(0)
 */
const DRAW_UNIFORMS_STRUCT = /* wgsl */ `
struct DrawUniforms {
  color     : vec4<f32>,
  lineWidth : f32,
  feather   : f32,
  _pad      : vec2<f32>,
}
@group(1) @binding(0) var<uniform> draw : DrawUniforms;
`;

// ---------------------------------------------------------------------------
// 1. Thick-line shader (instanced screen-space quads)
//
// Each instance is one segment p0 -> p1 (instance-stepped vertex attributes
// at locations 0 and 1); draw(6, segmentCount) emits six corners per
// instance. The vertex stage expands the segment in screen space by
// lineWidth / 2 + feather pixels on every side (scene.resolution converts
// clip space to pixels), and the fragment stage keeps the round-capped
// capsule around the segment with a smoothstep edge, so consecutive segments
// of a strip join without gaps. Mirrors GLSL lineShader.
// ---------------------------------------------------------------------------

export const lineShaderWGSL: WGSLShaderSource = {
  name: 'line',

  vertex: /* wgsl */ `
${SCENE_UNIFORMS_STRUCT}
${DRAW_UNIFORMS_STRUCT}

struct VertexIn {
  @builtin(vertex_index) corner : u32,
  @location(0) p0 : vec2<f32>,
  @location(1) p1 : vec2<f32>,
}

struct VertexOut {
  @builtin(position) clipPosition : vec4<f32>,
  // (along, across) of the corner in pixels from p0
  @location(0) local : vec2<f32>,
  @location(1) segLength : f32,
}

@vertex
fn vsMain(in: VertexIn) -> VertexOut {
  let c0 = scene.mvpMatrix * vec4<f32>(in.p0, 0.0, 1.0);
  let c1 = scene.mvpMatrix * vec4<f32>(in.p1, 0.0, 1.0);
  let halfRes = 0.5 * scene.resolution;
  let s0 = c0.xy / c0.w * halfRes;
  let s1 = c1.xy / c1.w * halfRes;
  let delta = s1 - s0;
  let len = length(delta);
  let dir = select(vec2<f32>(1.0, 0.0), delta / max(len, 1e-6), len > 1e-6);
  let normal = vec2<f32>(-dir.y, dir.x);
  let radius = 0.5 * draw.lineWidth + draw.feather;

  // Corners 0..5 as two triangles: bit k of 22 says corner k is at the p1
  // end, bit k of 52 says it is on the +normal side.
  let atEnd = f32((22u >> in.corner) & 1u);
  let side = f32((52u >> in.corner) & 1u) * 2.0 - 1.0;
  let along = mix(-radius, len + radius, atEnd);
  let across = side * radius;

  var out: VertexOut;
  let screen = s0 + dir * along + normal * across;
  out.clipPosition = vec4<f32>(screen / halfRes, 0.0, 1.0);
  out.local = vec2<f32>(along, across);
  out.segLength = len;
  return out;
}
`,

  fragment: /* wgsl */ `
${DRAW_UNIFORMS_STRUCT}

struct FragIn {
  @location(0) local : vec2<f32>,
  @location(1) segLength : f32,
}

@fragment
fn fsMain(in: FragIn) -> @location(0) vec4<f32> {
  // Distance to the segment p0 -> p1 (round caps past either end).
  let beyond = in.local.x - clamp(in.local.x, 0.0, in.segLength);
  let dist = length(vec2<f32>(beyond, in.local.y));
  let halfWidth = 0.5 * draw.lineWidth;
  let coverage = 1.0 - smoothstep(halfWidth - draw.feather, halfWidth + draw.feather, dist);
  if (coverage <= 0.0) {
    discard;
  }
  return vec4<f32>(draw.color.rgb, draw.color.a * coverage);
}
`,
};

// ---------------------------------------------------------------------------
// 2. Region fill shader (per-pixel sign(F) shading for relation plots)
//
// Draws a viewport-covering quad in math space; the fragment stage samples
// one or more scalar fields F_k from an r32float texture_2d_array and shades
// the pixel where every dir_k * F_k > 0 (mask multiplication = system
// intersection in a single pass).
//
// r32float is NOT filterable without the optional 'float32-filterable'
// feature, so bilinear reconstruction is done manually with 4 textureLoad
// calls. fwidth()-based smoothstep gives resolution-independent antialiasing
// of the region edge; any NaN corner zeroes the mask (holes at
// singularities instead of smeared artifacts).
//
// Bind groups: @group(0) scene (shared), @group(1) region uniforms + field
// texture array (own layout — not the shared draw-uniform group).
// ---------------------------------------------------------------------------

export const regionFillShaderWGSL: WGSLShaderSource = {
  name: 'region-fill',

  vertex: /* wgsl */ `
${SCENE_UNIFORMS_STRUCT}

struct VertexIn {
  @location(0) position : vec2<f32>,
}

struct VertexOut {
  @builtin(position) clipPosition : vec4<f32>,
  @location(0) mathPos : vec2<f32>,
}

@vertex
fn vsMain(in: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clipPosition = scene.mvpMatrix * vec4<f32>(in.position, 0.0, 1.0);
  out.mathPos      = in.position;
  return out;
}
`,

  fragment: /* wgsl */ `
struct RegionUniforms {
  fillColor    : vec4<f32>,
  viewportMin  : vec2<f32>,
  viewportSize : vec2<f32>,
  gridSize     : vec2<f32>, // (cols, rows) of the field grid
  layerCount   : u32,
  _pad         : u32,
  dirs         : array<vec4<f32>, 2>, // dir per layer, packed 4 per vec4 (max 8)
}
@group(1) @binding(0) var<uniform> region : RegionUniforms;
@group(1) @binding(1) var fieldTex : texture_2d_array<f32>;

// Bit-pattern NaN test — 'v != v' can be constant-folded away because WGSL
// implementations are allowed to assume floats are not NaN.
fn isNan(v: f32) -> bool {
  return (bitcast<u32>(v) & 0x7fffffffu) > 0x7f800000u;
}

@fragment
fn fsMain(@location(0) mathPos: vec2<f32>) -> @location(0) vec4<f32> {
  let uv = (mathPos - region.viewportMin) / region.viewportSize;
  let gp = clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)) * (region.gridSize - 1.0);
  let base = clamp(floor(gp), vec2<f32>(0.0), region.gridSize - 2.0);
  let frac = gp - base;
  let b = vec2<i32>(base);

  var mask = 1.0;
  for (var layer = 0u; layer < region.layerCount; layer++) {
    let v00 = textureLoad(fieldTex, b,                     layer, 0).r;
    let v10 = textureLoad(fieldTex, b + vec2<i32>(1, 0),   layer, 0).r;
    let v01 = textureLoad(fieldTex, b + vec2<i32>(0, 1),   layer, 0).r;
    let v11 = textureLoad(fieldTex, b + vec2<i32>(1, 1),   layer, 0).r;

    let anyCornerNaN = isNan(v00) || isNan(v10) || isNan(v01) || isNan(v11);

    let dir = region.dirs[layer / 4u][layer % 4u];
    let v = dir * mix(mix(v00, v10, frac.x), mix(v01, v11, frac.x), frac.y);

    // Screen-space antialiased sign(F) step
    let w = max(fwidth(v), 1e-6);
    mask *= select(smoothstep(-w, w, v), 0.0, anyCornerNaN);
  }

  return vec4<f32>(region.fillColor.rgb, region.fillColor.a * mask);
}
`,
};
