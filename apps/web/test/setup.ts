/**
 * Vitest setup for @nextcalc/web: jest-dom and jest-axe matchers, DOM API
 * stubs happy-dom lacks, and global mocks for next-intl, next/navigation,
 * motion and the virtualizer.
 */

import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup, configure } from '@testing-library/react';
import { toHaveNoViolations } from 'jest-axe';
import { afterEach, beforeEach, expect, vi } from 'vitest';

// Panels load through dynamic import; under a parallel gate (other packages' tests and builds
// on the same cores) a chunk can take longer than Testing Library's 1 s default to resolve.
configure({ asyncUtilTimeout: 5000 });

// Testing Library sets IS_REACT_ACT_ENVIRONMENT in a global beforeAll only when Vitest globals are on; they are
// off, so set it once per test file as that hook did, and React keeps warning about updates outside act().
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

// Extend Vitest's expect with jest-dom matchers
expect.extend(matchers);

// Extend Vitest's expect with jest-axe matchers
expect.extend(toHaveNoViolations);

// Provide a proper Storage mock when happy-dom doesn't supply one
function createStorageMock(): Storage {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (index: number) => Object.keys(store)[index] ?? null,
  };
}

if (
  typeof globalThis.localStorage === 'undefined' ||
  typeof globalThis.localStorage.clear !== 'function'
) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createStorageMock(),
    writable: true,
  });
}
if (
  typeof globalThis.sessionStorage === 'undefined' ||
  typeof globalThis.sessionStorage.clear !== 'function'
) {
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: createStorageMock(),
    writable: true,
  });
}

// Reset Zustand stores before each test for proper isolation
beforeEach(() => {
  // Clear localStorage to reset persisted Zustand state
  if (typeof localStorage !== 'undefined' && typeof localStorage.clear === 'function') {
    localStorage.clear();
  }
  if (typeof sessionStorage !== 'undefined' && typeof sessionStorage.clear === 'function') {
    sessionStorage.clear();
  }
});

// Cleanup after each test
afterEach(() => {
  cleanup();
});

// Mock window.matchMedia for reduced motion tests. The implementation is passed
// to vi.fn() itself so the config's `mockReset: true` resets back to it rather
// than to an implementation-less spy that returns undefined.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  })),
});

// Mock clipboard API using Object.defineProperty (navigator.clipboard is getter-only)
const clipboardMock = {
  writeText: vi.fn(() => Promise.resolve()),
  readText: vi.fn(() => Promise.resolve('')),
  write: vi.fn(() => Promise.resolve()),
  read: vi.fn(() => Promise.resolve([])),
};

Object.defineProperty(navigator, 'clipboard', {
  value: clipboardMock,
  writable: true,
  configurable: true,
});

// Reset clipboard mock before each test
beforeEach(() => {
  clipboardMock.writeText.mockClear();
  clipboardMock.readText.mockClear();
  clipboardMock.write.mockClear();
  clipboardMock.read.mockClear();
});

// Mock IntersectionObserver
globalThis.IntersectionObserver = class IntersectionObserver {
  root: Element | null = null;
  rootMargin: string = '';
  thresholds: readonly number[] = [];

  disconnect() {}
  observe() {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  unobserve() {}
} as unknown as typeof IntersectionObserver;

// Mock ResizeObserver
globalThis.ResizeObserver = class ResizeObserver {
  disconnect() {}
  observe() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;

// Mock scrollIntoView (not implemented in happy-dom)
Element.prototype.scrollIntoView = vi.fn();

// Mock pointer capture methods (not implemented in happy-dom, needed by Radix UI)
Element.prototype.hasPointerCapture = vi.fn(() => false);
Element.prototype.setPointerCapture = vi.fn();
Element.prototype.releasePointerCapture = vi.fn();

// Mock window.innerWidth/innerHeight for responsive tests
Object.defineProperty(window, 'innerWidth', {
  writable: true,
  configurable: true,
  value: 1024,
});

Object.defineProperty(window, 'innerHeight', {
  writable: true,
  configurable: true,
  value: 768,
});

// Mock next-intl hooks so components render without a provider; `useTranslations`
// echoes the key. A test that must catch missing or misnamed message keys calls
// `vi.unmock('next-intl')` and renders through `test/renderWithIntl.tsx`.
vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const format = {
    dateTime: (value: Date, options?: Intl.DateTimeFormatOptions) =>
      value.toLocaleDateString('en-US', options),
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      value.toLocaleString('en-US', options),
    relativeTime: (value: Date) => {
      const diffSec = Math.floor((Date.now() - value.getTime()) / 1000);
      if (diffSec < 60) return 'just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      return `${Math.floor(diffHr / 24)}d ago`;
    },
    list: (value: Iterable<string>) => [...value].join(', '),
  };
  return {
    ...actual,
    useFormatter: () => format,
    useLocale: () => 'en',
    useTranslations: () => (key: string, values?: Record<string, unknown>) => {
      if (values) {
        return `${key}:${JSON.stringify(values)}`;
      }
      return key;
    },
    useMessages: () => ({}),
    useTimeZone: () => 'UTC',
    useNow: () => new Date(),
    NextIntlClientProvider: actual.NextIntlClientProvider,
  };
});

