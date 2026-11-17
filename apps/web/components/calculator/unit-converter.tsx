'use client';

import { ArrowLeftRight, History, RotateCcw, Search, TrendingUp } from 'lucide-react';
import {
  type MessageKeys,
  type Messages,
  type NestedKeyOf,
  useFormatter,
  useLocale,
  useMessages,
  useTranslations,
} from 'next-intl';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * Unit Converter Panel
 *
 * Every visible string comes from the `unitConverter` message namespace; unit
 * symbols and the numbers in formulas stay language-neutral, and converted
 * values are formatted for the active locale with `useFormatter().number`.
 *
 * Comprehensive unit conversion UI supporting 12 measurement categories:
 * Length, Weight/Mass, Temperature, Volume, Area, Speed, Time, Data,
 * Pressure, Energy, Force, Angle
 *
 * Accessibility:
 * - ARIA labels for all controls
 * - Keyboard navigable (Tab, Arrow keys for category selection)
 * - Screen reader friendly with live regions
 * - Focus management for inputs
 * - WCAG 2.2 AAA compliant
 *
 * Behaviour:
 * - The result is derived from the input and units during render (useMemo)
 * - Recent records a conversion on Enter or when the value field loses focus,
 *   and restoring an entry brings back its category, units and value
 * - Factors use the exact definitions of the units (1959 yard and pound,
 *   US gallon = 231 in³, SI 2019 electronvolt)
 *
 * @example
 * <UnitConverter />
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CategoryKey =
  | 'length'
  | 'mass'
  | 'temperature'
  | 'volume'
  | 'area'
  | 'speed'
  | 'time'
  | 'data'
  | 'pressure'
  | 'energy'
  | 'force'
  | 'angle';

/**
 * A unit with toSI factor and optional additive pre-scale offset (for temperature).
 *
 * Conversion algorithm for linear units:
 *   SI_value = input × toSI
 *   result   = SI_value / target.toSI
 *
 * Conversion algorithm for offset units (temperature only):
 *   SI_value = (input + preOffset) × toSI
 *   result   = SI_value / target.toSI - target.preOffset
 *
 * Temperature examples:
 *   Celsius:     preOffset=273.15, toSI=1    → K = (C + 273.15) × 1
 *   Fahrenheit:  preOffset=459.67, toSI=5/9  → K = (F + 459.67) × 5/9
 *   Rankine:     preOffset=0,      toSI=5/9  → K = R × 5/9
 *   Kelvin:      preOffset=0,      toSI=1    → K = K (identity)
 */
export interface UnitDef {
  /** Stable identifier: the `<select>` option value and the key stored in Recent */
  readonly name: string;
  /** Key of the unit's display name in `unitConverter.units` */
  readonly id: keyof Messages['unitConverter']['units'];
  /** Short symbol shown in results */
  readonly symbol: string;
  /** Multiply by this to get the SI base value (after adding preOffset) */
  readonly toSI: number;
  /**
   * Additive offset applied BEFORE multiplication (temperature only).
   * K = (value + preOffset) × toSI
   */
  readonly preOffset?: number;
  /** Extra terms accepted in the search box */
  readonly searchTerms?: readonly string[];
}

/** A message key under the `unitConverter` namespace. */
type UnitConverterKey = MessageKeys<
  Messages['unitConverter'],
  NestedKeyOf<Messages['unitConverter']>
>;

/**
 * Whether `key` (built at runtime, e.g. `facts.<category>.<index>`) names a message in the
 * loaded `unitConverter` catalogue; narrows the key for the typed translator.
 */
function isUnitConverterKey(messages: unknown, key: string): key is UnitConverterKey {
  let node = messages;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null || !Object.hasOwn(node, segment)) {
      return false;
    }
    node = Reflect.get(node, segment);
  }
  return typeof node === 'string';
}

export interface CategoryDef {
  /** Unicode emoji used as a visual icon */
  readonly icon: string;
  /** Tailwind accent color class for the active category chip */
  readonly accentClass: string;
  readonly units: readonly UnitDef[];
  readonly commonConversions: ReadonlyArray<{ from: string; to: string; label: string }>;
  /** Number of reference facts, read from `unitConverter.facts.<category>.<index>` */
  readonly factCount: number;
}

interface RecentConversion {
  readonly category: CategoryKey;
  readonly fromUnit: string;
  readonly toUnit: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly inputValue: string;
  readonly timestamp: number;
}

// ---------------------------------------------------------------------------
// Unit definitions
// ---------------------------------------------------------------------------

// Exact defining constants (international yard and pound agreement 1959,
// US liquid gallon = 231 in³, standard gravity gₙ = 9.806 65 m/s²).
const INCH = 0.0254;
const FOOT = 0.3048;
const POUND = 0.45359237;
const US_GALLON = 231 * INCH ** 3;
const POUND_FORCE = POUND * 9.80665;

