import 'vitest';

// The jest-dom matchers are typed by '@testing-library/jest-dom/vitest' (imported in test/setup.ts);
// this file adds the one jest-axe matcher through Vitest's Matchers extension point.
declare module 'vitest' {
  interface Matchers<R, T> {
    toHaveNoViolations(): R;
  }
}
