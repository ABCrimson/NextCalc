import { describe, expect, it } from 'vitest';
import { applyBounds } from './variable-sliders';

describe('applyBounds', () => {
  const cfg = { value: 1, min: -10, max: 10 };

  it('clamps the stored value when max drops below it', () => {
    expect(applyBounds(cfg, { max: 0.5 })).toEqual({ value: 0.5, min: -10, max: 0.5 });
  });

  it('clamps the stored value when min rises above it', () => {
    expect(applyBounds(cfg, { min: 3 })).toEqual({ value: 3, min: 3, max: 10 });
  });

  it('keeps the value when it still fits the new bounds', () => {
    expect(applyBounds(cfg, { max: 5 })).toEqual({ value: 1, min: -10, max: 5 });
  });
});
