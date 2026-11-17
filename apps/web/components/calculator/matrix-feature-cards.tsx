'use client';

import { m } from 'motion/react';
import { type Messages, useTranslations } from 'next-intl';

interface FeatureCard {
  /** Card key under `matrix.cards` (title and description). */
  key: keyof Messages['matrix']['cards'];
  symbol: string;
  symbolIsMono: boolean;
}

const FEATURE_CARDS: FeatureCard[] = [
  {
    key: 'basicOperations',
    symbol: '+',
    symbolIsMono: false,
  },
  {
    key: 'matrixMultiplication',
    symbol: '×',
    symbolIsMono: false,
  },
  {
    key: 'determinant',
    symbol: '|A|',
    symbolIsMono: true,
  },
  {
    key: 'matrixInverse',
    symbol: 'A⁻¹',
    symbolIsMono: true,
  },
  {
    key: 'transpose',
    symbol: 'Aᵀ',
    symbolIsMono: true,
  },
  {
    key: 'specialMatrices',
    symbol: 'I',
    symbolIsMono: false,
  },
];

/** Stagger container: reveals children one-by-one on mount */
const containerVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.1,
      delayChildren: 0.05,
    },
  },
};

/** Individual card: fades up into place */
const cardVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: [0.22, 0.61, 0.36, 1] as const },
  },
};

export function MatrixFeatureCards() {
  const t = useTranslations('matrix.cards');

  return (
    <m.div
      className="grid gap-6 md:grid-cols-2"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {FEATURE_CARDS.map((card) => (
        <m.div
          key={card.key}
          variants={cardVariants}
          className="p-6 rounded-xl border border-border bg-card min-w-0"
        >
          <div className="flex items-center gap-2.5 mb-3">
            <span
              className={`text-lg font-mono font-bold shrink-0 text-foreground${card.symbolIsMono ? '' : ' not-italic'}`}
              aria-hidden="true"
            >
              {card.symbol}
            </span>
            <h3 className="text-base font-semibold truncate text-foreground">
              {t(`${card.key}.title`)}
            </h3>
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground">
            {t(`${card.key}.description`)}
          </p>
        </m.div>
      ))}
    </m.div>
  );
}
