/**
 * Direction-field equation table, shared by the GPU component and the
 * simulation registry.
 *
 * The WGSL compute shader in `components/plots/gpu-direction-field.tsx`
 * evaluates the system selected by the integer `eqTypeToInt` returns, with the
 * default parameters `eqParams` returns. They live here, in `lib/`, so the
 * registry can name the equation types without importing a component.
 *
 * @module lib/simulation/direction-field
 */

/** Supported ODE equation types for the direction field shader. */
export type FieldEquationType =
  | 'custom'
  | 'lotka-volterra'
  | 'van-der-pol'
  | 'stable-spiral'
  | 'pendulum';

/** Equation type → integer selector passed to WGSL shader. */
export function eqTypeToInt(eq: FieldEquationType): number {
  switch (eq) {
    case 'lotka-volterra':
      return 1;
    case 'van-der-pol':
      return 2;
    case 'stable-spiral':
      return 3;
    case 'pendulum':
      return 4;
    default:
      return 0;
  }
}

/** Default shader parameters for each equation type. */
export function eqParams(eq: FieldEquationType): [number, number] {
  switch (eq) {
    case 'lotka-volterra':
      return [1.5, 1.0]; // a=1.5, b=1.0
    case 'van-der-pol':
      return [1.0, 0.0]; // mu=1.0
    case 'stable-spiral':
      return [0.1, 0.0]; // alpha=0.1
    case 'pendulum':
      return [0.1, 0.0]; // gamma=0.1
    default:
      return [0.0, 0.0];
  }
}
