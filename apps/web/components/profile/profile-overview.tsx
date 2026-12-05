'use client';

import type { OperationVariables } from '@apollo/client';
import { Trophy } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { RelativeTime } from '@/components/ui/relative-time';
import { Link } from '@/i18n/navigation';
import { setAvatarIcon } from '@/lib/actions/profile';
import { useUser } from '@/lib/auth/hooks';
import { UPDATE_PROFILE_MUTATION } from '@/lib/graphql/operations';
import { usePendingMutation } from '@/lib/hooks/use-pending-mutation';
import { AVATAR_ICONS } from '@/lib/profile/avatar-icons';
import { cn } from '@/lib/utils';
import { ActivityCalendar } from './activity-calendar';
import { LevelIcon } from './level-icon';
import {
  ARCHITECT_LEVEL,
  formatXp,
  getLevelTier,
  levelProgress,
  resolveDisplayLevel,
  xpForLevelCached,
} from './level-utils';

// ---------------------------------------------------------------------------
// Domain types
// ---------------------------------------------------------------------------

interface UserData {
  id: string;
  name: string | null;
  image: string | null;
  bio: string | null;
  role: 'USER' | 'MODERATOR' | 'ADMIN';
  createdAt: string;
}

interface ProgressData {
  problemsSolved: number;
  totalPoints: number;
  streak: number;
  longestStreak: number;
  level: number;
  experience: number;
}

interface RecentAchievement {
  id: string;
  name: string;
  icon: string | null;
  points: number;
  earnedAt: string;
}

export interface RecentCalculation {
  id: string;
  expression: string;
  result: string;
  timestamp: string;
}

export interface RecentWorksheet {
  id: string;
  title: string;
  description: string | null;
  visibility: 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
  updatedAt: string;
  createdAt: string;
}

export interface ProfileOverviewProps {
  user: UserData;
  progress: ProgressData | null;
  worksheetCount: number;
  forumPostCount: number;
  calculationCount: number;
  recentAchievements: RecentAchievement[];
  activityData: Array<{ date: string; count: number }>;
  recentCalculations?: RecentCalculation[];
  recentWorksheets?: RecentWorksheet[];
  onProfileUpdated?: (updated: { name: string | null; bio: string | null }) => void;
}

// xpForLevel now imported from level-utils.ts (RS3-style exponential curve)
// Date/number formatting uses next-intl's useFormatter() hook in each component.

// ---------------------------------------------------------------------------
// Motion variants
// ---------------------------------------------------------------------------

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.05 },
  },
} as const;

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.35,
      ease: [0.25, 0.46, 0.45, 0.94] as [number, number, number, number],
    },
  },
} as const;

const statsContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05, delayChildren: 0.2 },
  },
} as const;

const statsItemVariants = {
  hidden: { opacity: 0, scale: 0.92, y: 8 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: 0.3,
      ease: [0.25, 0.46, 0.45, 0.94] as [number, number, number, number],
    },
  },
} as const;

const feedItemVariants = {
  hidden: { opacity: 0, x: -12 },
  visible: {
    opacity: 1,
    x: 0,
    transition: {
      duration: 0.28,
      ease: [0.25, 0.46, 0.45, 0.94] as [number, number, number, number],
    },
  },
} as const;

// ---------------------------------------------------------------------------
// StatCard
// ---------------------------------------------------------------------------

interface StatCardProps {
  label: string;
  value: string | number;
  icon: string;
  accent?: boolean;
  description?: string;
}

