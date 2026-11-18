/**
 * Verdict and receipt glyphs as inline SVG (spec 4.5): 1em boxes, aria-hidden, currentColor. The
 * shapes are never text characters, so they do not depend on platform symbol fonts.
 */
import type { ReactNode } from 'react';

export interface GlyphProps {
  readonly className?: string | undefined;
}

function Glyph({
  name,
  className,
  children,
}: GlyphProps & { readonly name: string; readonly children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      data-glyph={name}
      className={className}
    >
      {children}
    </svg>
  );
}

export function Diamond({ className }: GlyphProps) {
  return (
    <Glyph name="diamond" className={className}>
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="currentColor" />
    </Glyph>
  );
}

export function Check({ className }: GlyphProps) {
  return (
    <Glyph name="check" className={className}>
      <path
        d="M3 8.5 6.5 12 13 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Glyph>
  );
}

export function DottedRing({ className }: GlyphProps) {
  return (
    <Glyph name="dotted-ring" className={className}>
      <circle
        cx="8"
        cy="8"
        r="5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="1.5 2"
      />
    </Glyph>
  );
}

export function Cross({ className }: GlyphProps) {
  return (
    <Glyph name="cross" className={className}>
      <path
        d="M4 4 12 12M12 4 4 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Glyph>
  );
}

export function Tombstone({ className }: GlyphProps) {
  return (
    <Glyph name="tombstone" className={className}>
      <rect x="4" y="3" width="8" height="10" fill="currentColor" />
    </Glyph>
  );
}
