import { describe, expect, it } from 'vitest';
import { analyzeGame } from './analyze';
import { PRESETS_2x2, PRESETS_3x3, type Preset } from './presets';

function preset(key: Preset['key']): Preset {
  const found = [...PRESETS_2x2, ...PRESETS_3x3].find((p) => p.key === key);
  if (!found) throw new Error(`missing preset ${key}`);
  return found;
}

/** Pure Nash equilibria of a preset, named by its strategy labels as `row/col`. */
function equilibriumLabels(key: Preset['key']): string[] {
  const p = preset(key);
  return analyzeGame(p.matrix).nashEquilibria.map(
    (eq) => `${p.rowLabels[eq.player1]}/${p.colLabels[eq.player2]}`,
  );
}

/**
 * Independent check of a mixed equilibrium: each player's pure strategies earn the same
 * expected payoff against the opponent's mix (the indifference condition). `digits` is the
 * `toBeCloseTo` precision; payoffs in the millions need fewer decimal digits for the same
 * relative accuracy.
 */
function expectIndifferent(matrix: number[][][], p: number, q: number, digits = 10) {
  const pay = (r: number, c: number, player: 0 | 1) => matrix[r]?.[c]?.[player] ?? Number.NaN;
  const row0 = pay(0, 0, 0) * q + pay(0, 1, 0) * (1 - q);
  const row1 = pay(1, 0, 0) * q + pay(1, 1, 0) * (1 - q);
  const col0 = pay(0, 0, 1) * p + pay(1, 0, 1) * (1 - p);
  const col1 = pay(0, 1, 1) * p + pay(1, 1, 1) * (1 - p);
  expect(row0).toBeCloseTo(row1, digits);
  expect(col0).toBeCloseTo(col1, digits);
}

describe('analyzeGame — dominated strategies (IESDS)', () => {
  it("eliminates Cooperate for both players in the Prisoner's Dilemma", () => {
    const result = analyzeGame(preset('prisoners-dilemma').matrix);
    expect(result.dominatedStrategies).toEqual({ player1: [0], player2: [0] });
  });

  it('eliminates nothing in Rock-Paper-Scissors', () => {
    const result = analyzeGame(preset('rock-paper-scissors').matrix);
    expect(result.dominatedStrategies).toEqual({ player1: [], player2: [] });
  });

  it('reports iterated eliminations by their original strategy index', () => {
    // Row 2 strictly dominates rows 0 and 1, which are removed in turn (row 1 is index 0 of the
    // reduced game, so reduced indices would read [0, 0]); with only row 2 left, column 0
    // dominates column 1.
    const matrix = [
      [
        [0, 0],
        [0, 1],
      ],
      [
        [2, 0],
        [1, 1],
      ],
      [
        [3, 5],
        [2, 0],
      ],
    ];
    const result = analyzeGame(matrix);
    expect(result.dominatedStrategies).toEqual({ player1: [0, 1], player2: [1] });
  });
});

