'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { captureError } from '@/lib/monitoring/error-tracking';

interface RootGlobalErrorProps {
  error: Error & { digest?: string };
  retry: () => void;
}

/**
 * Self-contained styles: global-error replaces the root layout, so no app CSS,
 * theme class or font is available. `light-dark()` follows the OS colour scheme
 * (the documented default for this boundary); hover and focus use pseudo-classes.
 */
const STYLES = `
  :root { color-scheme: light dark; }
  body { margin: 0; }
  .ge-page {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    box-sizing: border-box;
    font-family: system-ui, -apple-system, sans-serif;
    background: light-dark(oklch(0.985 0 0), oklch(0.145 0 0));
    color: light-dark(oklch(0.21 0.006 285), oklch(0.985 0 0));
  }
  .ge-wrap { max-width: 32rem; width: 100%; }
  .ge-card {
    background: light-dark(oklch(1 0 0), oklch(0.21 0.006 285));
    border: 1px solid light-dark(oklch(0.92 0.004 286), oklch(0.274 0.006 286));
    border-radius: 0.5rem;
    padding: 2rem;
    box-shadow: 0 10px 15px -3px oklch(0 0 0 / 0.1);
  }
  .ge-icon { display: flex; justify-content: center; margin-bottom: 1.5rem; }
  .ge-icon span {
    display: inline-flex;
    padding: 1rem;
    border-radius: 9999px;
    background: oklch(0.577 0.245 27 / 0.1);
    color: light-dark(oklch(0.577 0.245 27), oklch(0.704 0.191 22));
  }
  .ge-title { font-size: 1.5rem; font-weight: 700; text-align: center; margin: 0 0 1rem; }
  .ge-text { color: light-dark(oklch(0.442 0.017 286), oklch(0.705 0.015 286)); text-align: center; margin: 0 0 1.5rem; line-height: 1.5; }
  .ge-digest { font-size: 0.75rem; color: oklch(0.552 0.016 285); text-align: center; margin: 0 0 1.5rem; }
  .ge-details { margin-bottom: 1.5rem; }
  .ge-details summary { cursor: pointer; font-size: 0.875rem; padding: 0.5rem 0; user-select: none; }
  .ge-details pre {
    font-size: 0.75rem;
    padding: 1rem;
    border-radius: 0.375rem;
    overflow: auto;
    max-height: 12rem;
    margin: 0.5rem 0 0;
    line-height: 1.4;
    border: 1px solid light-dark(oklch(0.92 0.004 286), oklch(0.274 0.006 286));
  }
  .ge-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.75rem 1.5rem;
    background: oklch(0.546 0.245 263);
    color: oklch(1 0 0);
    border: none;
    border-radius: 0.375rem;
    font: inherit;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.2s;
  }
  .ge-btn:hover, .ge-btn:focus-visible { background: oklch(0.488 0.243 264); }
  .ge-btn:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .ge-reload { display: block; width: 100%; margin-top: 1rem; padding: 0; background: none; border: none; font: inherit; font-size: 0.875rem; color: inherit; text-align: center; text-decoration: underline; cursor: pointer; }
  .ge-dev { margin: 1rem 0 0; padding: 1rem; border-radius: 0.5rem; border: 1px solid oklch(0.623 0.214 259 / 0.2); background: oklch(0.623 0.214 259 / 0.1); font-size: 0.875rem; line-height: 1.5; }
`;

type GlobalErrorLocale = 'en' | 'ru' | 'es' | 'uk' | 'de' | 'fr' | 'ja' | 'zh';

interface GlobalErrorCopy {
  documentTitle: string;
  heading: string;
  production: string;
  fallbackMessage: string;
  stackTrace: string;
  errorId: string;
  tryAgain: string;
  reload: string;
  devLabel: string;
  devNote: string;
}

/**
 * Copy for the eight supported locales. This boundary replaces the root layout,
 * so the next-intl provider and message catalogue are unavailable; the strings
 * live here instead.
 */
