'use client';

import type { ReactElement } from 'react';
import { Line } from '@/components/line/line';
import { useCalculatorAngleMode } from '@/lib/stores/calculator-store';

/** The home Line, in the angle mode the keypad's DEG/RAD toggle sets (ruling 103: one angle mode on home). */
export function HomeLine(): ReactElement {
  return <Line angleUnit={useCalculatorAngleMode()} />;
}
