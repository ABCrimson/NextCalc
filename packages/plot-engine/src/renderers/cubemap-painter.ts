/**
 * Procedural HDR environment cubemap painter, free of renderer code so it runs
 * on the main thread and in `cubemap.worker.ts` alike. The only three.js
 * import is `DataUtils` for half-float encoding.
 *
 * @module renderers/cubemap-painter
 */

import { DataUtils } from 'three';

export type SpaceTheme =
  | 'neutron-star-collision'
  | 'black-hole-merger'
  | 'great-attractor'
  | 'dipole-repeller'
  | 'shapley-attractor';

export type CubemapResolution = 512 | 1024 | 2048 | 4096;

/**
 * Builds the painter for a procedural HDR environment cubemap. No external
 * .hdr files are required. `paintRows(face, data, y0, y1)` fills rows
 * [y0, y1) of one `resolution` x `resolution` face of `data` with linear
 * half-float RGBA radiance (values above 1 are kept).
 *
 * Supports 5 space themes:
 *   - neutron-star-collision: Hot-white point sources with orange/red shockwave rings
 *   - black-hole-merger: Dark voids with accretion disks and gravitational wave ripples
 *   - great-attractor: Dense warm-white cluster with galaxy smears and flow lines
 *   - dipole-repeller: Warm/cool split scene with cosmic web filaments
 *   - shapley-attractor: Massive supercluster with ICM glow and cosmic web
 *
 * Resolution is configurable from 512 to 4096 per face.
 */