function StatCard({ label, value, icon, accent = false, description }: StatCardProps) {
  const format = useFormatter();

  return (
    <Card
      className={cn(
        'transition-all duration-200 hover:-translate-y-0.5',
        accent && 'border-primary/30 bg-primary/5',
      )}
    >
      <CardContent className="flex items-start gap-3 p-4">
        <div
          className={[
            'flex size-9 flex-shrink-0 items-center justify-center rounded-lg text-lg',
            accent ? 'bg-primary/15' : 'bg-muted',
          ].join(' ')}
          aria-hidden="true"
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p
            className={[
              'truncate text-xl font-bold tabular-nums leading-tight',
              accent ? 'text-primary' : 'text-foreground',
            ].join(' ')}
          >
            {typeof value === 'number' ? format.number(value) : value}
          </p>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// QuickActions
// ---------------------------------------------------------------------------

interface QuickAction {
  label: string;
  href: string;
  icon: string;
  description: string;
  gradient: string;
}

function QuickActions() {
  const t = useTranslations('profile');

  const actions: QuickAction[] = [
    {
      label: t('quickAction.newWorksheet'),
      href: '/worksheet',
      icon: '📄',
      description: 'Create a new math worksheet',
      gradient: 'from-blue-500/10 to-violet-500/10 hover:from-blue-500/20 hover:to-violet-500/20',
    },
    {
      label: t('quickAction.newCalculation'),
      href: '/',
      icon: '🔢',
      description: 'Open the calculator',
      gradient: 'from-emerald-500/10 to-teal-500/10 hover:from-emerald-500/20 hover:to-teal-500/20',
    },
    {
      label: t('quickAction.viewForums'),
      href: '/forum',
      icon: '💬',
      description: 'Browse community forums',
      gradient: 'from-amber-500/10 to-orange-500/10 hover:from-amber-500/20 hover:to-orange-500/20',
    },
  ];

  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Quick actions">
      {actions.map((action) => (
        <li key={action.href}>
          <Link
            href={action.href}
            className={[
              'flex items-center gap-3 rounded-xl border border-border bg-linear-to-br/oklab p-4',
              'transition-all duration-200 hover:-translate-y-0.5 hover:border-border/80',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              action.gradient,
            ].join(' ')}
            aria-label={action.label}
          >
            <span
              className="flex size-10 flex-shrink-0 items-center justify-center rounded-lg bg-background/70 text-xl"
              aria-hidden="true"
            >
              {action.icon}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{action.label}</p>
              <p className="text-xs text-muted-foreground">{action.description}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// RecentActivityFeed
// ---------------------------------------------------------------------------

type ActivityEntry =
  | { kind: 'calculation'; id: string; label: string; sub: string; time: string }
  | {
      kind: 'worksheet';
      id: string;
      label: string;
      sub: string;
      time: string;
      visibility: 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
    };

function visibilityBadge(v: 'PRIVATE' | 'UNLISTED' | 'PUBLIC'): string {
  if (v === 'PUBLIC') return 'Public';
  if (v === 'UNLISTED') return 'Unlisted';
  return 'Private';
}

interface RecentActivityFeedProps {
  calculations: RecentCalculation[];
  worksheets: RecentWorksheet[];
}

function RecentActivityFeed({ calculations, worksheets }: RecentActivityFeedProps) {
  const t = useTranslations('profile');
  const format = useFormatter();

  const entries: ActivityEntry[] = [
    ...calculations.map(
      (c): ActivityEntry => ({
        kind: 'calculation',
        id: `calc-${c.id}`,
        label: c.expression.length > 60 ? `${c.expression.slice(0, 60)}…` : c.expression,
        sub: `= ${c.result}`,
        time: c.timestamp,
      }),
    ),
    ...worksheets.map(
      (w): ActivityEntry => ({
        kind: 'worksheet',
        id: `ws-${w.id}`,
        label: w.title,
        sub: w.description
          ? w.description.length > 60
            ? `${w.description.slice(0, 60)}…`
            : w.description
          : '',
        time: w.updatedAt,
        visibility: w.visibility,
      }),
    ),
  ]
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
    .slice(0, 10);

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <span className="mb-3 text-4xl" aria-hidden="true">
          📭
        </span>
        <p className="text-sm font-medium text-foreground">{t('recentActivityEmpty')}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t('recentActivityEmptyHint')}</p>
      </div>
    );
  }

  return (
    <m.ul
      className="divide-y divide-border/50"
      aria-label="Recent activity feed"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {entries.map((entry) => (
        <m.li
          key={entry.id}
          variants={feedItemVariants}
          className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
        >
          {/* Icon */}
          <div
            className={[
              'mt-0.5 flex size-8 flex-shrink-0 items-center justify-center rounded-md text-base',
              entry.kind === 'calculation'
                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
            ].join(' ')}
            aria-hidden="true"
          >
            {entry.kind === 'calculation' ? '∫' : '📄'}
          </div>

          {/* Content */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start gap-x-2 gap-y-0.5">
              {entry.kind === 'worksheet' ? (
                <Link
                  href={`/worksheet?id=${entry.id.replace('ws-', '')}`}
                  className="truncate text-sm font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                >
                  {entry.label}
                </Link>
              ) : (
                <span className="truncate font-mono text-sm font-medium text-foreground">
                  {entry.label}
                </span>
              )}
              <Badge variant="outline" className="flex-shrink-0 text-xs">
                {entry.kind === 'calculation'
                  ? t('recentActivityCalculation')
                  : t('recentActivityWorksheet')}
              </Badge>
              {entry.kind === 'worksheet' && (
                <Badge
                  variant="secondary"
                  className={[
                    'flex-shrink-0 text-xs capitalize',
                    entry.visibility === 'PUBLIC' ? 'text-emerald-600 dark:text-emerald-400' : '',
                  ].join(' ')}
                >
                  {visibilityBadge(entry.visibility)}
                </Badge>
              )}
            </div>
            {entry.sub && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{entry.sub}</p>
            )}
          </div>

          {/* Timestamp: RelativeTime renders the <time>; the date-and-time title stays */}
          <RelativeTime
            date={entry.time}
            className="flex-shrink-0 text-xs text-muted-foreground"
            title={format.dateTime(new Date(entry.time), {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: 'numeric',
            })}
          />
        </m.li>
      ))}
    </m.ul>
  );
}

// ---------------------------------------------------------------------------
// EditProfileDialog
// ---------------------------------------------------------------------------

interface UpdateProfileMutationData {
  updateProfile: {
    id: string;
    name: string | null;
    bio: string | null;
    image: string | null;
    updatedAt: string;
  };
}

interface EditProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string | null;
  initialBio: string | null;
  onSuccess: (updated: { name: string | null; bio: string | null }) => void;
}

function EditProfileDialog({
  open,
  onOpenChange,
  initialName,
  initialBio,
  onSuccess,
}: EditProfileDialogProps) {
  const t = useTranslations('profile');
  const [name, setName] = useState(initialName ?? '');
  const [bio, setBio] = useState(initialBio ?? '');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [failedWhileHidden, setFailedWhileHidden] = useState<string | null>(null);
  const shownRef = useRef(false);
  // Whether the page is shown: a hide runs this cleanup and the show runs the setup again
  // (preserving-ui-state.md, "Effect and media cleanup").
  useLayoutEffect(() => {
    shownRef.current = true;
    return () => {
      shownRef.current = false;
    };
  }, []);
  // The draft belongs to one opening: whenever `open` turns true the fields start again from the
  // saved profile as it stands then, so a save that settles after the dialog closed (Activity
  // hiding the page mid-save) is never overwritten by an older draft. A save that failed while
  // hidden reopens on its own draft and error, once. Adjusted during render (react.dev, "You
  // Might Not Need an Effect").
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      if (failedWhileHidden !== null) {
        setSaveError(failedWhileHidden);
        setFailedWhileHidden(null);
      } else {
        setName(initialName ?? '');
        setBio(initialBio ?? '');
        setSaveError(null);
        setSaveSuccess(false);
      }
    }
  }
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    },
    [],
  );

  // A close timer belongs to the opening whose save started it: a new opening clears it, so a save
  // that settled while the dialog was closed (or the page hidden) never closes the next one.
  useEffect(() => {
    if (open && closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, [open]);

  const [updateProfile, { pending: loading }] = usePendingMutation<
    UpdateProfileMutationData,
    OperationVariables
  >(UPDATE_PROFILE_MUTATION);

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setSaveError(null);
      setSaveSuccess(false);

      try {
        const result = await updateProfile({
          variables: {
            input: {
              ...(name.trim() ? { name: name.trim() } : {}),
              ...(bio.trim() !== (initialBio ?? '')
                ? { bio: bio.trim() === '' ? null : bio.trim() }
                : {}),
            },
          },
        });
        // errorPolicy 'all' (client default) resolves with `error` set instead of throwing.
        if (result.error || !result.data) {
          throw result.error ?? new Error(t('editError'));
        }
        setSaveSuccess(true);
        onSuccess({
          name: result.data.updateProfile.name,
          bio: result.data.updateProfile.bio,
        });
        // Close after short delay so success state is visible
        closeTimer.current = setTimeout(() => {
          onOpenChange(false);
          setSaveSuccess(false);
        }, 800);
      } catch (err) {
        const message = err instanceof Error ? err.message : t('editError');
        setSaveError(message);
        // The hide closed the dialog mid-save: reopen it so the failure is shown on return, once
        // (preserving-ui-state.md, "State updated while hidden"); in development Strict Mode's extra
        // cleanup closes it again.
        if (!shownRef.current) {
          setFailedWhileHidden(message);
          onOpenChange(true);
        }
      }
    },
    [updateProfile, name, bio, initialBio, onSuccess, onOpenChange, t],
  );

  const handleOpenChange = (next: boolean) => {
    if (!loading) onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('editTitle')}</DialogTitle>
          <DialogDescription>{t('editDescription')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Name field */}
          <div className="space-y-1.5">
            <label htmlFor="edit-profile-name" className="text-sm font-medium text-foreground">
              {t('editName')}
            </label>
            <Input
              id="edit-profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('editNamePlaceholder')}
              maxLength={100}
              autoComplete="name"
              disabled={loading}
            />
          </div>

          {/* Bio field */}
          <div className="space-y-1.5">
            <label htmlFor="edit-profile-bio" className="text-sm font-medium text-foreground">
              {t('editBio')}
            </label>
            <textarea
              id="edit-profile-bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={t('editBioPlaceholder')}
              maxLength={500}
              rows={3}
              disabled={loading}
              className="flex min-h-[80px] w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
            <p className="text-right text-xs text-muted-foreground" aria-live="polite">
              {bio.length}/500
            </p>
          </div>

          {/* Error / success feedback */}
          <AnimatePresence>
            {saveError && (
              <m.p
                key="error"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                role="alert"
                className="text-sm text-destructive"
              >
                {saveError}
              </m.p>
            )}
            {saveSuccess && (
              <m.p
                key="success"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                role="status"
                className="text-sm text-emerald-600 dark:text-emerald-400"
              >
                {t('editSuccess')}
              </m.p>
            )}
          </AnimatePresence>

          <DialogFooter className="gap-2 pt-2">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              disabled={loading}
              className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t('editCancel')}
            </button>
            <button
              type="submit"
              disabled={loading || saveSuccess}
              className="inline-flex h-9 items-center justify-center rounded-md px-4 text-sm font-semibold text-white transition-all disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              style={{
                background:
                  loading || saveSuccess
                    ? 'oklch(0.55 0.10 264)'
                    : 'linear-gradient(135deg, oklch(0.55 0.27 264), oklch(0.60 0.25 300))',
              }}
            >
              {loading ? t('editSaving') : t('editSave')}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// AvatarIconPickerDialog — owner-only (ADMIN) level-icon picker
