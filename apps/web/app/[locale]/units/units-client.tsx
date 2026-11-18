'use client';

import type { Variants } from 'motion/react';
import { m } from 'motion/react';

interface CategoryCard {
  icon: string;
  label: string;
  description: string;
  unitCount: number;
  exampleUnits: string;
  colorClasses: string;
  headingClasses: string;
  textClasses: string;
  countClasses: string;
}

interface UnitsClientProps {
  categoryCards: CategoryCard[];
}

/** Stagger container: children animate in sequence at 70 ms intervals. */
const containerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.07,
    },
  },
};

/** Individual card entrance: fade up from 20 px with a subtle scale. */
const cardVariants: Variants = {
  hidden: { opacity: 0, y: 20, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.4,
      ease: [0.25, 0.46, 0.45, 0.94],
    },
  },
};

/**
 * Staggered animated category card grid.
 * Cards entrance-animate in sequence on initial mount.
 * Each card's content scales slightly on group hover.
 */
export function UnitsCategories({ categoryCards }: UnitsClientProps) {
  return (
    <m.div
      className="grid gap-4 sm:grid-cols-2 md:grid-cols-3"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {categoryCards.map((card) => (
        <m.div
          key={card.label}
          variants={cardVariants}
          className={`group relative p-5 rounded-xl bg-linear-to-br/oklab ${card.colorClasses} border transition-all duration-300`}
        >
          {/* Hover shimmer overlay */}
          <div className="absolute inset-0 rounded-xl bg-linear-to-br/oklab from-white/5 to-white/0 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

          {/* Corner accent glow */}
          <div className="absolute top-0 right-0 size-20 rounded-bl-full opacity-10 bg-linear-to-bl/oklab from-white to-transparent" />

          {/* Content scales on hover per requirement */}
          <div className="relative transition-transform duration-300 group-hover:scale-[1.02]">
            <h3
              className={`text-base font-semibold mb-1 flex items-center gap-2 ${card.headingClasses}`}
            >
              <span
                className="text-xl size-7 flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                {card.icon}
              </span>
              {card.label}
            </h3>
            <p className={`text-xs mb-2 ${card.textClasses}`}>{card.description}</p>
            <p className={`text-xs font-mono ${card.countClasses}`}>{card.exampleUnits}</p>
            <p className={`text-xs mt-1 ${card.countClasses}`}>{card.unitCount} units</p>
          </div>
        </m.div>
      ))}
    </m.div>
  );
}