export function createCubePainter(
  theme: SpaceTheme,
  resolution: number,
): (face: number, data: Uint16Array, y0: number, y1: number) => void {
  const SIZE = resolution;

  // Shared: direction-based star hash (deterministic)
  function starHash(nx: number, ny: number, nz: number): number {
    const h = Math.abs(Math.sin(nx * 12.9898 + ny * 78.233 + nz * 45.164) * 43758.5453);
    return h - Math.floor(h);
  }

  // Shared: Gaussian blob
  function gaussian(
    nx: number,
    ny: number,
    nz: number,
    cx: number,
    cy: number,
    cz: number,
    falloff: number,
  ): number {
    return Math.exp(-falloff * ((nx - cx) ** 2 + (ny - cy) ** 2 + (nz - cz) ** 2));
  }

  // Get direction vector for cubemap face texel
  function getDirection(faceIndex: number, u: number, v: number): [number, number, number] {
    let wx = 0,
      wy = 0,
      wz = 0;
    switch (faceIndex) {
      case 0:
        wx = 1;
        wy = -v;
        wz = -u;
        break;
      case 1:
        wx = -1;
        wy = -v;
        wz = u;
        break;
      case 2:
        wx = u;
        wy = 1;
        wz = v;
        break;
      case 3:
        wx = u;
        wy = -1;
        wz = -v;
        break;
      case 4:
        wx = u;
        wy = -v;
        wz = 1;
        break;
      case 5:
        wx = -u;
        wy = -v;
        wz = -1;
        break;
    }
    const len = Math.sqrt(wx * wx + wy * wy + wz * wz);
    return [wx / len, wy / len, wz / len];
  }

  // Paint rows [y0, y1) of one face as linear half-float RGBA. Values are
  // radiance, not display colour: nothing is clamped to 1, only to the
  // half-float maximum.
  function paintRows(faceIndex: number, data: Uint16Array, y0: number, y1: number): void {
    for (let py = y0; py < y1; py++) {
      for (let px = 0; px < SIZE; px++) {
        const u = (px / (SIZE - 1)) * 2.0 - 1.0;
        const v = (py / (SIZE - 1)) * 2.0 - 1.0;
        const [nx, ny, nz] = getDirection(faceIndex, u, v);

        let r = 0,
          g = 0,
          b = 0;

        switch (theme) {
          case 'neutron-star-collision':
            [r, g, b] = paintNeutronStar(nx, ny, nz);
            break;
          case 'black-hole-merger':
            [r, g, b] = paintBlackHole(nx, ny, nz);
            break;
          case 'great-attractor':
            [r, g, b] = paintGreatAttractor(nx, ny, nz);
            break;
          case 'dipole-repeller':
            [r, g, b] = paintDipoleRepeller(nx, ny, nz);
            break;
          case 'shapley-attractor':
            [r, g, b] = paintShapleyAttractor(nx, ny, nz);
            break;
        }

        const idx = (py * SIZE + px) * 4;
        data[idx] = toHalf(r);
        data[idx + 1] = toHalf(g);
        data[idx + 2] = toHalf(b);
        data[idx + 3] = HALF_ONE;
      }
    }
  }

  // --- THEME IMPLEMENTATIONS ---

  function paintNeutronStar(nx: number, ny: number, nz: number): [number, number, number] {
    // -----------------------------------------------------------------------
    // NEUTRON STAR COLLISION (kilonova)
    // Based on NASA SVS 14884 supercomputer simulation.
    // Scene: two ultra-compact stellar remnants spiraling inward, then the
    // kilonova explosion — a thick shell of r-process ejecta glowing orange-gold,
    // magnetic-field jets perpendicular to the orbital plane, and a blinding
    // blue-white flash at the merger site surrounded by a purple ionised haze.
    // -----------------------------------------------------------------------

    // --- 1. SPACE BACKGROUND ---
    // Deep indigo-purple base representing ionised ejecta nebula haze.
    // The haze is anisotropic — brighter in the equatorial belt (orbital plane).
    const equatorialBand = Math.exp(-12.0 * ny * ny); // peaks at ny=0 (equator)
    let r = 0.015 + equatorialBand * 0.06;
    let g = 0.008 + equatorialBand * 0.015;
    let b = 0.045 + equatorialBand * 0.12;

    // --- 2. BACKGROUND STARFIELD (dense, blue-white) ---
    const star = starHash(nx, ny, nz);
    if (star > 0.96) {
      const bright = (star - 0.96) * 25.0;
      r += bright * 0.7;
      g += bright * 0.82;
      b += bright * 1.0;
    }
    // Secondary star layer — different hash seed via offset
    // biome-ignore lint/suspicious/noApproximativeNumericConstant: 2.302 is an arbitrary decorrelation seed for the procedural star hash, not Math.LN10
    const star2 = starHash(nx * 1.618 + 0.414, ny * 2.302 - 0.577, nz * 1.732 + 1.0);
    if (star2 > 0.983) {
      const bright2 = (star2 - 0.983) * 18.0;
      r += bright2 * 0.55;
      g += bright2 * 0.7;
      b += bright2 * 0.9;
    }

    // --- 3. TWO NEUTRON STAR CORES (ultra-bright gray/white-hot remnants) ---
    // They orbit in the equatorial plane (ny ≈ 0). The two bodies are
    // separated by ~0.45 units in the xz plane.
    const ns1x = 0.28,
      ns1y = 0.08,
      ns1z = 0.2;
    const ns2x = -0.22,
      ns2y = -0.05,
      ns2z = -0.18;

    // Each star has a pinpoint core (falloff 200 = radius ~0.07) and
    // a broad hot magnetosphere (falloff 8 = radius ~0.35).
    const core1 = gaussian(nx, ny, nz, ns1x, ns1y, ns1z, 200);
    const core2 = gaussian(nx, ny, nz, ns2x, ns2y, ns2z, 200);
    const mag1 = gaussian(nx, ny, nz, ns1x, ns1y, ns1z, 8);
    const mag2 = gaussian(nx, ny, nz, ns2x, ns2y, ns2z, 8);

    // Cores: blinding white-blue (T > 10^9 K)
    r += (core1 + core2) * 6.0;
    g += (core1 + core2) * 6.0;
    b += (core1 + core2) * 7.5;

    // Magnetospheres: hot blue-white halo
    r += (mag1 + mag2) * 0.55;
    g += (mag1 + mag2) * 0.65;
    b += (mag1 + mag2) * 1.2;

    // --- 4. MAGNETIC FIELD INTERACTION ARC between the two stars ---
    // Model as a "tube proximity" function: bright where the current point
    // is close to the line segment connecting ns1 and ns2.
    // Segment parameter t in [0,1], point closest on segment, distance to it.
    const segDx = ns2x - ns1x,
      segDy = ns2y - ns1y,
      segDz = ns2z - ns1z;
    const segLen2 = segDx * segDx + segDy * segDy + segDz * segDz;
    const toCx = nx - ns1x,
      toCy = ny - ns1y,
      toCz = nz - ns1z;
    const tParam = Math.max(0, Math.min(1, (toCx * segDx + toCy * segDy + toCz * segDz) / segLen2));
    const closestX = ns1x + tParam * segDx;
    const closestY = ns1y + tParam * segDy;
    const closestZ = ns1z + tParam * segDz;
    const arcDist2 = (nx - closestX) ** 2 + (ny - closestY) ** 2 + (nz - closestZ) ** 2;
    // Thin bright arc (falloff 280 → half-width ~0.06): hot electric-blue/white
    const arcCore = Math.exp(-280 * arcDist2) * 1.8;
    // Broad magnetic glow around the arc
    const arcGlow = Math.exp(-35 * arcDist2) * 0.4;
    r += arcCore * 1.4 + arcGlow * 0.5;
    g += arcCore * 1.6 + arcGlow * 0.7;
    b += arcCore * 2.2 + arcGlow * 1.4;

    // --- 5. KILONOVA EJECTA SHELL (the main visual centrepiece) ---
    // A thick expanding sphere of r-process material centred on the merger point.
    // The shell glows orange-gold (lanthanide-rich ejecta, T~5000 K).
    const midX = (ns1x + ns2x) * 0.5; // merger midpoint ≈ (0.03, 0.015, 0.01)
    const midY = (ns1y + ns2y) * 0.5;
    const midZ = (ns1z + ns2z) * 0.5;
    const distMid = Math.sqrt((nx - midX) ** 2 + (ny - midY) ** 2 + (nz - midZ) ** 2);

    // Inner ejecta shell: radius 0.38, thickness controlled by falloff 22
    const shellInner = Math.exp(-22 * (distMid - 0.38) ** 2) * 1.05;
    // Outer wind shell: radius 0.62, thicker and dimmer (slower wind component)
    const shellOuter = Math.exp(-14 * (distMid - 0.62) ** 2) * 0.6;
    // The innermost thermal core just outside the merger site
    const shellCore = Math.exp(-10 * (distMid - 0.18) ** 2) * 0.8;
    // Color: deep orange-gold → red at outer edge
    r += shellInner * 2.8 + shellOuter * 1.6 + shellCore * 2.2;
    g += shellInner * 0.75 + shellOuter * 0.28 + shellCore * 0.6;
    b += shellInner * 0.04 + shellOuter * 0.02 + shellCore * 0.05;

    // --- 6. CENTRAL MERGER FLASH (blue-white, very tight) ---
    // The collision site has a blinding white-blue flash brighter than both stars.
    const flashCore = gaussian(nx, ny, nz, midX, midY, midZ, 400);
    const flashHalo = gaussian(nx, ny, nz, midX, midY, midZ, 18);
    r += flashCore * 10.0 + flashHalo * 1.2;
    g += flashCore * 10.0 + flashHalo * 1.4;
    b += flashCore * 12.0 + flashHalo * 2.2;

    // --- 7. GAMMA-RAY JETS (perpendicular to orbital plane = along +/- Y axis) ---
    // Two narrow collimated beams. A jet is a cone around the ±Y axis.
    // Use the angular deviation from the Y axis to define the beam width.
    // cos(theta) = |ny| for the angle from ±Y. Beam half-angle ~8° → cos > 0.990.
    const cosFromY = Math.abs(ny); // 1.0 exactly on ±Y poles
    // Proximity to the merger axis (not too close to merger point itself to avoid double-flash)
    const axialDist = Math.sqrt((nx - midX) ** 2 + (nz - midZ) ** 2); // radial from jet axis
    const jetMask = Math.exp(-180 * axialDist ** 2); // tight beam: half-width ~0.075
    const jetEnv = Math.exp(-3.0 * Math.abs(ny - Math.sign(ny) * 0.25)); // fades with distance from merger
    const jetIntensity = (Math.max(0, cosFromY - 0.88) / 0.12) * jetMask * jetEnv;
    // Jets are intense blue-white (Lorentz-boosted gamma + X-ray)
    r += jetIntensity * 1.8;
    g += jetIntensity * 2.2;
    b += jetIntensity * 3.5;

    // --- 8. PURPLE / BLUE NEBULAR HAZE (ionised ejecta cloud) ---
    // Large diffuse region around the merger — purple (N II / O III emission lines).
    const nebulaGlow = gaussian(nx, ny, nz, midX, midY, midZ, 1.0);
    r += nebulaGlow * 0.3;
    g += nebulaGlow * 0.08;
    b += nebulaGlow * 0.55;

    return [r * 2.5, g * 2.5, b * 2.5];
  }

  function paintBlackHole(nx: number, ny: number, nz: number): [number, number, number] {
    // -----------------------------------------------------------------------
    // BINARY BLACK HOLE MERGER
    // Based on NASA binary black hole visualisations.
    // Scene: two pitch-black event horizons with thin Interstellar-style
    // accretion disks (Doppler-brightened approaching side), an Einstein ring
    // between them, gravitational wave ripples as concentric blue-white arcs,
    // and a white merger flash.  Each disk has the characteristic "double hump"
    // lensing — a thin ring visible both above and below the shadow.
    // -----------------------------------------------------------------------

    // --- 1. ABSOLUTE SPACE BASE — near-zero (darkest theme) ---
    let r = 0.008;
    let g = 0.004;
    let b = 0.018;

    // --- 2. BACKGROUND STARFIELD (lensed — stars slightly displaced near BHs) ---
    const star = starHash(nx, ny, nz);
    if (star > 0.968) {
      const bright = (star - 0.968) * 32.0;
      r += bright * 0.85;
      g += bright * 0.93;
      b += bright * 1.0;
    }

    // --- 3. TWO BLACK HOLE EVENT HORIZONS ---
    // BH1 (primary, slightly larger): offset to the right in xz plane
    // BH2 (secondary): offset left.  Both in the equatorial plane (ny≈0).
    const bh1x = 0.38,
      bh1y = 0.1,
      bh1z = 0.05;
    const bh2x = -0.3,
      bh2y = -0.08,
      bh2z = 0.12;
    const dist1 = Math.sqrt((nx - bh1x) ** 2 + (ny - bh1y) ** 2 + (nz - bh1z) ** 2);
    const dist2 = Math.sqrt((nx - bh2x) ** 2 + (ny - bh2y) ** 2 + (nz - bh2z) ** 2);

    // Schwarzschild radius analogues in normalised space
    const SR1 = 0.13,
      SR2 = 0.11;

    // Hard void: absolute black inside the event horizon
    if (dist1 < SR1 || dist2 < SR2) {
      return [0, 0, 0];
    }

    // Lensing shadow transition: a very rapid darkening just outside the event horizon
    // models the photon capture radius (1.5× Schwarzschild) pulling light inward.
    const lensCapture1 = Math.exp(-60 * (dist1 - SR1 * 1.5) ** 2);
    const lensCapture2 = Math.exp(-60 * (dist2 - SR2 * 1.5) ** 2);
    const totalCapture = Math.min(1.0, lensCapture1 + lensCapture2) * 0.96;
    r *= 1.0 - totalCapture;
    g *= 1.0 - totalCapture;
    b *= 1.0 - totalCapture;

    // --- 4. ACCRETION DISKS — Interstellar-style thin luminous rings ---
    // Each disk lives in the equatorial plane of its BH.  We model it as a
    // narrow torus in the xz plane through the BH centre.
    // "Ring radius" in the xz plane from the BH axis (vertical = y).

    // For BH1: radial distance in the plane perpendicular to the BH spin axis (≈Y)
    const bh1PlaneDx = nx - bh1x,
      bh1PlaneDz = nz - bh1z;
    const bh1PlaneR = Math.sqrt(bh1PlaneDx ** 2 + bh1PlaneDz ** 2); // ring radius
    const bh1Height = ny - bh1y; // height above disk plane
    // Toroidal distance from the ring centreline at radius DISK_R1
    const DISK_R1 = 0.22;
    const bh1ToroidDist = Math.sqrt((bh1PlaneR - DISK_R1) ** 2 + bh1Height ** 2 * 4.0);
    // Thin primary ring + ghost ring above/below (lensing double image)
    const ring1A = Math.exp(-55 * bh1ToroidDist ** 2) * 1.4; // main ring
    const ring1B =
      Math.exp(-55 * ((bh1PlaneR - DISK_R1 * 0.88) ** 2 + (bh1Height + 0.06) ** 2 * 4.0)) * 0.5; // lensed ghost

    // Doppler brightening: approaching side (nx > bh1x) glows orange-white,
    // receding side (nx < bh1x) is dimmer and redder.
    const doppler1 = 0.5 + 0.5 * Math.tanh((nx - bh1x) * 5.0); // 0=receding,1=approaching
    const diskColor1R = ring1A * (1.6 + 1.0 * doppler1) + ring1B * 0.8;
    const diskColor1G = ring1A * (0.7 + 0.5 * doppler1) + ring1B * 0.4;
    const diskColor1B = ring1A * (0.1 + 0.1 * doppler1) + ring1B * 0.1;

    // For BH2:
    const bh2PlaneDx = nx - bh2x,
      bh2PlaneDz = nz - bh2z;
    const bh2PlaneR = Math.sqrt(bh2PlaneDx ** 2 + bh2PlaneDz ** 2);
    const bh2Height = ny - bh2y;
    const DISK_R2 = 0.19;
    const bh2ToroidDist = Math.sqrt((bh2PlaneR - DISK_R2) ** 2 + bh2Height ** 2 * 4.0);
    const ring2A = Math.exp(-55 * bh2ToroidDist ** 2) * 1.2;
    const ring2B =
      Math.exp(-55 * ((bh2PlaneR - DISK_R2 * 0.88) ** 2 + (bh2Height + 0.055) ** 2 * 4.0)) * 0.45;
    const doppler2 = 0.5 + 0.5 * Math.tanh((nx - bh2x) * 5.0);
    const diskColor2R = ring2A * (1.4 + 0.9 * doppler2) + ring2B * 0.7;
    const diskColor2G = ring2A * (0.6 + 0.4 * doppler2) + ring2B * 0.35;
    const diskColor2B = ring2A * (0.08 + 0.08 * doppler2) + ring2B * 0.08;

    r += diskColor1R + diskColor2R;
    g += diskColor1G + diskColor2G;
    b += diskColor1B + diskColor2B;

    // Outer diffuse accretion corona (broader, dimmer red-orange glow)
    const corona1 = gaussian(nx, ny, nz, bh1x, bh1y, bh1z, 5);
    const corona2 = gaussian(nx, ny, nz, bh2x, bh2y, bh2z, 5);
    r += (corona1 + corona2) * 0.4;
    g += (corona1 + corona2) * 0.1;
    b += (corona1 + corona2) * 0.02;

    // --- 5. EINSTEIN RING between the two black holes ---
    // An Einstein ring appears as a thin bright circle centred between the pair.
    // We approximate it as a toroid around the merger midpoint axis.
    const emX = (bh1x + bh2x) * 0.5,
      emY = (bh1y + bh2y) * 0.5,
      emZ = (bh1z + bh2z) * 0.5;
    const eRingPlaneR = Math.sqrt((nx - emX) ** 2 + (nz - emZ) ** 2);
    const eRingHeight = ny - emY;
    const ERING_R = 0.32;
    const eRingDist = Math.sqrt((eRingPlaneR - ERING_R) ** 2 + eRingHeight ** 2 * 2.0);
    const eRing = Math.exp(-80 * eRingDist ** 2) * 0.9;
    // Einstein ring is bright blue-white (blueshifted background light)
    r += eRing * 1.0;
    g += eRing * 1.2;
    b += eRing * 1.8;

    // --- 6. GRAVITATIONAL WAVE RIPPLES (concentric blue-white arcs) ---
    // Waves propagate spherically outward from the merger point.
    // The amplitude envelope decays with distance; phase gives alternating bands.
    const distMerger = Math.sqrt((nx - emX) ** 2 + (ny - emY) ** 2 + (nz - emZ) ** 2);
    // Envelope: bright close to merger, fades at large distance
    const rippleEnv = Math.exp(-1.8 * distMerger) * Math.max(0, distMerger - SR1 * 2.0) * 2.5;
    // Three wave crests, phase-offset to look like expanding rings at different radii
    const ripple =
      (Math.max(0, Math.sin(distMerger * 28.0 - 0.8)) +
        Math.max(0, Math.sin(distMerger * 28.0 - 0.8 - 2.1)) * 0.5) *
      rippleEnv;
    // Crests: blue-white (Cherenkov analogue)
    r += ripple * 0.28;
    g += ripple * 0.55;
    b += ripple * 1.1;

    // --- 7. MERGER POINT WHITE FLASH (brief intense central burst) ---
    const mergerFlash = gaussian(nx, ny, nz, emX, emY, emZ, 350);
    r += mergerFlash * 8.0;
    g += mergerFlash * 8.0;
    b += mergerFlash * 9.5;

    return [r * 2.5, g * 2.5, b * 2.5];
  }

  function paintGreatAttractor(nx: number, ny: number, nz: number): [number, number, number] {
    // -----------------------------------------------------------------------
    // THE GREAT ATTRACTOR (Laniakea supercluster bulk flow convergence)
    // Based on Laniakea mapping (Tully et al., Nature 2014) and
    // Sky & Telescope supercluster visualisations.
    // Scene: thousands of galaxy blobs flowing toward a blazing warm-white
    // Norma cluster core, cosmic web filaments as bright curved threads,
    // a Zone of Avoidance dark band (Milky Way plane), and galaxy "rivers"
    // visible as elongated streamlines converging on the attractor.
    // -----------------------------------------------------------------------

    // --- 1. DEEP-SPACE BACKGROUND — dark navy with slight warm gradient ---
    // The attractor sits roughly at nz>0, nx>0, ny~0 in our space.
    // Background is darker toward the void side and warmer toward the attractor.
    const attX = 0.42,
      attY = 0.08,
      attZ = -0.22; // attractor centre direction
    const distToAtt = Math.sqrt((nx - attX) ** 2 + (ny - attY) ** 2 + (nz - attZ) ** 2);
    // Proximity weight: 0 far from attractor → 1 at centre
    const proxW = Math.exp(-1.5 * distToAtt);
    let r = 0.018 + proxW * 0.055;
    let g = 0.01 + proxW * 0.025;
    let b = 0.035 + proxW * 0.01;

    // --- 2. ZONE OF AVOIDANCE — the Milky Way galactic plane blocks the view ---
    // Our galaxy's dust cuts a dark band along ny ≈ 0 (equatorial plane).
    // Make it wide enough to be clearly visible (~±15° = ny in [-0.26, 0.26]).
    const zoaWidth = 0.24;
    const zoaBand = Math.exp(-18 * (ny / zoaWidth) ** 2); // 1 at equator, 0 away from it
    // Zone of Avoidance suppresses ALL features in this band
    const zoaSuppress = zoaBand * 0.92;

    // --- 3. STARFIELD — density tracks galaxy density (denser near attractor) ---
    const star = starHash(nx, ny, nz);
    // At the attractor: threshold 0.68 → ~32% lit.  In void: 0.975 → ~2.5% lit.
    const starThreshold = 0.975 - proxW * 0.295;
    if (star > Math.max(0, starThreshold)) {
      const range = 1.0 - Math.max(0, starThreshold);
      const bright = range > 0 ? ((star - Math.max(0, starThreshold)) / range) * 2.0 : 0;
      // Stars near attractor are warm golden-white (old elliptical galaxy populations)
      r += bright * (0.95 + 0.05 * proxW) * (1.0 - zoaSuppress);
      g += bright * (0.9 + 0.03 * proxW) * (1.0 - zoaSuppress);
      b += bright * (0.78 - 0.12 * proxW) * (1.0 - zoaSuppress);
    }

    // --- 4. NORMA CLUSTER CORE — the densest, brightest region ---
    // Extremely bright warm-white compressed core (analogous to a blazar in brightness)
    const normaBright = gaussian(nx, ny, nz, attX, attY, attZ, 30) * 1.0; // tight core
    const normaGlow = gaussian(nx, ny, nz, attX, attY, attZ, 4.0) * 0.65; // broad glow
    r += (normaBright * 3.5 + normaGlow * 1.2) * (1.0 - zoaSuppress);
    g += (normaBright * 3.0 + normaGlow * 1.0) * (1.0 - zoaSuppress);
    b += (normaBright * 2.2 + normaGlow * 0.55) * (1.0 - zoaSuppress);

    // --- 5. GALAXY CLUSTER BLOBS — distinct patches of galaxy concentration ---
    // Each is an elongated blob (higher falloff in some axes = smeared galaxy cluster).
    // Using slightly anisotropic Gaussians via pre-computed stretched coordinates.
    type GalBlob = [number, number, number, number, string]; // cx,cy,cz,falloff,type
    const galaxyBlobs: GalBlob[] = [
      [0.52, 0.05, -0.08, 20, 'warm'], // Norma cluster satellite
      [0.3, 0.15, -0.35, 18, 'warm'], // PKS 1343-601 direction
      [0.6, -0.1, -0.12, 22, 'warm'], // Centaurus cluster
      [0.38, 0.22, -0.42, 15, 'warm'], // Hydra-Centaurus filament node
      [0.2, 0.0, -0.15, 25, 'cool'], // Puppis cluster
      [0.55, 0.3, -0.3, 16, 'warm'], // Indus supercluster spur
      [0.15, 0.18, -0.45, 20, 'cool'], // More distant background cluster
      [0.65, -0.2, 0.05, 19, 'warm'], // Virgo direction inflow
    ];
    for (const [cx, cy, cz, fo, type] of galaxyBlobs) {
      const g_blob = gaussian(nx, ny, nz, cx, cy, cz, fo) * 0.45;
      const warmFactor = type === 'warm' ? 1.0 : 0.7;
      r += g_blob * (1.5 * warmFactor) * (1.0 - zoaSuppress);
      g += g_blob * (1.25 * warmFactor) * (1.0 - zoaSuppress);
      b += g_blob * (0.65 / warmFactor) * (1.0 - zoaSuppress);
    }

    // --- 6. COSMIC WEB FILAMENTS — bright curved threads connecting clusters ---
    // Each filament is modelled as a curved surface in 3D using a signed-distance
    // approach: for a given (nx,ny,nz) we compute how far it is from a parametric
    // curve and apply a Gaussian along that transverse distance.
    // Filament 1: great arc from Centaurus toward Norma (in xz plane near ny=0)
    //   Parametric: (0.60 - 0.18t, 0.10*sin(t*2.5), -0.12 - 0.30t) for t in [0,1]
    //   Approximate with 5 sample points along the curve
    const fil1Pts: [number, number, number][] = [
      [0.6, 0.03, -0.12],
      [0.55, 0.06, -0.19],
      [0.5, 0.08, -0.22],
      [0.46, 0.09, -0.24],
      [0.42, 0.08, -0.22],
    ];
    // Filament 2: flowing down from upper clusters toward Zone of Avoidance
    const fil2Pts: [number, number, number][] = [
      [0.3, 0.42, -0.35],
      [0.34, 0.28, -0.36],
      [0.37, 0.18, -0.36],
      [0.39, 0.12, -0.3],
      [0.42, 0.08, -0.22],
    ];
    // Filament 3: a long spur toward the void side
    const fil3Pts: [number, number, number][] = [
      [0.65, -0.2, 0.05],
      [0.58, -0.12, -0.05],
      [0.52, -0.04, -0.12],
      [0.47, 0.03, -0.18],
      [0.42, 0.08, -0.22],
    ];

    function filamentBrightness(pts: [number, number, number][]): number {
      let minDist2 = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const pA = pts[i]!;
        const pB = pts[i + 1]!;
        const ax = pA[0],
          ay = pA[1],
          az = pA[2];
        const bx = pB[0],
          by = pB[1],
          bz = pB[2];
        const sdx = bx - ax,
          sdy = by - ay,
          sdz = bz - az;
        const slen2 = sdx * sdx + sdy * sdy + sdz * sdz;
        const t2 = Math.max(
          0,
          Math.min(1, ((nx - ax) * sdx + (ny - ay) * sdy + (nz - az) * sdz) / slen2),
        );
        const dx = nx - ax - t2 * sdx,
          dy = ny - ay - t2 * sdy,
          dz = nz - az - t2 * sdz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < minDist2) minDist2 = d2;
      }
      return Math.exp(-90 * minDist2); // falloff 90 → half-width ~0.10 in direction space
    }

    const fil1B = filamentBrightness(fil1Pts) * 0.55 * (1.0 - zoaSuppress);
    const fil2B = filamentBrightness(fil2Pts) * 0.45 * (1.0 - zoaSuppress);
    const fil3B = filamentBrightness(fil3Pts) * 0.4 * (1.0 - zoaSuppress);
    const filTotal = fil1B + fil2B + fil3B;
    // Filaments: warm golden-yellow (old stellar populations in galaxy filaments)
    r += filTotal * 1.8;
    g += filTotal * 1.4;
    b += filTotal * 0.55;

    // --- 7. GALAXY INFLOW RIVERS — velocity streamlines pointing toward attractor ---
    // The "river" effect: lines of galaxy motion converging on the attractor.
    // We build a smooth vector field pointing toward (attX, attY, attZ) and
    // highlight the streamlines using a periodic function of the azimuthal angle
    // around the attractor axis.
    // In spherical coords centred on the attractor: azimuthal angle phi in [0, 2pi].
    const relX = nx - attX,
      relZ = nz - attZ;
    const relXZ = Math.sqrt(relX * relX + relZ * relZ) + 1e-6;
    const phi = Math.atan2(relZ, relX);
    // 8 distinct inflow rivers spaced 45° apart
    const riverPeriod = Math.max(0, Math.cos(phi * 4.0)) ** 12; // 8 peaks
    // Envelope: rivers exist at mid-distance (not too close to core, not too far)
    const riverEnv = Math.exp(-1.2 * relXZ) * (1.0 - Math.exp(-8 * relXZ));
    const riverBright = riverPeriod * riverEnv * 0.3 * (1.0 - zoaSuppress);
    r += riverBright * 1.2;
    g += riverBright * 0.9;
    b += riverBright * 0.35;

    // --- 8. ZONE OF AVOIDANCE — darken ALL content in the galactic plane band ---
    // Apply the suppression that was computed earlier to background and base
    r *= 1.0 - zoaSuppress * 0.75;
    g *= 1.0 - zoaSuppress * 0.75;
    b *= 1.0 - zoaSuppress * 0.75;
    // The ZoA itself has a slight dark-reddish dust lane colour
    r += zoaBand * 0.012;
    g += zoaBand * 0.006;
    b += zoaBand * 0.003;

    return [r * 2.5, g * 2.5, b * 2.5];
  }

  function paintDipoleRepeller(nx: number, ny: number, nz: number): [number, number, number] {
    // -----------------------------------------------------------------------
    // DIPOLE REPELLER (Hoffman et al., Nature Astronomy, 2017)
    // Scene: a stark hemisphere split.
    //   - Positive hemisphere (nz > 0, Shapley direction): warm orange-gold,
    //     dense galaxy clusters, bright cosmic web filaments.
    //   - Negative hemisphere (nz < 0, repeller direction): a genuine
    //     HUGE VOID — pitch-black, virtually no galaxies, no filaments.
    //   - Boundary: a thin shock-heated shell where void meets filaments.
    //   - Flow streamlines (matter pushed away from void) clearly visible.
    // -----------------------------------------------------------------------

    // --- 1. BACKGROUND GRADIENT — warm amber → cold blue-black ---
    // warmCool = 1 on Shapley side, 0 on void side.
    const warmCool = Math.max(0, Math.min(1, (nz + 1.0) * 0.5));
    let r = 0.01 + warmCool * 0.055;
    let g = 0.004 + warmCool * 0.018;
    let b = 0.025 + (1.0 - warmCool) * 0.06;

    // --- 2. THE REPELLER VOID — absolute darkness, hard-edged ---
    // The void centre is at nz = -0.62 (deep into the repeller hemisphere).
    // We use a hard step inside the void radius and a steep penumbra outside.
    const vX = 0.04,
      vY = -0.06,
      vZ = -0.62;
    const voidDist = Math.sqrt((nx - vX) ** 2 + (ny - vY) ** 2 + (nz - vZ) ** 2);
    const VOID_CORE_R = 0.52; // the hard void interior
    const VOID_FRINGE_R = 0.62; // start of the boundary shell

    // Inside the hard void: return near-black immediately (with only the faintest haze)
    if (voidDist < VOID_CORE_R) {
      // Tiny amount of deep blue to show it's a different kind of black than space
      const voidDepth = voidDist / VOID_CORE_R; // 0 at centre, 1 at edge
      return [0.001 * voidDepth * voidDepth, 0.0, 0.003 * voidDepth * voidDepth];
    }

    // Fringe zone: rapid darkening just outside the hard void edge
    if (voidDist < VOID_FRINGE_R) {
      const fringeT = (voidDist - VOID_CORE_R) / (VOID_FRINGE_R - VOID_CORE_R); // 0→1
      r *= fringeT * fringeT;
      g *= fringeT * fringeT;
      b *= fringeT * fringeT * 1.1;
    }

    // --- 3. BOUNDARY SHOCK SHELL — thin glowing ring where void meets filaments ---
    // A hot shell of gas at the void-filament interface (like a Zeldovich pancake).
    const shockShell = Math.exp(-40 * (voidDist - VOID_FRINGE_R) ** 2);
    // Color: cool blue-purple (collisionally excited gas at the shock front)
    r += shockShell * 0.18;
    g += shockShell * 0.08;
    b += shockShell * 0.55;

    // --- 4. STARFIELD — dramatically asymmetric density ---
    // Shapley side: threshold drops to ~0.88 → ~12% stars lit (galaxy-dense region)
    // Void side: threshold 0.998 → ~0.2% lit (almost total void)
    const star = starHash(nx, ny, nz);
    const voidSuppression = Math.max(0, Math.min(1, (voidDist - VOID_CORE_R) / 0.45));
    const starThreshold = 0.998 - warmCool * 0.118 * voidSuppression;
    if (star > starThreshold) {
      const bright = ((star - starThreshold) / (1.0 - starThreshold + 1e-4)) * 2.2;
      r += bright * (0.45 + 0.55 * warmCool);
      g += bright * (0.65 + 0.2 * warmCool);
      b += bright * (0.95 - 0.7 * warmCool);
    }

    // --- 5. SHAPLEY ATTRACTOR (dense warm-gold galaxy clusters) ---
    // Multiple clusters on the nz>0 side, representing the attractor direction.
    const shapleyCentreW = warmCool * warmCool; // squared for steeper falloff on void side
    const shap1 = gaussian(nx, ny, nz, 0.08, 0.05, 0.68, 5.0) * 0.8 * shapleyCentreW;
    const shap2 = gaussian(nx, ny, nz, 0.2, -0.1, 0.55, 7.0) * 0.6 * shapleyCentreW;
    const shap3 = gaussian(nx, ny, nz, -0.15, 0.12, 0.72, 6.0) * 0.5 * shapleyCentreW;
    const shapTotal = shap1 + shap2 + shap3;
    r += shapTotal * 2.2;
    g += shapTotal * 1.3;
    b += shapTotal * 0.3;

    // --- 6. COSMIC WEB FILAMENTS — only on the attractor side, absent in void ---
    // Filaments are modelled as segment-based curves (same approach as Great Attractor).
    const filW = shapleyCentreW * Math.max(0, voidSuppression);

    // Filament A: connecting the main Shapley cluster to outlying groups
    const filA_pts: [number, number, number][] = [
      [0.08, 0.05, 0.68],
      [0.14, 0.08, 0.62],
      [0.2, 0.1, 0.56],
      [0.25, 0.12, 0.48],
      [0.28, 0.1, 0.4],
    ];
    // Filament B: descending from upper-attractor toward the equatorial plane
    const filB_pts: [number, number, number][] = [
      [-0.15, 0.45, 0.55],
      [-0.12, 0.3, 0.6],
      [-0.1, 0.16, 0.65],
      [0.0, 0.08, 0.68],
      [0.08, 0.05, 0.68],
    ];
    // Filament C: horizontal spur
    const filC_pts: [number, number, number][] = [
      [0.4, -0.05, 0.58],
      [0.28, -0.02, 0.62],
      [0.18, 0.02, 0.66],
      [0.08, 0.05, 0.68],
    ];

    function dipFilament(pts: [number, number, number][]): number {
      let minD2 = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const pA = pts[i]!;
        const pB = pts[i + 1]!;
        const ax = pA[0],
          ay = pA[1],
          az = pA[2];
        const bx = pB[0],
          by = pB[1],
          bz = pB[2];
        const ddx = bx - ax,
          ddy = by - ay,
          ddz = bz - az;
        const dl2 = ddx * ddx + ddy * ddy + ddz * ddz;
        const t3 = Math.max(
          0,
          Math.min(1, ((nx - ax) * ddx + (ny - ay) * ddy + (nz - az) * ddz) / dl2),
        );
        const ex = nx - ax - t3 * ddx,
          ey = ny - ay - t3 * ddy,
          ez = nz - az - t3 * ddz;
        const d2 = ex * ex + ey * ey + ez * ez;
        if (d2 < minD2) minD2 = d2;
      }
      return Math.exp(-110 * minD2); // tight filament half-width ~0.095
    }

    const filA = dipFilament(filA_pts) * 0.5 * filW;
    const filB = dipFilament(filB_pts) * 0.42 * filW;
    const filC = dipFilament(filC_pts) * 0.38 * filW;
    const filSum = filA + filB + filC;
    r += filSum * 2.0;
    g += filSum * 1.2;
    b += filSum * 0.25;

    // --- 7. FLOW STREAMLINES — visible arrows of matter pushed away from void ---
    // The dipole repeller pushes matter radially away from the void centre.
    // We visualise this as radial "spokes" emanating from the void, clearly
    // visible on the attractor side where they converge toward Shapley.
    const toVoidX = nx - vX,
      toVoidY = ny - vY,
      toVoidZ = nz - vZ;
    const toVoidLen = Math.sqrt(toVoidX ** 2 + toVoidY ** 2 + toVoidZ ** 2) + 1e-6;
    // Azimuthal angle around the Z axis (void axis)
    const psi = Math.atan2(toVoidY, toVoidX);
    // 6 flow streams
    const streamPeak = Math.max(0, Math.cos(psi * 3.0)) ** 10;
    // Only visible at intermediate distances from void (not inside, not at infinity)
    const streamEnv =
      Math.exp(-1.0 * toVoidLen) * Math.max(0, 1.0 - Math.exp(-5.0 * (toVoidLen - VOID_FRINGE_R)));
    const streamBright = streamPeak * streamEnv * 0.22 * warmCool;
    r += streamBright * 1.4;
    g += streamBright * 0.8;
    b += streamBright * 0.2;

    return [r * 2.5, g * 2.5, b * 2.5];
  }

  function paintShapleyAttractor(nx: number, ny: number, nz: number): [number, number, number] {
    // -----------------------------------------------------------------------
    // SHAPLEY SUPERCLUSTER ATTRACTOR
    // Based on ESA/Planck + Chandra X-ray + optical observations.
    // The most massive concentration within a billion light-years: 8000+ galaxies.
    // Scene: dominant ICM (hot gas) halos in pink/purple filling ~40% of the view,
    // multiple bright cluster cores (Abell 3558, Abell 3562 analogues),
    // visible X-ray filaments of hot gas connecting clusters,
    // a dense starfield that overwhelms in the core direction,
    // and a faint cosmic web radiating outward as blue-white threads.
    // -----------------------------------------------------------------------

    // --- 1. NEAR-BLACK SPACE BASE ---
    let r = 0.008;
    let g = 0.006;
    let b = 0.022;

    // --- 2. SUPERCLUSTER CENTRE DIRECTION ---
    // The Shapley supercluster occupies a large cone in direction nz>0.
    // Centre is at (scX, scY, scZ); proximity drives all feature intensities.
    const scX = -0.18,
      scY = 0.12,
      scZ = 0.45;
    const distSC = Math.sqrt((nx - scX) ** 2 + (ny - scY) ** 2 + (nz - scZ) ** 2);
    // Angular proximity: 0 at scX,scY,scZ → 1 at opposite side
    const proxSC = Math.exp(-1.2 * distSC); // broad envelope for the whole supercluster

    // --- 3. MASSIVE ICM HALOS — dominant visual element (pink / purple) ---
    // The ICM (intracluster medium) is hot gas emitting X-rays, re-observed in
    // optical as a diffuse pink-purple glow.  These halos are LARGE — each one
    // covers a significant fraction of the sky at this scale.
    // Primary ICM: centred on the core, very broad (falloff 0.9 → radius ~1.05)
    const icmCore = gaussian(nx, ny, nz, scX, scY, scZ, 0.9) * 0.65;
    // Secondary ICM lobes (adjacent cluster mergers)
    const icmLobe1 = gaussian(nx, ny, nz, -0.05, 0.22, 0.52, 1.4) * 0.5;
    const icmLobe2 = gaussian(nx, ny, nz, -0.32, 0.0, 0.38, 1.6) * 0.42;
    const icmLobe3 = gaussian(nx, ny, nz, -0.1, -0.15, 0.5, 1.8) * 0.38;
    // Outer extended ICM — fills a large area with faint emission
    const icmOuter = gaussian(nx, ny, nz, scX, scY, scZ, 0.35) * 0.3;
    const icmTotal = icmCore + icmLobe1 + icmLobe2 + icmLobe3 + icmOuter;
    // ICM color: pinkish-purple (thermal bremsstrahlung + Fe-K emission)
    r += icmTotal * 1.45;
    g += icmTotal * 0.28;
    b += icmTotal * 1.2;

    // --- 4. INDIVIDUAL CLUSTER CORES (warm-white bright knots) ---
    // Abell 3558 analogue — the dominant cluster in the Shapley core
    const a3558 = gaussian(nx, ny, nz, -0.18, 0.12, 0.45, 35) * 0.85;
    // Abell 3562 analogue — the second brightest cluster, undergoing merger
    const a3562 = gaussian(nx, ny, nz, -0.1, 0.2, 0.52, 32) * 0.72;
    // Abell 3556 — smaller, on the outskirts
    const a3556 = gaussian(nx, ny, nz, -0.3, 0.05, 0.38, 28) * 0.58;
    // Several background clusters forming the Shapley concentration chain
    const bkg1 = gaussian(nx, ny, nz, 0.02, 0.08, 0.55, 24) * 0.48;
    const bkg2 = gaussian(nx, ny, nz, -0.25, 0.28, 0.42, 26) * 0.42;
    const bkg3 = gaussian(nx, ny, nz, -0.08, -0.08, 0.48, 30) * 0.38;
    const bkg4 = gaussian(nx, ny, nz, -0.38, 0.15, 0.35, 22) * 0.35;
    const coreSum = a3558 + a3562 + a3556 + bkg1 + bkg2 + bkg3 + bkg4;
    // Cluster cores: very bright warm-white (dominated by old red-sequence ellipticals)
    r += coreSum * 3.0;
    g += coreSum * 2.6;
    b += coreSum * 2.0;

    // Each bright cluster core also has a pink ICM halo around it
    const coreIcm = (a3558 + a3562 + a3556) * 0.6;
    r += coreIcm * 0.8;
    g += coreIcm * 0.12;
    b += coreIcm * 0.65;

    // --- 5. DENSE GALAXY STARFIELD — overwhelmingly dense near the core ---
    const star = starHash(nx, ny, nz);
    // At Shapley core: threshold → 0.58 → ~42% of pixels lit (packed galaxies)
    // At distance: threshold → 0.975 → ~2.5%
    const starThreshold = 0.975 - proxSC * 0.395;
    if (star > Math.max(0, starThreshold)) {
      const range = 1.0 - Math.max(0, starThreshold);
      const bright = range > 0 ? ((star - Math.max(0, starThreshold)) / range) * 2.5 : 0;
      // Slightly warm-white (old elliptical galaxy light dominates)
      r += bright * 1.0;
      g += bright * 0.97;
      b += bright * 0.88;
    }
    // Second star hash for even more density in the core
    // biome-ignore lint/suspicious/noApproximativeNumericConstant: 0.707 and 3.142 are arbitrary decorrelation seeds for the procedural star hash, not Math.SQRT1_2 / Math.PI
    const star2 = starHash(nx * 2.414 + 0.707, ny * 1.618 - 1.0, nz * 3.142 + 0.577);
    if (star2 > Math.max(0, 0.985 - proxSC * 0.35)) {
      const t2 = 1.0 - Math.max(0, 0.985 - proxSC * 0.35);
      const bright2 = t2 > 0 ? ((star2 - (0.985 - proxSC * 0.35)) / t2) * 1.8 : 0;
      r += bright2 * 1.0;
      g += bright2 * 0.95;
      b += bright2 * 0.85;
    }

    // --- 6. HOT GAS X-RAY FILAMENTS connecting clusters ---
    // Modelled as piecewise-linear curves with a Gaussian cross-section.
    // These are the hot intergalactic medium bridges seen in X-ray observations.
    const xray1_pts: [number, number, number][] = [
      [-0.18, 0.12, 0.45],
      [-0.14, 0.16, 0.49],
      [-0.1, 0.2, 0.52],
    ];
    const xray2_pts: [number, number, number][] = [
      [-0.18, 0.12, 0.45],
      [-0.24, 0.08, 0.42],
      [-0.3, 0.05, 0.38],
    ];
    const xray3_pts: [number, number, number][] = [
      [-0.1, 0.2, 0.52],
      [-0.05, 0.14, 0.54],
      [0.02, 0.08, 0.55],
    ];
    // Outer web threads radiating beyond the core
    const web1_pts: [number, number, number][] = [
      [-0.18, 0.12, 0.45],
      [-0.22, 0.18, 0.6],
      [-0.2, 0.25, 0.72],
    ];
    const web2_pts: [number, number, number][] = [
      [-0.18, 0.12, 0.45],
      [-0.08, 0.05, 0.62],
      [0.05, -0.02, 0.75],
    ];
    const web3_pts: [number, number, number][] = [
      [-0.18, 0.12, 0.45],
      [-0.35, 0.08, 0.58],
      [-0.5, 0.05, 0.68],
    ];

    function shapSegDist(pts: [number, number, number][], fo: number): number {
      let minD2 = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const pA = pts[i]!;
        const pB = pts[i + 1]!;
        const ax = pA[0],
          ay = pA[1],
          az = pA[2];
        const bx = pB[0],
          by = pB[1],
          bz = pB[2];
        const ddx = bx - ax,
          ddy = by - ay,
          ddz = bz - az;
        const dl2 = ddx * ddx + ddy * ddy + ddz * ddz;
        const t4 = Math.max(
          0,
          Math.min(1, ((nx - ax) * ddx + (ny - ay) * ddy + (nz - az) * ddz) / dl2),
        );
        const ex = nx - ax - t4 * ddx,
          ey = ny - ay - t4 * ddy,
          ez = nz - az - t4 * ddz;
        const d2 = ex * ex + ey * ey + ez * ez;
        if (d2 < minD2) minD2 = d2;
      }
      return Math.exp(-fo * minD2);
    }

    // Hot gas filaments: pink/purple (X-ray bremsstrahlung)
    const xr1 = shapSegDist(xray1_pts, 120) * 0.55;
    const xr2 = shapSegDist(xray2_pts, 120) * 0.5;
    const xr3 = shapSegDist(xray3_pts, 120) * 0.45;
    const xraySum = xr1 + xr2 + xr3;
    r += xraySum * 1.1;
    g += xraySum * 0.18;
    b += xraySum * 0.9;

    // Outer cosmic web threads: blue-white (colder gas, star-forming filaments)
    const wb1 = shapSegDist(web1_pts, 60) * 0.38;
    const wb2 = shapSegDist(web2_pts, 60) * 0.35;
    const wb3 = shapSegDist(web3_pts, 60) * 0.32;
    const webSum = wb1 + wb2 + wb3;
    r += webSum * 0.65;
    g += webSum * 0.58;
    b += webSum * 1.05;

    // --- 7. VAST OUTER ICM ENVELOPE (dominates ~40% of sky) ---
    // The Shapley supercluster is so massive its outer gas emission is visible
    // over a huge solid angle.  This very broad component anchors the scene.
    const skyEnvelope = gaussian(nx, ny, nz, scX, scY, scZ, 0.18) * 0.25;
    r += skyEnvelope * 1.0;
    g += skyEnvelope * 0.15;
    b += skyEnvelope * 0.85;

    return [r * 2.5, g * 2.5, b * 2.5];
  }

  return paintRows;
}