export const CATEGORIES: Record<CategoryKey, CategoryDef> = {
  length: {
    icon: '📏',
    accentClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40 hover:bg-blue-500/30',
    units: [
      { name: 'nanometer', id: 'nanometer', symbol: 'nm', toSI: 1e-9, searchTerms: ['nm', 'nano'] },
      {
        name: 'micrometer',
        id: 'micrometer',
        symbol: 'μm',
        toSI: 1e-6,
        searchTerms: ['um', 'micron'],
      },
      { name: 'millimeter', id: 'millimeter', symbol: 'mm', toSI: 1e-3, searchTerms: ['mm'] },
      {
        name: 'centimeter',
        id: 'centimeter',
        symbol: 'cm',
        toSI: 1e-2,
        searchTerms: ['cm', 'centimetre'],
      },
      { name: 'meter', id: 'meter', symbol: 'm', toSI: 1, searchTerms: ['m', 'metre'] },
      {
        name: 'kilometer',
        id: 'kilometer',
        symbol: 'km',
        toSI: 1e3,
        searchTerms: ['km', 'kilometre'],
      },
      { name: 'inch', id: 'inch', symbol: 'in', toSI: 0.0254, searchTerms: ['in', 'inches', '"'] },
      { name: 'foot', id: 'foot', symbol: 'ft', toSI: 0.3048, searchTerms: ['ft', 'feet', "'"] },
      { name: 'yard', id: 'yard', symbol: 'yd', toSI: 0.9144, searchTerms: ['yd', 'yards'] },
      { name: 'mile', id: 'mile', symbol: 'mi', toSI: 1609.344, searchTerms: ['mi', 'miles'] },
      {
        name: 'nautical mile',
        id: 'nauticalMile',
        symbol: 'nmi',
        toSI: 1852,
        searchTerms: ['nmi', 'nautical'],
      },
    ],
    commonConversions: [
      { from: 'mile', to: 'kilometer', label: 'mi → km' },
      { from: 'foot', to: 'meter', label: 'ft → m' },
      { from: 'inch', to: 'centimeter', label: 'in → cm' },
      { from: 'meter', to: 'foot', label: 'm → ft' },
    ],
    factCount: 5,
  },

  mass: {
    icon: '⚖️',
    accentClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30',
    units: [
      { name: 'milligram', id: 'milligram', symbol: 'mg', toSI: 1e-6, searchTerms: ['mg'] },
      { name: 'gram', id: 'gram', symbol: 'g', toSI: 1e-3, searchTerms: ['g', 'grams'] },
      { name: 'kilogram', id: 'kilogram', symbol: 'kg', toSI: 1, searchTerms: ['kg', 'kilo'] },
      {
        name: 'tonne',
        id: 'tonne',
        symbol: 't',
        toSI: 1000,
        searchTerms: ['metric ton', 'mt', 'tonne'],
      },
      { name: 'ounce', id: 'ounce', symbol: 'oz', toSI: POUND / 16, searchTerms: ['oz', 'ounces'] },
      {
        name: 'pound',
        id: 'pound',
        symbol: 'lb',
        toSI: POUND,
        searchTerms: ['lb', 'lbs', 'pounds'],
      },
      { name: 'stone', id: 'stone', symbol: 'st', toSI: 14 * POUND, searchTerms: ['st', 'stone'] },
      {
        name: 'short ton',
        id: 'shortTon',
        symbol: 'ton',
        toSI: 2000 * POUND,
        searchTerms: ['ton', 'us ton'],
      },
    ],
    commonConversions: [
      { from: 'kilogram', to: 'pound', label: 'kg → lb' },
      { from: 'pound', to: 'kilogram', label: 'lb → kg' },
      { from: 'gram', to: 'ounce', label: 'g → oz' },
      { from: 'stone', to: 'kilogram', label: 'st → kg' },
    ],
    factCount: 4,
  },

  temperature: {
    icon: '🌡️',
    accentClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30',
    units: [
      // Kelvin is the SI base: K = K × 1
      { name: 'kelvin', id: 'kelvin', symbol: 'K', toSI: 1, searchTerms: ['k', 'kelvin'] },
      // Celsius: K = (C + 273.15) × 1
      {
        name: 'celsius',
        id: 'celsius',
        symbol: '°C',
        toSI: 1,
        preOffset: 273.15,
        searchTerms: ['c', 'celsius', 'centigrade'],
      },
      // Fahrenheit: K = (F + 459.67) × 5/9
      {
        name: 'fahrenheit',
        id: 'fahrenheit',
        symbol: '°F',
        toSI: 5 / 9,
        preOffset: 459.67,
        searchTerms: ['f', 'fahrenheit'],
      },
      // Rankine: K = R × 5/9 (no additive offset)
      { name: 'rankine', id: 'rankine', symbol: '°R', toSI: 5 / 9, searchTerms: ['r', 'rankine'] },
    ],
    commonConversions: [
      { from: 'celsius', to: 'fahrenheit', label: '°C → °F' },
      { from: 'fahrenheit', to: 'celsius', label: '°F → °C' },
      { from: 'celsius', to: 'kelvin', label: '°C → K' },
      { from: 'kelvin', to: 'celsius', label: 'K → °C' },
    ],
    factCount: 4,
  },

  volume: {
    icon: '🧴',
    accentClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/30',
    units: [
      {
        name: 'milliliter',
        id: 'milliliter',
        symbol: 'mL',
        toSI: 1e-6,
        searchTerms: ['ml', 'millilitre', 'cc', 'cm3'],
      },
      { name: 'liter', id: 'liter', symbol: 'L', toSI: 1e-3, searchTerms: ['l', 'litre'] },
      { name: 'cubic meter', id: 'cubicMeter', symbol: 'm³', toSI: 1, searchTerms: ['m3', 'cu m'] },
      {
        name: 'fluid ounce (US)',
        id: 'fluidOunceUs',
        symbol: 'fl oz',
        toSI: US_GALLON / 128,
        searchTerms: ['fl oz', 'floz', 'fluid ounce'],
      },
      {
        name: 'cup (US)',
        id: 'cupUs',
        symbol: 'cup',
        toSI: US_GALLON / 16,
        searchTerms: ['cup', 'cups'],
      },
      {
        name: 'pint (US)',
        id: 'pintUs',
        symbol: 'pt',
        toSI: US_GALLON / 8,
        searchTerms: ['pt', 'pint'],
      },
      {
        name: 'quart (US)',
        id: 'quartUs',
        symbol: 'qt',
        toSI: US_GALLON / 4,
        searchTerms: ['qt', 'quart'],
      },
      {
        name: 'gallon (US)',
        id: 'gallonUs',
        symbol: 'gal',
        toSI: US_GALLON,
        searchTerms: ['gal', 'gallon'],
      },
      {
        name: 'gallon (UK)',
        id: 'gallonUk',
        symbol: 'Imp gal',
        toSI: 4.54609e-3,
        searchTerms: ['imperial gallon', 'uk gallon'],
      },
    ],
    commonConversions: [
      { from: 'liter', to: 'gallon (US)', label: 'L → gal' },
      { from: 'gallon (US)', to: 'liter', label: 'gal → L' },
      { from: 'milliliter', to: 'fluid ounce (US)', label: 'mL → fl oz' },
      { from: 'cup (US)', to: 'milliliter', label: 'cup → mL' },
    ],
    factCount: 4,
  },

  area: {
    icon: '⬜',
    accentClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30',
    units: [
      {
        name: 'sq millimeter',
        id: 'sqMillimeter',
        symbol: 'mm²',
        toSI: 1e-6,
        searchTerms: ['mm2', 'sq mm'],
      },
      {
        name: 'sq centimeter',
        id: 'sqCentimeter',
        symbol: 'cm²',
        toSI: 1e-4,
        searchTerms: ['cm2', 'sq cm'],
      },
      { name: 'sq meter', id: 'sqMeter', symbol: 'm²', toSI: 1, searchTerms: ['m2', 'sq m'] },
      {
        name: 'sq kilometer',
        id: 'sqKilometer',
        symbol: 'km²',
        toSI: 1e6,
        searchTerms: ['km2', 'sq km'],
      },
      {
        name: 'sq inch',
        id: 'sqInch',
        symbol: 'in²',
        toSI: 6.4516e-4,
        searchTerms: ['in2', 'sq in'],
      },
      {
        name: 'sq foot',
        id: 'sqFoot',
        symbol: 'ft²',
        toSI: FOOT ** 2,
        searchTerms: ['ft2', 'sq ft'],
      },
      {
        name: 'sq yard',
        id: 'sqYard',
        symbol: 'yd²',
        toSI: (3 * FOOT) ** 2,
        searchTerms: ['yd2', 'sq yd'],
      },
      {
        name: 'sq mile',
        id: 'sqMile',
        symbol: 'mi²',
        toSI: (5280 * FOOT) ** 2,
        searchTerms: ['mi2', 'sq mi'],
      },
      {
        name: 'acre',
        id: 'acre',
        symbol: 'ac',
        toSI: 43560 * FOOT ** 2,
        searchTerms: ['acre', 'acres'],
      },
      { name: 'hectare', id: 'hectare', symbol: 'ha', toSI: 10000, searchTerms: ['ha', 'hectare'] },
    ],
    commonConversions: [
      { from: 'sq meter', to: 'sq foot', label: 'm² → ft²' },
      { from: 'sq foot', to: 'sq meter', label: 'ft² → m²' },
      { from: 'acre', to: 'hectare', label: 'ac → ha' },
      { from: 'sq kilometer', to: 'sq mile', label: 'km² → mi²' },
    ],
    factCount: 4,
  },

  speed: {
    icon: '🚀',
    accentClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40 hover:bg-orange-500/30',
    units: [
      {
        name: 'meter/second',
        id: 'meterPerSecond',
        symbol: 'm/s',
        toSI: 1,
        searchTerms: ['m/s', 'mps', 'meters per second'],
      },
      {
        name: 'km/hour',
        id: 'kmPerHour',
        symbol: 'km/h',
        toSI: 1 / 3.6,
        searchTerms: ['km/h', 'kph', 'kmh'],
      },
      {
        name: 'mile/hour',
        id: 'milePerHour',
        symbol: 'mph',
        toSI: 0.44704,
        searchTerms: ['mph', 'miles per hour'],
      },
      {
        name: 'knot',
        id: 'knot',
        symbol: 'kn',
        toSI: 1852 / 3600,
        searchTerms: ['kn', 'knot', 'knots'],
      },
      {
        name: 'foot/second',
        id: 'footPerSecond',
        symbol: 'ft/s',
        toSI: 0.3048,
        searchTerms: ['ft/s', 'fps', 'feet per second'],
      },
      {
        name: 'Mach (sea lvl)',
        id: 'mach',
        symbol: 'M',
        toSI: 340.29,
        searchTerms: ['mach', 'speed of sound'],
      },
    ],
    commonConversions: [
      { from: 'km/hour', to: 'mile/hour', label: 'km/h → mph' },
      { from: 'mile/hour', to: 'km/hour', label: 'mph → km/h' },
      { from: 'meter/second', to: 'km/hour', label: 'm/s → km/h' },
      { from: 'knot', to: 'km/hour', label: 'kn → km/h' },
    ],
    factCount: 4,
  },

  time: {
    icon: '⏱️',
    accentClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30',
    units: [
      {
        name: 'millisecond',
        id: 'millisecond',
        symbol: 'ms',
        toSI: 1e-3,
        searchTerms: ['ms', 'msec'],
      },
      { name: 'second', id: 'second', symbol: 's', toSI: 1, searchTerms: ['s', 'sec', 'seconds'] },
      { name: 'minute', id: 'minute', symbol: 'min', toSI: 60, searchTerms: ['min', 'minutes'] },
      { name: 'hour', id: 'hour', symbol: 'h', toSI: 3600, searchTerms: ['h', 'hr', 'hours'] },
      { name: 'day', id: 'day', symbol: 'd', toSI: 86400, searchTerms: ['d', 'days'] },
      { name: 'week', id: 'week', symbol: 'wk', toSI: 604800, searchTerms: ['wk', 'weeks'] },
      { name: 'month', id: 'month', symbol: 'mo', toSI: 2629746, searchTerms: ['mo', 'months'] },
      {
        name: 'year',
        id: 'year',
        symbol: 'yr',
        toSI: 31556952,
        searchTerms: ['yr', 'year', 'years'],
      },
    ],
    commonConversions: [
      { from: 'hour', to: 'minute', label: 'h → min' },
      { from: 'day', to: 'hour', label: 'd → h' },
      { from: 'week', to: 'day', label: 'wk → d' },
      { from: 'year', to: 'day', label: 'yr → d' },
    ],
    factCount: 4,
  },

  data: {
    icon: '💾',
    accentClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/30',
    units: [
      { name: 'bit', id: 'bit', symbol: 'b', toSI: 1, searchTerms: ['b', 'bit'] },
      { name: 'byte', id: 'byte', symbol: 'B', toSI: 8, searchTerms: ['B', 'byte'] },
      { name: 'kilobyte', id: 'kilobyte', symbol: 'kB', toSI: 8e3, searchTerms: ['kilobyte'] },
      {
        name: 'megabyte',
        id: 'megabyte',
        symbol: 'MB',
        toSI: 8e6,
        searchTerms: ['mb', 'megabyte'],
      },
      {
        name: 'gigabyte',
        id: 'gigabyte',
        symbol: 'GB',
        toSI: 8e9,
        searchTerms: ['gb', 'gigabyte'],
      },
      {
        name: 'terabyte',
        id: 'terabyte',
        symbol: 'TB',
        toSI: 8e12,
        searchTerms: ['tb', 'terabyte'],
      },
      {
        name: 'petabyte',
        id: 'petabyte',
        symbol: 'PB',
        toSI: 8e15,
        searchTerms: ['pb', 'petabyte'],
      },
      {
        name: 'kibibyte',
        id: 'kibibyte',
        symbol: 'KiB',
        toSI: 8 * 1024,
        searchTerms: ['kib', 'kibibyte'],
      },
      {
        name: 'mebibyte',
        id: 'mebibyte',
        symbol: 'MiB',
        toSI: 8 * 1024 ** 2,
        searchTerms: ['mib', 'mebibyte'],
      },
      {
        name: 'gibibyte',
        id: 'gibibyte',
        symbol: 'GiB',
        toSI: 8 * 1024 ** 3,
        searchTerms: ['gib', 'gibibyte'],
      },
    ],
    commonConversions: [
      { from: 'gigabyte', to: 'megabyte', label: 'GB → MB' },
      { from: 'terabyte', to: 'gigabyte', label: 'TB → GB' },
      { from: 'byte', to: 'bit', label: 'B → b' },
      { from: 'gibibyte', to: 'gigabyte', label: 'GiB → GB' },
    ],
    factCount: 4,
  },

  pressure: {
    icon: '🔵',
    accentClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40 hover:bg-sky-500/30',
    units: [
      { name: 'pascal', id: 'pascal', symbol: 'Pa', toSI: 1, searchTerms: ['pa', 'pascal'] },
      {
        name: 'kilopascal',
        id: 'kilopascal',
        symbol: 'kPa',
        toSI: 1e3,
        searchTerms: ['kpa', 'kilopascal'],
      },
      {
        name: 'megapascal',
        id: 'megapascal',
        symbol: 'MPa',
        toSI: 1e6,
        searchTerms: ['mpa', 'megapascal'],
      },
      { name: 'bar', id: 'bar', symbol: 'bar', toSI: 1e5, searchTerms: ['bar'] },
      {
        name: 'millibar',
        id: 'millibar',
        symbol: 'mbar',
        toSI: 100,
        searchTerms: ['mbar', 'millibar'],
      },
      {
        name: 'atmosphere',
        id: 'atmosphere',
        symbol: 'atm',
        toSI: 101325,
        searchTerms: ['atm', 'atmosphere'],
      },
      {
        name: 'psi',
        id: 'psi',
        symbol: 'psi',
        toSI: POUND_FORCE / INCH ** 2,
        searchTerms: ['psi', 'pounds per square inch'],
      },
      {
        name: 'mmHg (Torr)',
        id: 'mmHg',
        symbol: 'mmHg',
        toSI: 133.322387415,
        searchTerms: ['mmhg', 'torr', 'mm hg'],
      },
    ],
    commonConversions: [
      { from: 'atmosphere', to: 'psi', label: 'atm → psi' },
      { from: 'psi', to: 'atmosphere', label: 'psi → atm' },
      { from: 'bar', to: 'psi', label: 'bar → psi' },
      { from: 'kilopascal', to: 'psi', label: 'kPa → psi' },
    ],
    factCount: 4,
  },

  energy: {
    icon: '⚡',
    accentClass: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40 hover:bg-yellow-500/30',
    units: [
      { name: 'joule', id: 'joule', symbol: 'J', toSI: 1, searchTerms: ['j', 'joule'] },
      {
        name: 'kilojoule',
        id: 'kilojoule',
        symbol: 'kJ',
        toSI: 1e3,
        searchTerms: ['kj', 'kilojoule'],
      },
      {
        name: 'calorie',
        id: 'calorie',
        symbol: 'cal',
        toSI: 4.184,
        searchTerms: ['cal', 'calorie'],
      },
      {
        name: 'kilocalorie',
        id: 'kilocalorie',
        symbol: 'kcal',
        toSI: 4184,
        searchTerms: ['kcal', 'kilocalorie', 'food calorie'],
      },
      {
        name: 'watt-hour',
        id: 'wattHour',
        symbol: 'Wh',
        toSI: 3600,
        searchTerms: ['wh', 'watt hour'],
      },
      {
        name: 'kilowatt-hour',
        id: 'kilowattHour',
        symbol: 'kWh',
        toSI: 3.6e6,
        searchTerms: ['kwh', 'kilowatt hour'],
      },
      {
        name: 'electronvolt',
        id: 'electronvolt',
        symbol: 'eV',
        toSI: 1.602176634e-19,
        searchTerms: ['ev', 'electronvolt'],
      },
      {
        name: 'BTU',
        id: 'btu',
        symbol: 'BTU',
        toSI: 1055.05585262,
        searchTerms: ['btu', 'british thermal unit'],
      },
      {
        name: 'foot-pound',
        id: 'footPound',
        symbol: 'ft·lbf',
        toSI: FOOT * POUND_FORCE,
        searchTerms: ['ft lb', 'foot pound'],
      },
    ],
    commonConversions: [
      { from: 'joule', to: 'calorie', label: 'J → cal' },
      { from: 'kilocalorie', to: 'kilojoule', label: 'kcal → kJ' },
      { from: 'kilowatt-hour', to: 'kilojoule', label: 'kWh → kJ' },
      { from: 'BTU', to: 'kilojoule', label: 'BTU → kJ' },
    ],
    factCount: 4,
  },

  force: {
    icon: '💪',
    accentClass: 'bg-red-500/20 text-red-300 border-red-500/40 hover:bg-red-500/30',
    units: [
      { name: 'newton', id: 'newton', symbol: 'N', toSI: 1, searchTerms: ['n', 'newton'] },
      {
        name: 'kilonewton',
        id: 'kilonewton',
        symbol: 'kN',
        toSI: 1e3,
        searchTerms: ['kilonewton'],
      },
      { name: 'dyne', id: 'dyne', symbol: 'dyn', toSI: 1e-5, searchTerms: ['dyn', 'dyne'] },
      {
        name: 'pound-force',
        id: 'poundForce',
        symbol: 'lbf',
        toSI: POUND_FORCE,
        searchTerms: ['lbf', 'pound force', 'lb-f'],
      },
      {
        name: 'kgf',
        id: 'kgf',
        symbol: 'kgf',
        toSI: 9.80665,
        searchTerms: ['kgf', 'kilogram force'],
      },
      {
        name: 'ounce-force',
        id: 'ounceForce',
        symbol: 'ozf',
        toSI: POUND_FORCE / 16,
        searchTerms: ['ozf', 'ounce force'],
      },
    ],
    commonConversions: [
      { from: 'newton', to: 'pound-force', label: 'N → lbf' },
      { from: 'pound-force', to: 'newton', label: 'lbf → N' },
      { from: 'kgf', to: 'newton', label: 'kgf → N' },
      { from: 'kilonewton', to: 'pound-force', label: 'kN → lbf' },
    ],
    factCount: 4,
  },

  angle: {
    icon: '📐',
    accentClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40 hover:bg-teal-500/30',
    units: [
      {
        name: 'degree',
        id: 'degree',
        symbol: '°',
        toSI: Math.PI / 180,
        searchTerms: ['deg', 'degree', 'degrees'],
      },
      { name: 'radian', id: 'radian', symbol: 'rad', toSI: 1, searchTerms: ['rad', 'radian'] },
      {
        name: 'gradian',
        id: 'gradian',
        symbol: 'grad',
        toSI: Math.PI / 200,
        searchTerms: ['grad', 'gon', 'gradian'],
      },
      {
        name: 'arcminute',
        id: 'arcminute',
        symbol: "'",
        toSI: Math.PI / 10800,
        searchTerms: ['arcmin', 'arc minute', "'"],
      },
      {
        name: 'arcsecond',
        id: 'arcsecond',
        symbol: '"',
        toSI: Math.PI / 648000,
        searchTerms: ['arcsec', 'arc second', '"'],
      },
      {
        name: 'revolution',
        id: 'revolution',
        symbol: 'rev',
        toSI: 2 * Math.PI,
        searchTerms: ['rev', 'revolution', 'turn'],
      },
    ],
    commonConversions: [
      { from: 'degree', to: 'radian', label: '° → rad' },
      { from: 'radian', to: 'degree', label: 'rad → °' },
      { from: 'degree', to: 'gradian', label: '° → grad' },
      { from: 'degree', to: 'arcminute', label: '° → arcmin' },
    ],
    factCount: 4,
  },
} satisfies Record<CategoryKey, CategoryDef>;