const COPY: Record<GlobalErrorLocale, GlobalErrorCopy> = {
  en: {
    documentTitle: 'Critical Error - NextCalc',
    heading: 'Critical Application Error',
    production:
      'A critical error has occurred. Please try again, reload the page, or contact support if the problem persists.',
    fallbackMessage: 'A critical error occurred',
    stackTrace: 'View stack trace',
    errorId: 'Error ID',
    tryAgain: 'Try again',
    reload: 'Reload the page',
    devLabel: 'Development Mode:',
    devNote:
      'This root error boundary caught a critical error in the application. Check the browser console and stack trace above for details.',
  },
  ru: {
    documentTitle: 'Критическая ошибка - NextCalc',
    heading: 'Критическая ошибка приложения',
    production:
      'Произошла критическая ошибка. Повторите попытку, перезагрузите страницу или обратитесь в поддержку, если проблема не исчезнет.',
    fallbackMessage: 'Произошла критическая ошибка',
    stackTrace: 'Показать трассировку стека',
    errorId: 'Код ошибки',
    tryAgain: 'Повторить',
    reload: 'Перезагрузить страницу',
    devLabel: 'Режим разработки:',
    devNote:
      'Этот корневой обработчик ошибок перехватил критическую ошибку приложения. Подробности смотрите в консоли браузера и в трассировке стека выше.',
  },
  es: {
    documentTitle: 'Error crítico - NextCalc',
    heading: 'Error crítico de la aplicación',
    production:
      'Se ha producido un error crítico. Inténtalo de nuevo, recarga la página o contacta con soporte si el problema continúa.',
    fallbackMessage: 'Se produjo un error crítico',
    stackTrace: 'Ver el seguimiento de pila',
    errorId: 'ID del error',
    tryAgain: 'Reintentar',
    reload: 'Recargar la página',
    devLabel: 'Modo de desarrollo:',
    devNote:
      'Este límite de error raíz detectó un error crítico en la aplicación. Consulta la consola del navegador y el seguimiento de pila anterior para más detalles.',
  },
  uk: {
    documentTitle: 'Критична помилка - NextCalc',
    heading: 'Критична помилка застосунку',
    production:
      'Сталася критична помилка. Спробуйте ще раз, перезавантажте сторінку або зверніться до підтримки, якщо проблема не зникне.',
    fallbackMessage: 'Сталася критична помилка',
    stackTrace: 'Показати трасування стека',
    errorId: 'Код помилки',
    tryAgain: 'Спробувати ще раз',
    reload: 'Перезавантажити сторінку',
    devLabel: 'Режим розробки:',
    devNote:
      'Цей кореневий обробник помилок перехопив критичну помилку застосунку. Докладніше дивіться в консолі браузера та в трасуванні стека вище.',
  },
  de: {
    documentTitle: 'Kritischer Fehler - NextCalc',
    heading: 'Kritischer Anwendungsfehler',
    production:
      'Ein kritischer Fehler ist aufgetreten. Bitte versuche es erneut, lade die Seite neu oder kontaktiere den Support, falls das Problem weiterhin besteht.',
    fallbackMessage: 'Ein kritischer Fehler ist aufgetreten',
    stackTrace: 'Stacktrace anzeigen',
    errorId: 'Fehler-ID',
    tryAgain: 'Erneut versuchen',
    reload: 'Seite neu laden',
    devLabel: 'Entwicklungsmodus:',
    devNote:
      'Diese Root-Fehlergrenze hat einen kritischen Fehler in der Anwendung abgefangen. Details findest du in der Browser-Konsole und im Stacktrace oben.',
  },
  fr: {
    documentTitle: 'Erreur critique - NextCalc',
    heading: "Erreur critique de l'application",
    production:
      "Une erreur critique s'est produite. Réessayez, rechargez la page ou contactez le support si le problème persiste.",
    fallbackMessage: "Une erreur critique s'est produite",
    stackTrace: "Afficher la pile d'appels",
    errorId: "ID de l'erreur",
    tryAgain: 'Réessayer',
    reload: 'Recharger la page',
    devLabel: 'Mode développement :',
    devNote:
      "Cette limite d'erreur racine a intercepté une erreur critique dans l'application. Consultez la console du navigateur et la pile d'appels ci-dessus pour plus de détails.",
  },
  ja: {
    documentTitle: '重大なエラー - NextCalc',
    heading: 'アプリケーションの重大なエラー',
    production:
      '重大なエラーが発生しました。もう一度お試しいただくか、ページを再読み込みしてください。問題が解決しない場合はサポートにお問い合わせください。',
    fallbackMessage: '重大なエラーが発生しました',
    stackTrace: 'スタックトレースを表示',
    errorId: 'エラー ID',
    tryAgain: '再試行',
    reload: 'ページを再読み込み',
    devLabel: '開発モード:',
    devNote:
      'このルートのエラー境界がアプリケーションの重大なエラーを検出しました。詳細はブラウザーのコンソールと上のスタックトレースを確認してください。',
  },
  zh: {
    documentTitle: '严重错误 - NextCalc',
    heading: '应用程序严重错误',
    production: '发生了严重错误。请重试、重新加载页面，如果问题仍然存在，请联系支持人员。',
    fallbackMessage: '发生了严重错误',
    stackTrace: '查看堆栈跟踪',
    errorId: '错误 ID',
    tryAgain: '重试',
    reload: '重新加载页面',
    devLabel: '开发模式：',
    devNote: '此根错误边界捕获了应用程序中的严重错误。请查看浏览器控制台和上方的堆栈跟踪了解详情。',
  },
};

