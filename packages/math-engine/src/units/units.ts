/**
 * Unit system with automatic conversions
 */

import type { Dimension } from './dimensions';
import {
  DERIVED_DIMENSIONS,
  DimensionalError,
  dimensionsEqual,
  divideDimensions,
  formatDimension,
  isDimensionless,
  multiplyDimensions,
  powerDimension,
  SI_BASE_DIMENSIONS,
} from './dimensions';

/**
 * Unit definition with dimension and conversion factor
 */
export interface UnitDefinition {
  readonly name: string;
  readonly symbol: string;
  readonly dimension: Dimension;
  readonly toSI: number; // Conversion factor to SI base unit
  /**
   * Zero-point offset in SI units for offset scales (°C, °F): value_SI = value × toSI + offset.
   * Such a unit denotes a point on a scale, so it takes part only in conversion, never in
   * arithmetic or compound units.
   */
  readonly offset?: number;
  /**
   * Whether an SI prefix may attach to the symbol (`mm`, `GHz`). True for SI base and named
   * derived units; false for imperial units, offset scales and non-decimal time units.
   */
  readonly prefixable?: boolean;
}

/**
 * Thrown when arithmetic is attempted on a quantity in an offset-scale unit (°C, °F).
 * Its value is a point on a shifted scale, not a magnitude, so products and sums with it
 * have no physical meaning; express the magnitude or increment in kelvin instead.
 */
export class OffsetUnitError extends Error {
  readonly unit: UnitDefinition;

  constructor(message: string, unit: UnitDefinition) {
    super(`${message}: ${unit.symbol} is an offset-scale unit; use kelvin for this operand`);
    this.unit = unit;
    this.name = 'OffsetUnitError';
  }
}

/**
 * Quantity with value and unit
 */
export interface Quantity {
  readonly value: number;
  readonly unit: UnitDefinition;
}

/**
 * SI Base Units
 */
export const SI_UNITS = {
  meter: {
    name: 'meter',
    symbol: 'm',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 1,
    prefixable: true,
  },
  // The kilogram is the SI base unit, but prefixes attach to the gram.
  kilogram: {
    name: 'kilogram',
    symbol: 'kg',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 1,
    prefixable: false,
  },
  second: {
    name: 'second',
    symbol: 's',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 1,
    prefixable: true,
  },
  ampere: {
    name: 'ampere',
    symbol: 'A',
    dimension: SI_BASE_DIMENSIONS.current,
    toSI: 1,
    prefixable: true,
  },
  kelvin: {
    name: 'kelvin',
    symbol: 'K',
    dimension: SI_BASE_DIMENSIONS.temperature,
    toSI: 1,
    prefixable: true,
  },
  mole: {
    name: 'mole',
    symbol: 'mol',
    dimension: SI_BASE_DIMENSIONS.amount,
    toSI: 1,
    prefixable: true,
  },
  candela: {
    name: 'candela',
    symbol: 'cd',
    dimension: SI_BASE_DIMENSIONS.luminousIntensity,
    toSI: 1,
    prefixable: true,
  },
} as const satisfies Record<string, UnitDefinition>;

/**
 * Length units
 */
export const LENGTH_UNITS = {
  kilometer: {
    name: 'kilometer',
    symbol: 'km',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 1000,
    prefixable: false,
  },
  centimeter: {
    name: 'centimeter',
    symbol: 'cm',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.01,
    prefixable: false,
  },
  millimeter: {
    name: 'millimeter',
    symbol: 'mm',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.001,
    prefixable: false,
  },
  mile: {
    name: 'mile',
    symbol: 'mi',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 1609.344,
    prefixable: false,
  },
  foot: {
    name: 'foot',
    symbol: 'ft',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.3048,
    prefixable: false,
  },
  inch: {
    name: 'inch',
    symbol: 'in',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.0254,
    prefixable: false,
  },
} as const satisfies Record<string, UnitDefinition>;

/**
 * Mass units
 */
