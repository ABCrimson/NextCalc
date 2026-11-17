import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AbstractIntlMessages } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { mergeMessages } from '@/i18n/merge-messages';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import {
  duplicateIds,
  readPanelSource,
  themeBlindColours,
  themeBlindSourceLines,
  unresolvedReferences,
} from './test-dom-audit';
import { CATEGORIES, type CategoryKey, convertValue, UnitConverter } from './unit-converter';

vi.unmock('next-intl');

/** Locales the converter ships a catalogue for. */
type Locale = 'en' | 'de' | 'ru' | 'es' | 'uk' | 'fr' | 'ja' | 'zh';

/** The shipped catalogue for a locale; non-English catalogues fall back to English per key. */
async function messagesFor(locale: Locale): Promise<AbstractIntlMessages> {
  const shipped = (await import(`../../messages/${locale}.json`)).default as AbstractIntlMessages;
  return locale === 'en' ? shipped : mergeMessages(en, shipped);
}

const messagesEn = await messagesFor('en');

function render(ui: Parameters<typeof renderWithIntl>[0]) {
  return renderWithIntl(ui, { messages: messagesEn });
}

function valueInput() {
  return screen.getByLabelText('Value to convert') as HTMLInputElement;
}

function unitSelect(label: 'from' | 'to') {
  return screen.getByLabelText(`Select ${label} unit`) as HTMLSelectElement;
}

function resultText() {
  return within(screen.getByRole('region', { name: 'Conversion result' }))
    .getAllByText(/\d/)[0]!
    .textContent?.replace(/\s+/g, ' ')
    .trim();
}

/** The restore descriptions of the recent-conversion buttons, in order. */
function recentItems() {
  const list = screen.queryByRole('list', { name: 'Recent conversions' });
  return list
    ? within(list)
        .getAllByRole('button')
        .map((b) => b.getAttribute('title'))
    : [];
}

describe('UnitConverter exact factors', () => {
  it('converts 1000 lb to exactly 453.59237 kg (1 lb = 0.45359237 kg)', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.click(screen.getByRole('button', { name: 'Mass conversions' }));
    await user.selectOptions(unitSelect('from'), 'pound');
    await user.selectOptions(unitSelect('to'), 'kilogram');
    await user.clear(valueInput());
    await user.type(valueInput(), '1000');
    expect(resultText()).toBe('453.59237kg');
  });

  it.each([
    ['speed', 'knot', 'km/hour', '1', '1.852km/h'], // 1 kn = 1852 m/h
    ['area', 'acre', 'sq meter', '1', '4046.856422m²'], // 43 560 ft² × 0.3048² m²
    ['energy', 'electronvolt', 'joule', '1', '1.602177E-19J'], // SI 2019 exact
    ['force', 'pound-force', 'newton', '1000', '4448.221615N'], // 0.45359237 × 9.80665
    ['pressure', 'psi', 'pascal', '1', '6894.757293Pa'], // lbf / in²
    ['volume', 'gallon (US)', 'liter', '1', '3.785411784L'], // 231 in³
    ['volume', 'fluid ounce (US)', 'milliliter', '128', '3785.411784mL'], // 1/128 gal
  ])('%s: %s %s → %s', async (category, from, to, input, expected) => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    const label = category.charAt(0).toUpperCase() + category.slice(1);
    await user.click(screen.getByRole('button', { name: `${label} conversions` }));
    await user.selectOptions(unitSelect('from'), from);
    await user.selectOptions(unitSelect('to'), to);
    await user.clear(valueInput());
    await user.type(valueInput(), input);
    expect(resultText()).toBe(expected);
  });
});

describe('UnitConverter common conversions', () => {
  it('names each common-conversion button by its visible label and describes the units', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    const button = screen.getByRole('button', { name: 'mi → km' });
    expect(button).not.toHaveAttribute('aria-label');
    expect(button).toHaveAccessibleDescription('Set mile to kilometer');

    await user.click(button);
    expect(unitSelect('from').value).toBe('mile');
    expect(unitSelect('to').value).toBe('kilometer');
  });
});

describe('UnitConverter recent conversions', () => {
  it('records one entry per committed value, not one per keystroke', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.clear(valueInput());
    await user.type(valueInput(), '123{Enter}');
    expect(recentItems()).toEqual(['Restore: 123 m to 403.5433071 ft']);
    // WCAG 2.5.3 Label in Name: the name is the visible "from → to" text.
    const item = screen.getByRole('button', { description: 'Restore: 123 m to 403.5433071 ft' });
    expect(item).not.toHaveAttribute('aria-label');
    expect(item).toHaveAccessibleName('123 m → 403.5433071 ft');
  });

  it('does not record a conversion with the previous category units after a category switch', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.click(screen.getByRole('button', { name: 'Mass conversions' }));
    expect(unitSelect('from').value).toBe('kilogram');
    expect(unitSelect('to').value).toBe('pound');
    for (const label of recentItems()) {
      expect(label).not.toMatch(/ m to | ft$/);
    }
  });

  it('restores the units and category of a recent entry, not only the number', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.clear(valueInput());
    await user.type(valueInput(), '5{Enter}');

    await user.click(screen.getByRole('button', { name: 'Mass conversions' }));
    await user.clear(valueInput());
    await user.type(valueInput(), '7');

    await user.click(screen.getByRole('button', { description: 'Restore: 5 m to 16.40419948 ft' }));
    expect(
      screen.getByRole('button', { name: 'Length conversions' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(unitSelect('from').value).toBe('meter');
    expect(unitSelect('to').value).toBe('foot');
    expect(valueInput().value).toBe('5');
  });
});

