'use client';

/**
 * InstallPWA Component
 *
 * A type-safe component that prompts users to install
 * the NextCalc Pro Progressive Web App.
 *
 * Features:
 * - Detects beforeinstallprompt event
 * - Provides accessible install button with proper ARIA labels
 * - Keyboard navigation support (Tab, Enter, Escape while focus is in the toast)
 * - Respects prefers-reduced-motion through the CSS `motion-safe:` variant
 * - Remembers dismissal for 30 days and hides after `appinstalled`
 * - Closes when Activity hides the page, since its listeners are released while hidden
 * - Dark mode support
 * - Screen reader friendly
 *
 * @example
 * ```tsx
 * import { InstallPWA } from '@/components/install-pwa';
 *
 * export default function Page() {
 *   return (
 *     <div>
 *       <InstallPWA />
 *       {children}
 *     </div>
 *   );
 * }
 * ```
 */

import { Download, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Type-safe interface for BeforeInstallPromptEvent
 * This is not in TypeScript's standard lib, so we define it
 */
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

/** localStorage key holding the epoch-millisecond time of the last dismissal. */
const DISMISSED_KEY = 'nextcalc:pwa-install-dismissed-at';

/** How long a dismissal suppresses the install prompt. */
const DISMISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function wasDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    if (raw === null) return false;
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function rememberDismissal(): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
  } catch {
    // Storage can be unavailable (private mode, quota); the toast then reappears next visit.
  }
}

export function InstallPWA() {
  const t = useTranslations('pwa');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  /**
   * Handle beforeinstallprompt event
   * This fires when the browser detects the app can be installed
   */
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      // Prevent the mini-infobar from appearing on mobile
      e.preventDefault();

      // Stash the event so it can be triggered later
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowInstall(!wasDismissedRecently());
    };

    const handleAppInstalled = () => {
      setShowInstall(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setShowInstall(false);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Activity hides home on a client navigation and the effect above drops its listeners, so an
  // install made meanwhile goes unseen: close the toast on hide.
  useLayoutEffect(() => () => setShowInstall(false), []);

  /**
   * Handle install button click
   * Triggers the browser's install prompt
   */
  const handleInstall = useCallback(async () => {
    if (!deferredPrompt) {
      console.warn('[PWA] No install prompt available');
      return;
    }

    setIsInstalling(true);

    try {
      // Show the install prompt
      await deferredPrompt.prompt();

      // Wait for the user to respond to the prompt
      const { outcome } = await deferredPrompt.userChoice;

      if (outcome === 'accepted') {
        setShowInstall(false);
      }

      // Clear the deferred prompt
      setDeferredPrompt(null);
    } catch (error) {
      console.error('[PWA] Install error:', error);
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt]);

  /**
   * Handle dismiss button click
   * Hides the install prompt and remembers the choice
   */
  const handleDismiss = useCallback(() => {
    rememberDismissal();
    setShowInstall(false);
  }, []);

  // Don't render if install prompt is not available
  if (!showInstall) {
    return null;
  }

  return (
    <aside
      className="fixed bottom-4 right-4 z-50 max-w-sm"
      aria-labelledby="install-pwa-title"
      aria-describedby="install-pwa-description"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          handleDismiss();
        }
      }}
    >
      <div className="flex flex-col gap-3 p-4 bg-linear-to-r/oklab from-primary to-calculator-operator text-primary-foreground rounded-2xl border border-primary-foreground/10 shadow-overlay motion-safe:animate-[slide-up_300ms_cubic-bezier(0.4,0,0.2,1)]">
        {/* Header with dismiss button */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <h2 id="install-pwa-title" className="text-lg font-semibold mb-1">
              {t('installTitle')}
            </h2>
            <p id="install-pwa-description" className="text-sm text-primary-foreground/90">
              {t('installDescription')}
            </p>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleDismiss}
            className="size-8 text-primary-foreground hover:bg-primary-foreground/20 rounded-full flex-shrink-0"
            aria-label={t('dismissLabel')}
            title={t('dismissTitle')}
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Install button */}
        <Button
          onClick={handleInstall}
          disabled={isInstalling}
          size="lg"
          className="w-full bg-primary-foreground text-primary hover:bg-primary-foreground/90 font-semibold"
          aria-describedby="install-pwa-description"
        >
          <Download className="mr-2 size-5" aria-hidden="true" />
          {isInstalling ? t('installing') : t('install')}
        </Button>

        {/* Benefits list */}
        <ul className="text-xs text-primary-foreground/80 space-y-1 mt-1">
          <li className="flex items-center gap-2">
            <span className="size-1 bg-primary-foreground/60 rounded-full" aria-hidden="true" />
            <span>{t('benefitOffline')}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="size-1 bg-primary-foreground/60 rounded-full" aria-hidden="true" />
            <span>{t('benefitFast')}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="size-1 bg-primary-foreground/60 rounded-full" aria-hidden="true" />
            <span>{t('benefitHome')}</span>
          </li>
        </ul>
      </div>

      {/* Screen reader announcement for installation status */}
      <div role="status" aria-live="polite" className="sr-only">
        {isInstalling && t('installingAnnouncement')}
      </div>
    </aside>
  );
}

/**
 * Export type definitions for use in other components
 */
export type { BeforeInstallPromptEvent };