export const MASS_UNITS = {
  gram: {
    name: 'gram',
    symbol: 'g',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 0.001,
    prefixable: true,
  },
  pound: {
    name: 'pound',
    symbol: 'lb',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 0.45359237,
    prefixable: false,
  },
  ounce: {
    name: 'ounce',
    symbol: 'oz',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 0.028349523125,
    prefixable: false,
  },
} as const satisfies Record<string, UnitDefinition>;

/**
 * Time units
 */
export const TIME_UNITS = {
  minute: {
    name: 'minute',
    symbol: 'min',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 60,
    prefixable: false,
  },
  hour: {
    name: 'hour',
    symbol: 'h',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 3600,
    prefixable: false,
  },
  day: {
    name: 'day',
    symbol: 'd',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 86400,
    prefixable: false,
  },
  millisecond: {
    name: 'millisecond',
    symbol: 'ms',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 0.001,
    prefixable: false,
  },
} as const satisfies Record<string, UnitDefinition>;

/**
 * Temperature units (special handling for offsets)
 */
export const TEMPERATURE_UNITS = {
  celsius: {
    name: 'celsius',
    symbol: '°C',
    dimension: SI_BASE_DIMENSIONS.temperature,
    toSI: 1,
    offset: 273.15,
    prefixable: false,
  },
  // K = (°F + 459.67) × 5/9 = °F × 5/9 + 459.67 × 5/9
  fahrenheit: {
    name: 'fahrenheit',
    symbol: '°F',
    dimension: SI_BASE_DIMENSIONS.temperature,
    toSI: 5 / 9,
    offset: (459.67 * 5) / 9,
    prefixable: false,
  },
} as const satisfies Record<string, UnitDefinition>;

/**
 * Derived units
 */
export const DERIVED_UNITS = {
  // Force
  newton: {
    name: 'newton',
    symbol: 'N',
    dimension: DERIVED_DIMENSIONS.force,
    toSI: 1,
    prefixable: true,
  },
  // Energy
  joule: {
    name: 'joule',
    symbol: 'J',
    dimension: DERIVED_DIMENSIONS.energy,
    toSI: 1,
    prefixable: true,
  },
  // Exact since the 2019 SI redefinition: 1 eV = 1.602176634e-19 J
  electronvolt: {
    name: 'electronvolt',
    symbol: 'eV',
    dimension: DERIVED_DIMENSIONS.energy,
    toSI: 1.602176634e-19,
    prefixable: true,
  },
  // Power
  watt: {
    name: 'watt',
    symbol: 'W',
    dimension: DERIVED_DIMENSIONS.power,
    toSI: 1,
    prefixable: true,
  },
  // Pressure
  pascal: {
    name: 'pascal',
    symbol: 'Pa',
    dimension: DERIVED_DIMENSIONS.pressure,
    toSI: 1,
    prefixable: true,
  },
  // Frequency
  hertz: {
    name: 'hertz',
    symbol: 'Hz',
    dimension: DERIVED_DIMENSIONS.frequency,
    toSI: 1,
    prefixable: true,
  },
  // Electrical
  coulomb: {
    name: 'coulomb',
    symbol: 'C',
    dimension: DERIVED_DIMENSIONS.charge,
    toSI: 1,
    prefixable: true,
  },
  volt: {
    name: 'volt',
    symbol: 'V',
    dimension: DERIVED_DIMENSIONS.voltage,
    toSI: 1,
    prefixable: true,
  },
  farad: {
    name: 'farad',
    symbol: 'F',
    dimension: DERIVED_DIMENSIONS.capacitance,
    toSI: 1,
    prefixable: true,
  },
  ohm: {
    name: 'ohm',
    symbol: 'Ω',
    dimension: DERIVED_DIMENSIONS.resistance,
    toSI: 1,
    prefixable: true,
  },
  // A/V = A²·s³/(kg·m²)
  siemens: {
    name: 'siemens',
    symbol: 'S',
    dimension: [-2, -1, 3, 2, 0, 0, 0],
    toSI: 1,
    prefixable: true,
  },
  // V·s = kg·m²/(A·s²)
  weber: {
    name: 'weber',
    symbol: 'Wb',
    dimension: [2, 1, -2, -1, 0, 0, 0],
    toSI: 1,
    prefixable: true,
  },
  // Wb/m² = kg/(A·s²)
  tesla: {
    name: 'tesla',
    symbol: 'T',
    dimension: [0, 1, -2, -1, 0, 0, 0],
    toSI: 1,
    prefixable: true,
  },
  // Wb/A = kg·m²/(A²·s²)
  henry: {
    name: 'henry',
    symbol: 'H',
    dimension: [2, 1, -2, -2, 0, 0, 0],
    toSI: 1,
    prefixable: true,
  },
  // 1 L = 1 dm³ = 0.001 m³
  litre: {
    name: 'litre',
    symbol: 'L',
    dimension: DERIVED_DIMENSIONS.volume,
    toSI: 0.001,
    prefixable: true,
  },
} as const satisfies Record<string, UnitDefinition>;

