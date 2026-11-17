/**
 * Unit system with automatic conversions
 */

import type { Dimension } from './dimensions';
import {
  DERIVED_DIMENSIONS,
  DIMENSIONLESS,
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
export const SI_UNITS: Record<string, UnitDefinition> = {
  meter: {
    name: 'meter',
    symbol: 'm',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 1,
  },
  kilogram: {
    name: 'kilogram',
    symbol: 'kg',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 1,
  },
  second: {
    name: 'second',
    symbol: 's',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 1,
  },
  ampere: {
    name: 'ampere',
    symbol: 'A',
    dimension: SI_BASE_DIMENSIONS.current,
    toSI: 1,
  },
  kelvin: {
    name: 'kelvin',
    symbol: 'K',
    dimension: SI_BASE_DIMENSIONS.temperature,
    toSI: 1,
  },
  mole: {
    name: 'mole',
    symbol: 'mol',
    dimension: SI_BASE_DIMENSIONS.amount,
    toSI: 1,
  },
  candela: {
    name: 'candela',
    symbol: 'cd',
    dimension: SI_BASE_DIMENSIONS.luminousIntensity,
    toSI: 1,
  },
};

/**
 * Length units
 */
export const LENGTH_UNITS: Record<string, UnitDefinition> = {
  kilometer: {
    name: 'kilometer',
    symbol: 'km',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 1000,
  },
  centimeter: {
    name: 'centimeter',
    symbol: 'cm',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.01,
  },
  millimeter: {
    name: 'millimeter',
    symbol: 'mm',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.001,
  },
  mile: {
    name: 'mile',
    symbol: 'mi',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 1609.344,
  },
  foot: {
    name: 'foot',
    symbol: 'ft',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.3048,
  },
  inch: {
    name: 'inch',
    symbol: 'in',
    dimension: SI_BASE_DIMENSIONS.length,
    toSI: 0.0254,
  },
};

/**
 * Mass units
 */
export const MASS_UNITS: Record<string, UnitDefinition> = {
  gram: {
    name: 'gram',
    symbol: 'g',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 0.001,
  },
  pound: {
    name: 'pound',
    symbol: 'lb',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 0.45359237,
  },
  ounce: {
    name: 'ounce',
    symbol: 'oz',
    dimension: SI_BASE_DIMENSIONS.mass,
    toSI: 0.028349523125,
  },
};

/**
 * Time units
 */
export const TIME_UNITS: Record<string, UnitDefinition> = {
  minute: {
    name: 'minute',
    symbol: 'min',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 60,
  },
  hour: {
    name: 'hour',
    symbol: 'h',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 3600,
  },
  day: {
    name: 'day',
    symbol: 'd',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 86400,
  },
  millisecond: {
    name: 'millisecond',
    symbol: 'ms',
    dimension: SI_BASE_DIMENSIONS.time,
    toSI: 0.001,
  },
};

/**
 * Temperature units (special handling for offsets)
 */
export const TEMPERATURE_UNITS: Record<string, UnitDefinition> = {
  celsius: {
    name: 'celsius',
    symbol: '°C',
    dimension: SI_BASE_DIMENSIONS.temperature,
    toSI: 1,
    offset: 273.15,
  },
  // K = (°F + 459.67) × 5/9 = °F × 5/9 + 459.67 × 5/9
  fahrenheit: {
    name: 'fahrenheit',
    symbol: '°F',
    dimension: SI_BASE_DIMENSIONS.temperature,
    toSI: 5 / 9,
    offset: (459.67 * 5) / 9,
  },
};

/**
 * Derived units
 */
export const DERIVED_UNITS: Record<string, UnitDefinition> = {
  // Force
  newton: {
    name: 'newton',
    symbol: 'N',
    dimension: DERIVED_DIMENSIONS.force,
    toSI: 1,
  },
  // Energy
  joule: {
    name: 'joule',
    symbol: 'J',
    dimension: DERIVED_DIMENSIONS.energy,
    toSI: 1,
  },
  // Power
  watt: {
    name: 'watt',
    symbol: 'W',
    dimension: DERIVED_DIMENSIONS.power,
    toSI: 1,
  },
  // Pressure
  pascal: {
    name: 'pascal',
    symbol: 'Pa',
    dimension: DERIVED_DIMENSIONS.pressure,
    toSI: 1,
  },
  // Frequency
  hertz: {
    name: 'hertz',
    symbol: 'Hz',
    dimension: DERIVED_DIMENSIONS.frequency,
    toSI: 1,
  },
};

/**
 * All units registry
 */
export const ALL_UNITS: Record<string, UnitDefinition> = {
  ...SI_UNITS,
  ...LENGTH_UNITS,
  ...MASS_UNITS,
  ...TIME_UNITS,
  ...TEMPERATURE_UNITS,
  ...DERIVED_UNITS,
};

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
 * Also resolves compound unit expressions built from known units with `*`,
 * `/` and integer powers — e.g. `km/h`, `m/s^2`, `kg*m/s^2`, `m^3`.
 * Compound parsing composes dimensions and linear conversion factors;
 * offset units (temperatures) are rejected inside compounds since they do
 * not compose linearly.
 */
export function findUnit(symbolOrName: string): UnitDefinition | null {
  const direct = findSimpleUnit(symbolOrName);
  if (direct) {
    return direct;
  }
  return parseCompoundUnit(symbolOrName);
}

/** Exact symbol/name lookup with no compound parsing. */
function findSimpleUnit(symbolOrName: string): UnitDefinition | null {
  for (const unit of Object.values(ALL_UNITS)) {
    if (unit.symbol === symbolOrName || unit.name === symbolOrName) {
      return unit;
    }
  }
  return null;
}

/**
 * Parse a compound unit expression (`km/h`, `m/s^2`, `kg*m/s^2`, `m^3`)
 * into a derived UnitDefinition. Evaluates strictly left-to-right, so
 * `a/b*c` means `(a/b)*c` and `a/b/c` means `(a/b)/c`.
 */
function parseCompoundUnit(expression: string): UnitDefinition | null {
  const trimmed = expression.trim();
  // Must contain an operator or power to qualify as compound
  if (!/[*/^·⋅]/.test(trimmed)) {
    return null;
  }

  // Tokenise into alternating factors and operators (· and ⋅ are multiplication)
  const parts = trimmed.split(/([*/·⋅])/).map((p) => p.trim());
  if (parts.some((p) => p === '') || parts.length % 2 === 0) {
    return null;
  }

  let dimension: Dimension = DIMENSIONLESS;
  let toSI = 1;
  let nextOp: '*' | '/' = '*';

  for (const [index, part] of parts.entries()) {
    if (index % 2 === 1) {
      nextOp = part === '/' ? '/' : '*';
      continue;
    }

    const powerMatch = /^(.+?)\^(-?\d+)$/.exec(part);
    const baseSymbol = powerMatch?.[1] ?? part;
    const power = powerMatch ? Number.parseInt(powerMatch[2] ?? '1', 10) : 1;

    const base = findSimpleUnit(baseSymbol);
    if (!base || base.offset !== undefined || power === 0) {
      return null; // unknown factor, offset (non-linear) unit, or degenerate power
    }

    const factorDimension = powerDimension(base.dimension, power);
    const factorToSI = base.toSI ** power;

    if (nextOp === '/') {
      dimension = divideDimensions(dimension, factorDimension);
      toSI /= factorToSI;
    } else {
      dimension = multiplyDimensions(dimension, factorDimension);
      toSI *= factorToSI;
    }
  }

  return { name: trimmed, symbol: trimmed, dimension, toSI };
}

/**
 * Find the coherent SI unit for a dimension: the registered unit with toSI = 1 and no
 * offset, or null when none is registered. Never returns a scaled or offset unit, so a
 * value expressed in SI units can be labelled with the result as is.
 */
export function findUnitByDimension(dimension: Dimension): UnitDefinition | null {
  for (const unit of Object.values(ALL_UNITS)) {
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
 * The symbol is the ASCII form from `formatDimension`, e.g. `kg^2*A/m/s^2`.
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
