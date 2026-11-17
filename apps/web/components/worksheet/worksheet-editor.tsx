'use client';

/**
 * WorksheetEditor — Jupyter-like notebook editor for NextCalc Pro.
 *
 * Architecture:
 *   - Reads from useWorksheetStore (Zustand + Immer + localStorage persist)
 *   - Renders a vertical list of WorksheetCell components with Framer Motion
 *     layout animations (AnimatePresence handles mount/unmount)
 *   - Toolbar: title editing, add-cell buttons, export JSON, reset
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
  useRef,
  useState,
} from 'react';
import { type SetWorksheetVisibilityResult, setWorksheetVisibility } from '@/app/actions/worksheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ActionResult } from '@/lib/actions/types';
import {
  type CellKind,
  useWorksheetActions,
  useWorksheetCells,
  useWorksheetId,
  useWorksheetTitle,
  useWorksheetVisibility,
  type WorksheetCell,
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

  // Mirror the server-confirmed visibility into the store
  useEffect(() => {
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
        className={cn('size-3.5', isPublished ? 'text-cyan-400' : undefined)}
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
    <header className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-6 rounded-xl border border-border/40 bg-card/40 backdrop-blur-md px-4 py-3 shadow-sm">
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
        <span className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground/70 mr-2">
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
interface AddCellStripProps {
  /** The cell the new one follows; `null` inserts at the beginning. */
  afterId: string | null;
  label: string;
}

function AddCellStrip({ afterId, label }: AddCellStripProps) {
  const { addCell } = useWorksheetActions();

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
          onClick={() => addCell(kind, afterId)}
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
      className="rounded-xl border border-border/50 bg-card/50 backdrop-blur-md overflow-hidden shadow-sm"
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
          <Variable className="size-4 text-blue-400" aria-hidden="true" />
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
                <code className="font-mono font-semibold text-blue-300">{b.name}</code>
                <span className="text-xs text-muted-foreground/60">from cell [{b.cellIndex}]</span>
                {b.shadowed && (
                  <span className="text-xs text-muted-foreground/60">(overridden below)</span>
                )}
              </div>
              <code
                className={cn('font-mono text-emerald-400 text-xs', b.shadowed && 'line-through')}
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
function EmptyState({ onAdd }: { onAdd: (kind: CellKind) => void }) {
  return (
    <m.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-16 text-center"
    >
      <BookOpen className="size-12 text-muted-foreground/30 mb-4" aria-hidden="true" />
      <h2 className="text-lg font-semibold mb-1 text-muted-foreground">Your worksheet is empty</h2>
      <p className="text-sm text-muted-foreground/70 mb-6 max-w-xs">
        Add cells to start computing. Math cells evaluate expressions and share variables with
        subsequent cells.
      </p>
      <div className="flex flex-wrap gap-3 justify-center">
        {[
          { kind: 'math' as CellKind, icon: Code2, label: 'Math cell', color: 'text-blue-400' },
          {
            kind: 'text' as CellKind,
            icon: AlignLeft,
            label: 'Text cell',
            color: 'text-emerald-400',
          },
          {
            kind: 'plot' as CellKind,
            icon: TrendingUp,
            label: 'Plot cell',
            color: 'text-purple-400',
          },
          {
            kind: 'simulation' as CellKind,
            icon: Zap,
            label: 'Simulation cell',
            color: 'text-cyan-400',
          },
        ].map(({ kind, icon: Icon, label, color }) => (
          <Button
            key={kind}
            variant="outline"
            className="gap-2"
            onClick={() => onAdd(kind)}
            aria-label={`Add a ${kind} cell`}
          >
            <Icon className={cn('size-4', color)} aria-hidden="true" />
            {label}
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
  const { addCell, getVariablesUpTo } = useWorksheetActions();
  const titleInputId = useId();

  // Stable callback to avoid closure capture issues with cell IDs
  const handleGetVariables = useCallback((id: string) => getVariablesUpTo(id), [getVariablesUpTo]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Toolbar titleInputId={titleInputId} />

      <div className="space-y-1">
        {cells.length === 0 ? (
          <EmptyState onAdd={(kind) => addCell(kind)} />
        ) : (
          <>
            {/* Top add-cell strip */}
            <AddCellStrip afterId={null} label="Add cell at the beginning" />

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
                  <AddCellStrip afterId={cell.id} label={`Add cell after cell ${index + 1}`} />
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
      <AddCellFAB />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Floating action button — quick add for mobile
// ---------------------------------------------------------------------------
function AddCellFAB() {
  const { addCell } = useWorksheetActions();
  const [open, setOpen] = useState(false);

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
      <AnimatePresence>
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
                  'flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium text-white shadow-lg transition-all duration-200',
                  color,
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                )}
                onClick={() => {
                  addCell(kind);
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
          'flex items-center justify-center size-12 rounded-full bg-primary text-primary-foreground shadow-xl',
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