/** Half-float encoding of 1.0, the alpha of every texel. */
const HALF_ONE = DataUtils.toHalfFloat(1);

/** Largest finite half-float value. */
const HALF_MAX = 65504;

/**
 * Encodes a painter value (sRGB-encoded within 0..1, HDR above 1) as a
 * linear half-float, clamping to [0, HALF_MAX].
 */
export function toHalf(value: number): number {
  const v = Math.max(0, value);
  const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return DataUtils.toHalfFloat(Math.min(HALF_MAX, linear));
}

// ---------------------------------------------------------------------------
// Worker protocol (cubemap.worker.ts and its main-thread client)
// ---------------------------------------------------------------------------

/** The one message the main thread sends to `cubemap.worker.ts`. */
export interface CubemapWorkerRequest {
  theme: SpaceTheme;
  resolution: number;
}

/**
 * Messages the worker sends back: each painted face (its buffer transferred,
 * not copied), then `{ done: true }` once all six are sent.
 */
export type CubemapWorkerResponse = { face: number; data: Uint16Array } | { done: true };

/**
 * Paints the six faces of `request`, passing each to `post` with the buffer
 * to transfer as soon as it is complete, then posts `{ done: true }`.
 */
export function paintCubemapFaces(
  request: CubemapWorkerRequest,
  post: (message: CubemapWorkerResponse, transfer: Transferable[]) => void,
): void {
  const { theme, resolution } = request;
  const paintRows = createCubePainter(theme, resolution);
  for (let face = 0; face < 6; face++) {
    const data = new Uint16Array(resolution * resolution * 4);
    paintRows(face, data, 0, resolution);
    post({ face, data }, [data.buffer]);
  }
  post({ done: true }, []);
}