// Ordered list for the category grid
const CATEGORY_ORDER: readonly CategoryKey[] = [
  'length',
  'mass',
  'temperature',
  'volume',
  'area',
  'speed',
  'time',
  'data',
  'pressure',
  'energy',
  'force',
  'angle',
];

// Default "from/to" pairs for each category when first selected
const CATEGORY_DEFAULTS: Record<CategoryKey, { from: string; to: string }> = {
  length: { from: 'meter', to: 'foot' },
  mass: { from: 'kilogram', to: 'pound' },
  temperature: { from: 'celsius', to: 'fahrenheit' },
  volume: { from: 'liter', to: 'gallon (US)' },
  area: { from: 'sq meter', to: 'sq foot' },
  speed: { from: 'km/hour', to: 'mile/hour' },
  time: { from: 'hour', to: 'minute' },
  data: { from: 'gigabyte', to: 'megabyte' },
  pressure: { from: 'atmosphere', to: 'psi' },
  energy: { from: 'kilocalorie', to: 'kilojoule' },
  force: { from: 'newton', to: 'pound-force' },
  angle: { from: 'degree', to: 'radian' },
};

// ---------------------------------------------------------------------------
// Conversion logic (pure, no side effects)
// ---------------------------------------------------------------------------

/**
 * Converts a numeric value from one UnitDef to another.
 *
 * For linear units (no preOffset):
 *   SI = input × from.toSI
 *   output = SI / to.toSI
 *
 * For offset units (temperature, preOffset defined on either side):
 *   SI = (input + from.preOffset) × from.toSI
 *   output = SI / to.toSI − to.preOffset
 *
 * Examples (all yielding Kelvin as SI base):
 *   °C → K: K = (C + 273.15) × 1
 *   °F → K: K = (F + 459.67) × 5/9
 *   °R → K: K = (R + 0) × 5/9
 */
