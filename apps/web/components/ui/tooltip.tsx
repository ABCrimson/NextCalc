'use client';

import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef, ComponentRef, Ref } from 'react';
import { useTransientOpen } from '@/lib/hooks/use-transient-open';
import { cn } from '@/lib/utils';

function TooltipProvider({
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Provider> & {
  ref?: Ref<ComponentRef<typeof TooltipPrimitive.Provider>>;
}) {
  return <TooltipPrimitive.Provider data-slot="tooltip-provider" {...props} />;
}

/**
 * Without `open` the tooltip holds its own open state and closes when Activity hides the page;
 * with `open` the caller owns it (useTransientOpen). A hide that closes the tooltip skips Radix's
 * provider bookkeeping, so the first hover after a return opens without the delay.
 */
function Tooltip({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Root> & {
  ref?: Ref<ComponentRef<typeof TooltipPrimitive.Root>>;
}) {
  const openState = useTransientOpen({ open, defaultOpen, onOpenChange });
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} {...openState} />;
}

function TooltipTrigger({
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger> & {
  ref?: Ref<ComponentRef<typeof TooltipPrimitive.Trigger>>;
}) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

interface TooltipContentProps extends ComponentPropsWithoutRef<typeof TooltipPrimitive.Content> {
  ref?: Ref<ComponentRef<typeof TooltipPrimitive.Content>>;
}

function TooltipContent({ className, sideOffset = 4, ref, ...props }: TooltipContentProps) {
  return (
    <TooltipPrimitive.Content
      data-slot="tooltip-content"
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        'z-50 overflow-hidden rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-overlay pop',
        className,
      )}
      {...props}
    />
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
