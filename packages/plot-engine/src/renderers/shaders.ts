/**
 * WebGL 2.0 Shader Library
 *
 * Only shaders actually compiled and drawn by WebGL2DRenderer live here:
 *
 * - {@link lineShader} strokes every line (curves, relation boundaries, grid,
 *   axes, arrows) as thick anti-aliased screen-space quads. Each instance is
 *   one segment p0 → p1 read from instance-stepped attributes; gl_VertexID
 *   0..5 picks the corner of a quad that covers the segment widened by
 *   `u_lineWidth / 2 + u_feather` pixels on every side, and the fragment stage
 *   keeps the round-capped capsule around the segment, so consecutive
 *   segments of a strip join without gaps. Width is in canvas pixels; WebGL's
 *   own `lineWidth` is clamped to 1 on most platforms and is never used.
 * - {@link fillShader} fills relation regions (triangle lists) in one colour.
 *
 * GLSL ES 3.0; the matrix, colour and line parameters are plain uniforms set
 * per draw.
 *
 * @module renderers/shaders
 */

import type { ShaderSource } from '../utils/shader-cache';

/**
 * Instanced thick-line shader. Draw with
 * `drawArraysInstanced(TRIANGLES, 0, 6, segmentCount)` and `a_p0` / `a_p1`
 * bound with a vertex attribute divisor of 1.
 */
export const lineShader: ShaderSource = {
  vertex: `#version 300 es
precision highp float;

in vec2 a_p0;
in vec2 a_p1;
uniform mat4 u_matrix;
uniform vec2 u_resolution;
uniform float u_lineWidth;
uniform float u_feather;

// (along, across) of the quad corner in pixels from p0, and the segment length.
out vec2 v_local;
out float v_length;

void main() {
  vec4 c0 = u_matrix * vec4(a_p0, 0.0, 1.0);
  vec4 c1 = u_matrix * vec4(a_p1, 0.0, 1.0);
  vec2 halfRes = 0.5 * u_resolution;
  vec2 s0 = c0.xy / c0.w * halfRes;
  vec2 s1 = c1.xy / c1.w * halfRes;
  vec2 delta = s1 - s0;
  float len = length(delta);
  vec2 dir = len > 1e-6 ? delta / len : vec2(1.0, 0.0);
  vec2 normal = vec2(-dir.y, dir.x);
  float radius = 0.5 * u_lineWidth + u_feather;

  // Corners 0..5 as two triangles: bit k of 22 says corner k is at the p1
  // end, bit k of 52 says it is on the +normal side.
  float atEnd = float((22 >> gl_VertexID) & 1);
  float side = float((52 >> gl_VertexID) & 1) * 2.0 - 1.0;
  float along = mix(-radius, len + radius, atEnd);
  float across = side * radius;

  vec2 screen = s0 + dir * along + normal * across;
  gl_Position = vec4(screen / halfRes, 0.0, 1.0);
  v_local = vec2(along, across);
  v_length = len;
}
`,
  fragment: `#version 300 es
precision highp float;

uniform vec4 u_color;
uniform float u_lineWidth;
uniform float u_feather;

in vec2 v_local;
in float v_length;
out vec4 fragColor;

void main() {
  // Distance to the segment p0 -> p1 (round caps past either end).
  float beyond = v_local.x - clamp(v_local.x, 0.0, v_length);
  float dist = length(vec2(beyond, v_local.y));
  float halfWidth = 0.5 * u_lineWidth;
  float coverage = 1.0 - smoothstep(halfWidth - u_feather, halfWidth + u_feather, dist);
  if (coverage <= 0.0) discard;
  fragColor = vec4(u_color.rgb, u_color.a * coverage);
}
`,
};

/** Solid-colour triangle fill (relation regions). */
export const fillShader: ShaderSource = {
  vertex: `#version 300 es
precision highp float;

in vec2 a_position;
uniform mat4 u_matrix;

void main() {
  gl_Position = u_matrix * vec4(a_position, 0.0, 1.0);
}
`,
  fragment: `#version 300 es
precision highp float;

uniform vec4 u_color;
out vec4 fragColor;

void main() {
  fragColor = u_color;
}
`,
};
