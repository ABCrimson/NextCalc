'use client';

/**
 * Interactive function input component for plotting
 * Allows users to enter custom functions with real-time validation
 * @module components/plots/FunctionInput
 */

import { evaluate, extractVariables, isValidExpression } from '@nextcalc/math-engine';
import { AlertCircle, CheckCircle2, Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

export interface FunctionDefinition {
  id: string;
  expression: string;
  label: string;
  color: string;
  isValid: boolean;
  error?: string;
}

export interface FunctionInputProps {
  functions: FunctionDefinition[];
  onChange: (functions: FunctionDefinition[]) => void;
  plotType?: '2d-cartesian' | '2d-polar' | '2d-parametric';
  maxFunctions?: number;
  className?: string;
}

const DEFAULT_COLORS = [
  '#2563eb', // blue
  '#dc2626', // red
  '#059669', // emerald
  '#8b5cf6', // purple
  '#ea580c', // orange
  '#0891b2', // cyan
  '#be123c', // rose
  '#4f46e5', // indigo
];

/**
 * Interactive function input panel. Fully controlled: rows render from
 * `functions` and every edit goes through `onChange`. Labels and validation
 * messages come from the `plots.functionPanel` namespace.
 */
export function FunctionInput({
  functions,
  onChange,
  plotType = '2d-cartesian',
  maxFunctions = 8,
  className = '',
}: FunctionInputProps) {
  const t = useTranslations('plots');
  const validateFunction = useCallback(
    (expression: string): { isValid: boolean; error?: string } => {
      if (!expression.trim()) {
        return { isValid: false, error: t('functionPanel.errorEmpty') };
      }

      try {
        // Check syntax
        if (!isValidExpression(expression)) {
          return { isValid: false, error: t('functionPanel.errorSyntax') };
        }

        // Extract variables
        const variables = extractVariables(expression);

        // For 2D Cartesian, expect 'x' variable
        if (plotType === '2d-cartesian') {
          if (!variables.has('x') && variables.size > 0) {
            return { isValid: false, error: t('functionPanel.errorExpectedX') };
          }
        }

        // For 2D Polar, expect 'theta' or 'θ' variable
        if (plotType === '2d-polar') {
          const hasTheta = variables.has('theta') || variables.has('θ');
          if (!hasTheta && variables.size > 0) {
            return { isValid: false, error: t('functionPanel.errorExpectedTheta') };
          }
        }

        // Test evaluation with a sample value
        const testVariable = plotType === '2d-polar' ? 'theta' : 'x';
        const result = evaluate(expression, { variables: { [testVariable]: 1 } });

        if (!result.success) {
          return { isValid: false, error: t('functionPanel.errorEvaluation') };
        }

        return { isValid: true };
      } catch {
        return { isValid: false, error: t('functionPanel.errorValidation') };
      }
    },
    [plotType, t],
  );

  const handleExpressionChange = useCallback(
    (id: string, expression: string) => {
      const validation = validateFunction(expression);

      const updated = functions.map((fn) =>
        fn.id === id
          ? {
              ...fn,
              expression,
              isValid: validation.isValid,
              ...(validation.error !== undefined ? { error: validation.error } : {}),
            }
          : fn,
      );

      onChange(updated);
    },
    [functions, onChange, validateFunction],
  );

  const handleLabelChange = useCallback(
    (id: string, label: string) => {
      const updated = functions.map((fn) => (fn.id === id ? { ...fn, label } : fn));

      onChange(updated);
    },
    [functions, onChange],
  );

  const handleColorChange = useCallback(
    (id: string, color: string) => {
      const updated = functions.map((fn) => (fn.id === id ? { ...fn, color } : fn));

      onChange(updated);
    },
    [functions, onChange],
  );

  const handleAdd = useCallback(() => {
    if (functions.length >= maxFunctions) return;

    const newId = `fn-${crypto.randomUUID()}`;
    const colorIndex = functions.length % DEFAULT_COLORS.length;

    const newFunction: FunctionDefinition = {
      id: newId,
      expression: '',
      label: `f${functions.length + 1}(x)`,
      color: DEFAULT_COLORS[colorIndex]!,
      isValid: false,
      error: t('functionPanel.errorEmpty'),
    };

    const updated = [...functions, newFunction];
    onChange(updated);
  }, [functions, maxFunctions, onChange, t]);

  const handleRemove = useCallback(
    (id: string) => {
      const updated = functions.filter((fn) => fn.id !== id);
      onChange(updated);
    },
    [functions, onChange],
  );

  const getPlaceholder = () => {
    switch (plotType) {
      case '2d-polar':
        return t('functionPanel.placeholderPolar');
      case '2d-parametric':
        return t('functionPanel.placeholderParametric');
      default:
        return t('functionPanel.placeholderCartesian');
    }
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">{t('functionPanel.title')}</h3>
        <Button
          onClick={handleAdd}
          size="sm"
          variant="outline"
          disabled={functions.length >= maxFunctions}
          className="text-xs"
        >
          <Plus className="size-3 mr-1" />
          {t('functionPanel.addButton')}
        </Button>
      </div>

      <div className="space-y-3">
        {functions.map((fn) => (
          <div
            key={fn.id}
            className="relative p-4 rounded-lg bg-background/50 border border-border"
          >
            <div className="flex items-start gap-3">
              {/* Color picker */}
              <div className="flex-shrink-0 pt-1">
                <input
                  type="color"
                  value={fn.color}
                  onChange={(e) => handleColorChange(fn.id, e.target.value)}
                  className="size-8 rounded cursor-pointer border-2 border-input"
                  aria-label={t('functionPanel.colorLabel', { label: fn.label })}
                />
              </div>

              {/* Function inputs */}
              <div className="flex-1 space-y-2">
                {/* Label input */}
                <div>
                  <Label htmlFor={`${fn.id}-label`} className="text-xs text-muted-foreground">
                    {t('functionPanel.labelField')}
                  </Label>
                  <Input
                    id={`${fn.id}-label`}
                    value={fn.label}
                    onChange={(e) => handleLabelChange(fn.id, e.target.value)}
                    className="h-8 text-sm"
                    placeholder={t('functionPanel.labelPlaceholder')}
                  />
                </div>

                {/* Expression input */}
                <div>
                  <Label htmlFor={`${fn.id}-expr`} className="text-xs text-muted-foreground">
                    {t('functionPanel.expressionField')}
                  </Label>
                  <Input
                    id={`${fn.id}-expr`}
                    value={fn.expression}
                    onChange={(e) => handleExpressionChange(fn.id, e.target.value)}
                    className={`h-8 text-sm font-mono ${
                      fn.expression && !fn.isValid ? 'border-red-500 focus:border-red-500' : ''
                    }`}
                    placeholder={getPlaceholder()}
                    aria-invalid={Boolean(fn.expression && !fn.isValid)}
                    aria-describedby={fn.expression ? `${fn.id}-status` : undefined}
                  />

                  {/* Validation indicator (the input's description) */}
                  <div id={`${fn.id}-status`} className="mt-1 flex items-center gap-1 text-xs">
                    {fn.expression && fn.isValid && (
                      <>
                        <CheckCircle2 className="size-3 text-muted-foreground" />
                        <span className="text-muted-foreground">{t('functionPanel.valid')}</span>
                      </>
                    )}
                    {fn.expression && !fn.isValid && fn.error && (
                      <>
                        <AlertCircle className="size-3 text-destructive" />
                        <span className="text-destructive">{fn.error}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Remove button */}
              <button
                type="button"
                onClick={() => handleRemove(fn.id)}
                className="flex-shrink-0 p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                aria-label={t('functionPanel.removeLabel', { label: fn.label })}
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {functions.length === 0 && (
        <div className="text-center py-8 border border-dashed border-border rounded-lg">
          <p className="text-sm text-muted-foreground">{t('functionPanel.emptyTitle')}</p>
          <p className="text-xs text-muted-foreground/70 mt-1">{t('functionPanel.emptyHint')}</p>
        </div>
      )}

      {/* Helper text */}
      <div className="text-xs text-muted-foreground space-y-1">
        <p>{t('functionPanel.helperFunctions')}</p>
        <p>{t('functionPanel.helperOperators')}</p>
        <p>{t('functionPanel.helperConstants')}</p>
      </div>
    </div>
  );
}
