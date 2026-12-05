import type { ComponentType, ReactNode } from 'react';

const MOTION_PROPS = new Set([
  'initial',
  'animate',
  'exit',
  'transition',
  'variants',
  'layout',
  'whileInView',
  'whileHover',
  'whileTap',
  'layoutId',
  'viewport',
]);
const cache = new Map<string, ComponentType<Record<string, unknown>>>();

/** Stable per-tag stand-in for `m.<tag>` so re-renders do not remount the subtree. */
function motionTag(tag: string): ComponentType<Record<string, unknown>> {
  let component = cache.get(tag);
  if (!component) {
    const Tag = tag as 'div';
    component = ({ children, ...rest }) => {
      const dom = Object.fromEntries(Object.entries(rest).filter(([k]) => !MOTION_PROPS.has(k)));
      return <Tag {...dom}>{children as ReactNode}</Tag>;
    };
    cache.set(tag, component);
  }
  return component;
}

const tags = new Proxy({}, { get: (_target, tag: string) => motionTag(tag) });

export const motionMock = {
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  m: tags,
  motion: tags,
  useReducedMotion: () => true,
};