/**
 * All units registry
 */
export const ALL_UNITS = {
  ...SI_UNITS,
  ...LENGTH_UNITS,
  ...MASS_UNITS,
  ...TIME_UNITS,
  ...TEMPERATURE_UNITS,
  ...DERIVED_UNITS,
} as const satisfies Record<string, UnitDefinition>;

/**
 * Index every unit under its symbol and its name. Throws when two different units claim the
 * same key, so a collision between registries fails at module load instead of silently
 * shadowing a unit.
 */
function buildUnitIndex(units: Iterable<UnitDefinition>): ReadonlyMap<string, UnitDefinition> {
  const index = new Map<string, UnitDefinition>();
  for (const unit of units) {
    for (const key of [unit.symbol, unit.name]) {
      const existing = index.get(key);
      if (existing !== undefined && existing !== unit) {
        throw new Error(
          `Duplicate unit key "${key}": claimed by ${existing.name} and ${unit.name}`,
        );
      }
      index.set(key, unit);
    }
  }
  return index;
}

/** Symbol and name index over {@link ALL_UNITS}, built once at module load. */
const UNIT_INDEX = buildUnitIndex(Object.values<UnitDefinition>(ALL_UNITS));

/** An SI prefix: its name and decimal factor. */
interface SIPrefix {
  readonly name: string;
  readonly factor: number;
}

/**
 * SI prefixes, including ronna, ronto, quetta and quecto added by the 27th CGPM (2022,
 * Resolution 3). The micro sign (U+00B5) and Greek mu (U+03BC) both denote 1e-6.
 */
export const SI_PREFIXES = {
  Q: { name: 'quetta', factor: 1e30 },
  R: { name: 'ronna', factor: 1e27 },
  Y: { name: 'yotta', factor: 1e24 },
  Z: { name: 'zetta', factor: 1e21 },
  E: { name: 'exa', factor: 1e18 },
  P: { name: 'peta', factor: 1e15 },
  T: { name: 'tera', factor: 1e12 },
  G: { name: 'giga', factor: 1e9 },
  M: { name: 'mega', factor: 1e6 },
  k: { name: 'kilo', factor: 1e3 },
  h: { name: 'hecto', factor: 1e2 },
  da: { name: 'deca', factor: 1e1 },
  d: { name: 'deci', factor: 1e-1 },
  c: { name: 'centi', factor: 1e-2 },
  m: { name: 'milli', factor: 1e-3 },
  u: { name: 'micro', factor: 1e-6 },
  µ: { name: 'micro', factor: 1e-6 },
  μ: { name: 'micro', factor: 1e-6 },
  n: { name: 'nano', factor: 1e-9 },
  p: { name: 'pico', factor: 1e-12 },
  f: { name: 'femto', factor: 1e-15 },
  a: { name: 'atto', factor: 1e-18 },
  z: { name: 'zepto', factor: 1e-21 },
  y: { name: 'yocto', factor: 1e-24 },
  r: { name: 'ronto', factor: 1e-27 },
  q: { name: 'quecto', factor: 1e-30 },
} as const satisfies Record<string, SIPrefix>;

const PREFIX_TABLE: ReadonlyMap<string, SIPrefix> = new Map(Object.entries(SI_PREFIXES));

/** Longest prefix symbols first, so `da` wins over `d`. */
const PREFIX_LENGTHS = [2, 1] as const;