describe('analyzeGame — mixed-strategy equilibrium', () => {
  it('finds the 50/50 mix in Matching Pennies, which has no pure equilibrium', () => {
    const { matrix } = preset('matching-pennies');
    const result = analyzeGame(matrix);
    expect(result.nashEquilibria).toEqual([]);
    expect(result.mixedEquilibrium).not.toBeNull();
    const mixed = result.mixedEquilibrium!;
    expect(mixed.player1[0]).toBeCloseTo(0.5, 12);
    expect(mixed.player2[0]).toBeCloseTo(0.5, 12);
    expect(mixed.payoffs[0]).toBeCloseTo(0, 12);
    expect(mixed.payoffs[1]).toBeCloseTo(0, 12);
    expectIndifferent(matrix, mixed.player1[0], mixed.player2[0]);
  });

  it('finds p = 2/3, q = 1/3 with payoffs (2/3, 2/3) in the Battle of the Sexes', () => {
    // Closed form: P1 mixes so P2 is indifferent, p = (b22 - b21) / (b11 - b21 - b12 + b22) = 2/3,
    // and P2 mixes so P1 is indifferent, q = (a22 - a12) / (a11 - a12 - a21 + a22) = 1/3.
    const { matrix } = preset('battle-of-sexes');
    const mixed = analyzeGame(matrix).mixedEquilibrium!;
    expect(mixed.player1[0]).toBeCloseTo(2 / 3, 12);
    expect(mixed.player1[1]).toBeCloseTo(1 / 3, 12);
    expect(mixed.player2[0]).toBeCloseTo(1 / 3, 12);
    expect(mixed.payoffs[0]).toBeCloseTo(2 / 3, 12);
    expect(mixed.payoffs[1]).toBeCloseTo(2 / 3, 12);
    expectIndifferent(matrix, mixed.player1[0], mixed.player2[0]);
  });

  it('accepts the mixed equilibrium of a game with payoffs in the millions', () => {
    // No pure equilibrium; closed form p = (b22 - b21) / (b11 - b21 - b12 + b22) = 0.12997658...,
    // q = (a22 - a12) / (a11 - a12 - a21 + a22) = 0.17675545...
    const matrix = [
      [
        [1780000, 8460000],
        [9910000, 1030000],
      ],
      [
        [8580000, 4760000],
        [8450000, 5870000],
      ],
    ];
    const result = analyzeGame(matrix);
    expect(result.nashEquilibria).toEqual([]);
    expect(result.mixedEquilibrium).not.toBeNull();
    const mixed = result.mixedEquilibrium!;
    expect(mixed.player1[0]).toBeCloseTo(0.12997658, 6);
    expect(mixed.player2[0]).toBeCloseTo(0.17675545, 6);
    // Expected payoffs near 8.5e6: 3 digits (5e-4) is a relative tolerance of about 6e-11.
    expectIndifferent(matrix, mixed.player1[0], mixed.player2[0], 3);
  });

  it('reports no mixed equilibrium when a strictly dominant strategy exists', () => {
    expect(analyzeGame(preset('prisoners-dilemma').matrix).mixedEquilibrium).toBeNull();
    expect(analyzeGame(preset('deadlock').matrix).mixedEquilibrium).toBeNull();
  });

  it('reports no mixed equilibrium when the indifference system is singular', () => {
    // P1's payoff gap between rows is the same for both columns (denominator 0), so no q makes
    // P1 indifferent; row 0 strictly dominates and the only equilibrium is pure.
    const matrix = [
      [
        [2, 1],
        [3, 0],
      ],
      [
        [1, 0],
        [2, 1],
      ],
    ];
    expect(analyzeGame(matrix).mixedEquilibrium).toBeNull();
  });

  it('does not compute a mixed equilibrium for 3x3 games', () => {
    expect(analyzeGame(preset('rock-paper-scissors').matrix).mixedEquilibrium).toBeNull();
  });
});

describe('2x2 presets — Nash equilibria named by their strategy labels', () => {
  it.each([
    ['prisoners-dilemma', ['defect/defect']],
    ['battle-of-sexes', ['opera/opera', 'football/football']],
    ['chicken-game', ['straight/swerve', 'swerve/straight']],
    ['stag-hunt', ['stag/stag', 'hare/hare']],
    ['matching-pennies', []],
    ['hawk-dove', ['hawk/dove', 'dove/hawk']],
    ['coordination', ['optionA/optionA', 'optionB/optionB']],
    ['deadlock', ['defect/defect']],
    ['hero-game', ['volunteer/freeRide', 'freeRide/volunteer']],
    ['assurance-game', ['cooperate/cooperate', 'defect/defect']],
  ] as const)('%s', (key, expected) => {
    expect(equilibriumLabels(key)).toEqual(expected);
  });

  it('Deadlock has the deadlock payoff order DC > DD > CC > CD for both players', () => {
    const p = preset('deadlock');
    const [c, d] = [p.rowLabels.indexOf('cooperate'), p.rowLabels.indexOf('defect')];
    const p1 = (r: number, col: number) => p.matrix[r]?.[col]?.[0] ?? Number.NaN;
    const p2 = (r: number, col: number) => p.matrix[r]?.[col]?.[1] ?? Number.NaN;
    expect(p1(d, c)).toBeGreaterThan(p1(d, d));
    expect(p1(d, d)).toBeGreaterThan(p1(c, c));
    expect(p1(c, c)).toBeGreaterThan(p1(c, d));
    expect(p2(c, d)).toBeGreaterThan(p2(d, d));
    expect(p2(d, d)).toBeGreaterThan(p2(c, c));
    expect(p2(c, c)).toBeGreaterThan(p2(d, c));
  });

  it('every preset labels each of its rows and columns', () => {
    for (const p of [...PRESETS_2x2, ...PRESETS_3x3]) {
      expect(p.rowLabels).toHaveLength(p.size);
      expect(p.colLabels).toHaveLength(p.size);
      expect(p.matrix).toHaveLength(p.size);
    }
  });
});