// Mock Next.js navigation hooks (not available outside Next.js runtime)
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

// Mock @/i18n/navigation (next-intl's locale-aware Link/router wrapper). The real
// `createNavigation()` internally imports `next/navigation` in a way that vitest's
// module runner can't resolve outside an actual Next.js build (pnpm's isolated
// node_modules under next-intl's own dependency tree), so it's mocked wholesale —
// same rationale as the plain `next/navigation` mock above.
vi.mock('@/i18n/navigation', async () => {
  const { createElement } = await import('react');
  return {
    Link: ({
      href,
      children,
      ...props
      // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    }: any) => createElement('a', { href, ...props }, children),
    usePathname: () => '/',
    useRouter: () => ({
      push: vi.fn(),
      replace: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      refresh: vi.fn(),
      prefetch: vi.fn(),
    }),
    redirect: vi.fn(),
    getPathname: () => '/',
  };
});

// Mock @tanstack/react-virtual for testing (virtualized lists don't render in tests)
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({
    count,
    getScrollElement: _getScrollElement,
  }: {
    count: number;
    getScrollElement: () => HTMLElement | null;
  }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 110,
        size: 110,
        end: (index + 1) * 110,
        key: index,
        lane: 0,
      })),
    getTotalSize: () => count * 110,
    scrollToIndex: vi.fn(),
    scrollToOffset: vi.fn(),
    measure: vi.fn(),
    measureElement: vi.fn(),
  }),
}));

// Mock motion (motion/react) to avoid animation issues in tests
vi.mock('motion/react', async () => {
  const { createElement } = await import('react');

  // Filter out framer-motion specific props that React doesn't recognize
  // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
  const filterMotionProps = (props: Record<string, any>) => {
    const motionProps = [
      'initial',
      'animate',
      'exit',
      'transition',
      'variants',
      'whileHover',
      'whileTap',
      'whileFocus',
      'whileDrag',
      'whileInView',
      'drag',
      'dragConstraints',
      'dragElastic',
      'dragMomentum',
      'layout',
      'layoutId',
      'onAnimationStart',
      'onAnimationComplete',
      'custom',
      'inherit',
      'layoutDependency',
      'transformTemplate',
      'style',
    ];
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    const filtered: Record<string, any> = {};
    for (const [key, value] of Object.entries(props)) {
      if (!motionProps.includes(key)) {
        filtered[key] = value;
      }
    }
    // Restore style if it's valid CSS
    if (props['style'] && typeof props['style'] === 'object') {
      filtered['style'] = props['style'];
    }
    return filtered;
  };

  const createMotionComponent =
    (tag: string) =>
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    ({ children, ref, ...props }: any) =>
      createElement(tag, { ...filterMotionProps(props), ref }, children);

  // Every HTML and SVG tag resolves to one component with a stable identity.
  const motionProxy = new Proxy({} as Record<string, ReturnType<typeof createMotionComponent>>, {
    get: (cache, tag) => {
      if (typeof tag !== 'string') return undefined;
      cache[tag] ??= createMotionComponent(tag);
      return cache[tag];
    },
  });

  return {
    motion: motionProxy,
    m: motionProxy,
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    AnimatePresence: ({ children }: any) => children,
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    MotionConfig: ({ children }: any) => children,
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    LazyMotion: ({ children }: any) => children,
    domAnimation: {},
    domMax: {},
    useAnimation: () => ({
      start: vi.fn(),
      set: vi.fn(),
    }),
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    useMotionValue: (initial: any) => ({
      get: () => initial,
      set: vi.fn(),
      onChange: vi.fn(),
    }),
    useReducedMotion: () => false,
    useReducedMotionConfig: () => false,
    useInView: () => true,
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    useTransform: (value: any, _transformer: any) => value,
    // biome-ignore lint/suspicious/noExplicitAny: mock implementation — untyped by design
    useSpring: (value: any) => value,
  };
});

// next/font/google is compiled away by Next's SWC transform (its runtime module is empty), so
// every web test that reaches styles/fonts.ts gets these loaders. style.fontFamily has the shape
// next/font emits: the family, then its metric-matched fallback. styles/fonts.test.ts replaces
// this mock with its own to record the loader options.
vi.mock('next/font/google', () => {
  const loader = (name: string) => () => {
    const family = name.replaceAll('_', ' ');
    return {
      className: `class-${name}`,
      variable: `variable-${name}`,
      style: { fontFamily: `'${family}', '${family} Fallback'` },
    };
  };
  return {
    IBM_Plex_Sans: loader('IBM_Plex_Sans'),
    IBM_Plex_Mono: loader('IBM_Plex_Mono'),
    Source_Serif_4: loader('Source_Serif_4'),
    STIX_Two_Math: loader('STIX_Two_Math'),
    IBM_Plex_Sans_JP: loader('IBM_Plex_Sans_JP'),
    Noto_Sans_SC: loader('Noto_Sans_SC'),
  };
});