/**
 * Thrown when a compound unit expression is ambiguous: a second `/`, or any multiplication,
 * after a `/` at the same nesting level (`J/kg*K`, `m/s/s`). Parenthesise the intended
 * grouping instead (`J/(kg*K)`, `m/(s*s)`).
 */
export class UnitParseError extends Error {
  /** The expression that failed to parse. */
  readonly expression: string;
  /** One-based character position of the ambiguous operator. */
  readonly position: number;

  constructor(expression: string, position: number) {
    super(
      `Ambiguous unit expression "${expression}": the operator at position ${position} follows a "/" at the same level; add parentheses`,
    );
    this.name = 'UnitParseError';
    this.expression = expression;
    this.position = position;
  }
}

/**
 * Create a quantity with value and unit
 */
export function createQuantity(value: number, unitSymbol: string): Quantity {
  const unit = findUnit(unitSymbol);
  if (!unit) {
    throw new Error(`Unknown unit: ${unitSymbol}`);
  }
  return { value, unit };
}

/**
 * Find unit by symbol or name.
 *
 * Resolves registered units exactly first, then an SI prefix on a prefixable unit (`mm`,
 * `µs`, `GHz`), then compound expressions built from those with a small grammar:
 *
 * ```
 * unit := term (('*' | '.' | '·' | '⋅' | ' ') term | '/' term)*
 * term := atom ('^' signedInt | superscript digits)?
 * atom := symbol | '(' unit ')'
 * ```
 *
 * Examples: `km/h`, `m/s^2`, `kg*m/s^2`, `kg/(m·s²)`, `J/(kg·K)`. Compound parsing composes
 * dimensions and linear conversion factors; offset units (temperatures) are rejected inside
 * compounds since they do not compose linearly.
 *
 * @returns The unit, or null when the text is not a unit.
 * @throws UnitParseError when the expression has a second `/`, or a multiplication after a
 *   `/`, at the same level without parentheses.
 */
export function findUnit(symbolOrName: string): UnitDefinition | null {
  return findSimpleUnit(symbolOrName) ?? parseCompoundUnit(symbolOrName);
}

/** Exact symbol/name lookup, then prefix + prefixable unit; no compound parsing. */
function findSimpleUnit(symbolOrName: string): UnitDefinition | null {
  const exact = UNIT_INDEX.get(symbolOrName);
  if (exact !== undefined) {
    return exact;
  }
  for (const length of PREFIX_LENGTHS) {
    const prefix = PREFIX_TABLE.get(symbolOrName.slice(0, length));
    if (prefix === undefined) {
      continue;
    }
    const rest = symbolOrName.slice(length);
    const base = UNIT_INDEX.get(rest);
    if (base?.prefixable === true && base.symbol === rest) {
      return {
        name: `${prefix.name}${base.name}`,
        symbol: symbolOrName,
        dimension: base.dimension,
        toSI: prefix.factor * base.toSI,
      };
    }
  }
  return null;
}

/** Dimension and SI factor of a parsed (sub)expression. */
interface UnitFactor {
  readonly dimension: Dimension;
  readonly toSI: number;
}

const MULTIPLICATION_SIGNS: ReadonlySet<string> = new Set(['*', '.', '·', '⋅']);
const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SYMBOL_PATTERN = /[\p{L}°]+/uy;
const ASCII_EXPONENT_PATTERN = /[+\-−]?\d+/y;
const SUPERSCRIPT_EXPONENT_PATTERN = /⁻?[⁰¹²³⁴-⁹]+/y;

/** Read the integer exponent of a term: `^n`, `^-n` or superscript digits; 1 when absent. */
function readExponent(text: string, start: number): { power: number; end: number } | null {
  const first = text.charAt(start);
  let pattern: RegExp;
  if (first === '^') {
    pattern = ASCII_EXPONENT_PATTERN;
    pattern.lastIndex = start + 1;
  } else if (first === '⁻' || (first !== '' && SUPERSCRIPT_DIGITS.includes(first))) {
    pattern = SUPERSCRIPT_EXPONENT_PATTERN;
    pattern.lastIndex = start;
  } else {
    return { power: 1, end: start };
  }
  const match = pattern.exec(text);
  if (match === null) {
    return null;
  }
  const raw = match[0];
  const negative = raw.startsWith('-') || raw.startsWith('−') || raw.startsWith('⁻');
  let digits = '';
  for (const char of raw) {
    const superscript = SUPERSCRIPT_DIGITS.indexOf(char);
    if (superscript >= 0) {
      digits += String(superscript);
    } else if (char >= '0' && char <= '9') {
      digits += char;
    }
  }
  const magnitude = Number.parseInt(digits, 10);
  return { power: negative ? -magnitude : magnitude, end: pattern.lastIndex };
}

/**
 * Parse a compound unit expression with the grammar documented on {@link findUnit} into a
 * derived UnitDefinition. At one nesting level a single `/` may appear, and only the term
 * right after it is the denominator, so `J/kg*K` and `m/s/s` are ambiguous and throw.
 */
function parseCompoundUnit(expression: string): UnitDefinition | null {
  const text = expression.trim();
  let pos = 0;

  const skipSpaces = (): boolean => {
    const before = pos;
    while (pos < text.length && /\s/.test(text.charAt(pos))) {
      pos++;
    }
    return pos > before;
  };

  const parseAtom = (): UnitFactor | null => {
    if (text.charAt(pos) === '(') {
      pos++;
      const inner = parseUnit();
      skipSpaces();
      if (inner === null || text.charAt(pos) !== ')') {
        return null;
      }
      pos++;
      return inner;
    }
    SYMBOL_PATTERN.lastIndex = pos;
    const match = SYMBOL_PATTERN.exec(text);
    if (match === null) {
      return null;
    }
    pos = SYMBOL_PATTERN.lastIndex;
    const unit = findSimpleUnit(match[0]);
    if (unit === null || unit.offset !== undefined) {
      return null; // unknown, or an offset (non-linear) unit
    }
    return { dimension: unit.dimension, toSI: unit.toSI };
  };

  const parseTerm = (): UnitFactor | null => {
    skipSpaces();
    const atom = parseAtom();
    if (atom === null) {
      return null;
    }
    const exponent = readExponent(text, pos);
    if (exponent === null || exponent.power === 0) {
      return null; // malformed or degenerate power
    }
    pos = exponent.end;
    return {
      dimension: powerDimension(atom.dimension, exponent.power),
      toSI: atom.toSI ** exponent.power,
    };
  };

  const parseUnit = (): UnitFactor | null => {
    let result = parseTerm();
    let divided = false;
    while (result !== null) {
      const spaced = skipSpaces();
      const next = text.charAt(pos);
      if (next === '' || next === ')') {
        return result;
      }
      const operatorPos = pos;
      const divide = next === '/';
      if (divide || MULTIPLICATION_SIGNS.has(next)) {
        pos++;
      } else if (!spaced) {
        return null;
      }
      if (divided) {
        throw new UnitParseError(text, operatorPos + 1);
      }
      const term = parseTerm();
      if (term === null) {
        return null;
      }
      result = {
        dimension: (divide ? divideDimensions : multiplyDimensions)(
          result.dimension,
          term.dimension,
        ),
        toSI: divide ? result.toSI / term.toSI : result.toSI * term.toSI,
      };
      divided = divide;
    }
    return null;
  };

  const parsed = parseUnit();
  if (parsed === null || pos !== text.length) {
    return null;
  }
  return { name: text, symbol: text, dimension: parsed.dimension, toSI: parsed.toSI };
}

/**
 * Find the coherent SI unit for a dimension: the registered unit with toSI = 1 and no
 * offset, or null when none is registered. Never returns a scaled or offset unit, so a
 * value expressed in SI units can be labelled with the result as is.
 */
export function findUnitByDimension(dimension: Dimension): UnitDefinition | null {
  for (const unit of Object.values<UnitDefinition>(ALL_UNITS)) {
    if (
      unit.toSI === 1 &&
      unit.offset === undefined &&
      dimensionsEqual(unit.dimension, dimension)
    ) {
      return unit;
    }
  }
  return null;
}

