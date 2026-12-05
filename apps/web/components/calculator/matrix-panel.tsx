'use client';

import { AlertCircle, Check, Copy, Info, MoreVertical, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MathRenderer } from '@/components/ui/math-renderer';
import { usePendingTask } from '@/lib/hooks/use-pending-mutation';
import { computeEigen, type Eigenvalue, formatEigenvalue } from './eigen-math';

/**
 * Matrix Operations Panel
 *
 * Comprehensive matrix algebra UI supporting:
 * - Independently resizable matrices A and B (1x1 to 10x10 each)
 * - Binary operations: Addition, Subtraction, Multiplication
 * - Unary operations: Transpose, Determinant, Inverse
 * - Factory methods: Identity, Zeros, Ones, Random
 * - LaTeX source of each result in a collapsible block
 * - Copy to clipboard functionality
 * - Real-time error handling
 *
 * Accessibility:
 * - ARIA labels for all inputs and operations
 * - Keyboard navigable matrix grid (Tab through the cells)
 * - Screen reader friendly result announcements
 * - Operations are enabled only when the shapes of A and B allow them
 *
 * Performance:
 * - The math engine loads through a dynamic import (code splitting)
 * - An operation runs outside any transition, so a client navigation does not wait for it to settle
 *
 * @example
 * <MatrixPanel />
 */

type Grid = readonly (readonly number[])[];

/** The slices of the engine's Matrix this panel reads (the engine loads on demand). */
type ToArray = { toArray(): number[][] };
type QrSource = { qrDecomposition(): { Q: ToArray; R: ToArray } };
type LuSource = { lu(): { L: ToArray; U: ToArray; P: ToArray } };

/**
 * What an operation produced, one variant per shape of answer. `label` is LaTeX source
 * naming the quantity; LaTeX of the value itself is derived at render time (resultToLatex).
 */
type MatrixResult =
  | { readonly kind: 'matrix'; readonly label: string; readonly value: Grid }
  | { readonly kind: 'scalar'; readonly label: string; readonly value: number }
  | { readonly kind: 'eigenvalues'; readonly values: readonly Eigenvalue[] }
  | {
      readonly kind: 'factorisation';
      /** LaTeX of the identity the factors satisfy, e.g. `PA = LU`. */
      readonly label: string;
      readonly factors: readonly { readonly name: string; readonly value: Grid }[];
    }
  | {
      readonly kind: 'basis';
      readonly space: 'null' | 'column';
      /** Each vector as its entries; empty when the space is trivial. */
      readonly vectors: Grid;
    };

/** Relative tolerance for treating two eigenvalue moduli as equal. */
const MODULUS_TOLERANCE = 1e-6;

/**
 * Every distinct eigenvalue of maximal modulus (so [[0,1],[1,0]] gives 1 and -1,
 * [[0,-1],[1,0]] gives ±i), from the QR eigensolver.
 */
function dominantEigenvalues(matrix: number[][]): MatrixResult {
  const { eigenvalues } = computeEigen(matrix);
  const modulus = (lam: Eigenvalue) => Math.hypot(lam.re, lam.im);
  const top = Math.max(0, ...eigenvalues.map(modulus));
  const values = eigenvalues.filter(
    (lam) => top - modulus(lam) <= MODULUS_TOLERANCE * Math.max(1, top),
  );
  return { kind: 'eigenvalues', values };
}

/** A number at 12 significant digits, so 0.1 + 0.2 shows as 0.3 and 0 as 0. */
function formatValue(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity';
  return String(Number(x.toPrecision(12)));
}

