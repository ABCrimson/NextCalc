'use client';

/**
 * WorksheetEditor — Jupyter-like notebook editor for NextCalc Pro.
 *
 * Architecture:
 *   - Reads from useWorksheetStore (Zustand + Immer + localStorage persist)
 *   - Renders a vertical list of WorksheetCell components with Motion (motion/react)
 *     layout animations (AnimatePresence handles mount/unmount)
 *   - Toolbar: title editing, export and import JSON, reset
 *   - Add-cell strips (before the first cell and after each), the empty state and the
 *     mobile FAB add cells; a polite status line says when the worksheet is full
 *     (MAX_WORKSHEET_CELLS)
 *   - Variables sidebar: shows all bindings accumulated so far
 *
 * Keyboard shortcuts:
 *   - Shift+Enter inside any math cell  → evaluate cell
 *   - Escape inside any text area       → blur
 *
 * Auto-save:
 *   - Zustand persist middleware serialises to localStorage automatically
 *     under the key "worksheet-storage" after every mutation.
 */

import { MAX_WORKSHEET_CELLS, type WorksheetCell } from '@nextcalc/contracts';
import {
  AlignLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  Globe,
  Plus,
  RotateCcw,
  Save,
  TrendingUp,
  Upload,
  Variable,
  Zap,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useTranslations } from 'next-intl';
import {
  type ChangeEvent,
  type ReactNode,
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ActionResult } from '@/lib/actions/types';
import { type SetWorksheetVisibilityResult, setWorksheetVisibility } from '@/lib/actions/worksheet';
import { useHidePresenceKey } from '@/lib/hooks/use-hide-presence-key';
import {
  type CellKind,
  useWorksheetActions,
  useWorksheetCells,
  useWorksheetId,
  useWorksheetTitle,
  useWorksheetVisibility,
} from '@/lib/stores/worksheet-store';
import { cn } from '@/lib/utils';
import { WorksheetCell as CellComponent } from './cell';
import { CollabBar } from './collab-bar';

// ---------------------------------------------------------------------------
// Publish-to-gallery toggle (GPU Lab)
// ---------------------------------------------------------------------------

const initialVisibilityState: ActionResult<SetWorksheetVisibilityResult> = { success: false };

/**
 * Publishes the current worksheet to the public GPU Lab gallery (visibility
 * PUBLIC) or takes it private again. Disabled until the worksheet has been
 * autosaved to the database (worksheetId present — requires sign-in).
 */
