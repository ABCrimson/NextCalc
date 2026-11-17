import { Slider as SliderPrimitive } from 'radix-ui';
import type { ComponentPropsWithoutRef, ComponentRef, Ref } from 'react';
import { cn } from '@/lib/utils';

interface SliderProps extends ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
  ref?: Ref<ComponentRef<typeof SliderPrimitive.Root>>;
}

const THUMB_CLASS =
  'block size-5 rounded-full border-2 border-primary bg-background transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50';

function Slider({
  className,
  ref,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  ...props
}: SliderProps) {
  const thumbCount = (props.value ?? props.defaultValue ?? [props.min ?? 0]).length;
  const thumbs = Array.from({ length: thumbCount }, (_, i) => i);
  // A range slider labels its thumbs "<label> (minimum)" / "<label> (maximum)" so they stay distinct.
  const thumbLabel = (index: number): string | undefined => {
    if (ariaLabel === undefined || thumbCount !== 2) return ariaLabel;
    return `${ariaLabel} (${index === 0 ? 'minimum' : 'maximum'})`;
  };

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      ref={ref}
      className={cn('relative flex w-full touch-none select-none items-center', className)}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary"
      >
        <SliderPrimitive.Range data-slot="slider-range" className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      {thumbs.map((i) => (
        <SliderPrimitive.Thumb
          key={i}
          data-slot="slider-thumb"
          aria-label={thumbLabel(i)}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          className={THUMB_CLASS}
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