/** The same number as LaTeX source. */
function latexValue(x: number): string {
  if (Number.isNaN(x)) return String.raw`\mathrm{NaN}`;
  if (!Number.isFinite(x)) return `${x < 0 ? '-' : ''}${String.raw`\infty`}`;
  return formatValue(x).replace(
    /e([+-]?)(\d+)/,
    (_m, sign: string, digits: string) =>
      `${String.raw`\times 10^{`}${sign === '-' ? '-' : ''}${digits}}`,
  );
}

/** LaTeX source of a grid of numbers as a bmatrix. */
function bmatrix(grid: Grid): string {
  const rows = grid.map((row) => row.map(latexValue).join(' & ')).join(String.raw` \\ `);
  return String.raw`\begin{bmatrix} ${rows} \end{bmatrix}`;
}

/** A vector as a one-column grid. */
function column(vector: readonly number[]): Grid {
  return vector.map((v) => [v]);
}

/** The distinct eigenvalue labels of an eigenvalues result, e.g. `1, -1`. */
function eigenvalueList(values: readonly Eigenvalue[]): string {
  return [...new Set(values.map(formatEigenvalue))].join(', ');
}

/** LaTeX source of a result, derived from its data; empty when there is nothing to typeset. */
function resultToLatex(result: MatrixResult): string {
  switch (result.kind) {
    case 'matrix':
      return `${result.label} = ${bmatrix(result.value)}`;
    case 'scalar':
      return `${result.label} = ${latexValue(result.value)}`;
    case 'eigenvalues':
      return String.raw`\lambda = ` + eigenvalueList(result.values);
    case 'factorisation':
      return `${result.label}: ${result.factors
        .map((f) => `${f.name} = ${bmatrix(f.value)}`)
        .join(String.raw` \quad `)}`;
    case 'basis':
      return result.vectors.length === 0
        ? ''
        : String.raw`\left\{ ` +
            result.vectors.map((v) => bmatrix(column(v))).join(String.raw`, \; `) +
            String.raw` \right\}`;
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
}

/** Plain text for the clipboard: tab-separated rows, each factor or vector on its own block or line. */
function resultToText(result: MatrixResult): string {
  const rowsOf = (grid: Grid) => grid.map((row) => row.join('\t')).join('\n');
  switch (result.kind) {
    case 'matrix':
      return rowsOf(result.value);
    case 'scalar':
      return formatValue(result.value);
    case 'eigenvalues':
      return `λ = ${eigenvalueList(result.values)}`;
    case 'factorisation':
      return result.factors.map((f) => `${f.name}\n${rowsOf(f.value)}`).join('\n\n');
    case 'basis':
      return result.vectors.map((v) => v.join('\t')).join('\n');
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
}

/** The entries of a column-vector matrix. */
function vectorOf(m: { toArray(): number[][] }): number[] {
  return m.toArray().map((row) => row[0] ?? 0);
}

type MatrixOperation =
  | 'add'
  | 'subtract'
  | 'multiply'
  | 'transpose-a'
  | 'transpose-b'
  | 'determinant-a'
  | 'determinant-b'
  | 'inverse-a'
  | 'inverse-b'
  // New linear algebra operations
  | 'trace-a'
  | 'trace-b'
  | 'rank-a'
  | 'rank-b'
  | 'frobenius-norm-a'
  | 'frobenius-norm-b'
  | 'condition-number-a'
  | 'condition-number-b'
  | 'qr-a'
  | 'qr-b'
  | 'lu-a'
  | 'lu-b'
  | 'eigenvalue-a'
  | 'eigenvalue-b'
  | 'nullspace-a'
  | 'columnspace-a'
  | 'gramschmidt-a';

/** Builds a rows x cols matrix from a cell generator. */
function buildMatrix(
  rows: number,
  cols: number,
  cell: (row: number, col: number) => number,
): number[][] {
  return Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => cell(i, j)));
}

/** Identity pattern: ones on the main diagonal of a rows x cols matrix. */
function identity(rows: number, cols: number): number[][] {
  return buildMatrix(rows, cols, (i, j) => (i === j ? 1 : 0));
}

/** The shape of a matrix, read from its data so state and display cannot disagree. */
function shapeOf(matrix: number[][]): { rows: number; cols: number } {
  return { rows: matrix.length, cols: matrix[0]?.length ?? 0 };
}

/** How long the copy-confirmation check mark stays visible. */
const COPY_FEEDBACK_MS = 2000;

/** Rich-text tags used by the translated messages. */
const richTags = {
  strong: (chunks: ReactNode) => <strong>{chunks}</strong>,
  sup: (chunks: ReactNode) => <sup>{chunks}</sup>,
  sub: (chunks: ReactNode) => <sub>{chunks}</sub>,
};

export function MatrixPanel() {
  const t = useTranslations('matrixPanel');
  const [matrixA, setMatrixA] = useState<number[][]>(() => identity(2, 2));
  const [matrixB, setMatrixB] = useState<number[][]>(() => identity(2, 2));
  const shapeA = shapeOf(matrixA);
  const shapeB = shapeOf(matrixB);
  const isSquareA = shapeA.rows === shapeA.cols;
  const isSquareB = shapeB.rows === shapeB.cols;
  const sameShape = shapeA.rows === shapeB.rows && shapeA.cols === shapeB.cols;
  const canMultiply = shapeA.cols === shapeB.rows;
  const [result, setResult] = useState<MatrixResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedResult, setCopiedResult] = useState(false);
  const [isPending, trackOperation] = usePendingTask();
  // Identifies the newest operation; a result from an older one or from before the matrices changed is dropped.
  const requestRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);
  // Set while the error banner holds a copy failure, so a hide drops that banner and leaves an operation's error.
  const copyErrorRef = useRef(false);
  // Which dropdown menu is open: a preset menu of A or B, or the result menu.
  const [openMenu, setOpenMenu] = useState<'A' | 'B' | 'result' | null>(null);
  const menuOpenChange = (menu: 'A' | 'B' | 'result') => (open: boolean) =>
    setOpenMenu((current) => (open ? menu : current === menu ? null : current));
  // A client navigation hides this page (Activity) instead of unmounting it, and the hide clears the 2 s reset
  // timer. An open menu, the copy check mark and a copy failure belong to the visit that made them, so the hide
  // drops them (preserving-ui-state.md, "Expandable UI" and "Resetting stale status messages").
  useLayoutEffect(
    () => () => {
      setOpenMenu(null);
      setCopiedResult(false);
      if (copyErrorRef.current) {
        copyErrorRef.current = false;
        setError(null);
      }
    },
    [],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  /**
   * Resize one matrix; it restarts as an identity pattern of the new shape
   */
  const handleDimensionChange = (matrix: 'A' | 'B', newRows: number, newCols: number) => {
    requestRef.current += 1;
    const resized = identity(newRows, newCols);
    if (matrix === 'A') {
      setMatrixA(resized);
    } else {
      setMatrixB(resized);
    }
    setResult(null);
    setError(null);
  };

  /**
   * Reset both matrices to identity patterns of their current shapes
   */
  const resetToIdentity = () => {
    requestRef.current += 1;
    setMatrixA(identity(shapeA.rows, shapeA.cols));
    setMatrixB(identity(shapeB.rows, shapeB.cols));
    setResult(null);
    setError(null);
  };

  /**
   * Handle cell value changes with validation
   */
  const handleCellChange = (matrix: 'A' | 'B', row: number, col: number, value: string) => {
    requestRef.current += 1;
    const num = parseFloat(value) || 0;
    const target = matrix === 'A' ? matrixA : matrixB;
    const newMatrix = target.map((r, i) => r.map((c, j) => (i === row && j === col ? num : c)));

    if (matrix === 'A') {
      setMatrixA(newMatrix);
    } else {
      setMatrixB(newMatrix);
    }
    setError(null);
  };

  /**
   * Set matrix to factory preset
   */
  const setMatrixPreset = (matrix: 'A' | 'B', preset: 'identity' | 'zeros' | 'ones' | 'random') => {
    requestRef.current += 1;
    const { rows, cols } = matrix === 'A' ? shapeA : shapeB;
    let newMatrix: number[][];

    switch (preset) {
      case 'identity':
        newMatrix = identity(rows, cols);
        break;
      case 'zeros':
        newMatrix = buildMatrix(rows, cols, () => 0);
        break;
      case 'ones':
        newMatrix = buildMatrix(rows, cols, () => 1);
        break;
      case 'random':
        newMatrix = buildMatrix(rows, cols, () => Math.floor(Math.random() * 10));
        break;
    }

    if (matrix === 'A') {
      setMatrixA(newMatrix);
    } else {
      setMatrixB(newMatrix);
    }
    setError(null);
  };

  /**
   * Copy result to matrix input
   */
  const copyResultToMatrix = (target: 'A' | 'B') => {
    if (result?.kind !== 'matrix') return;

    requestRef.current += 1;
    const resultMatrix = result.value.map((row) => [...row]);

    // The target takes the result's shape; the other matrix keeps its own
    if (target === 'A') {
      setMatrixA(resultMatrix);
    } else {
      setMatrixB(resultMatrix);
    }
  };

  /**
   * Perform matrix operation using math-engine
   */
  const performOperation = (operation: MatrixOperation) => {
    requestRef.current += 1;
    const requestId = requestRef.current;
    setError(null);
    copyErrorRef.current = false;
    setResult(null);
    // The operation awaits the engine chunk outside any transition, so a client navigation started
    // meanwhile does not wait for it (usePendingTask).
    void trackOperation(async () => {
      try {
        // Dynamic import for code splitting
        const { Matrix } = await import('@nextcalc/math-engine/matrix');
        if (requestId !== requestRef.current) return;

        const A = new Matrix(matrixA);
        const B = new Matrix(matrixB);
        const grid = (label: string, m: ToArray): MatrixResult => ({
          kind: 'matrix',
          label,
          value: m.toArray(),
        });
        const scalar = (label: string, value: number): MatrixResult => ({
          kind: 'scalar',
          label,
          value,
        });
        const qr = (m: QrSource): MatrixResult => {
          const { Q, R } = m.qrDecomposition();
          return {
            kind: 'factorisation',
            label: 'A = QR',
            factors: [
              { name: 'Q', value: Q.toArray() },
              { name: 'R', value: R.toArray() },
            ],
          };
        };
        const lu = (m: LuSource): MatrixResult => {
          const { L, U, P } = m.lu();
          return {
            kind: 'factorisation',
            label: 'PA = LU',
            factors: [
              { name: 'P', value: P.toArray() },
              { name: 'L', value: L.toArray() },
              { name: 'U', value: U.toArray() },
            ],
          };
        };

        let operationResult: MatrixResult;

        switch (operation) {
          case 'add':
            operationResult = grid('A + B', A.add(B));
            break;
          case 'subtract':
            operationResult = grid('A - B', A.subtract(B));
            break;
          case 'multiply':
            operationResult = grid(String.raw`A \times B`, A.multiply(B));
            break;
          case 'transpose-a':
            operationResult = grid('A^{T}', A.transpose());
            break;
          case 'transpose-b':
            operationResult = grid('B^{T}', B.transpose());
            break;
          case 'determinant-a':
            operationResult = scalar(String.raw`\det(A)`, A.determinant());
            break;
          case 'determinant-b':
            operationResult = scalar(String.raw`\det(B)`, B.determinant());
            break;
          case 'inverse-a':
            operationResult = grid('A^{-1}', A.inverse());
            break;
          case 'inverse-b':
            operationResult = grid('B^{-1}', B.inverse());
            break;
          case 'trace-a':
            operationResult = scalar(String.raw`\operatorname{tr}(A)`, A.trace());
            break;
          case 'trace-b':
            operationResult = scalar(String.raw`\operatorname{tr}(B)`, B.trace());
            break;
          case 'rank-a':
            operationResult = scalar(String.raw`\operatorname{rank}(A)`, A.rank());
            break;
          case 'rank-b':
            operationResult = scalar(String.raw`\operatorname{rank}(B)`, B.rank());
            break;
          case 'frobenius-norm-a':
            operationResult = scalar(String.raw`\lVert A \rVert_F`, A.frobeniusNorm());
            break;
          case 'frobenius-norm-b':
            operationResult = scalar(String.raw`\lVert B \rVert_F`, B.frobeniusNorm());
            break;
          case 'condition-number-a':
            operationResult = scalar(String.raw`\kappa(A)`, A.conditionNumber());
            break;
          case 'condition-number-b':
            operationResult = scalar(String.raw`\kappa(B)`, B.conditionNumber());
            break;
          case 'qr-a':
            operationResult = qr(A);
            break;
          case 'qr-b':
            operationResult = qr(B);
            break;
          case 'lu-a':
            operationResult = lu(A);
            break;
          case 'lu-b':
            operationResult = lu(B);
            break;
          case 'eigenvalue-a':
            operationResult = dominantEigenvalues(A.toArray());
            break;
          case 'eigenvalue-b':
            operationResult = dominantEigenvalues(B.toArray());
            break;
          case 'nullspace-a':
            operationResult = {
              kind: 'basis',
              space: 'null',
              vectors: A.nullspace().map(vectorOf),
            };
            break;
          case 'columnspace-a':
            operationResult = {
              kind: 'basis',
              space: 'column',
              vectors: A.columnSpace().map(vectorOf),
            };
            break;
          case 'gramschmidt-a':
            operationResult = grid(String.raw`\operatorname{GS}(A)`, A.gramSchmidt());
            break;
          default:
            throw new Error(`Unknown operation: ${operation}`);
        }

        if (requestId !== requestRef.current) return;
        setResult(operationResult);
      } catch (err) {
        if (requestId !== requestRef.current) return;
        setError(err instanceof Error ? err.message : t('errors.operationFailed'));
      }
    });
  };

  /**
   * Copy result to clipboard
   */
  const copyToClipboard = async () => {
    if (!result) return;

    try {
      await navigator.clipboard.writeText(resultToText(result));
      if (!mountedRef.current) return;
      setCopiedResult(true);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedResult(false);
      }, COPY_FEEDBACK_MS);
    } catch (_err) {
      if (!mountedRef.current) return;
      setError(t('errors.copyFailed'));
      copyErrorRef.current = true;
    }
  };

  /**
   * Render matrix input grid
   */
  const renderMatrix = (matrix: number[][], label: string, matrixKey: 'A' | 'B') => {
    const { rows, cols } = shapeOf(matrix);
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">{t('matrixLabel', { label })}</Label>
          <DropdownMenu open={openMenu === matrixKey} onOpenChange={menuOpenChange(matrixKey)}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={t('preset.aria', { label })}>
                <Plus className="size-4 mr-1" />
                {t('preset.button')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{t('preset.menuLabel')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setMatrixPreset(matrixKey, 'identity')}>
                {t('preset.identity')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setMatrixPreset(matrixKey, 'zeros')}>
                {t('preset.zeros')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setMatrixPreset(matrixKey, 'ones')}>
                {t('preset.ones')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setMatrixPreset(matrixKey, 'random')}>
                {t('preset.random')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex gap-3 items-end flex-wrap">
          <div className="space-y-1">
            <Label htmlFor={`matrix-rows-${matrixKey}`}>{t('rows')}</Label>
            <Input
              id={`matrix-rows-${matrixKey}`}
              type="number"
              min="1"
              max="10"
              value={rows}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10) || 1;
                handleDimensionChange(matrixKey, Math.max(1, Math.min(10, val)), cols);
              }}
              className="w-20"
              aria-label={t('rowsAria', { label: matrixKey })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`matrix-cols-${matrixKey}`}>{t('columns')}</Label>
            <Input
              id={`matrix-cols-${matrixKey}`}
              type="number"
              min="1"
              max="10"
              value={cols}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10) || 1;
                handleDimensionChange(matrixKey, rows, Math.max(1, Math.min(10, val)));
              }}
              className="w-20"
              aria-label={t('columnsAria', { label: matrixKey })}
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <div
            className="grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${cols || 1}, minmax(3rem, 1fr))`,
            }}
          >
            {Array.from({ length: rows * cols }, (_, k) => {
              const i = Math.floor(k / cols);
              const j = k % cols;
              const val = matrix[i]?.[j] ?? 0;
              return (
                <Input
                  key={`${matrixKey}-r${i}c${j}`}
                  type="number"
                  step="any"
                  value={val}
                  onChange={(e) => handleCellChange(matrixKey, i, j, e.target.value)}
                  className="w-full text-center font-mono text-sm p-2"
                  aria-label={t('cellAria', { label, row: i + 1, col: j + 1 })}
                />
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  /** A numeric grid of cells, announced as one group. */
  const renderGrid = (grid: Grid, ariaLabel: string) => {
    const numRows = grid.length;
    const numCols = grid[0]?.length ?? 0;
    return (
      <div className="overflow-x-auto">
        <fieldset
          aria-label={ariaLabel}
          className="m-0 min-w-0 border-0 grid gap-1 p-4 bg-muted rounded-lg"
          style={{ gridTemplateColumns: `repeat(${numCols || 1}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: numRows * numCols }, (_, k) => {
            const i = Math.floor(k / numCols);
            const j = k % numCols;
            return (
              <div
                key={`r${i}c${j}`}
                className="p-2 text-center font-mono text-sm bg-background rounded border"
              >
                {(grid[i]?.[j] ?? 0).toFixed(4)}
              </div>
            );
          })}
        </fieldset>
      </div>
    );
  };

  /** One typeset matrix with its numeric grid underneath. */
  const renderTypeset = (expression: string, grid: Grid, ariaLabel: string, key?: string) => (
    <div key={key} className="space-y-2">
      <MathRenderer expression={expression} displayMode />
      {renderGrid(grid, ariaLabel)}
    </div>
  );

  /** The body of a result that is not a single number. */
  const renderBody = (shown: MatrixResult) => {
    switch (shown.kind) {
      case 'matrix':
        return renderTypeset(
          `${shown.label} = ${bmatrix(shown.value)}`,
          shown.value,
          t('result.matrixAria'),
        );
      case 'factorisation':
        return (
          <div className="space-y-4">
            <MathRenderer expression={shown.label} displayMode />
            {shown.factors.map((factor) =>
              renderTypeset(
                `${factor.name} = ${bmatrix(factor.value)}`,
                factor.value,
                `${t('result.matrixAria')} ${factor.name}`,
                factor.name,
              ),
            )}
          </div>
        );
      case 'basis': {
        const heading = shown.space === 'null' ? t('result.nullBasis') : t('result.columnBasis');
        if (shown.vectors.length === 0) {
          return (
            <p className="p-4 bg-muted rounded-lg text-sm">
              {shown.space === 'null' ? t('latex.nullspaceTrivial') : t('latex.columnSpaceEmpty')}
            </p>
          );
        }
        const count = shown.vectors.length;
        return (
          <div className="space-y-2">
            <p className="text-sm font-semibold">{heading}</p>
            <ol className="space-y-4">
              {shown.vectors.map((vector, index) => (
                // The basis is a fixed list for the lifetime of the result, so the index is its identity.
                // biome-ignore lint/suspicious/noArrayIndexKey: vectors have no id and never reorder
                <li key={index} className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {t('result.basisVector', { index: index + 1, count })}
                  </p>
                  {renderTypeset(
                    `v_{${index + 1}} = ${bmatrix(column(vector))}`,
                    column(vector),
                    `${t('result.matrixAria')} v${index + 1}`,
                  )}
                </li>
              ))}
            </ol>
          </div>
        );
      }
      case 'scalar':
      case 'eigenvalues':
        return null;
      default: {
        const unreachable: never = shown;
        return unreachable;
      }
    }
  };

  /**
   * Render result display with LaTeX support
   */
  const renderResult = () => {
    if (!result) return null;
    const latex = resultToLatex(result);

    if (result.kind === 'scalar' || result.kind === 'eigenvalues') {
      return (
        <section
          className="p-6 bg-muted rounded-lg relative overflow-hidden"
          aria-label={t('result.heading')}
        >
          <div className="text-sm text-muted-foreground font-semibold mb-2">
            {t('result.label')}
          </div>
          <div className="text-3xl font-mono overflow-x-auto whitespace-nowrap pr-10 scrollbar-none">
            {result.kind === 'scalar'
              ? formatValue(result.value)
              : `λ = ${eigenvalueList(result.values)}`}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="absolute top-2 right-2"
            onClick={copyToClipboard}
            aria-label={t('result.copyAria')}
          >
            {copiedResult ? (
              <Check className="size-4 text-green-600 dark:text-green-400" />
            ) : (
              <Copy className="size-4" />
            )}
          </Button>
          {latex && (
            <details className="text-sm mt-3">
              <summary className="cursor-pointer font-semibold hover:text-primary">
                {t('result.latex')}
              </summary>
              <div className="mt-2 p-3 bg-background rounded border overflow-x-auto break-all">
                <code className="font-mono text-xs">{latex}</code>
              </div>
            </details>
          )}
        </section>
      );
    }

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">{t('result.heading')}</Label>
          <div className="flex gap-2">
            <DropdownMenu open={openMenu === 'result'} onOpenChange={menuOpenChange('result')}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('result.options')}>
                  <MoreVertical className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {result.kind === 'matrix' && (
                  <>
                    <DropdownMenuLabel>{t('result.copyTo')}</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => copyResultToMatrix('A')}>
                      {t('matrixLabel', { label: 'A' })}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => copyResultToMatrix('B')}>
                      {t('matrixLabel', { label: 'B' })}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onClick={copyToClipboard}>
                  <Copy className="size-4 mr-2" />
                  {t('result.copyToClipboard')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {renderBody(result)}
        {latex && (
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold hover:text-primary">
              {t('result.latex')}
            </summary>
            <div className="mt-2 p-3 bg-background rounded border overflow-x-auto break-all">
              <code className="font-mono text-xs">{latex}</code>
            </div>
          </details>
        )}
      </div>
    );
  };

  /** The title of a control: the reason it is disabled, or its description when it is allowed. */
  const hintFor = (allowed: boolean, blocked: string, allowedHint = '') =>
    allowed ? allowedHint : blocked;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Info banner */}
        <Alert>
          <Info className="size-4" />
          <AlertDescription>{t('info')}</AlertDescription>
        </Alert>

        {/* Matrix inputs */}
        <div className="grid md:grid-cols-2 gap-6">
          {renderMatrix(matrixA, 'A', 'A')}
          {renderMatrix(matrixB, 'B', 'B')}
        </div>
        <Button variant="outline" onClick={resetToIdentity}>
          {t('reset.button')}
        </Button>

        {/* Operations */}
        <div className="space-y-4">
          <Label className="text-base font-semibold">{t('operations.heading')}</Label>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            <Button
              variant="outline"
              onClick={() => performOperation('add')}
              disabled={!sameShape || isPending}
              title={hintFor(sameShape, t('operations.addNeedsSameShape'))}
            >
              A + B<span className="sr-only"> {t('operations.addAria')}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('subtract')}
              disabled={!sameShape || isPending}
              title={hintFor(sameShape, t('operations.subtractNeedsSameShape'))}
            >
              A − B<span className="sr-only"> {t('operations.subtractAria')}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('multiply')}
              disabled={!canMultiply || isPending}
              title={hintFor(canMultiply, t('operations.multiplyNeedsCompatible'))}
            >
              A × B<span className="sr-only"> {t('operations.multiplyAria')}</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => performOperation('transpose-a')}
              disabled={isPending}
            >
              A<sup>T</sup>
              <span className="sr-only"> {t('operations.transposeAria', { label: 'A' })}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('transpose-b')}
              disabled={isPending}
            >
              B<sup>T</sup>
              <span className="sr-only"> {t('operations.transposeAria', { label: 'B' })}</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => performOperation('determinant-a')}
              disabled={!isSquareA || isPending}
              title={hintFor(isSquareA, t('operations.determinantNeedsSquare'))}
            >
              det(A)
              <span className="sr-only"> {t('operations.determinantAria', { label: 'A' })}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('determinant-b')}
              disabled={!isSquareB || isPending}
              title={hintFor(isSquareB, t('operations.determinantNeedsSquare'))}
            >
              det(B)
              <span className="sr-only"> {t('operations.determinantAria', { label: 'B' })}</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => performOperation('inverse-a')}
              disabled={!isSquareA || isPending}
              title={hintFor(isSquareA, t('operations.inverseNeedsSquare'))}
            >
              A<sup>-1</sup>
              <span className="sr-only"> {t('operations.inverseAria', { label: 'A' })}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('inverse-b')}
              disabled={!isSquareB || isPending}
              title={hintFor(isSquareB, t('operations.inverseNeedsSquare'))}
            >
              B<sup>-1</sup>
              <span className="sr-only"> {t('operations.inverseAria', { label: 'B' })}</span>
            </Button>
          </div>

          {/* Advanced Linear Algebra Operations */}
          <div className="pt-4 border-t space-y-4">
            <Label className="text-base font-semibold text-primary">{t('advanced.heading')}</Label>

            {/* Properties */}
            <div>
              <p className="text-sm text-muted-foreground mb-2">{t('advanced.properties')}</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('trace-a')}
                  disabled={!isSquareA || isPending}
                  title={hintFor(isSquareA, t('hints.traceNeedsSquare'), t('hints.trace'))}
                >
                  tr(A)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('rank-a')}
                  disabled={isPending}
                  title={t('hints.rank')}
                >
                  rank(A)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('frobenius-norm-a')}
                  disabled={isPending}
                  title={t('hints.frobenius')}
                >
                  ||A||<sub>F</sub>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('condition-number-a')}
                  disabled={!isSquareA || isPending}
                  title={hintFor(isSquareA, t('hints.conditionNeedsSquare'), t('hints.condition'))}
                >
                  κ(A)
                </Button>
              </div>
            </div>

            {/* Decompositions */}
            <div>
              <p className="text-sm text-muted-foreground mb-2">{t('advanced.decompositions')}</p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('qr-a')}
                  disabled={isPending}
                  title={t('hints.qr')}
                >
                  QR(A)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('lu-a')}
                  disabled={!isSquareA || isPending}
                  title={hintFor(isSquareA, t('hints.luNeedsSquare'), t('hints.lu'))}
                >
                  LU(A)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('gramschmidt-a')}
                  disabled={isPending}
                  title={t('hints.gramSchmidt')}
                >
                  GS(A)
                </Button>
              </div>
            </div>

            {/* Eigenvalues */}
            <div>
              <p className="text-sm text-muted-foreground mb-2">{t('advanced.eigen')}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('eigenvalue-a')}
                  disabled={!isSquareA || isPending}
                  title={hintFor(
                    isSquareA,
                    t('hints.eigenvalueNeedsSquare'),
                    t('hints.eigenvalue'),
                  )}
                >
                  λ(A)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('eigenvalue-b')}
                  disabled={!isSquareB || isPending}
                  title={hintFor(
                    isSquareB,
                    t('hints.eigenvalueNeedsSquare'),
                    t('hints.eigenvalue'),
                  )}
                >
                  λ(B)
                </Button>
              </div>
            </div>

            {/* Subspaces */}
            <div>
              <p className="text-sm text-muted-foreground mb-2">{t('advanced.subspaces')}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('nullspace-a')}
                  disabled={isPending}
                  title={t('hints.nullspace')}
                >
                  null(A)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => performOperation('columnspace-a')}
                  disabled={isPending}
                  title={t('hints.columnSpace')}
                >
                  col(A)
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Error display */}
        {error && (
          <Alert variant="destructive" role="alert" aria-live="assertive">
            <AlertCircle className="size-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Result display */}
        {renderResult()}

        {/* Help section */}
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold hover:text-primary">
            {t('help.title')}
          </summary>
          <div className="mt-2 space-y-3 text-muted-foreground">
            <div className="space-y-2">
              <h4 className="font-semibold text-foreground text-sm">{t('help.basic.heading')}</h4>
              <p>{t.rich('help.basic.addition', richTags)}</p>
              <p>{t.rich('help.basic.subtraction', richTags)}</p>
              <p>{t.rich('help.basic.multiplication', richTags)}</p>
              <p>{t.rich('help.basic.transpose', richTags)}</p>
              <p>{t.rich('help.basic.determinant', richTags)}</p>
              <p>{t.rich('help.basic.inverse', richTags)}</p>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <h4 className="font-semibold text-foreground text-sm">
                {t('help.properties.heading')}
              </h4>
              <p>{t.rich('help.properties.trace', richTags)}</p>
              <p>{t.rich('help.properties.rank', richTags)}</p>
              <p>{t.rich('help.properties.frobenius', richTags)}</p>
              <p>{t.rich('help.properties.condition', richTags)}</p>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <h4 className="font-semibold text-foreground text-sm">
                {t('help.decompositions.heading')}
              </h4>
              <p>{t.rich('help.decompositions.qr', richTags)}</p>
              <p>{t.rich('help.decompositions.lu', richTags)}</p>
              <p>{t.rich('help.decompositions.gramSchmidt', richTags)}</p>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <h4 className="font-semibold text-foreground text-sm">{t('help.eigen.heading')}</h4>
              <p>{t.rich('help.eigen.eigenvalue', richTags)}</p>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <h4 className="font-semibold text-foreground text-sm">
                {t('help.subspaces.heading')}
              </h4>
              <p>{t.rich('help.subspaces.nullspace', richTags)}</p>
              <p>{t.rich('help.subspaces.columnSpace', richTags)}</p>
            </div>

            <div className="pt-2 border-t">
              <p className="text-xs">{t.rich('help.shortcuts', richTags)}</p>
            </div>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
