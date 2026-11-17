'use client';

import { Check, Globe, Grid3x3, LogIn, LogOut, Menu, Settings, Sparkles, User } from 'lucide-react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { signIn, signOut, useSession } from '@/lib/auth/hooks';
import { findActiveHref, routesIn } from '@/lib/nav/routes';
import { CLEAR_USER_CACHES_MESSAGE } from '@/lib/sw/messages';
import { cn } from '@/lib/utils';
import { CommandPalette } from './command-palette';
import { ThemeToggle } from './theme-toggle';

const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ru: 'Русский',
  es: 'Español',
  uk: 'Українська',
  de: 'Deutsch',
  fr: 'Français',
  ja: '日本語',
  zh: '中文',
};

const preDropdownLinks = routesIn('calculator');
const toolLinks = routesIn('tools');
const algorithmLinks = routesIn('algorithms');
const postDropdownLinks = routesIn('community');

/** Every link of the mobile menu's main list (direct links, then tools). */
const allCoreLinks = [...preDropdownLinks, ...postDropdownLinks, ...toolLinks];

const toolPaths = toolLinks.map((l) => l.href);
const algorithmPaths = algorithmLinks.map((l) => l.href);

/** Every nav href; the longest segment match among them owns the current page. */
const allNavHrefs: readonly string[] = [...allCoreLinks, ...algorithmLinks].map((l) => l.href);

/** Longest wait for the service worker to confirm its caches are cleared. */
const CLEAR_CACHES_TIMEOUT_MS = 1500;

/**
 * Asks the active service worker to drop every per-user runtime cache and
 * resolves once it confirms or after {@link CLEAR_CACHES_TIMEOUT_MS}.
 */
function clearServiceWorkerCaches(): Promise<void> {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(done, CLEAR_CACHES_TIMEOUT_MS);
    function done() {
      clearTimeout(timer);
      channel.port1.close();
      resolve();
    }
    channel.port1.onmessage = done;
    controller.postMessage({ type: CLEAR_USER_CACHES_MESSAGE }, [channel.port2]);
  });
}

async function signOutClearingCaches() {
  await clearServiceWorkerCaches();
  await signOut('/');
}

function UserAvatar({ name, image }: { name?: string; image?: string }) {
  const [imgError, setImgError] = useState(false);

  if (image && !imgError) {
    return (
      /* biome-ignore lint/performance/noImgElement: external OAuth avatar URL with unpredictable domain */
      <img
        src={image}
        alt={name || 'User avatar'}
        className="size-7 rounded-full ring-2 ring-border/50"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
      />
    );
  }

  const initials = name
    ? name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : '?';

  return (
    <div className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground ring-2 ring-border/50">
      {initials}
    </div>
  );
}