const LOCALES = Object.keys(COPY) as GlobalErrorLocale[];

function asLocale(candidate: string | undefined): GlobalErrorLocale | undefined {
  return LOCALES.find((locale) => locale === candidate);
}

/**
 * Locale resolution without next-intl: the first path segment when it is a
 * supported locale, else the primary subtag of `navigator.language`, else `en`.
 */
function detectLocale(): GlobalErrorLocale {
  const fromPath = asLocale(window.location.pathname.split('/')[1]);
  if (fromPath) return fromPath;
  return asLocale(navigator.language.split('-')[0]?.toLowerCase()) ?? 'en';
}

const subscribeNever = () => () => {};
const serverLocale = (): GlobalErrorLocale => 'en';

/**
 * Root Global Error Boundary
 *
 * Next.js honours `global-error.tsx` only in the root app directory. It replaces
 * the root layout when active, so it renders its own `<html>` and `<body>` and
 * catches errors thrown by the root layout, by `[locale]/layout.tsx` (no
 * `app/error.tsx` sits between them), and anything no lower boundary handles.
 * Errors in pages and nested layouts below `[locale]` are handled by
 * `[locale]/error.tsx`.
 *
 * Recovery uses `retry()` (re-fetches and re-renders the children) as the
 * primary action, with a full page reload as the fallback.
 *
 * Errors are reported through `captureError()` (Sentry when a DSN is set) at
 * `fatal` level.
 */
export default function RootGlobalError({ error, retry }: RootGlobalErrorProps) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      console.error('Root global error boundary caught:', error);
    }

    captureError(error, {
      component: 'RootGlobalErrorBoundary',
      level: 'fatal',
      ...(error.digest ? { digest: error.digest } : {}),
      metadata: {
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
        url: typeof window !== 'undefined' ? window.location.href : undefined,
      },
    });
  }, [error]);

  // The server snapshot is `en`, so hydration matches; the client then switches
  // to the detected locale.
  const locale = useSyncExternalStore(subscribeNever, detectLocale, serverLocale);
  const copy = COPY[locale];
  const isDev = process.env.NODE_ENV === 'development';
  const displayMessage = isDev ? error.message || copy.fallbackMessage : copy.production;

  return (
    <html lang={locale}>
      <head>
        <title>{copy.documentTitle}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>{STYLES}</style>
      </head>
      <body>
        <div className="ge-page">
          <div className="ge-wrap">
            <div className="ge-card" role="alert">
              <div className="ge-icon">
                <span>
                  <AlertTriangle size={48} aria-hidden="true" />
                </span>
              </div>

              <h1 className="ge-title">{copy.heading}</h1>
              <p className="ge-text">{displayMessage}</p>

              {isDev && error.stack && (
                <details className="ge-details">
                  <summary>{copy.stackTrace}</summary>
                  <pre>
                    <code>{error.stack}</code>
                  </pre>
                </details>
              )}

              {error.digest && (
                <p className="ge-digest">
                  {copy.errorId}: {error.digest}
                </p>
              )}

              <button type="button" className="ge-btn" onClick={() => retry()}>
                <RefreshCw size={16} aria-hidden="true" />
                {copy.tryAgain}
              </button>
              <button type="button" className="ge-reload" onClick={() => window.location.reload()}>
                {copy.reload}
              </button>
            </div>

            {isDev && (
              <p className="ge-dev">
                <strong>{copy.devLabel}</strong> {copy.devNote}
              </p>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
