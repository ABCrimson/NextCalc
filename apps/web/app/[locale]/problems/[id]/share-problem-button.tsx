'use client';

import { Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

interface ShareProblemButtonProps {
  title: string;
  text: string;
}

type CopyStatus = 'idle' | 'copied' | 'failed';

/**
 * Shares the current problem page through the Web Share API, or copies its
 * URL to the clipboard where that API is missing or refuses the data. A user
 * dismissing the share sheet (AbortError) is not a failure and shows nothing.
 */
export function ShareProblemButton({ title, text }: ShareProblemButtonProps) {
  const t = useTranslations('problems');
  const [status, setStatus] = useState<CopyStatus>('idle');

  // A copy result belongs to the visit that made it: hiding the page (Activity) clears it
  // (preserving-ui-state.md, "Resetting stale status messages").
  useLayoutEffect(() => () => setStatus('idle'), []);

  const handleShare = async () => {
    const url = window.location.href;
    const data: ShareData = { title, text, url };
    if (typeof navigator.share === 'function' && (navigator.canShare?.(data) ?? true)) {
      try {
        await navigator.share(data);
        setStatus('idle');
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Any other share failure falls through to the clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <Button variant="outline" size="sm" onClick={handleShare}>
        <Share2 className="size-4 mr-2" aria-hidden="true" />
        {t('shareProblem')}
      </Button>
      <p role="status" className="text-xs text-muted-foreground empty:hidden">
        {status === 'copied' ? t('linkCopied') : status === 'failed' ? t('linkCopyFailed') : null}
      </p>
    </div>
  );
}