function LanguageSwitcher() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();

  const locales = Object.keys(LOCALE_NAMES) as Locale[];

  const handleLocaleChange = (newLocale: Locale) => {
    router.replace(pathname, { locale: newLocale });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={`Language: ${LOCALE_NAMES[locale]}`}
        >
          <Globe className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline font-medium">{LOCALE_NAMES[locale]}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44 glass-heavy border-border/50">
        {locales.map((loc) => (
          <DropdownMenuItem
            key={loc}
            onSelect={() => handleLocaleChange(loc)}
            className="flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className={cn('font-medium', loc === locale && 'text-primary')}>
              {LOCALE_NAMES[loc]}
            </span>
            {loc === locale && (
              <Check className="size-3.5 text-primary shrink-0" aria-hidden="true" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Navigation() {
  const t = useTranslations();
  const pathname = usePathname();
  const { session, status } = useSession();

  const activeHref = findActiveHref(pathname, allNavHrefs);
  const isLinkActive = (href: string) => href === activeHref;
  const isAlgorithmActive = activeHref !== undefined && algorithmPaths.includes(activeHref);
  const isToolActive = activeHref !== undefined && toolPaths.includes(activeHref);

  return (
    <nav
      className="sticky top-0 z-50 w-full glass-heavy shadow-sm"
      aria-label={t('accessibility.mainNavigation')}
    >
      {/* Subtle gradient border at bottom */}
      <div className="absolute bottom-0 left-0 right-0 h-px bg-linear-to-r/oklab from-transparent via-primary/30 to-transparent" />

      <div className="container flex h-14 items-center min-w-0">
        {/* Logo */}
        <div className="mr-4 flex shrink-0">
          <Link
            href="/"
            className="mr-6 flex items-center gap-2.5 transition-all duration-300 hover:opacity-80 group"
            aria-label={t('nav.home')}
          >
            <div className="relative">
              <Image
                src="/icon.svg"
                alt=""
                width={28}
                height={28}
                className="rounded-lg transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110"
                aria-hidden="true"
                priority
              />
              <div className="absolute -inset-1 bg-primary/20 rounded-full blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            </div>
            <span className="hidden font-bold sm:inline-block bg-linear-to-r/oklab from-foreground via-foreground to-primary bg-clip-text text-transparent bg-[length:200%_auto] transition-all duration-500 group-hover:bg-[position:100%_50%]">
              NextCalc Pro
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <div className="hidden lg:flex lg:flex-1 lg:items-center lg:gap-1 lg:text-sm lg:font-medium min-w-0 overflow-hidden -m-1 p-1">
          {/* Calculator link */}
          {preDropdownLinks.map((link) => {
            const Icon = link.icon;
            const isActive = isLinkActive(link.href);
            const label = t(link.labelKey);
            const description = t(link.descKey);

            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 px-2 py-1.5 rounded-lg transition-all duration-200 relative group whitespace-nowrap text-[13px]',
                  isActive
                    ? 'text-primary-foreground bg-linear-to-r/oklab from-primary to-primary/80 shadow-md shadow-primary/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                )}
                aria-label={`${label} - ${description}`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon
                  className={cn(
                    'size-3.5 transition-transform duration-200',
                    !isActive && 'group-hover:scale-110',
                  )}
                  aria-hidden="true"
                />
                {label}
              </Link>
            );
          })}

          {/* Tools dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-200 relative group whitespace-nowrap text-[13px]',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  isToolActive
                    ? 'text-primary-foreground bg-linear-to-r/oklab from-primary to-primary/80 shadow-md shadow-primary/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                )}
                aria-label={t('nav.toolsMenu')}
              >
                <Grid3x3
                  className={cn(
                    'size-3.5 transition-transform duration-200',
                    !isToolActive && 'group-hover:scale-110',
                  )}
                  aria-hidden="true"
                />
                {t('nav.tools')}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64 glass-heavy border-border/50">
              {toolLinks.map((link) => {
                const Icon = link.icon;
                const isActive = isLinkActive(link.href);
                const label = t(link.labelKey);
                const description = t(link.descKey);

                return (
                  <DropdownMenuItem key={link.href} asChild>
                    <Link
                      href={link.href}
                      className={cn(
                        'flex items-center gap-3 rounded-lg',
                        isActive && 'bg-primary/10 text-primary',
                      )}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      <div className="flex flex-col">
                        <span className="font-medium">{label}</span>
                        <span className="text-xs text-muted-foreground">{description}</span>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Algorithms dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all duration-200 relative group whitespace-nowrap text-[13px]',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  isAlgorithmActive
                    ? 'text-primary-foreground bg-linear-to-r/oklab from-calculator-special to-primary shadow-md shadow-primary/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                )}
                aria-label={t('nav.algorithmsMenu')}
              >
                <Sparkles
                  className={cn(
                    'size-3.5 transition-transform duration-200',
                    !isAlgorithmActive && 'group-hover:scale-110 group-hover:rotate-12',
                  )}
                  aria-hidden="true"
                />
                {t('nav.algorithms')}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64 glass-heavy border-border/50">
              <DropdownMenuItem asChild>
                <Link
                  href="/algorithms"
                  className={cn(
                    'flex items-center gap-3 rounded-lg',
                    pathname === '/algorithms' && 'bg-primary/10 text-primary',
                  )}
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  <div className="flex flex-col">
                    <span className="font-medium">{t('nav.algorithmsAll')}</span>
                    <span className="text-xs text-muted-foreground">
                      {t('nav.algorithmsBrowse')}
                    </span>
                  </div>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {algorithmLinks
                .filter((l) => l.href !== '/algorithms')
                .map((link) => {
                  const Icon = link.icon;
                  const isActive = isLinkActive(link.href);
                  const label = t(link.labelKey);
                  const description = t(link.descKey);

                  return (
                    <DropdownMenuItem key={link.href} asChild>
                      <Link
                        href={link.href}
                        className={cn(
                          'flex items-center gap-3 rounded-lg',
                          isActive && 'bg-primary/10 text-primary',
                        )}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                        <div className="flex flex-col">
                          <span className="font-medium">{label}</span>
                          <span className="text-xs text-muted-foreground">{description}</span>
                        </div>
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Worksheet & Forum links */}
          {postDropdownLinks.map((link) => {
            const Icon = link.icon;
            const isActive = isLinkActive(link.href);
            const label = t(link.labelKey);
            const description = t(link.descKey);

            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 px-2 py-1.5 rounded-lg transition-all duration-200 relative group whitespace-nowrap text-[13px]',
                  isActive
                    ? 'text-primary-foreground bg-linear-to-r/oklab from-primary to-primary/80 shadow-md shadow-primary/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                )}
                aria-label={`${label} - ${description}`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon
                  className={cn(
                    'size-3.5 transition-transform duration-200',
                    !isActive && 'group-hover:scale-110',
                  )}
                  aria-hidden="true"
                />
                {label}
              </Link>
            );
          })}
        </div>

        {/* Mobile Navigation */}
        <div className="flex flex-1 items-center justify-end lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('nav.openMenu')}>
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-56 max-h-[80vh] overflow-y-auto glass-heavy border-border/50"
            >
              {allCoreLinks.map((link) => {
                const Icon = link.icon;
                const isActive = isLinkActive(link.href);
                const label = t(link.labelKey);
                const description = t(link.descKey);

                return (
                  <DropdownMenuItem key={link.href} asChild>
                    <Link
                      href={link.href}
                      className={cn(
                        'flex items-center gap-3 rounded-lg',
                        isActive && 'bg-primary/10 text-primary',
                      )}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      <div className="flex flex-col">
                        <span className="font-medium">{label}</span>
                        <span className="text-xs text-muted-foreground">{description}</span>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                );
              })}

              {/* Algorithms section */}
              <div className="my-1 h-px bg-linear-to-r/oklab from-transparent via-border to-transparent" />
              <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground/70 uppercase tracking-wider">
                {t('nav.algorithms')}
              </div>

              {algorithmLinks.map((link) => {
                const Icon = link.icon;
                const isActive = isLinkActive(link.href);
                const label = t(link.labelKey);
                const description = t(link.descKey);

                return (
                  <DropdownMenuItem key={link.href} asChild>
                    <Link
                      href={link.href}
                      className={cn(
                        'flex items-center gap-3 rounded-lg',
                        isActive && 'bg-primary/10 text-primary',
                      )}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      <div className="flex flex-col">
                        <span className="font-medium">{label}</span>
                        <span className="text-xs text-muted-foreground">{description}</span>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                );
              })}

              {/* Settings link in mobile menu */}
              <div className="my-1 h-px bg-linear-to-r/oklab from-transparent via-border to-transparent" />
              <DropdownMenuItem asChild>
                <Link
                  href="/settings"
                  className={cn(
                    'flex items-center gap-3 rounded-lg',
                    pathname === '/settings' && 'bg-primary/10 text-primary',
                  )}
                  aria-current={pathname === '/settings' ? 'page' : undefined}
                >
                  <Settings className="size-4" aria-hidden="true" />
                  <div className="flex flex-col">
                    <span className="font-medium">{t('nav.settings')}</span>
                    <span className="text-xs text-muted-foreground">
                      {t('nav.settingsDescription')}
                    </span>
                  </div>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Command palette — trigger button (desktop) + global Ctrl+K dialog */}
        <CommandPalette className="mx-3 shrink-0" />

        {/* Right side: Language switcher + Theme toggle + Auth */}
        <div className="flex items-center gap-2 ml-auto shrink-0">
          <LanguageSwitcher />
          <ThemeToggle />

          {/* Auth state */}
          {status === 'loading' ? (
            <div className="size-7 rounded-full bg-muted animate-pulse" />
          ) : status === 'authenticated' && session ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="rounded-full transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  aria-label={t('nav.userMenu')}
                >
                  <UserAvatar
                    {...(session.user.name ? { name: session.user.name } : {})}
                    {...(session.user.image ? { image: session.user.image } : {})}
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 glass-heavy border-border/50">
                <div className="px-2 py-1.5 min-w-0 overflow-hidden">
                  <p className="text-sm font-medium truncate">{session.user.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{session.user.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/profile" className="flex items-center gap-2">
                    <User className="size-4" aria-hidden="true" />
                    {t('nav.profile')}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings" className="flex items-center gap-2">
                    <Settings className="size-4" aria-hidden="true" />
                    {t('nav.settings')}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 text-destructive"
                    onClick={() => void signOutClearingCaches()}
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    {t('nav.signOut')}
                  </button>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                asChild
                aria-label={t('nav.settings')}
                className="text-muted-foreground hover:text-foreground"
              >
                <Link href="/settings">
                  <Settings className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground hover:text-foreground"
                onClick={() => signIn()}
              >
                <LogIn className="size-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{t('nav.signIn')}</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
