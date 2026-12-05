'use client';

/**
 * My Worksheets — interactive client shell.
 *
 * Receives the initial worksheet list and session user from the Server
 * Component page; handles search, sort, view-mode, and delete flows locally.
 */

import {
  Clock,
  Eye,
  FileText,
  Grid3X3,
  List,
  Loader2,
  LogIn,
  Plus,
  Search,
  SortAsc,
  SortDesc,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { AlertDialog } from 'radix-ui';
import { useCallback, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { RelativeTime } from '@/components/ui/relative-time';
import { Link } from '@/i18n/navigation';
import { deleteWorksheet } from '@/lib/actions/worksheet';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WorksheetSummary {
  id: string;
  title: string;
  description: string | null;
  visibility: 'PRIVATE' | 'PUBLIC' | 'UNLISTED';
  views: number;
  version: number;
  cellCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorksheetsUser {
  id: string;
  name: string | null;
}

export interface WorksheetsPageClientProps {
  /** Worksheets loaded on the server for the current user */
  initialWorksheets: WorksheetSummary[];
  /** Session user (null when signed out) */
  user: WorksheetsUser | null;
}

type SortField = 'updatedAt' | 'createdAt' | 'title';
type SortDir = 'asc' | 'desc';
type ViewMode = 'grid' | 'list';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WorksheetsPageClient({ initialWorksheets, user }: WorksheetsPageClientProps) {
  const t = useTranslations('worksheets');
  const tAuth = useTranslations('auth');

  const [worksheets, setWorksheets] = useState<WorksheetSummary[]>(initialWorksheets);
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [_isPending, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState(false);
  const pendingDeleteRef = useRef<string | null>(null);
  // The delete confirmation and a failed delete's message belong to the visit that opened them:
  // hiding the page (Activity) closes the dialog and drops the message (preserving-ui-state.md,
  // "Dialog and initialization logic").
  useLayoutEffect(
    () => () => {
      pendingDeleteRef.current = null;
      setDeleteConfirmId(null);
      setDeleteError(false);
    },
    [],
  );

  // Delete handler — triggered when the user confirms in the AlertDialog
  const handleDelete = useCallback(async (id: string) => {
    setDeletingId(id);
    setDeleteError(false);
    try {
      const formData = new FormData();
      formData.set('worksheetId', id);
      const result = await deleteWorksheet({ success: false, error: '' }, formData);
      if (result.success) {
        startTransition(() => {
          setWorksheets((prev) => prev.filter((w) => w.id !== id));
        });
      } else {
        setDeleteError(true);
      }
    } catch {
      setDeleteError(true);
    } finally {
      setDeletingId(null);
    }
  }, []);

  // Prompt the user via AlertDialog before deleting
  const promptDelete = useCallback((id: string) => {
    pendingDeleteRef.current = id;
    setDeleteConfirmId(id);
  }, []);

  const confirmDelete = useCallback(() => {
    if (pendingDeleteRef.current) {
      void handleDelete(pendingDeleteRef.current);
      pendingDeleteRef.current = null;
    }
    setDeleteConfirmId(null);
  }, [handleDelete]);

  const cancelDelete = useCallback(() => {
    pendingDeleteRef.current = null;
    setDeleteConfirmId(null);
  }, []);

  // Filter and sort
  const filtered = worksheets
    .filter(
      (w) =>
        w.title.toLowerCase().includes(search.toLowerCase()) ||
        (w.description ?? '').toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => {
      let cmp: number;
      if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else {
        cmp = new Date(a[sortField]).getTime() - new Date(b[sortField]).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">{t('title')}</h1>
          <p className="mt-1 text-muted-foreground text-sm">{t('subtitle')}</p>
        </div>
        <Link
          href="/worksheet"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Plus className="size-4" />
          {t('newWorksheet')}
        </Link>
      </div>

      {/* Search & Controls */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input
            type="text"
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-input bg-card text-foreground text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        </div>

        <div className="flex gap-2">
          {/* Sort toggle */}
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-input bg-card text-foreground text-sm hover:bg-accent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={t('sortDirection')}
            title={t('sortDirection')}
          >
            {sortDir === 'desc' ? (
              <SortDesc className="size-4" aria-hidden="true" />
            ) : (
              <SortAsc className="size-4" aria-hidden="true" />
            )}
          </button>

          {/* Sort field */}
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            aria-label={t('sortBy')}
            className="px-3 py-2.5 rounded-xl border border-input bg-card text-foreground text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <option value="updatedAt">{t('sortUpdated')}</option>
            <option value="createdAt">{t('sortCreated')}</option>
            <option value="title">{t('sortTitle')}</option>
          </select>

          {/* View mode */}
          <div className="flex rounded-xl border border-border overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                viewMode === 'grid'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card text-foreground hover:bg-accent'
              }`}
              aria-label={t('gridView')}
            >
              <Grid3X3 className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                viewMode === 'list'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card text-foreground hover:bg-accent'
              }`}
              aria-label={t('listView')}
            >
              <List className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {deleteError && (
        <p
          role="alert"
          className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400"
        >
          {t('deleteFailed')}
        </p>
      )}

      {/* Signed-out state */}
      {!user && (
        <div className="text-center py-20">
          <LogIn className="size-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h2 className="text-lg font-medium text-foreground mb-2">{tAuth('signInRequired')}</h2>
          <p className="text-muted-foreground text-sm mb-6">{tAuth('signInSubtitle')}</p>
          <Link
            href="/auth/signin"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <LogIn className="size-4" />
            {tAuth('signIn')}
          </Link>
        </div>
      )}

      {/* Empty state */}
      {user && worksheets.length === 0 && (
        <div className="text-center py-20">
          <FileText className="size-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <h2 className="text-lg font-medium text-foreground mb-2">{t('emptyTitle')}</h2>
          <p className="text-muted-foreground text-sm mb-6">{t('emptyDescription')}</p>
          <Link
            href="/worksheet"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-medium text-sm hover:bg-primary/90 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Plus className="size-4" />
            {t('createFirst')}
          </Link>
        </div>
      )}

      {/* No results */}
      {worksheets.length > 0 && filtered.length === 0 && (
        <div className="text-center py-12">
          <Search className="size-8 text-muted-foreground mx-auto mb-3 opacity-50" />
          <p className="text-muted-foreground text-sm">{t('noResults')}</p>
        </div>
      )}

      {/* Grid view */}
      {filtered.length > 0 && viewMode === 'grid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <AnimatePresence mode="popLayout">
            {filtered.map((ws) => (
              <m.div
                key={ws.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
              >
                <div className="group relative rounded-2xl border border-border p-5 hover:border-primary/30 transition-all bg-card">
                  <Link href={`/worksheet?id=${ws.id}`} className="block">
                    <h3 className="font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                      {ws.title}
                    </h3>
                    {ws.description && (
                      <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
                        {ws.description}
                      </p>
                    )}
                    <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="size-3.5" />
                        <RelativeTime date={ws.updatedAt} />
                      </span>
                      <span className="flex items-center gap-1">
                        <Eye className="size-3.5" />
                        {ws.views}
                      </span>
                      <span className="flex items-center gap-1">
                        <FileText className="size-3.5" />
                        {t('cellCount', { count: ws.cellCount })}
                      </span>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => promptDelete(ws.id)}
                    disabled={deletingId === ws.id}
                    className="absolute top-3 right-3 p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:opacity-100"
                    aria-label={t('delete')}
                  >
                    {deletingId === ws.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                  </button>
                </div>
              </m.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* List view */}
      {filtered.length > 0 && viewMode === 'list' && (
        <div className="rounded-2xl border border-border overflow-hidden">
          <AnimatePresence mode="popLayout">
            {filtered.map((ws, i) => (
              <m.div
                key={ws.id}
                layout
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15, delay: i * 0.03 }}
              >
                <div
                  className={`group flex items-center gap-4 px-5 py-4 hover:bg-accent/50 transition-colors ${i > 0 ? 'border-t border-border' : ''}`}
                >
                  <Link href={`/worksheet?id=${ws.id}`} className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                      <FileText className="size-5 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <h3 className="font-medium text-foreground truncate group-hover:text-primary transition-colors">
                          {ws.title}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          <RelativeTime date={ws.updatedAt} /> ·{' '}
                          {t('cellCount', { count: ws.cellCount })} · {ws.views} {t('views')}
                        </p>
                      </div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => promptDelete(ws.id)}
                    disabled={deletingId === ws.id}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:opacity-100"
                    aria-label={t('delete')}
                  >
                    {deletingId === ws.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                  </button>
                </div>
              </m.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {/* Delete confirmation dialog */}
      <AlertDialog.Root
        open={deleteConfirmId !== null}
        onOpenChange={(open) => {
          if (!open) cancelDelete();
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm pop" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 grid w-full max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 border border-border bg-popover p-6 shadow-overlay rounded-xl pop">
            <AlertDialog.Title className="text-lg font-semibold text-foreground">
              {t('deleteConfirmTitle')}
            </AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              {t('deleteConfirm')}
            </AlertDialog.Description>
            <div className="flex justify-end gap-3 mt-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" onClick={cancelDelete}>
                  {t('cancel')}
                </Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button
                  variant="destructive"
                  onClick={confirmDelete}
                  className="bg-red-600 hover:bg-red-700 text-white"
                >
                  {t('delete')}
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
