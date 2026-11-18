/**
 * React's CSSProperties is closed over csstype, so a custom property in a
 * `style` prop needs module augmentation (@types/react's own advice). Density
 * is set per page root, never on <html> (spec 5.4).
 */
export {};

declare module 'react' {
  interface CSSProperties {
    '--density'?: 'comfortable' | 'compact';
  }
}
