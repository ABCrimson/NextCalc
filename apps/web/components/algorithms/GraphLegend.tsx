'use client';

/**
 * GraphLegend: swatches and labels for the node states a graph visualizer uses.
 * Each swatch reads the style table the canvas draws from, so colour and the
 * dashed frontier stroke always match.
 */

import { useTranslations } from 'next-intl';
import { FRONTIER_DASH, NODE_STATE_STYLE, type NodeState } from './UnifiedGraphRenderer';

export interface GraphLegendProps {
  /** The states to list, in display order. */
  states: readonly NodeState[];
}

export function GraphLegend({ states }: GraphLegendProps) {
  const t = useTranslations('algorithms');

  return (
    <ul aria-label={t('legend.label')} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {states.map((state) => {
        const style = NODE_STATE_STYLE[state];
        return (
          <li key={state} className="flex items-center gap-1.5">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <circle
                cx="9"
                cy="9"
                r="7"
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth="2"
                {...(state === 'frontier' && { strokeDasharray: FRONTIER_DASH.join(' ') })}
              />
            </svg>
            <span>{t(`legend.${state}`)}</span>
          </li>
        );
      })}
    </ul>
  );
}
