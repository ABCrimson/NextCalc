import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes, Ref } from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'relative w-full rounded-lg border p-4 [&>svg~*]:pl-7 [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-foreground',
  {
    variants: {
      variant: {
        default: 'bg-background text-foreground',
        destructive:
          'border-destructive/50 text-destructive dark:border-destructive [&>svg]:text-destructive',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

interface AlertProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {
  ref?: Ref<HTMLDivElement>;
  /**
   * Live-region behaviour. `assertive` renders `role="alert"` for errors that must interrupt,
   * `polite` renders `role="status"` for updates announced at the next pause. Omitted, the alert
   * is a static callout with no live-region role. An explicit `role` prop takes precedence.
   */
  live?: 'assertive' | 'polite';
}

const LIVE_ROLES = { assertive: 'alert', polite: 'status' } as const;

function Alert({ className, variant, live, ref, ...props }: AlertProps) {
  return (
    <div
      data-slot="alert"
      ref={ref}
      role={live ? LIVE_ROLES[live] : undefined}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

interface AlertTitleProps extends HTMLAttributes<HTMLDivElement> {
  ref?: Ref<HTMLDivElement>;
}

function AlertTitle({ className, ref, ...props }: AlertTitleProps) {
  return (
    <div
      data-slot="alert-title"
      ref={ref}
      className={cn('mb-1 font-medium leading-none tracking-tight', className)}
      {...props}
    />
  );
}

interface AlertDescriptionProps extends HTMLAttributes<HTMLDivElement> {
  ref?: Ref<HTMLDivElement>;
}

function AlertDescription({ className, ref, ...props }: AlertDescriptionProps) {
  return (
    <div
      data-slot="alert-description"
      ref={ref}
      className={cn('text-sm [&_p]:leading-relaxed', className)}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle };
