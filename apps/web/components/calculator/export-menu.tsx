'use client';

/**
 * ExportMenu -- LaTeX expression export dropdown
 *
 * Renders a dropdown menu with PDF / PNG / SVG export options.
 * Each option calls the export-service Worker, shows a loading spinner,
 * and triggers a browser download on success.
 *
 * Accessibility:
 *   - Full keyboard navigation (Arrow keys, Enter, Escape) via Radix DropdownMenu.
 *   - Descriptive aria-labels on every interactive element.
 *   - Error state announced via `role="alert"` live region.
 *   - Hiding the route (Activity) closes the menu and drops the error.
 *   - Focus rings per project convention.
 *
 * @module components/calculator/export-menu
 */

import { ChevronDown, Download, FileCode, FileText, Image, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useLayoutEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type ExportFormat, exportAndDownload } from '@/lib/export-client';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExportMenuProps {
  /** The LaTeX expression to export. An empty string disables the menu. */
  readonly latex: string;
  /** Additional Tailwind classes for the trigger button wrapper. */
  readonly className?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ExportMenu({ latex, className }: ExportMenuProps) {
  const t = useTranslations('calc');
  const [isExporting, setIsExporting] = useState(false);
  const [activeFormat, setActiveFormat] = useState<ExportFormat | null>(null);
  const [hasError, setHasError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // A client navigation hides this route (Activity) instead of unmounting it. The open menu and a failed export's
  // alert are transient, so the hide closes the one and drops the other (preserving-ui-state.md, "Expandable UI"
  // and "Resetting stale status messages").
  useLayoutEffect(
    () => () => {
      setMenuOpen(false);
      setHasError(false);
    },
    [],
  );

  const isDisabled = latex.trim() === '' || isExporting;

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (latex.trim() === '') return;

      setIsExporting(true);
      setActiveFormat(format);
      setHasError(false);

      try {
        await exportAndDownload(format, latex);
      } catch {
        // Every failure maps to one translated, announced message; the error object carries no UI text.
        setHasError(true);
      } finally {
        setIsExporting(false);
        setActiveFormat(null);
      }
    },
    [latex],
  );

  return (
    <div className={cn('relative inline-flex flex-col items-end gap-1', className)}>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            disabled={isDisabled}
            aria-label={t('exportLabel')}
            aria-haspopup="menu"
            className={cn(
              'gap-1.5 text-muted-foreground hover:text-foreground transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
          >
            {isExporting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span>{t('export')}</span>
            <ChevronDown className="size-3 opacity-60" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="min-w-[180px] bg-popover/95 backdrop-blur-md border-border/70"
        >
          <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
            {t('exportHeading')}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          {/* PDF */}
          <DropdownMenuItem
            onSelect={() => {
              void handleExport('pdf');
            }}
            disabled={isExporting}
            className="gap-2 cursor-pointer"
          >
            {activeFormat === 'pdf' ? (
              <Loader2 className="size-4 animate-spin text-destructive" aria-hidden="true" />
            ) : (
              <FileText className="size-4 text-destructive" aria-hidden="true" />
            )}
            <span>{t('exportPdf')}</span>
          </DropdownMenuItem>

          {/* PNG */}
          <DropdownMenuItem
            onSelect={() => {
              void handleExport('png');
            }}
            disabled={isExporting}
            className="gap-2 cursor-pointer"
          >
            {activeFormat === 'png' ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : (
              <Image className="size-4 text-muted-foreground" aria-hidden="true" />
            )}
            <span>{t('exportPng')}</span>
          </DropdownMenuItem>

          {/* SVG */}
          <DropdownMenuItem
            onSelect={() => {
              void handleExport('svg');
            }}
            disabled={isExporting}
            className="gap-2 cursor-pointer"
          >
            {activeFormat === 'svg' ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : (
              <FileCode className="size-4 text-muted-foreground" aria-hidden="true" />
            )}
            <span>{t('exportSvg')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Inline error — announced to screen readers via role="alert" */}
      {hasError && (
        <p
          role="alert"
          aria-live="assertive"
          className="text-xs text-destructive max-w-[220px] text-right"
        >
          {t('exportError')}
        </p>
      )}
    </div>
  );
}
