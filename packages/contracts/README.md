# @nextcalc/contracts

Zod schemas and the types inferred from them for the worksheet cell contract, shared by `apps/web`, `packages/graphql` (runtime validation of worksheet `content` on create and update) and `packages/database` (seed scripts). Calculator-only types are not here: they live in `apps/web/types/calculator.ts`.

## Contents

`src/index.ts` re-exports `src/worksheet.ts`:

- `MAX_WORKSHEET_CELLS` -- upper bound on cells per worksheet
- `SIMULATION_KINDS` -- the tuple of simulation kinds; `SimulationKind` is its element type
- `variableBindingSchema`, `mathCellSchema`, `textCellSchema`, `plotCellSchema`, `simulationCellSchema` -- one schema per cell shape
- `worksheetCellSchema` -- the cell union, discriminated on `kind`; `worksheetCellsSchema` -- an array of them capped at `MAX_WORKSHEET_CELLS`
- `VariableBinding`, `MathCell`, `TextCell`, `PlotCell`, `SimulationCell`, `WorksheetCell` -- the inferred types
- `worksheetJsonReplacer` / `worksheetJsonReviver` -- the `JSON.stringify` / `JSON.parse` pair that tags `bigint` and non-finite numbers
- `parseStoredWorksheetCells` -- decodes and validates a stored `content` value in one step

## Usage

```typescript
import { parseStoredWorksheetCells, type WorksheetCell } from '@nextcalc/contracts';
```

## Commands

```bash
pnpm --filter @nextcalc/contracts typecheck  # tsc --noEmit (TypeScript 7 native)
```

Lint and format run once for the whole repository from the root (`pnpm check`, `pnpm format`).

This package has no build step -- it is consumed directly as TypeScript source (`exports` points at `src/index.ts`), like the other workspace packages.
