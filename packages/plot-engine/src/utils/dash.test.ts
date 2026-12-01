import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Point2D } from '../types/index';
import {
  buttCapDashes,
  type DashClip,
  type DashScale,
  dashPattern,
  dashPolyline,
  dashScaleFor,
} from './dash';

function segmentLength(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

describe('dashPolyline', () => {
  it('emits 5 pairs for a 10-unit segment with dash 1 / gap 1', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    const out = dashPolyline(points, 1, 1);
    expect(out).toHaveLength(10); // 5 pairs
    for (let i = 0; i < out.length; i += 2) {
      expect(segmentLength(out[i]!, out[i + 1]!)).toBeCloseTo(1, 10);
      expect(out[i]!.x).toBeCloseTo(i, 10); // dashes start at 0, 2, 4, 6, 8
    }
  });

  it('keeps dash/gap ratio over long polylines', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const out = dashPolyline(points, 3, 2);
    let dashTotal = 0;
    for (let i = 0; i < out.length; i += 2) {
      dashTotal += segmentLength(out[i]!, out[i + 1]!);
    }
    // 100 units of period-5 pattern => 20 dashes x 3 units
    expect(dashTotal).toBeCloseTo(60, 6);
  });

  it('continues dash phase across polyline joints', () => {
    // Two 0.75-length segments with dash 1 / gap 1: the first dash spans the
    // corner and ends 0.25 into the second segment.
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0.75, y: 0 },
      { x: 0.75, y: 0.75 },
    ];
    const out = dashPolyline(points, 1, 1);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    const end = out[out.length - 1]!;
    expect(end.x).toBeCloseTo(0.75, 10);
    expect(end.y).toBeCloseTo(0.25, 10);
  });

  it('emits a trailing partial dash', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 2.5, y: 0 },
    ];
    const out = dashPolyline(points, 1, 1);
    expect(out).toHaveLength(4); // [0,1] and [2,2.5]
    expect(out[2]!.x).toBeCloseTo(2, 10);
    expect(out[3]!.x).toBeCloseTo(2.5, 10);
  });

  it('returns [] for degenerate inputs', () => {
    expect(dashPolyline([], 1, 1)).toEqual([]);
    expect(dashPolyline([{ x: 0, y: 0 }], 1, 1)).toEqual([]);
    expect(
      dashPolyline(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        0,
        1,
      ),
    ).toEqual([]);
    expect(
      dashPolyline(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        -1,
        1,
      ),
    ).toEqual([]);
  });

  it('skips zero-length and non-finite segments', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: Number.NaN, y: 0 },
      { x: 2, y: 0 },
    ];
    // No crash; NaN segments contribute nothing
    const out = dashPolyline(points, 1, 1);
    expect(out.length % 2).toBe(0);
    for (const p of out) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it('follows the polyline through a joint inside a dash instead of cutting the corner', () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0.75, y: 0 },
      { x: 0.75, y: 0.75 },
    ];
    const out = dashPolyline(points, 1, 1);
    // One dash of arc length 1: 0.75 along x, joint vertex, then 0.25 up y
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[1]).toEqual({ x: 0.75, y: 0 });
    expect(out[2]).toEqual({ x: 0.75, y: 0 });
    expect(out[3]!.x).toBeCloseTo(0.75, 10);
    expect(out[3]!.y).toBeCloseTo(0.25, 10);
    let arc = 0;
    for (let i = 0; i < out.length; i += 2) arc += segmentLength(out[i]!, out[i + 1]!);
    expect(arc).toBeCloseTo(1, 10);
  });

  it('measures dash length in pixels with separate x and y scales', () => {
    // 100 px per x-unit and 10 px per y-unit (a viewport 1 wide and 10 tall on a 100x100 canvas):
    // both a horizontal and a vertical line get 10 px dashes.
    const scale = { x: 100, y: 10 };
    const horizontal = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      10,
      10,
      scale,
    );
    const vertical = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 0, y: 10 },
      ],
      10,
      10,
      scale,
    );
    expect(horizontal).toHaveLength(10); // 100 px of pattern period 20 px => 5 dashes
    expect(vertical).toHaveLength(10);
    for (let i = 0; i < horizontal.length; i += 2) {
      expect(Math.abs(horizontal[i + 1]!.x - horizontal[i]!.x) * scale.x).toBeCloseTo(10, 8);
    }
    for (let i = 0; i < vertical.length; i += 2) {
      expect(Math.abs(vertical[i + 1]!.y - vertical[i]!.y) * scale.y).toBeCloseTo(10, 8);
    }
  });

  it('keeps the dash when the gap is zero', () => {
    const out = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
      ],
      1,
      0,
    );
    let total = 0;
    for (let i = 0; i < out.length; i += 2) total += segmentLength(out[i]!, out[i + 1]!);
    expect(total).toBeCloseTo(4, 10);
  });

  it('does not let a dash bridge a non-finite break', () => {
    const out = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 0.5, y: 0 },
        { x: Number.NaN, y: 0 },
        { x: 3, y: 0 },
        { x: 3.5, y: 0 },
      ],
      1,
      1,
    );
    expect(out).toHaveLength(4);
    expect(out[1]!.x).toBeCloseTo(0.5, 10);
    expect(out[2]!.x).toBeCloseTo(3, 10);
    expect(out[3]!.x).toBeCloseTo(3.5, 10);
  });

  it('rejects a non-positive or non-finite scale', () => {
    const line: Point2D[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    expect(dashPolyline(line, 1, 1, { x: 0, y: 1 })).toEqual([]);
    expect(dashPolyline(line, 1, 1, { x: 1, y: Number.POSITIVE_INFINITY })).toEqual([]);
  });

  it('scales x and y separately for a non-square canvas', () => {
    expect(dashScaleFor(800, 400, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 })).toEqual({
      x: 40,
      y: 20,
    });
  });
});

