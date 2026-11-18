import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef, ComponentRef, Ref } from 'react';
import { cn } from '@/lib/utils';

/**
 * A segmented control that picks one value (`type="single"`, exposed as a radiogroup of
 * radios) or several (`type="multiple"`). Use it instead of Tabs when the choice changes the
 * data of one view rather than showing a separate panel per option.
 */
function ToggleGroup({
  className,
  ref,
  ...props
}: ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root> & {
  ref?: Ref<ComponentRef<typeof ToggleGroupPrimitive.Root>>;
}) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      ref={ref}
      className={cn(
        'inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

interface ToggleGroupItemProps extends ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> {
  ref?: Ref<ComponentRef<typeof ToggleGroupPrimitive.Item>>;
}

function ToggleGroupItem({ className, ref, ...props }: ToggleGroupItemProps) {
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 border border-transparent data-[state=on]:border-foreground data-[state=on]:bg-background data-[state=on]:text-foreground forced-colors:border-[color:Canvas] forced-colors:data-[state=on]:border-[color:Highlight]',
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
