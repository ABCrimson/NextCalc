import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { UnitConverter } from './unit-converter';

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

function recentItems() {
  const list = screen.queryByRole('list', { name: 'Recent conversions' });
  return list
    ? within(list)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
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
    ['energy', 'electronvolt', 'joule', '1', '1.602177e-19J'], // SI 2019 exact
    ['force', 'pound-force', 'newton', '1000', '4448.221615N'], // 0.45359237 × 9.80665
    ['pressure', 'psi', 'pascal', '1', '6894.757293Pa'], // lbf / in²
    ['volume', 'gallon (US)', 'liter', '1', '3.785411784L'], // 231 in³
    ['volume', 'fluid ounce (US)', 'milliliter', '128', '3785.411784mL'], // 1/128 gal
  ])('%s: %s %s → %s', async (category, from, to, input, expected) => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    const label = category[0]!.toUpperCase() + category.slice(1);
    await user.click(screen.getByRole('button', { name: `${label} conversions` }));
    await user.selectOptions(unitSelect('from'), from);
    await user.selectOptions(unitSelect('to'), to);
    await user.clear(valueInput());
    await user.type(valueInput(), input);
    expect(resultText()).toBe(expected);
  });
});

describe('UnitConverter recent conversions', () => {
  it('records one entry per committed value, not one per keystroke', async () => {
    const user = userEvent.setup();
    render(<UnitConverter />);
    await user.clear(valueInput());
    await user.type(valueInput(), '123{Enter}');
    expect(recentItems()).toEqual(['Restore: 123 m to 403.5433071 ft']);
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

    await user.click(screen.getByRole('button', { name: 'Restore: 5 m to 16.40419948 ft' }));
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
