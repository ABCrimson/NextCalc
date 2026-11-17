/**
 * Dimensional analysis for unit-aware calculations
 * Implements the Seven SI Base Dimensions
 */

/**
 * Seven SI base dimensions (powers)
 * [Length, Mass, Time, Electric Current, Temperature, Amount of Substance, Luminous Intensity]
 */
export type Dimension = readonly [
  number, // Length (meter)
  number, // Mass (kilogram)
  number, // Time (second)
  number, // Electric Current (ampere)
  number, // Temperature (kelvin)
  number, // Amount of Substance (mole)
  number, // Luminous Intensity (candela)
];

/**
 * Dimensionless quantity (all powers = 0)
 */
export const DIMENSIONLESS: Dimension = [0, 0, 0, 0, 0, 0, 0];

/**
 * Base SI dimensions
 */
export const SI_BASE_DIMENSIONS = {
  length: [1, 0, 0, 0, 0, 0, 0],
  mass: [0, 1, 0, 0, 0, 0, 0],
  time: [0, 0, 1, 0, 0, 0, 0],
  current: [0, 0, 0, 1, 0, 0, 0],
  temperature: [0, 0, 0, 0, 1, 0, 0],
  amount: [0, 0, 0, 0, 0, 1, 0],
  luminousIntensity: [0, 0, 0, 0, 0, 0, 1],
} as const satisfies Record<string, Dimension>;

/**
 * Derived dimensions
 */
export const DERIVED_DIMENSIONS = {
  // Mechanical
  area: [2, 0, 0, 0, 0, 0, 0], // m²
  volume: [3, 0, 0, 0, 0, 0, 0], // m³
  velocity: [1, 0, -1, 0, 0, 0, 0], // m/s
  acceleration: [1, 0, -2, 0, 0, 0, 0], // m/s²
  force: [1, 1, -2, 0, 0, 0, 0], // kg⋅m/s² (Newton)
  energy: [2, 1, -2, 0, 0, 0, 0], // kg⋅m²/s² (Joule)
  power: [2, 1, -3, 0, 0, 0, 0], // kg⋅m²/s³ (Watt)
  pressure: [-1, 1, -2, 0, 0, 0, 0], // kg/(m⋅s²) (Pascal)

  // Electrical
  charge: [0, 0, 1, 1, 0, 0, 0], // A⋅s (Coulomb)
  voltage: [2, 1, -3, -1, 0, 0, 0], // kg⋅m²/(A⋅s³) (Volt)
  resistance: [2, 1, -3, -2, 0, 0, 0], // kg⋅m²/(A²⋅s³) (Ohm)
  capacitance: [-2, -1, 4, 2, 0, 0, 0], // A²⋅s⁴/(kg⋅m²) (Farad)

  // Frequency
  frequency: [0, 0, -1, 0, 0, 0, 0], // 1/s (Hertz)
} as const satisfies Record<string, Dimension>;

/**
 * Check if two dimensions are equal
 */
export function dimensionsEqual(a: Dimension, b: Dimension): boolean {
  return a.every((val, i) => val === b[i]);
}

/**
 * Check if a dimension is dimensionless
 */
export function isDimensionless(dim: Dimension): boolean {
  return dimensionsEqual(dim, DIMENSIONLESS);
}

/**
 * Multiply two dimensions (add exponents)
 */
export function multiplyDimensions(a: Dimension, b: Dimension): Dimension {
  return [
    a[0] + b[0],
    a[1] + b[1],
    a[2] + b[2],
    a[3] + b[3],
    a[4] + b[4],
    a[5] + b[5],
    a[6] + b[6],
  ] satisfies Dimension;
}

/**
 * Divide two dimensions (subtract exponents)
 */
export function divideDimensions(a: Dimension, b: Dimension): Dimension {
  return [
    a[0] - b[0],
    a[1] - b[1],
    a[2] - b[2],
    a[3] - b[3],
    a[4] - b[4],
    a[5] - b[5],
    a[6] - b[6],
  ] satisfies Dimension;
}