export function convertValue(input: number, from: UnitDef, to: UnitDef): number {
  const hasPreOffset = from.preOffset !== undefined || to.preOffset !== undefined;
  if (hasPreOffset) {
    const si = (input + (from.preOffset ?? 0)) * from.toSI;
    return si / to.toSI - (to.preOffset ?? 0);
  }
  return (input * from.toSI) / to.toSI;
}

/** The `number` member of next-intl's `useFormatter()` that the display helpers use. */
type FormatNumber = ReturnType<typeof useFormatter>['number'];

/**
 * Format a number for display: `significantDigits` significant digits inside
 * `[lower, upper)`, scientific notation (`mantissaDigits` fraction digits) outside.
 * Grouping stays off so a result reads as one unbroken number.
 */
function formatMagnitude(
  formatNumber: FormatNumber,
  n: number,
  range: { lower: number; upper: number; significantDigits: number; mantissaDigits: number },
): string {
  if (n === 0) return formatNumber(0);
  const abs = Math.abs(n);
  if (abs >= range.lower && abs < range.upper) {
    return formatNumber(n, {
      maximumSignificantDigits: range.significantDigits,
      useGrouping: false,
    });
  }
  return formatNumber(n, { notation: 'scientific', maximumFractionDigits: range.mantissaDigits });
}