/**
 * Create a coherent SI unit (toSI = 1) for a dimension with no registered unit.
 * The symbol is the ASCII form from `formatDimension`, e.g. `kg^2*A/(m*s^2)`; with integer
 * powers and at least one numerator factor, `findUnit` parses it back to the same dimension
 * (a symbol such as `1/(m*s)` does not parse).
 */
function createCompositeUnit(dimension: Dimension): UnitDefinition {
  if (isDimensionless(dimension)) {
    return { name: 'dimensionless', symbol: '', dimension, toSI: 1 };
  }
  const symbol = formatDimension(dimension, { style: 'ascii' });
  return { name: symbol, symbol, dimension, toSI: 1 };
}

/**
 * Convert quantity to different unit
 */
export function convertUnit(quantity: Quantity, targetUnit: UnitDefinition): Quantity {
  // Check dimensional compatibility
  if (!dimensionsEqual(quantity.unit.dimension, targetUnit.dimension)) {
    throw new DimensionalError(
      'Cannot convert between incompatible dimensions',
      targetUnit.dimension,
      quantity.unit.dimension,
    );
  }

  // Handle temperature conversions with offset
  if (quantity.unit.offset !== undefined || targetUnit.offset !== undefined) {
    const toKelvin = quantity.value * quantity.unit.toSI + (quantity.unit.offset || 0);
    const value = (toKelvin - (targetUnit.offset || 0)) / targetUnit.toSI;
    return { value, unit: targetUnit };
  }

  // Standard conversion: value_SI = value * toSI
  const valueSI = quantity.value * quantity.unit.toSI;
  const value = valueSI / targetUnit.toSI;

  return { value, unit: targetUnit };
}

/**
 * Add two quantities of the same dimension; the result is in a's unit.
 *
 * `b` is an amount added to `a`, so it scales by the conversion factor alone. When `a` is
 * an offset-scale temperature (°C, °F), `b` is a temperature increment in kelvin:
 * 10 °C + 5 K = 15 °C. An offset-scale `b` denotes a point on a scale rather than an
 * increment, so it is rejected.
 *
 * @throws DimensionalError when the dimensions differ.
 * @throws OffsetUnitError when `b` is in an offset-scale unit.
 */
export function addQuantities(a: Quantity, b: Quantity): Quantity {
  if (!dimensionsEqual(a.unit.dimension, b.unit.dimension)) {
    throw new DimensionalError(
      'Cannot add quantities with different dimensions',
      a.unit.dimension,
      b.unit.dimension,
    );
  }
  if (b.unit.offset !== undefined) {
    throw new OffsetUnitError('Cannot add an offset-scale temperature', b.unit);
  }

  return {
    value: a.value + (b.value * b.unit.toSI) / a.unit.toSI,
    unit: a.unit,
  };
}

/**
 * Multiply two quantities. The result is in SI units: its dimension is the product of the
 * input dimensions (exponents add), labelled with the registered coherent SI unit for that
 * dimension or else a composite SI unit.
 *
 * @throws OffsetUnitError when either operand is in an offset-scale unit.
 */
export function multiplyQuantities(a: Quantity, b: Quantity): Quantity {
  for (const operand of [a, b]) {
    if (operand.unit.offset !== undefined) {
      throw new OffsetUnitError('Cannot multiply an offset-scale temperature', operand.unit);
    }
  }

  // Convert both to SI
  const aValueSI = a.value * a.unit.toSI;
  const bValueSI = b.value * b.unit.toSI;

  // Result value in SI units
  const resultValueSI = aValueSI * bValueSI;

  // Result dimension is product of dimensions (exponents add)
  const resultDimension = multiplyDimensions(a.unit.dimension, b.unit.dimension);

  // Try to find an existing SI unit for this dimension
  const matchingUnit = findUnitByDimension(resultDimension);

  // Use matching unit or create composite unit
  const resultUnit = matchingUnit || createCompositeUnit(resultDimension);

  return {
    value: resultValueSI,
    unit: resultUnit,
  };
}

/**
 * Format quantity as string
 */
export function formatQuantity(quantity: Quantity, precision = 6): string {
  const value = quantity.value.toPrecision(precision);
  return `${value} ${quantity.unit.symbol}`;
}