/** Points rounded to 9 decimals, as [x, y] pairs. */
function rounded(points: Point2D[]): number[][] {
  return points.map((p) => [Math.round(p.x * 1e9) / 1e9, Math.round(p.y * 1e9) / 1e9]);
}

/** Scaled length of line-list pairs. */
function drawnLength(pairs: Point2D[], scale: DashScale): number {
  let total = 0;
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const a = pairs[i]!;
    const b = pairs[i + 1]!;
    total += Math.hypot((b.x - a.x) * scale.x, (b.y - a.y) * scale.y);
  }
  return total;
}

/** Scaled length of line-list pairs cut to `clip` (Liang-Barsky in floats: the K3 oracle). */
function cutLength(pairs: Point2D[], clip: DashClip, scale: DashScale): number {
  let total = 0;
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const a = pairs[i]!;
    const b = pairs[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let t0 = 0;
    let t1 = 1;
    let hidden = false;
    for (const [p, q] of [
      [-dx, a.x - clip.xMin],
      [dx, clip.xMax - a.x],
      [-dy, a.y - clip.yMin],
      [dy, clip.yMax - a.y],
    ] as const) {
      if (p === 0) hidden ||= q < 0;
      else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (!hidden && t0 < t1) total += (t1 - t0) * Math.hypot(dx * scale.x, dy * scale.y);
  }
  return total;
}

describe('dashPattern (spec 5.6, ruling 98)', () => {
  it('walks [8, 3, 2, 3] by arc length and carries the phase across a joint', () => {
    const out = dashPattern(
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 20 },
      ],
      [8, 3, 2, 3],
    );
    // Arc 0..25: dash 0..8 turns the corner at arc 5, dash 11..13, dash 16..24.
    expect(rounded(out)).toEqual([
      [0, 0],
      [5, 0],
      [5, 0],
      [5, 3],
      [5, 6],
      [5, 8],
      [5, 11],
      [5, 19],
    ]);
  });

  it('repeats an odd-length pattern once, as setLineDash does', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
    ];
    expect(dashPattern(line, [5])).toEqual(dashPattern(line, [5, 5]));
    expect(dashPattern(line, [4, 1, 2])).toEqual(dashPattern(line, [4, 1, 2, 4, 1, 2]));
  });

  it('skips zero-length elements and rejects a pattern without a positive dash', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(rounded(dashPattern(line, [0, 3, 2, 3]))).toEqual([
      [3, 0],
      [5, 0],
    ]);
    expect(dashPattern(line, [])).toEqual([]);
    expect(dashPattern(line, [0, 1])).toEqual([]);
    expect(dashPattern(line, [2, -1])).toEqual([]);
    expect(dashPattern(line, [Number.NaN, 1])).toEqual([]);
  });

  it('gives dashPolyline its two-element case', () => {
    const curve: Point2D[] = [
      { x: 0, y: 0 },
      { x: 0.7, y: 0.2 },
      { x: Number.NaN, y: 0 },
      { x: 1.5, y: -0.4 },
      { x: 3.25, y: 1 },
    ];
    const scale = { x: 40, y: 25 };
    expect(dashPattern(curve, [6, 3], scale)).toEqual(dashPolyline(curve, 6, 3, scale));
  });

  it('walks a segment that enters the clip from 1e19 units away from its entry point (ruling 123)', () => {
    // One sample step of y = 1e20 x: the hidden prefix is 3e20 px, past the float's 1-px resolution
    const clip = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
    const scale = { x: 30, y: 30 };
    const out = dashPattern(
      [
        { x: 0.1, y: -1e19 },
        { x: 0.1, y: 1.37e19 },
      ],
      [2, 3],
      scale,
      clip,
    );
    // 20 units of visible arc at 30 px per unit: 600 px, so 120 periods of 5 px and 240 or 242 points
    expect(out.length).toBeGreaterThanOrEqual(240);
    expect(out.length).toBeLessThanOrEqual(242);
    for (const p of out) expect(Math.abs(p.y)).toBeLessThanOrEqual(10);
    for (let i = 0; i + 1 < out.length; i += 2) {
      expect(Math.abs(out[i + 1]!.y - out[i]!.y) * scale.y).toBeLessThanOrEqual(2 + 1e-9);
    }
  });

  it('keeps a segment that crosses the clip through two corners or ends an ulp past an edge (ruling 123, K3)', () => {
    // y = x through the corners (-10, -10) and (10, 10): a cut end's snapped y can round past a corner; the
    // visible diagonal is 20√2 units at 30 px per unit (848.5 px), so 170 dashes of [2, 3] and 340 points
    const out = dashPattern(
      [
        { x: -10.1, y: -10.1 },
        { x: 10.1, y: 10.1 },
      ],
      [2, 3],
      { x: 30, y: 30 },
      { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    );
    expect(out).toHaveLength(340);
    for (const p of out) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(10);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(10);
    }
    // A vertex an ulp past an edge, reached from inside: xMax - a.x and b.x - a.x round to one float, so t1 is 1
    // and the walk must end the dash at the vertex clamped onto the edge, not at the vertex
    const past = dashPattern(
      [
        { x: -9.85, y: 0.5 },
        { x: 10.000000000000002, y: 0 },
      ],
      [2, 3],
      { x: 30, y: 30 },
      { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
    );
    expect(past).toHaveLength(240);
    expect(past.find((p) => p.x > 10)).toBeUndefined();
  });
});