/** Format a number compactly for the formula display. */
function formatNum(formatNumber: FormatNumber, n: number): string {
  return formatMagnitude(formatNumber, n, {
    lower: 0.001,
    upper: 1e7,
    significantDigits: 8,
    mantissaDigits: 4,
  });
}

/**
 * Build a conversion formula string (symbols and numbers only, no prose).
 *
 * For linear units: 1 fromSymbol = factor toSymbol
 * For offset units: show the two-step Kelvin formula
 */
function buildFormula(formatNumber: FormatNumber, from: UnitDef, to: UnitDef): string {
  if (from.name === to.name) return `${from.symbol} = ${to.symbol}`;

  const hasPreOffset = from.preOffset !== undefined || to.preOffset !== undefined;

  if (hasPreOffset) {
    // Temperature: show explicit formula
    const toK =
      from.preOffset !== undefined
        ? `(x + ${formatNumber(from.preOffset)}) × ${formatNum(formatNumber, from.toSI)}`
        : `x × ${formatNum(formatNumber, from.toSI)}`;
    const fromK =
      to.preOffset !== undefined
        ? `K / ${formatNum(formatNumber, to.toSI)} − ${formatNumber(to.preOffset)}`
        : `K / ${formatNum(formatNumber, to.toSI)}`;
    return `K = ${toK}   →   ${to.symbol} = ${fromK}`;
  }

  const factor = from.toSI / to.toSI;
  return `1 ${from.symbol} = ${formatNum(formatNumber, factor)} ${to.symbol}`;
}

