'use client';

import { AlertCircle, Check, Copy, Info, MoreVertical, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState, useTransition } from 'react';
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
 * - useTransition keeps the UI responsive while an operation runs
 *
 * @example
 * <MatrixPanel />
 */

type MatrixResult = {
  type: 'matrix' | 'scalar';
  value: number[][] | number;
  latex?: string;
};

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
  const [isPending, startTransition] = useTransition();
  // Identifies the newest operation; a result from an older one, from before
  // the matrices changed, or from after unmount is dropped.
  const requestRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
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
    if (result?.type !== 'matrix') return;

    requestRef.current += 1;
    const resultMatrix = result.value as number[][];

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
    startTransition(async () => {
      setError(null);
      setResult(null);

      try {
        // Dynamic import for code splitting
        const { Matrix } = await import('@nextcalc/math-engine/matrix');
        if (requestId !== requestRef.current) return;

        const A = new Matrix(matrixA);
        const B = new Matrix(matrixB);

        let operationResult: MatrixResult;

        switch (operation) {
          case 'add': {
            const resultMatrix = A.add(B);
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          case 'subtract': {
            const resultMatrix = A.subtract(B);
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          case 'multiply': {
            const resultMatrix = A.multiply(B);
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          case 'transpose-a': {
            const resultMatrix = A.transpose();
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          case 'transpose-b': {
            const resultMatrix = B.transpose();
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          case 'determinant-a': {
            const det = A.determinant();
            operationResult = {
              type: 'scalar',
              value: det,
              latex: det.toString(),
            };
            break;
          }

          case 'determinant-b': {
            const det = B.determinant();
            operationResult = {
              type: 'scalar',
              value: det,
              latex: det.toString(),
            };
            break;
          }

          case 'inverse-a': {
            const resultMatrix = A.inverse();
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          case 'inverse-b': {
            const resultMatrix = B.inverse();
            operationResult = {
              type: 'matrix',
              value: resultMatrix.toArray(),
              latex: resultMatrix.toLatex(),
            };
            break;
          }

          // NEW OPERATIONS

          case 'trace-a': {
            const trace = A.trace();
            operationResult = {
              type: 'scalar',
              value: trace,
              latex: trace.toString(),
            };
            break;
          }

          case 'trace-b': {
            const trace = B.trace();
            operationResult = {
              type: 'scalar',
              value: trace,
              latex: trace.toString(),
            };
            break;
          }

          case 'rank-a': {
            const rank = A.rank();
            operationResult = {
              type: 'scalar',
              value: rank,
              latex: rank.toString(),
            };
            break;
          }

          case 'rank-b': {
            const rank = B.rank();
            operationResult = {
              type: 'scalar',
              value: rank,
              latex: rank.toString(),
            };
            break;
          }

          case 'frobenius-norm-a': {
            const norm = A.frobeniusNorm();
            operationResult = {
              type: 'scalar',
              value: norm,
              latex: norm.toString(),
            };
            break;
          }

          case 'frobenius-norm-b': {
            const norm = B.frobeniusNorm();
            operationResult = {
              type: 'scalar',
              value: norm,
              latex: norm.toString(),
            };
            break;
          }

          case 'condition-number-a': {
            const cond = A.conditionNumber();
            operationResult = {
              type: 'scalar',
              value: cond,
              latex: cond.toString(),
            };
            break;
          }

          case 'condition-number-b': {
            const cond = B.conditionNumber();
            operationResult = {
              type: 'scalar',
              value: cond,
              latex: cond.toString(),
            };
            break;
          }

          case 'qr-a': {
            const { Q } = A.qrDecomposition();
            // Display Q matrix (R can be accessed separately)
            operationResult = {
              type: 'matrix',
              value: Q.toArray(),
              latex: `Q = ${Q.toLatex()}`,
            };
            break;
          }

          case 'qr-b': {
            const { Q } = B.qrDecomposition();
            operationResult = {
              type: 'matrix',
              value: Q.toArray(),
              latex: `Q = ${Q.toLatex()}`,
            };
            break;
          }

          case 'lu-a': {
            const { L } = A.lu();
            // Display L matrix (U and P can be accessed separately)
            operationResult = {
              type: 'matrix',
              value: L.toArray(),
              latex: `L = ${L.toLatex()}`,
            };
            break;
          }

          case 'lu-b': {
            const { L } = B.lu();
            operationResult = {
              type: 'matrix',
              value: L.toArray(),
              latex: `L = ${L.toLatex()}`,
            };
            break;
          }

          case 'eigenvalue-a': {
            const { eigenvalue } = A.powerIteration();
            operationResult = {
              type: 'scalar',
              value: eigenvalue,
              latex: `λ = ${eigenvalue.toFixed(6)}`,
            };
            break;
          }

          case 'eigenvalue-b': {
            const { eigenvalue } = B.powerIteration();
            operationResult = {
              type: 'scalar',
              value: eigenvalue,
              latex: `λ = ${eigenvalue.toFixed(6)}`,
            };
            break;
          }

          case 'nullspace-a': {
            const basis = A.nullspace();
            if (basis.length === 0) {
              operationResult = {
                type: 'scalar',
                value: 0,
                latex: t('latex.nullspaceTrivial'),
              };
            } else if (basis[0]) {
              // Display first basis vector
              operationResult = {
                type: 'matrix',
                value: basis[0].toArray(),
                latex: t('latex.basisVector', { count: basis.length }),
              };
            } else {
              throw new Error(t('errors.invalidBasis'));
            }
            break;
          }

          case 'columnspace-a': {
            const basis = A.columnSpace();
            if (basis.length === 0) {
              operationResult = {
                type: 'scalar',
                value: 0,
                latex: t('latex.columnSpaceEmpty'),
              };
            } else if (basis[0]) {
              // Display first basis vector
              operationResult = {
                type: 'matrix',
                value: basis[0].toArray(),
                latex: t('latex.basisVector', { count: basis.length }),
              };
            } else {
              throw new Error(t('errors.invalidBasis'));
            }
            break;
          }

          case 'gramschmidt-a': {
            const Q = A.gramSchmidt();
            operationResult = {
              type: 'matrix',
              value: Q.toArray(),
              latex: Q.toLatex(),
            };
            break;
          }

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
      let textToCopy: string;

      if (result.type === 'scalar') {
        textToCopy = result.value.toString();
      } else {
        const matrix = result.value as number[][];
        textToCopy = matrix.map((row) => row.join('\t')).join('\n');
      }

      await navigator.clipboard.writeText(textToCopy);
      if (!mountedRef.current) return;
      setCopiedResult(true);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedResult(false);
      }, COPY_FEEDBACK_MS);
    } catch (_err) {
      setError(t('errors.copyFailed'));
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
          <DropdownMenu>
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

  /**
   * Render result display with LaTeX support
   */
  const renderResult = () => {
    if (!result) return null;

    if (result.type === 'scalar') {
      return (
        <section
          className="p-6 bg-muted rounded-lg relative overflow-hidden"
          aria-label={t('result.heading')}
        >
          <div className="text-sm text-muted-foreground font-semibold mb-2">
            {t('result.label')}
          </div>
          <div className="text-3xl font-mono overflow-x-auto whitespace-nowrap pr-10 scrollbar-none">
            {(result.value as number).toFixed(8)}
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
        </section>
      );
    }

    const matrix = result.value as number[][];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-base font-semibold">{t('result.heading')}</Label>
          <div className="flex gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('result.options')}>
                  <MoreVertical className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t('result.copyTo')}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => copyResultToMatrix('A')}>
                  {t('matrixLabel', { label: 'A' })}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => copyResultToMatrix('B')}>
                  {t('matrixLabel', { label: 'B' })}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={copyToClipboard}>
                  <Copy className="size-4 mr-2" />
                  {t('result.copyToClipboard')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="overflow-x-auto">
          <fieldset
            aria-label={t('result.matrixAria')}
            className="m-0 min-w-0 border-0 grid gap-1 p-4 bg-muted rounded-lg"
            style={{
              gridTemplateColumns: `repeat(${matrix[0]?.length || 1}, minmax(0, 1fr))`,
            }}
          >
            {(() => {
              const numRows = matrix.length;
              const numCols = matrix[0]?.length ?? 0;
              return Array.from({ length: numRows * numCols }, (_, k) => {
                const i = Math.floor(k / numCols);
                const j = k % numCols;
                const val = matrix[i]?.[j] ?? 0;
                return (
                  <div
                    key={`r${i}c${j}`}
                    className="p-2 text-center font-mono text-sm bg-background rounded border"
                  >
                    {val.toFixed(4)}
                  </div>
                );
              });
            })()}
          </fieldset>
        </div>
        {result.latex && (
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold hover:text-primary">
              {t('result.latex')}
            </summary>
            <div className="mt-2 p-3 bg-background rounded border font-mono text-xs overflow-x-auto break-all">
              {result.latex}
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
        <Button variant="outline" onClick={resetToIdentity} aria-label={t('reset.aria')}>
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
              aria-label={t('operations.addAria')}
            >
              A + B
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('subtract')}
              disabled={!sameShape || isPending}
              title={hintFor(sameShape, t('operations.subtractNeedsSameShape'))}
              aria-label={t('operations.subtractAria')}
            >
              A − B
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('multiply')}
              disabled={!canMultiply || isPending}
              title={hintFor(canMultiply, t('operations.multiplyNeedsCompatible'))}
              aria-label={t('operations.multiplyAria')}
            >
              A × B
            </Button>

            <Button
              variant="outline"
              onClick={() => performOperation('transpose-a')}
              disabled={isPending}
              aria-label={t('operations.transposeAria', { label: 'A' })}
            >
              A<sup>T</sup>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('transpose-b')}
              disabled={isPending}
              aria-label={t('operations.transposeAria', { label: 'B' })}
            >
              B<sup>T</sup>
            </Button>

            <Button
              variant="outline"
              onClick={() => performOperation('determinant-a')}
              disabled={!isSquareA || isPending}
              aria-label={t('operations.determinantAria', { label: 'A' })}
              title={hintFor(isSquareA, t('operations.determinantNeedsSquare'))}
            >
              det(A)
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('determinant-b')}
              disabled={!isSquareB || isPending}
              aria-label={t('operations.determinantAria', { label: 'B' })}
              title={hintFor(isSquareB, t('operations.determinantNeedsSquare'))}
            >
              det(B)
            </Button>

            <Button
              variant="outline"
              onClick={() => performOperation('inverse-a')}
              disabled={!isSquareA || isPending}
              aria-label={t('operations.inverseAria', { label: 'A' })}
              title={hintFor(isSquareA, t('operations.inverseNeedsSquare'))}
            >
              A<sup>-1</sup>
            </Button>
            <Button
              variant="outline"
              onClick={() => performOperation('inverse-b')}
              disabled={!isSquareB || isPending}
              aria-label={t('operations.inverseAria', { label: 'B' })}
              title={hintFor(isSquareB, t('operations.inverseNeedsSquare'))}
            >
              B<sup>-1</sup>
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