describe('dashPattern clip contract (rulings 123 and 125)', () => {
  const SEEDS = [1, 2, 3, 42, 1234, 99991];
  const PATTERNS = [
    [6, 3],
    [2, 3],
    [8, 3, 2, 3],
    [0, 3, 2, 3],
    [5],
    [4, 1, 2],
    [2, 0, 3, 0],
    [3, 0],
    [0, 1],
  ];
  const fraction = fc.double({ min: 0, max: 1, noNaN: true });
  const side = fc.oneof(
    { arbitrary: fc.constant(0), weight: 1 },
    { arbitrary: fc.double({ min: 0.5, max: 2, noNaN: true }), weight: 9 },
  );
  // A vertex inside the clip, on a corner or an edge, near it, past a corner from the previous vertex (the
  // segment between them crosses that corner), a non-finite break, or the previous vertex repeated
  const vertex = fc.record({
    kind: fc.constantFrom('inside', 'corner', 'edge', 'near', 'through', 'break', 'repeat'),
    u: fraction,
    v: fraction,
    w: fraction,
  });
  /** A polyline, a clip of 10^magnitude units (zero width or height allowed) and a clip around the polyline. */
  const contractCase = fc
    .record({
      magnitude: fc.double({ min: -6, max: 6, noNaN: true }),
      centre: fc.tuple(
        fc.double({ min: -3, max: 3, noNaN: true }),
        fc.double({ min: -3, max: 3, noNaN: true }),
      ),
      sides: fc.tuple(side, side),
      pixels: fc.tuple(
        fc.double({ min: 20, max: 400, noNaN: true }),
        fc.double({ min: 20, max: 400, noNaN: true }),
      ),
      pattern: fc.oneof(
        fc.constantFrom(...PATTERNS),
        fc.array(fc.oneof(fc.constant(0), fc.double({ min: 1, max: 40, noNaN: true })), {
          minLength: 1,
          maxLength: 4,
        }),
      ),
      vertices: fc.array(vertex, { minLength: 2, maxLength: 10 }),
      margin: fc.oneof(fc.constant(0), fraction),
    })
    .map(({ magnitude, centre, sides, pixels, pattern, vertices, margin }) => {
      const size = 10 ** magnitude;
      const [cx, cy] = [centre[0] * size, centre[1] * size];
      const [w, h] = [sides[0] * size, sides[1] * size];
      const clip: DashClip = {
        xMin: cx - w / 2,
        xMax: cx + w / 2,
        yMin: cy - h / 2,
        yMax: cy + h / 2,
      };
      const scale: DashScale = { x: pixels[0] / size, y: pixels[1] / size };
      const across = (lo: number, hi: number, f: number): number => lo + (hi - lo) * f;
      const points: Point2D[] = [];
      for (const { kind, u, v, w: f } of vertices) {
        const prev = points.at(-1);
        const corner = { x: u < 0.5 ? clip.xMin : clip.xMax, y: v < 0.5 ? clip.yMin : clip.yMax };
        if (kind === 'inside') {
          points.push({ x: across(clip.xMin, clip.xMax, u), y: across(clip.yMin, clip.yMax, v) });
        } else if (kind === 'corner') {
          points.push(corner);
        } else if (kind === 'edge') {
          points.push(
            f < 0.5
              ? { x: corner.x, y: across(clip.yMin, clip.yMax, f * 2) }
              : { x: across(clip.xMin, clip.xMax, f * 2 - 1), y: corner.y },
          );
        } else if (kind === 'near') {
          points.push({ x: cx + (u - 0.5) * 8 * size, y: cy + (v - 0.5) * 8 * size });
        } else if (kind === 'through' && prev && Number.isFinite(prev.x + prev.y)) {
          const k = 0.25 + 0.75 * f;
          points.push({
            x: corner.x + (corner.x - prev.x) * k,
            y: corner.y + (corner.y - prev.y) * k,
          });
        } else if (kind === 'repeat' && prev) {
          points.push({ ...prev });
        } else {
          points.push({ x: Number.NaN, y: 0 });
        }
      }
      // A coordinate within 1e-9 clip sizes of an edge line is put on it: a segment that runs along an edge an ulp
      // off it makes the float cut of the unclipped dashes ill-conditioned (their rounded points fall on either side)
      const snap = (value: number, lo: number, hi: number): number =>
        Math.abs(value - lo) <= 1e-9 * size ? lo : Math.abs(value - hi) <= 1e-9 * size ? hi : value;
      for (const p of points) {
        p.x = snap(p.x, clip.xMin, clip.xMax);
        p.y = snap(p.y, clip.yMin, clip.yMax);
      }
      const finite = points.filter((p) => Number.isFinite(p.x + p.y));
      const pad = margin * size;
      const around: DashClip = {
        xMin: Math.min(...finite.map((p) => p.x)) - pad,
        xMax: Math.max(...finite.map((p) => p.x)) + pad,
        yMin: Math.min(...finite.map((p) => p.y)) - pad,
        yMax: Math.max(...finite.map((p) => p.y)) + pad,
      };
      return { points, pattern, scale, clip, around };
    });

  // Ordinary magnitudes (K3's "to 1e-6"): a clip size of 1e-6 to 1e6 units and every vertex within 22 clip
  // sizes of the clip (near: 4; each vertex past a corner adds at most 2), so the unclipped walk is the oracle
  it('keeps K2 and K3 on random polylines, clip size 1e-6 to 1e6, vertices within 22 clip sizes (six seeds)', async () => {
    for (const seed of SEEDS) {
      await fc.assert(
        fc.property(contractCase, ({ points, pattern, scale, clip, around }) => {
          // Failures name one index or point: a whole-array diff per shrink step can exhaust the heap
          const full = dashPattern(points, pattern, scale);
          // K2: a clip that contains the whole polyline gives exactly the unclipped output
          const kept = dashPattern(points, pattern, scale, around);
          expect(kept.length).toBe(full.length);
          expect(
            kept.findIndex((p, i) => !Object.is(p.x, full[i]!.x) || !Object.is(p.y, full[i]!.y)),
          ).toBe(-1);
          // K3: every point in the rectangle; the drawn length is the unclipped dashes cut to it
          const out = dashPattern(points, pattern, scale, clip);
          expect(
            out.find(
              (p) =>
                !(p.x >= clip.xMin && p.x <= clip.xMax && p.y >= clip.yMin && p.y <= clip.yMax),
            ),
          ).toBeUndefined();
          const want = cutLength(full, clip, scale);
          expect(Math.abs(drawnLength(out, scale) - want)).toBeLessThanOrEqual(
            1e-6 * Math.max(1, want),
          );
        }),
        { seed, numRuns: 200 },
      );
    }
  });

  it('bounds the output and the time of each call for segments 1e0 to 1e21 units long (K1)', () => {
    // Seat rA's hang scan: five families at quarter decades L across a 600 x 612 px clip. A visible piece is
    // at most the clip's diagonal (857 px), so one segment meets at most ceil(857 / 5) + 2 dashes of [2, 3]
    const clip: DashClip = { xMin: -10, xMax: 10, yMin: -10.2, yMax: 10.2 };
    const scale: DashScale = { x: 30, y: 30 };
    const perSegment = Math.ceil(Math.hypot(20 * 30, 20.4 * 30) / 5) + 2;
    for (let e = 0; e <= 21; e += 0.25) {
      const L = 10 ** e;
      const families: Array<[string, Point2D[]]> = [
        ...[0, 0.37, 1.3, 3.7].map((off): [string, Point2D[]] => [
          `vertical + ${off}`,
          [
            { x: 0.1, y: -L + off },
            { x: 0.1, y: L * 1.37 + off },
          ],
        ]),
        [
          'steep',
          [
            { x: -0.7, y: -0.7 * L },
            { x: 0.6, y: 0.6 * L },
          ],
        ],
        [
          'horizontal',
          [
            { x: -L, y: 0.3 },
            { x: L * 1.37, y: 0.3 },
          ],
        ],
        [
          'diagonal',
          [
            { x: 0.2 - L, y: -0.1 - L },
            { x: 0.2 + 1.37 * L, y: -0.1 + 1.37 * L },
          ],
        ],
        [
          'out and back',
          [
            { x: -5, y: 0 },
            { x: -4, y: L },
            { x: 4, y: -L },
            { x: 5, y: 0 },
          ],
        ],
      ];
      for (const [family, points] of families) {
        const t0 = performance.now();
        const out = dashPattern(points, [2, 3], scale, clip);
        expect(performance.now() - t0, `${family} at 1e${e}`).toBeLessThan(100);
        expect(out.length, `${family} at 1e${e}`).toBeLessThanOrEqual(
          2 * (points.length - 1) * perSegment,
        );
      }
    }
  });
});

