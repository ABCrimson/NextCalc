'use client';

import { useVirtualizer } from '@tanstack/react-virtual';
import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { memo, useDeferredValue, useMemo, useRef } from 'react';
import { Card } from '@/components/ui/card';
import { formatResultWithSeparators, useThousandsSeparator } from '@/lib/stores/settings-store';
import type { HistoryEntry } from '@/types/calculator';

interface HistoryProps {
  entries: readonly HistoryEntry[];
  onSelect?: (entry: HistoryEntry) => void;
}

// Memoize individual history items to prevent unnecessary re-renders
const HistoryItem = memo(function HistoryItem({
  entry,
  onSelect,
  thousandsSeparator,
}: {
  entry: HistoryEntry;
  onSelect?: (entry: HistoryEntry) => void;
  thousandsSeparator: boolean;
}) {
  const format = useFormatter();
  const t = useTranslations('calc');
  const locale = useLocale();
  const formattedResult = formatResultWithSeparators(entry.result, thousandsSeparator, locale);

  return (
    <m.button
      key={entry.id}
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      whileHover={{ scale: 1.02, x: 4 }}
      whileTap={{ scale: 0.98 }}
      onClick={() => onSelect?.(entry)}
      className="w-full text-left p-4 rounded-xl glass backdrop-blur-md border border-white/10 shadow-sm hover:shadow-lg hover:shadow-primary/10 transition-all duration-300 group ring-1 ring-white/5 hover:ring-white/10"
      aria-label={t('loadCalculation', { expression: entry.expression, result: formattedResult })}
    >
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs text-muted-foreground/60 font-medium tracking-wide uppercase">
          {format.dateTime(new Date(entry.timestamp), {
            hour: 'numeric',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
      </div>
      <div className="text-sm font-mono text-muted-foreground mb-2 group-hover:text-foreground transition-colors duration-200">
        {entry.expression}
      </div>
      <div className="text-lg font-mono font-bold bg-linear-to-r/oklab from-primary to-primary/70 bg-clip-text text-transparent">
        = {formattedResult}
      </div>
    </m.button>
  );
});

export function History({ entries, onSelect }: HistoryProps) {
  const t = useTranslations('calc');
  // React 19: useDeferredValue keeps UI responsive during expensive history renders
  const deferredEntries = useDeferredValue(entries);
  const thousandsSeparator = useThousandsSeparator();

  // Ref for the parent scrollable element
  const parentRef = useRef<HTMLDivElement>(null);

  // Memoize animation config to prevent recreation on every render
  const containerVariants = useMemo(
    () => ({
      initial: { opacity: 0, y: 20 },
      animate: { opacity: 1, y: 0 },
      transition: { duration: 0.5, delay: 0.4, ease: [0.4, 0, 0.2, 1] as const },
    }),
    [],
  );

  // TanStack Virtual: Virtualize the list for optimal performance with 100+ items
  const virtualizer = useVirtualizer({
    count: deferredEntries.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 110, // Initial height guess; measureElement replaces it with the real height
    overscan: 5, // Render 5 extra items above/below viewport
    gap: 8, // Gap between items
  });

  if (deferredEntries.length === 0) {
    return null;
  }

  return (
    <m.div {...containerVariants}>
      <Card className="p-6 glass-heavy noise rounded-2xl shadow-2xl shadow-primary/10 ring-1 ring-white/5 transition-all duration-300">
        <h3 className="text-xs font-semibold mb-4 text-muted-foreground uppercase tracking-[0.15em] flex items-center gap-2">
          <span className="w-1 h-4 bg-linear-to-b/oklab from-primary to-primary/50 rounded-full" />
          {t('historyCount', { count: deferredEntries.length })}
        </h3>

        {/* Virtualized scroll container */}
        <div
          ref={parentRef}
          className="h-56 overflow-auto pr-4 scrollbar-thin scrollbar-thumb-muted scrollbar-track-background"
        >
          {/* The <ul> spacer sizes to the full virtual height so it can directly
              contain the <li> items (axe requires <ul> children to be <li>). */}
          <ul
            className="relative m-0 w-full list-none p-0"
            style={{ height: `${virtualizer.getTotalSize()}px` }}
            aria-label={t('historyLabel')}
          >
            {/* Only render visible items + overscan */}
            <AnimatePresence initial={false}>
              {virtualizer.getVirtualItems().map((virtualItem) => {
                const entry = deferredEntries[virtualItem.index];
                if (!entry) return null;
                return (
                  <li
                    key={entry.id}
                    ref={virtualizer.measureElement}
                    data-index={virtualItem.index}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualItem.start}px)`,
                    }}
                  >
                    <HistoryItem
                      entry={entry}
                      thousandsSeparator={thousandsSeparator}
                      {...(onSelect ? { onSelect } : {})}
                    />
                  </li>
                );
              })}
            </AnimatePresence>
          </ul>
        </div>
      </Card>
    </m.div>
  );
}
