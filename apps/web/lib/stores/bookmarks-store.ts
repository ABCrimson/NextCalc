/**
 * Bookmarks Store
 *
 * Zustand store for learning bookmarks. Users can bookmark topics,
 * definitions, problems and formulas for quick access. Persisted to
 * localStorage under "nextcalc-bookmarks-store". Components read bookmarks
 * through the selector hooks below, which re-render on every change.
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const BOOKMARK_TYPES = ['topic', 'definition', 'problem', 'formula'] as const;

export interface Bookmark {
  /** Unique ID (type:slug format) */
  readonly id: string;
  /** What kind of content is bookmarked */
  readonly type: (typeof BOOKMARK_TYPES)[number];
  /** Display title */
  readonly title: string;
  /** URL path (without locale prefix) */
  readonly path: string;
  /** When bookmarked */
  readonly createdAt: number;
  /** Optional metadata */
  readonly category?: string;
}

interface BookmarksState {
  readonly bookmarks: readonly Bookmark[];
}

interface BookmarksActions {
  addBookmark: (bookmark: Omit<Bookmark, 'createdAt'>) => void;
  removeBookmark: (id: string) => void;
  toggleBookmark: (bookmark: Omit<Bookmark, 'createdAt'>) => void;
  clearAll: () => void;
}

type BookmarksStore = BookmarksState & BookmarksActions;

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

/** Version of the stored envelope; bump it with a `migrate` step. */
const BOOKMARKS_STORAGE_VERSION = 1;

function isBookmarkType(value: unknown): value is Bookmark['type'] {
  return BOOKMARK_TYPES.some((type) => type === value);
}

/** Whether a stored value has the shape of a {@link Bookmark}. */
function isBookmark(item: unknown): item is Bookmark {
  if (typeof item !== 'object' || item === null) return false;
  const fields: Partial<Record<keyof Bookmark, unknown>> = item;
  const { id, type, title, path, createdAt, category } = fields;
  return (
    typeof id === 'string' &&
    isBookmarkType(type) &&
    typeof title === 'string' &&
    typeof path === 'string' &&
    typeof createdAt === 'number' &&
    (category === undefined || typeof category === 'string')
  );
}

/**
 * Upgrades an envelope written at an older version. Version 0 (written
 * before versioning) has today's shape: its well-formed bookmarks are kept.
 * Anything else yields no bookmarks.
 */
function migrateBookmarks(persisted: unknown, fromVersion: number): BookmarksState {
  if (fromVersion !== 0 || typeof persisted !== 'object' || persisted === null) {
    return { bookmarks: [] };
  }
  const { bookmarks }: { bookmarks?: unknown } = persisted;
  return { bookmarks: Array.isArray(bookmarks) ? bookmarks.filter(isBookmark) : [] };
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useBookmarksStore = create<BookmarksStore>()(
  devtools(
    persist(
      (set, get) => ({
        bookmarks: [],

        addBookmark: (bookmark) => {
          const existing = get().bookmarks;
          if (existing.some((b) => b.id === bookmark.id)) return;
          set(
            {
              bookmarks: [...existing, { ...bookmark, createdAt: Date.now() }],
            },
            false,
            'addBookmark',
          );
        },

        removeBookmark: (id) => {
          set({ bookmarks: get().bookmarks.filter((b) => b.id !== id) }, false, 'removeBookmark');
        },

        toggleBookmark: (bookmark) => {
          const state = get();
          if (state.bookmarks.some((b) => b.id === bookmark.id)) {
            set(
              { bookmarks: state.bookmarks.filter((b) => b.id !== bookmark.id) },
              false,
              'removeBookmark',
            );
          } else {
            set(
              {
                bookmarks: [...state.bookmarks, { ...bookmark, createdAt: Date.now() }],
              },
              false,
              'addBookmark',
            );
          }
        },

        clearAll: () => {
          set({ bookmarks: [] }, false, 'clearAll');
        },
      }),
      {
        name: 'nextcalc-bookmarks-store',
        partialize: (store): BookmarksState => ({ bookmarks: store.bookmarks }),
        version: BOOKMARKS_STORAGE_VERSION,
        migrate: migrateBookmarks,
      },
    ),
    {
      name: 'bookmarks-store',
      enabled: process.env.NODE_ENV === 'development',
    },
  ),
);

// ---------------------------------------------------------------------------
// Selector hooks
// ---------------------------------------------------------------------------

export const useBookmarks = (): readonly Bookmark[] => useBookmarksStore((s) => s.bookmarks);

/** Whether the bookmark `id` exists; re-renders when that changes. */
export const useIsBookmarked = (id: string): boolean =>
  useBookmarksStore((s) => s.bookmarks.some((b) => b.id === id));

/** The bookmarks of `type`; re-renders only when that list changes. */
export const useBookmarksByType = (type: Bookmark['type']): readonly Bookmark[] =>
  useBookmarksStore(useShallow((s) => s.bookmarks.filter((b) => b.type === type)));

export const useBookmarkActions = () =>
  useBookmarksStore(
    useShallow((s) => ({
      add: s.addBookmark,
      remove: s.removeBookmark,
      toggle: s.toggleBookmark,
      clear: s.clearAll,
    })),
  );