describe('UnitConverter search, symbols and swap', () => {
  it('lists the unit whose symbol matches exactly first for nm and kn', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.type(screen.getByLabelText('Search from units'), 'nm');
    expect(within(unitSelect('from')).getAllByRole('option')[0]!.textContent).toBe(
      'nanometer (nm)',
    );

    await user.click(screen.getByRole('button', { name: 'Speed conversions' }));
    await user.type(screen.getByLabelText('Search from units'), 'kn');
    expect(
      within(unitSelect('from'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['knot (kn)']);

    await user.click(screen.getByRole('button', { name: 'Force conversions' }));
    await user.type(screen.getByLabelText('Search from units'), 'kn');
    expect(
      within(unitSelect('from'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['kilonewton (kN)']);
  });

  it('uses the SI kilobyte symbol kB', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.click(screen.getByRole('button', { name: 'Data conversions' }));
    expect(within(unitSelect('from')).getByRole('option', { name: 'kilobyte (kB)' })).toBeTruthy();
  });

  it('swaps with the unrounded value instead of the 10-digit display string', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.clear(valueInput());
    await user.type(valueInput(), '1');
    await user.selectOptions(unitSelect('from'), 'inch');
    await user.selectOptions(unitSelect('to'), 'yard');
    // 1 in = 1/36 yd; the display rounds to 0.02777777778, the swap keeps 15 digits.
    expect(resultText()).toBe('0.02777777778yd');
    await user.click(screen.getByRole('button', { name: 'Swap from and to units' }));
    expect(valueInput().value).toBe('0.0277777777777778');
    expect(resultText()).toBe('1in');
  });
});

describe('convertValue round trips and anchors', () => {
  const values = [-1000, -1, 0, 1e-6, 1, 123.456, 1e9];
  const categoryKeys = Object.keys(CATEGORIES) as CategoryKey[];

  it.each(categoryKeys)(
    '%s: convert(convert(x, a, b), b, a) returns x for every ordered pair',
    (key) => {
      const { units } = CATEGORIES[key];
      for (const a of units) {
        for (const b of units) {
          for (const x of values) {
            const back = convertValue(convertValue(x, a, b), b, a);
            // 1e-9 relative, and 1e-9 absolute for values near zero
            const tolerance = 1e-9 * Math.max(1, Math.abs(x));
            expect(
              Math.abs(back - x),
              `${x} ${a.symbol} -> ${b.symbol} -> ${a.symbol}`,
            ).toBeLessThanOrEqual(tolerance);
          }
        }
      }
    },
  );

  function unit(key: CategoryKey, name: string) {
    const found = CATEGORIES[key].units.find((u) => u.name === name);
    if (found === undefined) throw new Error(`unit ${name} missing from ${key}`);
    return found;
  }

  it('0 degC = 32 degF = 273.15 K', () => {
    const c = unit('temperature', 'celsius');
    expect(convertValue(0, c, unit('temperature', 'fahrenheit'))).toBeCloseTo(32, 12);
    expect(convertValue(0, c, unit('temperature', 'kelvin'))).toBeCloseTo(273.15, 12);
  });

  it('100 degC = 212 degF and -40 degC = -40 degF', () => {
    const c = unit('temperature', 'celsius');
    const f = unit('temperature', 'fahrenheit');
    expect(convertValue(100, c, f)).toBeCloseTo(212, 12);
    expect(convertValue(-40, c, f)).toBeCloseTo(-40, 12);
  });

  it('1 mile = 1609.344 m and 1 lb = 0.45359237 kg', () => {
    expect(convertValue(1, unit('length', 'mile'), unit('length', 'meter'))).toBeCloseTo(
      1609.344,
      9,
    );
    expect(convertValue(1, unit('mass', 'pound'), unit('mass', 'kilogram'))).toBeCloseTo(
      0.45359237,
      12,
    );
  });
});

describe('UnitConverter localisation', () => {
  it('renders every category with a message for each unit and fact (no missing keys)', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    for (const key of Object.keys(CATEGORIES) as CategoryKey[]) {
      const label = key.charAt(0).toUpperCase() + key.slice(1);
      await user.click(screen.getByRole('button', { name: `${label} conversions` }));
      expect(within(unitSelect('from')).getAllByRole('option')).toHaveLength(
        CATEGORIES[key].units.length,
      );
    }
  });

  it('translates labels and units and formats the result with the active locale', async () => {
    const messages = await messagesFor('de');
    const user = userEvent.setup();
    renderWithIntl(<UnitConverter />, { locale: 'de', messages });
    expect(screen.getByRole('button', { name: 'Umrechnungen: Länge' })).toBeTruthy();
    expect(
      within(screen.getByLabelText('Ausgangseinheit auswählen')).getByRole('option', {
        name: 'Meter (m)',
      }),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Umrechnungsergebnis' })).getAllByText(
        /3,280839895/,
      ).length,
    ).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Umrechnungen: Temperatur' }));
    expect(
      within(screen.getByLabelText('Ausgangseinheit auswählen')).getByRole('option', {
        name: 'Grad Celsius (°C)',
      }),
    ).toBeTruthy();
  });

  it('finds a unit by its translated name', async () => {
    const messages = await messagesFor('de');
    const user = userEvent.setup();
    renderWithIntl(<UnitConverter />, { locale: 'de', messages });
    await user.type(screen.getByLabelText('Ausgangseinheiten suchen'), 'seemeile');
    expect(
      within(screen.getByLabelText('Ausgangseinheit auswählen'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Seemeile (nmi)']);
  });
});

describe('UnitConverter on a page with another instance', () => {
  it('shares no DOM id and resolves every label and control reference inside its own instance', () => {
    const { container } = render(
      <>
        <section aria-label="first">
          <UnitConverter />
        </section>
        <section aria-label="second">
          <UnitConverter />
        </section>
      </>,
    );
    expect(duplicateIds(container)).toEqual([]);
    for (const name of ['first', 'second']) {
      const instance = screen.getByRole('region', { name });
      expect(unresolvedReferences(instance)).toEqual([]);
      expect(within(instance).getByLabelText('Value to convert')).toBeTruthy();
    }
  });

  it('marks the selected category with aria-pressed and one neutral class set, in no palette colour', async () => {
    const user = userEvent.setup();
    const { container } = render(<UnitConverter />);
    for (const key of Object.keys(CATEGORIES) as CategoryKey[]) {
      const label = key.charAt(0).toUpperCase() + key.slice(1);
      const chip = screen.getByRole('button', { name: `${label} conversions` });
      await user.click(chip);
      expect(chip.getAttribute('aria-pressed')).toBe('true');
      expect(chip.className).toContain('border-foreground bg-muted text-foreground');
      expect(chip.className).not.toMatch(/-(?:[a-z]+)-\d{2,3}\b/);
      expect(themeBlindColours(container)).toEqual([]);
    }
    expect(Object.values(CATEGORIES).some((c) => 'accentClass' in c)).toBe(false);
  });

  it('holds no dark-only or pale colour literal in its source', () => {
    expect(themeBlindSourceLines(readPanelSource('unit-converter.tsx'))).toEqual([]);
  });
});