function PublishButton() {
  const t = useTranslations('worksheet');
  const worksheetId = useWorksheetId();
  const visibility = useWorksheetVisibility();
  const { setVisibility } = useWorksheetActions();
  const [state, formAction, isPending] = useActionState(
    setWorksheetVisibility,
    initialVisibilityState,
  );

  // Mirror each server-confirmed visibility into the store once: Activity re-runs this Effect on show
  // (preserving-ui-state.md, "Tracking whether an Effect has run before"), and the kept result must not
  // overwrite a reset, import or peer snapshot made since.
  const appliedRef = useRef(state);
  useEffect(() => {
    if (appliedRef.current === state) return;
    appliedRef.current = state;
    if (state.success && state.data) {
      setVisibility(state.data.visibility);
    }
  }, [state, setVisibility]);

  const isPublished = visibility === 'PUBLIC';
  const disabled = worksheetId === null || isPending;

  const handleToggle = () => {
    if (!worksheetId) return;
    const fd = new FormData();
    fd.set('worksheetId', worksheetId);
    fd.set('visibility', isPublished ? 'PRIVATE' : 'PUBLIC');
    startTransition(() => formAction(fd));
  };

  return (
    <Button
      variant={isPublished ? 'secondary' : 'outline'}
      size="sm"
      className="gap-2 text-xs h-8"
      onClick={handleToggle}
      disabled={disabled}
      title={worksheetId === null ? t('publishHint') : undefined}
      aria-label={isPublished ? t('unpublish') : t('publish')}
      aria-pressed={isPublished}
    >
      <Globe
        className={cn('size-3.5', isPublished ? 'text-foreground' : undefined)}
        aria-hidden="true"
      />
      <span className="hidden sm:inline">{isPublished ? t('published') : t('publish')}</span>
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Toolbar — title + global actions
// ---------------------------------------------------------------------------
interface ToolbarProps {
  titleInputId: string;
}

function Toolbar({ titleInputId }: ToolbarProps) {
  const t = useTranslations('worksheet');
  const title = useWorksheetTitle();
  const { setTitle, resetWorksheet, exportAsJSON, importFromJSON } = useWorksheetActions();
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [importFailed, setImportFailed] = useState(false);
  // The reset confirm and the import failure belong to the visit that saw them: hiding the page (Activity)
  // clears both (preserving-ui-state.md, "Expandable UI" and "Resetting stale status messages").
  useLayoutEffect(
    () => () => {
      setShowResetConfirm(false);
      setImportFailed(false);
    },
    [],
  );

  const handleExport = useCallback(() => {
    const json = exportAsJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title.replace(/\s+/g, '-').toLowerCase()}.json`;
    link.click();
    // The download reads the blob after this task; revoking now can cancel it
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [exportAsJSON, title]);

  const handleImport = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const input = e.currentTarget;
      const file = input.files?.[0];
      if (!file) return;
      // Reset so re-importing the same file works
      input.value = '';
      let imported = false;
      try {
        imported = importFromJSON(await file.text());
      } catch {
        // An unreadable file is reported like an invalid one
      }
      setImportFailed(!imported);
    },
    [importFromJSON],
  );

  const handleReset = useCallback(() => {
    resetWorksheet();
    setShowResetConfirm(false);
  }, [resetWorksheet]);

  return (
    <header className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-6 rounded-xl border border-border/40 px-4 py-3 bg-card">
      {/* Title */}
      <div className="flex-1 min-w-0">
        {isEditingTitle ? (
          <Input
            id={titleInputId}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => setIsEditingTitle(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setIsEditingTitle(false);
            }}
            className="text-xl font-bold h-10 border-primary/60 bg-transparent"
            aria-label="Worksheet title"
            autoFocus
          />
        ) : (
          <button
            type="button"
            onClick={() => setIsEditingTitle(true)}
            className={cn(
              'text-xl font-bold text-left truncate max-w-full',
              'hover:text-primary transition-colors duration-200',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded',
            )}
            aria-label={`Worksheet title: ${title}. Click to edit.`}
          >
            {title}
          </button>
        )}
      </div>

      {/* Action buttons */}
      <nav className="flex items-center gap-2 flex-wrap" aria-label="Worksheet actions">
        {/* Auto-save indicator */}
        <span className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground mr-2">
          <Save className="size-3" aria-hidden="true" />
          Auto-saved
        </span>

        <Button
          variant="outline"
          size="sm"
          className="gap-2 text-xs h-8"
          onClick={handleExport}
          aria-label="Export worksheet as JSON"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Export</span>
        </Button>

        <PublishButton />

        <Button
          variant="outline"
          size="sm"
          className="gap-2 text-xs h-8"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Import worksheet from JSON file"
        >
          <Upload className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Import</span>
        </Button>
        {/* Hidden file input for import */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={handleImport}
          aria-hidden="true"
          tabIndex={-1}
        />
        <p role="alert" className="text-xs text-destructive empty:hidden">
          {importFailed ? t('importFailed') : null}
        </p>

        {showResetConfirm ? (
          <span className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 text-xs h-8 text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={handleReset}
              aria-label="Confirm reset"
            >
              Confirm Reset
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-8"
              onClick={() => setShowResetConfirm(false)}
              aria-label="Cancel reset"
            >
              Cancel
            </Button>
          </span>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="gap-2 text-xs h-8 hover:text-destructive hover:bg-destructive/10"
            onClick={() => setShowResetConfirm(true)}
            aria-label="Reset worksheet — clears all cells"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </Button>
        )}

        {/* Collaboration controls — separator then CollabBar */}
        <div className="h-4 w-px bg-border/50 mx-1 hidden sm:block" aria-hidden="true" />
        <CollabBar />
      </nav>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Add-cell button strip — appears above the first cell and after each cell
// ---------------------------------------------------------------------------
/** Adds a cell of `kind` after `afterId` (`null`: at the beginning; omitted: at the end). */
type AddCellHandler = (kind: CellKind, afterId?: string | null) => void;

interface AddCellStripProps {
  /** The cell the new one follows; `null` inserts at the beginning. */
  afterId: string | null;
  label: string;
  onAdd: AddCellHandler;
}

function AddCellStrip({ afterId, label, onAdd }: AddCellStripProps) {
  const kinds: Array<{ kind: CellKind; icon: ReactNode; label: string }> = [
    {
      kind: 'math',
      icon: <Code2 className="size-3.5" aria-hidden="true" />,
      label: 'Add math cell',
    },
    {
      kind: 'text',
      icon: <AlignLeft className="size-3.5" aria-hidden="true" />,
      label: 'Add text cell',
    },
    {
      kind: 'plot',
      icon: <TrendingUp className="size-3.5" aria-hidden="true" />,
      label: 'Add plot cell',
    },
    {
      kind: 'simulation',
      icon: <Zap className="size-3.5" aria-hidden="true" />,
      label: 'Add simulation cell',
    },
  ];

  return (
    <div
      className={cn(
        'flex items-center justify-center gap-1 py-1.5',
        'opacity-0 focus-within:opacity-100 hover:opacity-100 transition-opacity duration-200',
      )}
      role="toolbar"
      aria-label={label}
    >
      <div className="h-px flex-1 bg-border/40" />
      {kinds.map(({ kind, icon, label: kindLabel }) => (
        <Button
          key={kind}
          variant="ghost"
          size="sm"
          className="h-7 px-2 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => onAdd(kind, afterId)}
          aria-label={`${kindLabel}${afterId ? ' after current cell' : ''}`}
        >
          {icon}
          <span className="hidden sm:inline capitalize">{kind}</span>
        </Button>
      ))}
      <div className="h-px flex-1 bg-border/40" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Variables sidebar — shows accumulated bindings
// ---------------------------------------------------------------------------
function VariablesSidebar({ cells }: { cells: readonly WorksheetCell[] }) {
  const [expanded, setExpanded] = useState(true);

  // Collect all successful variable bindings in order
  const allBindings: Array<{
    name: string;
    value: string;
    cellIndex: number;
    /** True when a later cell rebinds the name, so cells below no longer see this value. */
    shadowed: boolean;
  }> = [];
  const lastBindingByName = new Map<string, number>();
  cells.forEach((cell, idx) => {
    if (cell.kind === 'math' && cell.status === 'success') {
      for (const binding of cell.variables) {
        lastBindingByName.set(binding.name, idx + 1);
        allBindings.push({
          name: binding.name,
          value: String(binding.value),
          cellIndex: idx + 1,
          shadowed: false,
        });
      }
    }
  });
  for (const b of allBindings) {
    b.shadowed = lastBindingByName.get(b.name) !== b.cellIndex;
  }

  if (allBindings.length === 0) return null;

  return (
    <aside
      className="rounded-xl border border-border/50 overflow-hidden bg-card"
      aria-label="Worksheet variables"
    >
      <button
        type="button"
        className={cn(
          'flex items-center justify-between w-full px-4 py-3',
          'text-sm font-medium hover:bg-accent/40 transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        )}
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls="variables-list"
      >
        <div className="flex items-center gap-2">
          <Variable className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>Variables</span>
          <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
            {allBindings.length}
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <ul
          id="variables-list"
          className="divide-y divide-border/30"
          aria-label="Variable bindings"
        >
          {allBindings.map((b) => (
            <li
              key={`${b.cellIndex}:${b.name}`}
              className={cn(
                'flex items-center justify-between px-4 py-2 text-sm',
                b.shadowed && 'opacity-50',
              )}
            >
              <div className="flex items-center gap-2">
                <code className="font-mono font-semibold text-blue-700 dark:text-blue-300">
                  {b.name}
                </code>
                <span className="text-xs text-muted-foreground">from cell [{b.cellIndex}]</span>
                {b.shadowed && (
                  <span className="text-xs text-muted-foreground">(overridden below)</span>
                )}
              </div>
              <code
                className={cn(
                  'font-mono text-emerald-700 dark:text-emerald-400 text-xs',
                  b.shadowed && 'line-through',
                )}
              >
                {b.value}
              </code>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
const EMPTY_STATE_KINDS = [
  {
    kind: 'math',
    icon: Code2,
    color: 'text-muted-foreground',
    label: 'label.math',
    add: 'add.math',
  },
  {
    kind: 'text',
    icon: AlignLeft,
    color: 'text-muted-foreground',
    label: 'label.text',
    add: 'add.text',
  },
  {
    kind: 'plot',
    icon: TrendingUp,
    color: 'text-muted-foreground',
    label: 'label.plot',
    add: 'add.plot',
  },
  {
    kind: 'simulation',
    icon: Zap,
    color: 'text-muted-foreground',
    label: 'label.simulation',
    add: 'add.simulation',
  },
] as const satisfies ReadonlyArray<{
  kind: CellKind;
  icon: unknown;
  color: string;
  label: `label.${CellKind}`;
  add: `add.${CellKind}`;
}>;

function EmptyState({ onAdd }: { onAdd: AddCellHandler }) {
  const t = useTranslations('worksheet.empty');
  return (
    <m.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-16 text-center"
    >
      <BookOpen className="size-12 text-muted-foreground mb-4" aria-hidden="true" />
      <h2 className="text-lg font-semibold mb-1 text-muted-foreground">{t('title')}</h2>
      <p className="text-sm text-muted-foreground mb-6 max-w-xs">{t('description')}</p>
      <div className="flex flex-wrap gap-3 justify-center">
        {EMPTY_STATE_KINDS.map(({ kind, icon: Icon, color, label, add }) => (
          <Button
            key={kind}
            variant="outline"
            className="gap-2"
            onClick={() => onAdd(kind)}
            aria-label={t(add)}
          >
            <Icon className={cn('size-4', color)} aria-hidden="true" />
            {t(label)}
          </Button>
        ))}
      </div>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// Main WorksheetEditor component
// ---------------------------------------------------------------------------
export function WorksheetEditor() {
  const cells = useWorksheetCells();
  const t = useTranslations('worksheet');
  const { addCell, getVariablesUpTo } = useWorksheetActions();
  const titleInputId = useId();
  // The store refuses a cell past MAX_WORKSHEET_CELLS; this notice says so.
  const [limitNotice, setLimitNotice] = useState('');

  const handleAddCell = useCallback<AddCellHandler>(
    (kind, afterId) => {
      const id = addCell(kind, afterId);
      setLimitNotice(id === null ? t('limits.cells', { max: MAX_WORKSHEET_CELLS }) : '');
    },
    [addCell, t],
  );

  // Stable callback to avoid closure capture issues with cell IDs
  const handleGetVariables = useCallback((id: string) => getVariablesUpTo(id), [getVariablesUpTo]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Toolbar titleInputId={titleInputId} />

      <p role="status" className="mb-2 text-sm text-muted-foreground empty:hidden">
        {cells.length >= MAX_WORKSHEET_CELLS ? limitNotice : ''}
      </p>

      <div className="space-y-1">
        {cells.length === 0 ? (
          <EmptyState onAdd={handleAddCell} />
        ) : (
          <>
            {/* Top add-cell strip */}
            <AddCellStrip afterId={null} label="Add cell at the beginning" onAdd={handleAddCell} />

            <AnimatePresence initial={false}>
              {cells.map((cell, index) => (
                <m.div
                  key={cell.id}
                  layout
                  initial={{ opacity: 0, y: 16, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                >
                  <CellComponent
                    cell={cell}
                    cellIndex={index}
                    totalCells={cells.length}
                    isFirst={index === 0}
                    isLast={index === cells.length - 1}
                    getVariablesUpTo={handleGetVariables}
                  />
                  {/* Add-cell strip after each cell */}
                  <AddCellStrip
                    afterId={cell.id}
                    label={`Add cell after cell ${index + 1}`}
                    onAdd={handleAddCell}
                  />
                </m.div>
              ))}
            </AnimatePresence>
          </>
        )}
      </div>

      {/* Variables sidebar */}
      {cells.length > 0 && (
        <div className="mt-8">
          <VariablesSidebar cells={cells} />
        </div>
      )}

      {/* Floating add-cell FAB for mobile */}
      <AddCellFAB onAdd={handleAddCell} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Floating action button — quick add for mobile
// ---------------------------------------------------------------------------
function AddCellFAB({ onAdd }: { onAdd: AddCellHandler }) {
  const [open, setOpen] = useState(false);
  // A hide closes the menu so a return does not find it open (preserving-ui-state.md, Expandable UI), and
  // remounts the pills' AnimatePresence so none fades out on show.
  useLayoutEffect(() => () => setOpen(false), []);
  const pillsPresenceKey = useHidePresenceKey();

  const items: Array<{ kind: CellKind; icon: ReactNode; label: string; color: string }> = [
    {
      kind: 'math',
      icon: <Code2 className="size-4" aria-hidden="true" />,
      label: 'Add Math',
      color: 'bg-blue-600 hover:bg-blue-500',
    },
    {
      kind: 'text',
      icon: <AlignLeft className="size-4" aria-hidden="true" />,
      label: 'Add Text',
      color: 'bg-emerald-600 hover:bg-emerald-500',
    },
    {
      kind: 'plot',
      icon: <TrendingUp className="size-4" aria-hidden="true" />,
      label: 'Add Plot',
      color: 'bg-purple-600 hover:bg-purple-500',
    },
    {
      kind: 'simulation',
      icon: <Zap className="size-4" aria-hidden="true" />,
      label: 'Add Simulation',
      color: 'bg-cyan-600 hover:bg-cyan-500',
    },
  ];

  return (
    <div
      className="fixed bottom-6 right-6 z-40 flex flex-col-reverse items-end gap-2 sm:hidden"
      role="toolbar"
      aria-label="Add cell"
    >
      <AnimatePresence key={pillsPresenceKey}>
        {open &&
          items.map(({ kind, icon, label, color }, i) => (
            <m.div
              key={kind}
              initial={{ opacity: 0, scale: 0.8, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 8 }}
              transition={{ delay: i * 0.04, type: 'spring', stiffness: 400, damping: 28 }}
            >
              <button
                type="button"
                className={cn(
                  'flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium text-white transition-all duration-200',
                  color,
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                )}
                onClick={() => {
                  onAdd(kind);
                  setOpen(false);
                }}
                aria-label={label}
              >
                {icon}
                {label}
              </button>
            </m.div>
          ))}
      </AnimatePresence>

      <button
        type="button"
        className={cn(
          'flex items-center justify-center size-12 rounded-full bg-primary text-primary-foreground',
          'hover:bg-primary/90 active:scale-95 transition-all duration-200',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        )}
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close add-cell menu' : 'Open add-cell menu'}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <m.div
          animate={{ rotate: open ? 45 : 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        >
          <Plus className="size-6" aria-hidden="true" />
        </m.div>
      </button>
    </div>
  );
}
