# @nextcalc/types

Shared TypeScript types and Zod schemas used across the monorepo -- the calculator's state shape and the stored worksheet cell shape, consumed by `apps/web`, `packages/graphql` and `packages/database`. `packages/graphql` imports the worksheet cell schema (`MAX_WORKSHEET_CELLS`, `parseStoredWorksheetCells`) at runtime for input validation; `packages/database` uses the cell types in its seed scripts.

## Contents

`src/index.ts` re-exports `src/calculator.ts` and `src/worksheet.ts` (the worksheet cell schemas, `worksheetJsonReplacer` and related helpers). The calculator exports:

- `AngleMode` -- `'deg' | 'rad'`
- `ComputeMode` -- `'exact' | 'approximate'`
- `CalculatorState` -- shape of the calculator's persisted/working state
- `HistoryEntry` -- a single calculation history record
- `CalculatorAction` -- the discriminated-union action type for the calculator reducer/store

## Usage

```typescript
import type { CalculatorState, HistoryEntry } from '@nextcalc/types';
```

## Commands

```bash
pnpm --filter @nextcalc/types typecheck  # tsc --noEmit (TypeScript 7 native)
```

Lint and format run once for the whole repository from the root (`pnpm check`, `pnpm format`).

This package has no build step -- it's consumed directly as TypeScript source (`main`/`types` both point at `src/index.ts`), like the other workspace packages.
