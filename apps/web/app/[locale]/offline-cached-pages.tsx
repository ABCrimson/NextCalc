'use client';

import { useEffect, useState } from 'react';

export interface OfflinePageLink {
  /** Localised path, exactly as the service worker caches it. */
  href: string;
  name: string;
}

interface OfflinePagesProps {
  pages: readonly OfflinePageLink[];
  label: string;
  emptyMessage: string;
}

/**
 * Lists only the pages the Cache Storage API actually holds. The service worker
 * caches pages at runtime as they are visited, so the set differs per device.
 */
export function OfflinePages({ pages, label, emptyMessage }: OfflinePagesProps) {
  const [cached, setCached] = useState<readonly OfflinePageLink[] | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function probe() {
      if (typeof caches === 'undefined') {
        if (!cancelled) setCached([]);
        return;
      }
      const hits = await Promise.all(
        pages.map(async (page) => {
          try {
            return (await caches.match(page.href)) ? page : null;
          } catch {
            return null;
          }
        }),
      );
      if (!cancelled) setCached(hits.filter((page) => page !== null));
    }

    void probe();
    return () => {
      cancelled = true;
    };
  }, [pages]);

  if (cached === null) return null;

  if (cached.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  }

  return (
    <nav aria-label={label}>
      <ul className="space-y-2">
        {cached.map((page) => (
          <li key={page.href}>
            <a
              href={page.href}
              className="inline-block rounded-lg px-4 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {page.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