/**
 * Raise dimension to an integer power (multiply all exponents).
 *
 * @throws RangeError when `power` is not an integer.
 */
export function powerDimension(dim: Dimension, power: number): Dimension {
  if (!Number.isInteger(power)) {
    throw new RangeError(`Dimension exponent must be an integer, got ${power}`);
  }
  return [
    dim[0] * power,
    dim[1] * power,
    dim[2] * power,
    dim[3] * power,
    dim[4] * power,
    dim[5] * power,
    dim[6] * power,
  ] satisfies Dimension;
}

/** Symbols of the seven SI base units, in `Dimension` order. */
const BASE_UNIT_LABELS = ['m', 'kg', 's', 'A', 'K', 'mol', 'cd'] as const;

/**
 * Output style for `formatDimension`.
 * - `unicode` (default): `⋅` between factors and superscript powers, e.g. `m⋅kg/s²`.
 * - `ascii`: `*` between factors, `^` powers and one `/` before the denominator, which is
 *   parenthesised when it has several factors, e.g. `kg/(m*s^2)`; with integer powers and
 *   at least one numerator factor the result parses back through `findUnit` to the same
 *   dimension.
 */
export interface FormatDimensionOptions {
  readonly style?: 'unicode' | 'ascii';
}

/**
 * Format dimension as string (e.g. "m/s²" for acceleration, or "m/s^2" in ascii style).
 * A non-integer exponent, which only a hand-built `Dimension` can carry, renders as a
 * parenthesised fraction such as `m^(1/2)` in both styles.
 */
export function formatDimension(dim: Dimension, options: FormatDimensionOptions = {}): string {
  const ascii = options.style === 'ascii';
  const positive: string[] = [];
  const negative: string[] = [];

  for (const [i, power] of dim.entries()) {
    const label = BASE_UNIT_LABELS[i];
    if (power === 0 || !label) continue;

    const abs = Math.abs(power);
    const formatted = abs === 1 ? label : `${label}${formatExponent(abs, ascii)}`;
    (power > 0 ? positive : negative).push(formatted);
  }

  if (positive.length === 0 && negative.length === 0) {
    return '1'; // Dimensionless
  }

  const numerator = positive.length === 0 ? '1' : positive.join(ascii ? '*' : '⋅');
  if (negative.length === 0) {
    return numerator;
  }
  if (!ascii) return `${numerator}/${negative.join('⋅')}`;
  const denominator = negative.join('*');
  return negative.length === 1 ? `${numerator}/${denominator}` : `${numerator}/(${denominator})`;
}

/** Render a positive exponent: superscript or `^n` for integers, `^(p/q)` otherwise. */
function formatExponent(exponent: number, ascii: boolean): string {
  if (Number.isInteger(exponent)) {
    return ascii ? `^${exponent}` : toSuperscript(exponent);
  }
  return `^(${toFraction(exponent)})`;
}

/** Express a non-integer as `p/q` for the smallest denominator q ≤ 12, else as its decimal. */
function toFraction(x: number): string {
  for (let q = 2; q <= 12; q++) {
    const p = x * q;
    if (Math.abs(p - Math.round(p)) < 1e-9) {
      return `${Math.round(p)}/${q}`;
    }
  }
  return String(x);
}

/** Convert a non-negative integer to superscript digits. */
function toSuperscript(n: number): string {
  const superscripts = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
  return Array.from(String(n), (digit) => superscripts[Number(digit)]).join('');
}

/**
 * Dimensional analysis error
 */
export class DimensionalError extends Error {
  expected: Dimension;
  actual: Dimension;

  constructor(message: string, expected: Dimension, actual: Dimension) {
    super(`${message}\nExpected: ${formatDimension(expected)}\nActual: ${formatDimension(actual)}`);
    this.expected = expected;
    this.actual = actual;
    this.name = 'DimensionalError';
  }
}
