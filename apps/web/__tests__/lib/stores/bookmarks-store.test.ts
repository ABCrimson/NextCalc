import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type Bookmark,
  useBookmarksByType,
  useBookmarksStore,
  useIsBookmarked,
} from '@/lib/stores/bookmarks-store';

const makeBookmark = (
  id: string,
  type: Bookmark['type'] = 'topic',
): Omit<Bookmark, 'createdAt'> => ({
  id,
  type,
  title: `Bookmark ${id}`,
  path: `/learn/${id}`,
});

describe('bookmarks-store', () => {
  beforeEach(() => {
    useBookmarksStore.setState({ bookmarks: [] });
  });

  afterEach(() => {
    useBookmarksStore.setState({ bookmarks: [] });
  });

  describe('addBookmark', () => {
    it('adds a bookmark to the store', () => {
      const { addBookmark } = useBookmarksStore.getState();
      addBookmark(makeBookmark('topic:algebra'));

      const { bookmarks } = useBookmarksStore.getState();
      expect(bookmarks).toHaveLength(1);
      expect(bookmarks[0]!.id).toBe('topic:algebra');
      expect(bookmarks[0]!.title).toBe('Bookmark topic:algebra');
      expect(bookmarks[0]!.createdAt).toBeTypeOf('number');
    });

    it('does not add duplicate bookmarks', () => {
      const { addBookmark } = useBookmarksStore.getState();
      addBookmark(makeBookmark('topic:algebra'));
      addBookmark(makeBookmark('topic:algebra'));

      const { bookmarks } = useBookmarksStore.getState();
      expect(bookmarks).toHaveLength(1);
    });

    it('adds multiple different bookmarks', () => {
      const { addBookmark } = useBookmarksStore.getState();
      addBookmark(makeBookmark('topic:algebra'));
      addBookmark(makeBookmark('topic:calculus'));
      addBookmark(makeBookmark('def:derivative', 'definition'));

      const { bookmarks } = useBookmarksStore.getState();
      expect(bookmarks).toHaveLength(3);
    });
  });

  describe('removeBookmark', () => {
    it('removes an existing bookmark', () => {
      const { addBookmark } = useBookmarksStore.getState();
      addBookmark(makeBookmark('topic:algebra'));
      addBookmark(makeBookmark('topic:calculus'));

      useBookmarksStore.getState().removeBookmark('topic:algebra');

      const { bookmarks } = useBookmarksStore.getState();
      expect(bookmarks).toHaveLength(1);
      expect(bookmarks[0]!.id).toBe('topic:calculus');
    });

    it('does nothing for non-existent id', () => {
      const { addBookmark } = useBookmarksStore.getState();
      addBookmark(makeBookmark('topic:algebra'));

      useBookmarksStore.getState().removeBookmark('nonexistent');

      expect(useBookmarksStore.getState().bookmarks).toHaveLength(1);
    });
  });

  describe('useIsBookmarked', () => {
    it('returns true for an existing bookmark', () => {
      useBookmarksStore.getState().addBookmark(makeBookmark('topic:algebra'));
      const { result } = renderHook(() => useIsBookmarked('topic:algebra'));
      expect(result.current).toBe(true);
    });

    it('returns false for a non-existent bookmark', () => {
      const { result } = renderHook(() => useIsBookmarked('nonexistent'));
      expect(result.current).toBe(false);
    });

    it('re-renders when the bookmark is added and removed', () => {
      const { result } = renderHook(() => useIsBookmarked('topic:algebra'));
      expect(result.current).toBe(false);

      act(() => useBookmarksStore.getState().addBookmark(makeBookmark('topic:algebra')));
      expect(result.current).toBe(true);

      act(() => useBookmarksStore.getState().removeBookmark('topic:algebra'));
      expect(result.current).toBe(false);
    });
  });

  describe('toggleBookmark', () => {
    it('adds a bookmark when not present', () => {
      useBookmarksStore.getState().toggleBookmark(makeBookmark('topic:algebra'));
      expect(useBookmarksStore.getState().bookmarks).toHaveLength(1);
    });

    it('removes a bookmark when already present', () => {
      useBookmarksStore.getState().addBookmark(makeBookmark('topic:algebra'));
      useBookmarksStore.getState().toggleBookmark(makeBookmark('topic:algebra'));
      expect(useBookmarksStore.getState().bookmarks).toHaveLength(0);
    });
  });

  describe('useBookmarksByType', () => {
    it('filters bookmarks by type', () => {
      const store = useBookmarksStore.getState();
      store.addBookmark(makeBookmark('topic:algebra', 'topic'));
      store.addBookmark(makeBookmark('def:derivative', 'definition'));
      store.addBookmark(makeBookmark('topic:calculus', 'topic'));
      store.addBookmark(makeBookmark('prob:integral', 'problem'));

      const { result } = renderHook(() => useBookmarksByType('topic'));
      expect(result.current).toHaveLength(2);
      expect(result.current.every((b) => b.type === 'topic')).toBe(true);
    });

    it('returns empty array when no bookmarks of type exist', () => {
      useBookmarksStore.getState().addBookmark(makeBookmark('topic:algebra', 'topic'));
      const { result } = renderHook(() => useBookmarksByType('formula'));
      expect(result.current).toHaveLength(0);
    });

    it('re-renders after addBookmark and keeps its identity across unrelated changes', () => {
      let renders = 0;
      const { result } = renderHook(() => {
        renders += 1;
        return useBookmarksByType('topic');
      });
      expect(result.current).toHaveLength(0);

      act(() => useBookmarksStore.getState().addBookmark(makeBookmark('topic:algebra', 'topic')));
      expect(result.current.map((b) => b.id)).toEqual(['topic:algebra']);

      const before = result.current;
      const rendersBefore = renders;
      act(() =>
        useBookmarksStore.getState().addBookmark(makeBookmark('def:derivative', 'definition')),
      );
      expect(result.current).toBe(before);
      expect(renders).toBe(rendersBefore);
    });
  });

  describe('persistence', () => {
    const STORAGE_KEY = 'nextcalc-bookmarks-store';
    const stored = { ...makeBookmark('topic:algebra'), createdAt: 1 };

    beforeEach(() => {
      localStorage.clear();
    });

    it('writes the bookmarks in an envelope at version 1', () => {
      useBookmarksStore.getState().addBookmark(makeBookmark('topic:algebra'));
      const envelope = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      expect(envelope.version).toBe(1);
      expect(Object.keys(envelope.state)).toEqual(['bookmarks']);
    });

    it('migrates a version-0 envelope, keeping only well-formed bookmarks', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          state: { bookmarks: [stored, { id: 7, type: 'topic' }, { ...stored, type: 'video' }] },
          version: 0,
        }),
      );

      await useBookmarksStore.persist.rehydrate();

      expect(useBookmarksStore.getState().bookmarks).toEqual([stored]);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null').version).toBe(1);
    });

    it('drops a version-0 envelope whose bookmarks are not an array', async () => {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ state: { bookmarks: 'nope' }, version: 0 }),
      );

      await useBookmarksStore.persist.rehydrate();

      expect(useBookmarksStore.getState().bookmarks).toEqual([]);
    });
  });

  describe('clearAll', () => {
    it('removes all bookmarks', () => {
      const store = useBookmarksStore.getState();
      store.addBookmark(makeBookmark('a'));
      store.addBookmark(makeBookmark('b'));
      store.addBookmark(makeBookmark('c'));

      store.clearAll();
      expect(useBookmarksStore.getState().bookmarks).toHaveLength(0);
    });
  });
});