describe('buttCapDashes (ruling 98)', () => {
  const line = (length: number): Point2D[] => [
    { x: 0, y: 0 },
    { x: length, y: 0 },
  ];

  it('shortens each dash by the cap at both ends, so round caps cover exactly the dash', () => {
    // [6, 3] on 30 units: dashes 0..6, 9..15, 18..24, 27..30.
    expect(rounded(buttCapDashes(dashPattern(line(30), [6, 3]), 1))).toEqual([
      [1, 0],
      [5, 0],
      [10, 0],
      [14, 0],
      [19, 0],
      [23, 0],
      [28, 0],
      [29, 0],
    ]);
  });

  it('draws a dash no longer than twice the cap as a dot at its middle, keeping the gap open', () => {
    // [2, 3] at cap 1 (a 2 px line): the dots cover 0..2 and 5..7, the gaps stay 3 wide.
    expect(rounded(buttCapDashes(dashPattern(line(10), [2, 3]), 1))).toEqual([
      [1, 0],
      [1, 0],
      [6, 0],
      [6, 0],
    ]);
  });

  it('trims a dash that turns a corner along its arc', () => {
    const corner = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 5 },
    ];
    expect(rounded(buttCapDashes(dashPattern(corner, [8, 3]), 1))).toEqual([
      [1, 0],
      [5, 0],
      [5, 0],
      [5, 2],
    ]);
  });

  it('measures the cap in scaled units', () => {
    const scale = { x: 10, y: 1 };
    const out = buttCapDashes(dashPattern(line(3), [6, 3], scale), 1, scale);
    expect(rounded(out).slice(0, 2)).toEqual([
      [0.1, 0],
      [0.5, 0],
    ]);
  });

  it('returns the pairs unchanged for a cap of 0', () => {
    const dashes = dashPattern(line(30), [6, 3]);
    expect(buttCapDashes(dashes, 0)).toEqual(dashes);
  });
});
