/**
 * Engine failures reach the user as translated keys; the engine's English
 * message appears only inside a collapsed "technical details" disclosure.
 * The global next-intl mock echoes keys.
 */

import { fitModel, parseTildeModel, type TildeModelErrorCode } from '@nextcalc/math-engine/stats';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataRegressionTab } from './DataRegressionTab';
import { FitStatsPanel } from './FitStatsPanel';
import { invalidModelReasonKey, PARSE_ERROR_KEYS } from './regression-errors';

vi.mock('@/components/plots/Plot2D', () => ({
  Plot2D: () => <canvas data-testid="plot2d" />,
}));

const COLUMNS = ['x1', 'y1'];

/** One input per parse failure code the engine can report. */
const PARSE_CASES: ReadonlyArray<readonly [TildeModelErrorCode, string]> = [
  ['no-tilde', 'y1 a*x1'],
  ['multiple-tildes', 'y1 ~ a ~ b'],
  ['invalid-dependent', 'z ~ a*x1'],
  ['parse-error', 'y1 ~ a*('],
  ['no-parameters', 'y1 ~ x1'],
];

describe('regression error keys', () => {
  it.each(PARSE_CASES)('maps the engine code %s to its key', (code, input) => {
    const parsed = parseTildeModel(input, COLUMNS);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.code).toBe(code);
    expect(PARSE_ERROR_KEYS[parsed.code]).toMatch(/^errors\./);
  });

  it('maps reserved-name-collision', () => {
    const parsed = parseTildeModel('y ~ a*e', ['e', 'y']);
    expect(parsed.ok === false && parsed.code).toBe('reserved-name-collision');
  });

  it('derives the reason of an invalid-model fit failure from the parse code', () => {
    const fit = fitModel({ x1: [1, 2, 3], y1: [1, 2, 3] }, 'y1 x1');
    expect(fit.ok).toBe(false);
    if (fit.ok) return;
    expect(invalidModelReasonKey(fit)).toBe('errors.noTilde');
  });

  it('has no reason for statuses other than invalid-model', () => {
    expect(invalidModelReasonKey({ status: 'singular' })).toBeNull();
  });
});

describe('FitStatsPanel failure', () => {
  it('shows the translated reason first and the raw message only in a details disclosure', () => {
    const fit = fitModel({ x1: [1, 2, 3], y1: [1, 2, 3] }, 'y1 x1');
    render(<FitStatsPanel fit={fit} showResiduals={false} onToggleResiduals={vi.fn()} />);

    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('status.invalidModel')).toBeInTheDocument();
    expect(within(alert).getByText('errors.noTilde')).toBeInTheDocument();
    const rawMessage = within(alert).getByText(/must contain a "~"/);
    expect(rawMessage.closest('details')).not.toBeNull();
    expect(rawMessage).toHaveAttribute('lang', 'en');
  });

  it('shows a non-differentiable model with its own reason', () => {
    render(
      <FitStatsPanel
        fit={{ ok: false, status: 'invalid-model', message: 'Model is not differentiable' }}
        showResiduals={false}
        onToggleResiduals={vi.fn()}
      />,
    );
    expect(screen.getByText('errors.notDifferentiable')).toBeInTheDocument();
  });
});

describe('DataRegressionTab failures', () => {
  it('translates a live parse error in the model input', () => {
    render(<DataRegressionTab />);
    fireEvent.change(screen.getByLabelText('modelLabel'), { target: { value: 'y1 ~ a*(' } });

    expect(screen.getAllByText('errors.parseError').length).toBeGreaterThan(0);
  });

  it('translates the duplicate-column failure and shows no raw detail', async () => {
    render(<DataRegressionTab />);
    const headers = screen.getAllByLabelText('columnName');
    const second = headers[1];
    if (!second) throw new Error('column header input not found');
    fireEvent.change(second, { target: { value: 'x1' } });
    fireEvent.change(screen.getByLabelText('modelLabel'), { target: { value: 'x1 ~ m*x1 + b' } });

    const reason = await screen.findByText('errors.duplicateColumns');
    const alert = reason.closest('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(screen.getByText('status.invalidModel')).toBeInTheDocument();
    expect(alert?.querySelector('details')).toBeNull();
  });
});
