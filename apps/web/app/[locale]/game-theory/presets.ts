/**
 * Classic two-player normal-form games offered as presets on the game-theory page.
 *
 * Names and descriptions resolve by id from `gameTheory.presetInfo.<key>.label|description`.
 *
 * Every matrix is indexed `[row][column] = [player1Payoff, player2Payoff]`; `rowLabels` and
 * `colLabels` name each strategy by its `gameTheory.strategy.*` message key, in index order.
 */

export type PresetKey2x2 =
  | 'prisoners-dilemma'
  | 'battle-of-sexes'
  | 'chicken-game'
  | 'stag-hunt'
  | 'matching-pennies'
  | 'hawk-dove'
  | 'coordination'
  | 'deadlock'
  | 'hero-game'
  | 'assurance-game';

export type PresetKey3x3 =
  | 'rock-paper-scissors'
  | 'extended-matching-pennies'
  | 'three-strategy-coordination'
  | 'voting-game'
  | 'market-entry'
  | 'traffic-light'
  | 'resource-allocation'
  | 'auction'
  | 'signaling'
  | 'election';

export type PresetKey = PresetKey2x2 | PresetKey3x3;

export type StrategyKey =
  | 'cooperate'
  | 'defect'
  | 'opera'
  | 'football'
  | 'straight'
  | 'swerve'
  | 'stag'
  | 'hare'
  | 'heads'
  | 'tails'
  | 'hawk'
  | 'dove'
  | 'optionA'
  | 'optionB'
  | 'volunteer'
  | 'freeRide'
  | 'rock'
  | 'paper'
  | 'scissors'
  | 'strategyA'
  | 'strategyB'
  | 'strategyC';

export interface Preset {
  key: PresetKey;
  matrix: number[][][];
  size: 2 | 3;
  rowLabels: StrategyKey[];
  colLabels: StrategyKey[];
}