// ---------------------------------------------------------------------------

interface AvatarIconPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentImage: string | null;
  onSuccess: (image: string) => void;
}

function AvatarIconPickerDialog({
  open,
  onOpenChange,
  currentImage,
  onSuccess,
}: AvatarIconPickerDialogProps) {
  const t = useTranslations('profile');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // A failed pick belongs to one opening: the error clears whenever `open` turns true, so an
  // error that lands after the dialog closed (Activity hiding the page mid-pick) never shows in
  // the next opening.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setSaveError(null);
  }

  const handleSelect = useCallback(
    (iconPath: string) => {
      setSaveError(null);
      startTransition(async () => {
        const result = await setAvatarIcon(iconPath);
        if (result.success && result.data) {
          onSuccess(result.data.image);
          onOpenChange(false);
        } else {
          setSaveError(result.error ?? t('avatarIconError'));
        }
      });
    },
    [onSuccess, onOpenChange, t],
  );

  const handleOpenChange = (next: boolean) => {
    if (!isPending) onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('avatarIconTitle')}</DialogTitle>
          <DialogDescription>{t('avatarIconDescription')}</DialogDescription>
        </DialogHeader>

        <AnimatePresence>
          {saveError && (
            <m.p
              key="error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              role="alert"
              className="text-sm text-destructive"
            >
              {saveError}
            </m.p>
          )}
        </AnimatePresence>

        <div className="max-h-[60vh] overflow-y-auto pr-1" aria-busy={isPending}>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {AVATAR_ICONS.map((icon) => {
              const selected = icon.path === currentImage;
              return (
                <li key={icon.path}>
                  <button
                    type="button"
                    onClick={() => handleSelect(icon.path)}
                    disabled={isPending}
                    aria-pressed={selected}
                    className={[
                      'flex w-full flex-col items-center gap-1 rounded-lg border p-2 transition-colors',
                      'disabled:cursor-not-allowed disabled:opacity-50',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      selected
                        ? 'border-primary bg-primary/10'
                        : 'border-border hover:border-border/80 hover:bg-muted',
                    ].join(' ')}
                  >
                    {/* biome-ignore lint/performance/noImgElement: static same-origin SVG catalog thumbnail */}
                    <img
                      src={icon.path}
                      alt=""
                      className="size-10"
                      loading="lazy"
                      aria-hidden="true"
                    />
                    <span
                      className={[
                        'w-full truncate text-center text-xs',
                        selected ? 'font-semibold text-primary' : 'text-muted-foreground',
                      ].join(' ')}
                    >
                      {icon.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// HeroAvatar — image with onError fallback to initials
// ---------------------------------------------------------------------------

function HeroAvatar({
  name,
  image,
  level,
}: {
  name: string | null;
  image: string | null;
  level: number;
}) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="relative flex-shrink-0" aria-hidden="true">
      {image && !imgError ? (
        /* biome-ignore lint/performance/noImgElement: external OAuth avatar URL */
        <img
          src={image}
          alt={name ?? 'User avatar'}
          className="size-24 rounded-full border-2 border-border object-cover sm:size-28"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
        />
      ) : (
        <div
          className="flex size-24 items-center justify-center rounded-full border-2 border-border overflow-hidden sm:size-28"
          role="img"
          aria-label={`Avatar for ${name ?? 'user'}`}
        >
          {/* The icon scales with the circle (96px below sm, 112px from sm) so its outer effects are never cropped */}
          <LevelIcon level={level} size={112} className="flex size-full [&>svg]:size-full" />
        </div>
      )}
      {/* Level badge — inside aria-hidden parent; no aria-label needed */}
      <div className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border-2 border-background bg-primary text-xs font-bold text-primary-foreground">
        {level}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// HeroCard — avatar, identity, XP bar, edit button
// ---------------------------------------------------------------------------

interface HeroCardProps {
  user: UserData;
  progress: ProgressData | null;
  /** Display level — role-aware (ADMIN → Architect L101), see resolveDisplayLevel. */
  level: number;
  onEditClick: () => void;
  /** Rendered only for the signed-in ADMIN owner — opens the avatar icon picker. */
  onAvatarEditClick?: () => void;
}

function HeroCard({ user, progress, level, onEditClick, onAvatarEditClick }: HeroCardProps) {
  const t = useTranslations('profile');
  const format = useFormatter();
  const locale = useLocale();
  const currentXp = progress?.experience ?? 0;
  const currentLevel = level;
  const tier = getLevelTier(currentLevel);
  // The Architect tier (L101) is assigned by role, not earned via XP: there is
  // no next level to progress toward, so the bar renders full and the XP text
  // shows only the real earned XP (no faked denominator).
  const isArchitect = currentLevel >= ARCHITECT_LEVEL;
  const xpNeeded = xpForLevelCached(currentLevel + 1);
  const xpProgress = isArchitect ? 100 : levelProgress(currentXp) * 100;

  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
          {/* Avatar — keyed by image so a stale onError fallback resets on change */}
          <div className="relative flex-shrink-0">
            <HeroAvatar
              key={user.image ?? 'no-image'}
              name={user.name}
              image={user.image}
              level={currentLevel}
            />
            {onAvatarEditClick && (
              <button
                type="button"
                onClick={onAvatarEditClick}
                aria-label={t('avatarIconEdit')}
                aria-haspopup="dialog"
                className="absolute -right-1 -top-1 flex size-7 items-center justify-center rounded-full border-2 border-background bg-muted text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </button>
            )}
          </div>

          {/* Identity block */}
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-start justify-center gap-2 sm:justify-start">
              <h2 className="text-2xl font-bold text-foreground">
                {user.name ?? 'Anonymous User'}
              </h2>
              <button
                type="button"
                onClick={onEditClick}
                aria-label={t('edit')}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
                {t('edit')}
              </button>
            </div>

            {user.bio ? (
              <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{user.bio}</p>
            ) : (
              <p className="mt-1.5 text-sm italic text-muted-foreground">{t('noBio')}</p>
            )}

            <p className="mt-2 text-xs text-muted-foreground">
              {t('joined', {
                date: format.dateTime(new Date(user.createdAt), { month: 'long', year: 'numeric' }),
              })}
            </p>

            {/* XP Progress bar */}
            <div className="mt-3 max-w-sm">
              <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {t('level')} {currentLevel} — <span className={tier.textClass}>{tier.name}</span>
                </span>
                <span>
                  {isArchitect
                    ? `${formatXp(currentXp, locale)} XP`
                    : `${formatXp(currentXp, locale)} / ${formatXp(xpNeeded, locale)} XP`}
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={Math.round(xpProgress)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t('levelProgress', { percent: Math.round(xpProgress) })}
              >
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${xpProgress}%`,
                    background:
                      'linear-gradient(to right, oklch(0.55 0.22 264), oklch(0.65 0.28 300))',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Main ProfileOverview component
// ---------------------------------------------------------------------------

export function ProfileOverview({
  user,
  progress,
  worksheetCount,
  forumPostCount,
  calculationCount,
  recentAchievements,
  activityData,
  recentCalculations = [],
  recentWorksheets = [],
  onProfileUpdated,
}: ProfileOverviewProps) {
  const t = useTranslations('profile');
  const format = useFormatter();
  const [editOpen, setEditOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  // Both dialogs belong to the visit that opened them: hiding the page (Activity) closes them
  // (preserving-ui-state.md, "Dialog and initialization logic"), and each dialog starts its draft or
  // error again when it next opens, except that a save which failed while hidden reopens the edit
  // dialog.
  useLayoutEffect(
    () => () => {
      setEditOpen(false);
      setAvatarPickerOpen(false);
    },
    [],
  );
  const [localUser, setLocalUser] = useState(user);

  // Owner-only avatar icon picker: shown only when the viewed profile IS the
  // signed-in user AND they are the ADMIN. UI gate only — the setAvatarIcon
  // server action re-checks the role against the database.
  const sessionUser = useUser();
  const canPickAvatarIcon = sessionUser?.id === user.id && sessionUser.role === 'ADMIN';

  // Role-aware display level: the ADMIN owner renders as the Architect tier
  // (L101, admin-only by design); everyone else shows their earned progress
  // level. Display only — XP and the other progress stats stay real.
  const displayLevel = resolveDisplayLevel(progress?.level, user.role);

  const handleProfileUpdated = useCallback(
    (updated: { name: string | null; bio: string | null }) => {
      setLocalUser((prev) => ({ ...prev, ...updated }));
      onProfileUpdated?.(updated);
    },
    [onProfileUpdated],
  );

  const handleAvatarIconSet = useCallback((image: string) => {
    setLocalUser((prev) => ({ ...prev, image }));
  }, []);

  const stats: StatCardProps[] = [
    {
      label: t('stats.calculations'),
      value: calculationCount,
      icon: '🔢',
      description: 'total saved',
    },
    {
      label: t('stats.streak'),
      value: `${progress?.streak ?? 0}d`,
      icon: '🔥',
      accent: (progress?.streak ?? 0) >= 3,
      description: `best: ${progress?.longestStreak ?? 0}d`,
    },
    {
      label: t('stats.worksheets'),
      value: worksheetCount,
      icon: '📄',
      description: 'created',
    },
    {
      label: t('stats.forumPosts'),
      value: forumPostCount,
      icon: '💬',
      description: 'contributed',
    },
    { label: t('level'), value: displayLevel, icon: '⭐', accent: true },
    {
      label: t('experience'),
      value: `${format.number(progress?.experience ?? 0)} XP`,
      icon: '✨',
    },
    { label: t('problemsSolved'), value: progress?.problemsSolved ?? 0, icon: '🧩' },
    { label: t('totalPoints'), value: progress?.totalPoints ?? 0, icon: '💎' },
  ];

  return (
    <m.div variants={containerVariants} initial="hidden" animate="visible" className="space-y-6">
      {/* Hero card — avatar, name, bio, edit */}
      <m.div variants={itemVariants}>
        <HeroCard
          user={localUser}
          progress={progress}
          level={displayLevel}
          onEditClick={() => setEditOpen(true)}
          {...(canPickAvatarIcon ? { onAvatarEditClick: () => setAvatarPickerOpen(true) } : {})}
        />
      </m.div>

      {/* Stats grid — 4 primary KPIs at top, rest below */}
      <m.div variants={itemVariants}>
        <m.div
          variants={statsContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {stats.slice(0, 4).map((stat) => (
            <m.div key={stat.label} variants={statsItemVariants}>
              <StatCard {...stat} />
            </m.div>
          ))}
        </m.div>
      </m.div>

      {/* Secondary stats */}
      <m.div variants={itemVariants}>
        <m.div
          variants={statsContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {stats.slice(4).map((stat) => (
            <m.div key={stat.label} variants={statsItemVariants}>
              <StatCard {...stat} />
            </m.div>
          ))}
        </m.div>
      </m.div>

      {/* Quick Actions */}
      <m.div variants={itemVariants}>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{t('quickActions')}</CardTitle>
          </CardHeader>
          <CardContent>
            <QuickActions />
          </CardContent>
        </Card>
      </m.div>

      {/* Recent Activity Feed + Activity Calendar — side by side on large screens */}
      <m.div variants={itemVariants} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Activity */}
        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">{t('recentActivity')}</CardTitle>
              {recentWorksheets.length > 0 && (
                <Link
                  href="/worksheet"
                  className="text-xs text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {t('recentActivityViewAll')}
                </Link>
              )}
            </div>
          </CardHeader>
          <CardContent className="flex-1">
            <RecentActivityFeed calculations={recentCalculations} worksheets={recentWorksheets} />
          </CardContent>
        </Card>

        {/* Activity Calendar */}
        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{t('activity')}</CardTitle>
          </CardHeader>
          <CardContent className="flex-1">
            <ActivityCalendar data={activityData} />
          </CardContent>
        </Card>
      </m.div>

      {/* Recent Achievements */}
      {recentAchievements.length > 0 && (
        <m.div variants={itemVariants}>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">{t('recentAchievements')}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2" aria-label="Recent achievements">
                {recentAchievements.slice(0, 5).map((achievement) => (
                  <li
                    key={achievement.id}
                    className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/20 px-3 py-2.5 transition-colors hover:bg-muted/40"
                  >
                    <span className="text-xl" aria-hidden="true">
                      {achievement.icon ?? <Trophy className="size-5" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {achievement.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format.dateTime(new Date(achievement.earnedAt), {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </p>
                    </div>
                    <Badge variant="secondary" className="flex-shrink-0 tabular-nums">
                      +{achievement.points}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </m.div>
      )}

      {/* Edit Profile Dialog */}
      <EditProfileDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        initialName={localUser.name}
        initialBio={localUser.bio}
        onSuccess={handleProfileUpdated}
      />

      {/* Avatar Icon Picker — owner (ADMIN) only */}
      {canPickAvatarIcon && (
        <AvatarIconPickerDialog
          open={avatarPickerOpen}
          onOpenChange={setAvatarPickerOpen}
          currentImage={localUser.image}
          onSuccess={handleAvatarIconSet}
        />
      )}
    </m.div>
  );
}
