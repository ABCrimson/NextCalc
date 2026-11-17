import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge, type BadgeProps, badgeVariants } from './badge';

describe('Badge', () => {
  it('renders a span so it is valid inside a paragraph', () => {
    const { container } = render(<Badge>New</Badge>);
    const badge = container.querySelector('[data-slot="badge"]');
    expect(badge?.tagName).toBe('SPAN');
  });

  it('carries no focus-visible styles because a badge is not focusable', () => {
    expect(badgeVariants()).not.toContain('focus-visible');
  });

  it('defines no difficulty variants', () => {
    // An unknown variant name contributes no classes, so it equals the default-less base string
    // only when the name is not a key of the variant map.
    const base = badgeVariants({ variant: null });
    for (const name of ['beginner', 'intermediate', 'advanced', 'expert', 'master', 'research']) {
      const unknown = name as unknown as NonNullable<BadgeProps['variant']>;
      expect(badgeVariants({ variant: unknown })).toBe(base);
    }
    expect(badgeVariants({ variant: 'secondary' })).not.toBe(base);
  });
});