export const PRESETS_2x2: Preset[] = [
  {
    key: 'prisoners-dilemma',
    matrix: [
      [
        [3, 3],
        [0, 5],
      ],
      [
        [5, 0],
        [1, 1],
      ],
    ],
    size: 2,
    rowLabels: ['cooperate', 'defect'],
    colLabels: ['cooperate', 'defect'],
  },
  {
    key: 'battle-of-sexes',
    matrix: [
      [
        [2, 1],
        [0, 0],
      ],
      [
        [0, 0],
        [1, 2],
      ],
    ],
    size: 2,
    rowLabels: ['opera', 'football'],
    colLabels: ['opera', 'football'],
  },
  {
    key: 'chicken-game',
    matrix: [
      [
        [0, 0],
        [3, 1],
      ],
      [
        [1, 3],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['straight', 'swerve'],
    colLabels: ['straight', 'swerve'],
  },
  {
    key: 'stag-hunt',
    matrix: [
      [
        [4, 4],
        [0, 3],
      ],
      [
        [3, 0],
        [3, 3],
      ],
    ],
    size: 2,
    rowLabels: ['stag', 'hare'],
    colLabels: ['stag', 'hare'],
  },
  {
    key: 'matching-pennies',
    matrix: [
      [
        [1, -1],
        [-1, 1],
      ],
      [
        [-1, 1],
        [1, -1],
      ],
    ],
    size: 2,
    rowLabels: ['heads', 'tails'],
    colLabels: ['heads', 'tails'],
  },
  {
    key: 'hawk-dove',
    matrix: [
      [
        [-1, -1],
        [4, 0],
      ],
      [
        [0, 4],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['hawk', 'dove'],
    colLabels: ['hawk', 'dove'],
  },
  {
    key: 'coordination',
    matrix: [
      [
        [2, 2],
        [0, 0],
      ],
      [
        [0, 0],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['optionA', 'optionB'],
    colLabels: ['optionA', 'optionB'],
  },
  {
    key: 'deadlock',
    // DC > DD > CC > CD: defecting dominates and, unlike the Prisoner's Dilemma, players also
    // prefer mutual defection to mutual cooperation.
    matrix: [
      [
        [1, 1],
        [0, 3],
      ],
      [
        [3, 0],
        [2, 2],
      ],
    ],
    size: 2,
    rowLabels: ['cooperate', 'defect'],
    colLabels: ['cooperate', 'defect'],
  },
  {
    key: 'hero-game',
    matrix: [
      [
        [3, 3],
        [1, 4],
      ],
      [
        [4, 1],
        [0, 0],
      ],
    ],
    size: 2,
    rowLabels: ['volunteer', 'freeRide'],
    colLabels: ['volunteer', 'freeRide'],
  },
  {
    key: 'assurance-game',
    matrix: [
      [
        [4, 4],
        [1, 2],
      ],
      [
        [2, 1],
        [3, 3],
      ],
    ],
    size: 2,
    rowLabels: ['cooperate', 'defect'],
    colLabels: ['cooperate', 'defect'],
  },
];

export const PRESETS_3x3: Preset[] = [
  {
    key: 'rock-paper-scissors',
    matrix: [
      [
        [0, 0],
        [-1, 1],
        [1, -1],
      ],
      [
        [1, -1],
        [0, 0],
        [-1, 1],
      ],
      [
        [-1, 1],
        [1, -1],
        [0, 0],
      ],
    ],
    size: 3,
    rowLabels: ['rock', 'paper', 'scissors'],
    colLabels: ['rock', 'paper', 'scissors'],
  },
  {
    key: 'extended-matching-pennies',
    matrix: [
      [
        [0, 0],
        [1, -1],
        [-1, 1],
      ],
      [
        [-1, 1],
        [0, 0],
        [1, -1],
      ],
      [
        [1, -1],
        [-1, 1],
        [0, 0],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'three-strategy-coordination',
    matrix: [
      [
        [4, 4],
        [0, 0],
        [0, 0],
      ],
      [
        [0, 0],
        [3, 3],
        [0, 0],
      ],
      [
        [0, 0],
        [0, 0],
        [2, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'voting-game',
    matrix: [
      [
        [3, 3],
        [1, 2],
        [0, 1],
      ],
      [
        [2, 1],
        [3, 3],
        [1, 2],
      ],
      [
        [1, 0],
        [2, 1],
        [3, 3],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'market-entry',
    matrix: [
      [
        [-2, -2],
        [2, 1],
        [3, 0],
      ],
      [
        [1, 2],
        [1, 1],
        [2, 0],
      ],
      [
        [0, 3],
        [0, 2],
        [2, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'traffic-light',
    matrix: [
      [
        [2, 2],
        [0, 3],
        [0, 1],
      ],
      [
        [3, 0],
        [-1, -1],
        [1, 0],
      ],
      [
        [1, 0],
        [0, 1],
        [1, 1],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'resource-allocation',
    matrix: [
      [
        [3, 2],
        [1, 3],
        [0, 1],
      ],
      [
        [2, 1],
        [3, 3],
        [1, 2],
      ],
      [
        [1, 0],
        [2, 1],
        [2, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'auction',
    matrix: [
      [
        [2, 0],
        [0, 3],
        [0, 2],
      ],
      [
        [3, 0],
        [1, 1],
        [0, 2],
      ],
      [
        [2, 0],
        [2, 0],
        [0, 0],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'signaling',
    matrix: [
      [
        [3, 3],
        [1, 1],
        [0, 2],
      ],
      [
        [2, 1],
        [2, 2],
        [1, 1],
      ],
      [
        [1, 0],
        [1, 1],
        [3, 3],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
  {
    key: 'election',
    matrix: [
      [
        [2, 1],
        [1, 2],
        [0, 1],
      ],
      [
        [2, 0],
        [2, 2],
        [2, 0],
      ],
      [
        [1, 0],
        [2, 1],
        [1, 2],
      ],
    ],
    size: 3,
    rowLabels: ['strategyA', 'strategyB', 'strategyC'],
    colLabels: ['strategyA', 'strategyB', 'strategyC'],
  },
];
