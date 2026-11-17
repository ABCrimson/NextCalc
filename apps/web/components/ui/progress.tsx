import { Progress as ProgressPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef, ComponentRef, Ref } from 'react';
import { cn } from '@/lib/utils';

interface ProgressProps extends ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> {
  ref?: Ref<ComponentRef<typeof ProgressPrimitive.Root>>;
  /**
   * Custom indicator class name
   */
  indicatorClassName?: string;
}

const DEFAULT_MAX = 100;

/**
 * Progress component
 *
 * Displays a progress bar indicating completion of `value` out of `max`
 * (default 100). Values outside [0, max] are clamped; `null` or no value
 * renders an indeterminate bar.
 * Built on Radix UI Progress primitive for accessibility.
 *
 * @example
 * ```tsx
 * <Progress value={60} aria-label="Upload" className="w-full" />
 * ```
 *
 * Accessibility:
 * - Uses ARIA progressbar role with aria-valuenow, aria-valuemax and a
 *   percentage aria-valuetext
 * - Supports aria-label and aria-labelledby
 */
function Progress({
  className,
  value,
  max: maxProp,
  indicatorClassName,
  ref,
  ...props
}: ProgressProps) {
  const max = Number.isFinite(maxProp) && (maxProp ?? 0) > 0 ? (maxProp as number) : DEFAULT_MAX;
  const clamped = Number.isFinite(value) ? Math.min(Math.max(value as number, 0), max) : null;
  const percent = clamped === null ? 0 : (clamped / max) * 100;

  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      ref={ref}
      value={clamped}
      max={max}
      className={cn('relative h-4 w-full overflow-hidden rounded-full bg-secondary', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn('size-full flex-1 bg-primary transition-[translate]', indicatorClassName)}
        style={{ translate: `${percent - 100}% 0` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