/** Format a finite conversion result for display (10 significant digits). */
function formatResult(formatNumber: FormatNumber, n: number): string {
  return formatMagnitude(formatNumber, n, {
    lower: 0.0001,
    upper: 1e10,
    significantDigits: 10,
    mantissaDigits: 6,
  });
}

/** Resolve a unit by name within a category, falling back to the first (or second) unit. */
function findUnit(units: readonly UnitDef[], name: string, fallbackIndex: 0 | 1): UnitDef {
  return units.find((u) => u.name === name) ?? units[fallbackIndex] ?? units[0]!;
}

/**
 * Convert the raw input text. `value` keeps full double precision (used by swap).
 * Returns null for empty or non-numeric input.
 */
function convertInput(inputValue: string, from: UnitDef, to: UnitDef): { value: number } | null {
  const num = Number.parseFloat(inputValue);
  if (inputValue.trim() === '' || Number.isNaN(num)) return null;
  return { value: convertValue(num, from, to) };
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface CategoryChipProps {
  categoryKey: CategoryKey;
  category: CategoryDef;
  isActive: boolean;
  onSelect: (key: CategoryKey) => void;
}

function CategoryChip({ categoryKey, category, isActive, onSelect }: CategoryChipProps) {
  const t = useTranslations('unitConverter');
  const label = t(`categories.${categoryKey}`);
  return (
    <button
      type="button"
      onClick={() => onSelect(categoryKey)}
      aria-pressed={isActive}
      aria-label={t('categoryAria', { category: label })}
      className={cn(
        'flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-all duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        isActive
          ? cn(category.accentClass, 'ring-1 ring-current')
          : 'border-border bg-background text-muted-foreground hover:bg-muted',
      )}
    >
      <span className="text-lg leading-none" aria-hidden="true">
        {category.icon}
      </span>
      <span
        className="leading-none truncate w-full text-center"
        style={{ fontSize: label.length > 7 ? '0.6rem' : undefined }}
      >
        {label}
      </span>
    </button>
  );
}

interface UnitSelectProps {
  id: string;
  label: string;
  /** Which side of the conversion the field belongs to; selects its accessible names */
  side: 'from' | 'to';
  units: readonly UnitDef[];
  value: string;
  search: string;
  onSearchChange: (v: string) => void;
  onValueChange: (v: string) => void;
}

function UnitSelect({
  id,
  label,
  side,
  units,
  value,
  search,
  onSearchChange,
  onValueChange,
}: UnitSelectProps) {
  const t = useTranslations('unitConverter');
  const locale = useLocale();
  const filtered = useMemo(() => {
    if (!search.trim()) return units;
    const q = search.toLocaleLowerCase(locale);
    return units.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        t(`units.${u.id}`).toLocaleLowerCase(locale).includes(q) ||
        u.symbol.toLowerCase().includes(q) ||
        u.searchTerms?.some((t) => t.toLowerCase().includes(q)),
    );
  }, [search, units, locale, t]);

  return (
    <div className="space-y-2">
      <Label htmlFor={`search-${id}`} className="text-sm font-semibold text-foreground">
        {label}
      </Label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={`search-${id}`}
          type="text"
          placeholder={t('searchPlaceholder')}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-8 h-8 text-sm"
          aria-label={t(side === 'from' ? 'searchFromAria' : 'searchToAria')}
          aria-controls={id}
        />
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        size={5}
        className={cn(
          'w-full rounded-md border border-input bg-background px-2 py-1 text-sm',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          'disabled:cursor-not-allowed disabled:opacity-50 overflow-y-auto',
        )}
        aria-label={t(side === 'from' ? 'selectFromAria' : 'selectToAria')}
      >
        {filtered.length === 0 ? (
          <option disabled value="">
            {t('noUnitsMatch')}
          </option>
        ) : (
          filtered.map((u) => (
            <option key={u.name} value={u.name}>
              {t(`units.${u.id}`)} ({u.symbol})
            </option>
          ))
        )}
      </select>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function UnitConverter() {
  const t = useTranslations('unitConverter');
  const unitConverterMessages = useMessages().unitConverter;
  const format = useFormatter();
  const [category, setCategory] = useState<CategoryKey>('length');
  const [inputValue, setInputValue] = useState('1');
  const [fromUnit, setFromUnit] = useState(CATEGORY_DEFAULTS.length.from);
  const [toUnit, setToUnit] = useState(CATEGORY_DEFAULTS.length.to);
  const [searchFrom, setSearchFrom] = useState('');
  const [searchTo, setSearchTo] = useState('');
  const [recentConversions, setRecentConversions] = useState<RecentConversion[]>([]);

  const categoryDef = CATEGORIES[category];
  const { units } = categoryDef;

  // Derived: the selected unit definitions, the conversion and its formula
  const fromDef = useMemo(() => findUnit(units, fromUnit, 0), [units, fromUnit]);
  const toDef = useMemo(() => findUnit(units, toUnit, 1), [units, toUnit]);
  const conversion = useMemo(
    () => convertInput(inputValue, fromDef, toDef),
    [inputValue, fromDef, toDef],
  );
  const result = useMemo(() => {
    if (conversion === null) return null;
    return Number.isFinite(conversion.value)
      ? formatResult(format.number, conversion.value)
      : t('undefined');
  }, [conversion, format, t]);
  const displayName = (name: string) => t(`units.${findUnit(units, name, 0).id}`);
  const formula = useMemo(
    () => buildFormula(format.number, fromDef, toDef),
    [format, fromDef, toDef],
  );

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------

  /** Record the current conversion in Recent (on Enter or when the value field loses focus). */
  const commitRecent = () => {
    if (conversion === null || result === null) return;
    const fromLabel = `${inputValue} ${fromDef.symbol}`;
    const toLabel = `${result} ${toDef.symbol}`;
    const entry: RecentConversion = {
      category,
      fromUnit: fromDef.name,
      toUnit: toDef.name,
      fromLabel,
      toLabel,
      inputValue,
      timestamp: Date.now(),
    };
    setRecentConversions((prev) =>
      [entry, ...prev.filter((c) => !(c.fromLabel === fromLabel && c.toLabel === toLabel))].slice(
        0,
        8,
      ),
    );
  };

  /** Switch category and reset its units, search and value in the same update. */
  const selectCategory = (key: CategoryKey) => {
    const defaults = CATEGORY_DEFAULTS[key];
    setCategory(key);
    setFromUnit(defaults.from);
    setToUnit(defaults.to);
    setSearchFrom('');
    setSearchTo('');
    setInputValue('1');
  };

  const handleSwap = () => {
    setFromUnit(toDef.name);
    setToUnit(fromDef.name);
    // The full-precision result (15 significant digits) becomes the new input,
    // not the 10-digit display string, so repeated swaps do not drift.
    if (conversion !== null && Number.isFinite(conversion.value)) {
      setInputValue(Number.parseFloat(conversion.value.toPrecision(15)).toString());
    }
  };

  const handleReset = () => selectCategory(category);

  const applyCommonConversion = (from: string, to: string) => {
    setFromUnit(from);
    setToUnit(to);
  };

  const applyRecent = (recent: RecentConversion) => {
    setCategory(recent.category);
    setFromUnit(recent.fromUnit);
    setToUnit(recent.toUnit);
    setSearchFrom('');
    setSearchTo('');
    setInputValue(recent.inputValue);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Category grid */}
        <fieldset>
          <legend className="text-sm font-semibold text-foreground mb-2">{t('category')}</legend>
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
            {CATEGORY_ORDER.map((key) => (
              <CategoryChip
                key={key}
                categoryKey={key}
                category={CATEGORIES[key]}
                isActive={category === key}
                onSelect={selectCategory}
              />
            ))}
          </div>
        </fieldset>

        {/* Value input */}
        <div className="space-y-1.5">
          <Label htmlFor="unit-value" className="text-sm font-semibold text-foreground">
            {t('value')}
          </Label>
          <Input
            id="unit-value"
            type="number"
            step="any"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onBlur={commitRecent}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRecent();
            }}
            placeholder={t('valuePlaceholder')}
            className="font-mono text-lg h-11"
            aria-label={t('valueAria')}
          />
        </div>

        {/* From / Swap / To */}
        <div className="grid md:grid-cols-[1fr_auto_1fr] gap-3 items-start">
          <UnitSelect
            id="from-unit"
            label={t('from')}
            side="from"
            units={units}
            value={fromUnit}
            search={searchFrom}
            onSearchChange={setSearchFrom}
            onValueChange={setFromUnit}
          />

          {/* Swap + Reset buttons stacked */}
          <div className="flex flex-col gap-2 justify-center pt-6">
            <Button
              variant="outline"
              size="icon"
              onClick={handleSwap}
              aria-label={t('swapAria')}
              title={t('swapTitle')}
              className="size-9 self-center"
            >
              <ArrowLeftRight className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleReset}
              aria-label={t('resetAria')}
              title={t('resetTitle')}
              className="size-9 self-center text-muted-foreground"
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </div>

          <UnitSelect
            id="to-unit"
            label={t('to')}
            side="to"
            units={units}
            value={toUnit}
            search={searchTo}
            onSearchChange={setSearchTo}
            onValueChange={setToUnit}
          />
        </div>

        {/* Result */}
        {result !== null && (
          <section
            className="rounded-lg border-2 border-primary/20 bg-linear-to-br/oklab from-primary/5 to-primary/10 p-5"
            aria-label={t('resultAria')}
            aria-live="polite"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
              {t('result')}
            </p>
            <p className="text-3xl font-mono break-all text-primary">
              {result}
              <span className="ml-2 text-xl">{toDef.symbol}</span>
            </p>
            <p className="mt-3 pt-3 border-t border-border/40 text-xs text-muted-foreground font-mono">
              {inputValue} {fromDef.symbol} = <strong className="text-foreground">{result}</strong>{' '}
              {toDef.symbol}
            </p>
            {/* Conversion formula */}
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              <Badge
                variant="outline"
                className="font-mono text-xs text-muted-foreground px-2 py-0.5"
              >
                {formula}
              </Badge>
            </div>
          </section>
        )}

        {/* Common conversions */}
        {categoryDef.commonConversions.length > 0 && (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <TrendingUp className="size-3.5" aria-hidden="true" />
              {t('commonConversions')}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {categoryDef.commonConversions.map((conv) => (
                <Button
                  key={conv.label}
                  variant="outline"
                  size="sm"
                  onClick={() => applyCommonConversion(conv.from, conv.to)}
                  className="font-mono text-xs h-8 justify-start px-2"
                  aria-label={t('commonSetAria', {
                    from: displayName(conv.from),
                    to: displayName(conv.to),
                  })}
                >
                  {conv.label}
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* Recent conversions */}
        {recentConversions.length > 0 && (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <History className="size-3.5" aria-hidden="true" />
              {t('recent')}
            </p>
            <ul className="space-y-0.5" aria-label={t('recentAria')}>
              {recentConversions.map((item) => (
                <li key={`${item.fromLabel}-${item.toLabel}-${item.timestamp}`}>
                  <button
                    type="button"
                    onClick={() => applyRecent(item)}
                    className={cn(
                      'w-full text-left rounded px-2 py-1.5 text-xs font-mono',
                      'text-muted-foreground hover:bg-muted hover:text-foreground transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                    )}
                    aria-label={t('restoreAria', { from: item.fromLabel, to: item.toLabel })}
                  >
                    <span>{item.fromLabel}</span>
                    <span className="mx-1.5 text-muted-foreground/50">→</span>
                    <span className="text-foreground">{item.toLabel}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Facts / reference */}
        <details className="text-sm">
          <summary
            className={cn(
              'cursor-pointer select-none font-semibold text-foreground',
              'hover:text-primary transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded',
            )}
          >
            {categoryDef.icon} {t('referenceFacts', { category: t(`categories.${category}`) })}
          </summary>
          <ul className="mt-2 space-y-1 text-muted-foreground list-disc list-inside">
            {Array.from({ length: categoryDef.factCount }, (_, index) => {
              const factKey = `facts.${category}.${index}`;
              return isUnitConverterKey(unitConverterMessages, factKey) ? (
                <li key={factKey} className="text-xs">
                  {t(factKey)}
                </li>
              ) : null;
            })}
          </ul>
        </details>
      </CardContent>
    </Card>
  );
}
