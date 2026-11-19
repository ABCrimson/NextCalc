# Plot Engine

`@nextcalc/plot-engine` is a GPU-accelerated mathematical visualization engine. Like every package in the monorepo, it is typechecked by the TypeScript 7 native (Go) compiler — the three.js TSL union-type hang that once kept it on classic TypeScript 6.0.x was fixed upstream, and it migrated to the `7.1.0-dev` line on 2026-08-27 (see [ARCHITECTURE.md](../ARCHITECTURE.md)).

## Renderer Pipeline

The engine automatically selects the best available renderer:

| Priority | Backend | Use Case |
|:---------|:--------|:---------|
| 1 | WebGPU | Primary GPU-accelerated 2D rendering (cartesian/polar/parametric/implicit/vector-field) via WGSL shaders |
| 2 | WebGL 2 | 2D rendering with GLSL shaders (universal fallback for modern browsers) |
| 3 | Canvas 2D | Software fallback for legacy browsers |

```typescript
import { createBest2DRenderer } from '@nextcalc/plot-engine';

const renderer = await createBest2DRenderer(canvas);
// Automatically picks best available backend
```

## Theme and line style

The renderers read their colours from the `theme` option (`PlotTheme`: `'dark'`, `'light'` or a `PlotThemeSpec` object, resolved by `resolveTheme` in `scene/theme.ts`), which the web app fills from its CSS tokens, and the engine never reads page style itself. `LineStyle.dash` sets a series' dash pattern in CSS pixels (`seriesDash` gives the pattern of a series index): Canvas2D dashes with `setLineDash`, while the WebGL2 and WebGPU series paths walk the pattern by arc length on the CPU (`dashPattern` in `utils/dash.ts`) only inside the frame widened by two cap radii, so the work is bounded by the segments plus the dashes that meet the frame for any finite coordinates and every emitted point lies in the frame, a contract the property test in `dash.test.ts` pins; inside the frame the walk never emits a vertex of the input, both ends of every piece come from the clamped span. `LINE_WIDTHS` (`scene/theme.ts`) are backing-store pixels, not CSS pixels.

## Features

- **WebGPU 2D Renderer** -- Priority backend; WGSL shaders for cartesian/polar/parametric/implicit/vector-field plots
- **WebGL 2D Renderer** -- Lightweight (~15KB target), GLSL shaders
- **Three.js 0.187-line 3D Renderer** -- Surface plots, parametric curves (lazy-loaded, ~563KB target)
- **Canvas 2D Fallback** -- Cartesian, polar, parametric for legacy browsers
- **Adaptive Sampling** -- Recursive subdivision for smooth curves
- **Interactive Controls** -- 2D: pan, zoom (mouse, touch, keyboard); 3D: orbit/rotate camera
- **Export** -- PNG, SVG, CSV formats

## Colormaps

9 built-in colormaps for 3D surfaces:

| Colormap | Description |
|:---------|:------------|
| `viridis` | Perceptually uniform, blue-green-yellow |
| `inferno` | Black-red-yellow-white |
| `coolwarm` | Diverging blue-white-red |
| `cividis` | Colorblind-friendly blue-yellow |
| `magma` | Black-purple-orange-yellow |
| `plasma` | Purple-pink-yellow |
| `spectral` | Full rainbow spectrum |
| `turbo` | High-contrast rainbow (improved jet) |
| `rainbow` | Classic rainbow spectrum |

## HDR Cubemap Themes

5 procedural space cubemap backgrounds for 3D plots with configurable resolution.

## SSAO Post-Processing

Screen-space ambient occlusion via GTAONode for enhanced 3D depth perception.

## Architecture

```
@nextcalc/plot-engine
+-- types/           TypeScript type definitions
+-- renderers/       WebGPU 2D, WebGL 2D, Three.js 3D, Canvas 2D fallback
+-- sampling/        Adaptive sampling algorithms
+-- controls/        Interactive 2D controls (pan, zoom, keyboard)
+-- export/          PNG, SVG, CSV export
+-- utils/           Utilities (colors, matrices, buffers, shaders)
```

## Performance Targets

| Metric | Target |
|:-------|:-------|
| 2D Init Time | <50ms |
| 2D Render (10k points) | 60fps |
| 3D Init Time | <100ms |
| 3D Render | 45fps |
| Memory (2D) | <20MB |
| Memory (3D) | <100MB |

## Browser Support

- **WebGL 2**: 96%+ of browsers
- **WebGPU**: Progressive enhancement (37%+ in 2026)
- **Canvas 2D**: Universal fallback
