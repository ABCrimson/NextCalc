import 'vitest';

// The jest-dom matchers are typed by '@testing-library/jest-dom/vitest' (imported in test/setup.ts);
// this file adds the one jest-axe matcher.
declare module 'vitest' {
  interface Assertion<T = unknown> extends jest.Matchers<void> {
    toHaveNoViolations(): T;
  }
}
