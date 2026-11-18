import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button, buttonVariants } from './button';

const VARIANTS = ['default', 'destructive', 'outline', 'secondary', 'ghost', 'link'] as const;

describe('Button (spec 5.8)', () => {
  it('renders only its children: no shine-sweep span', () => {
    render(<Button>Go</Button>);
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button.children).toHaveLength(0);
    expect(button.textContent).toBe('Go');
  });

  for (const variant of VARIANTS) {
    it(`variant ${variant} carries no shadow class`, () => {
      const shadows = buttonVariants({ variant })
        .split(' ')
        // The base class after the last variant, so drop-shadow-sm and md:inset-shadow-xs count.
        .filter((c) => /(^|-)shadow(-|$)/.test(c.slice(c.lastIndexOf(':') + 1)));
      expect(shadows).toEqual([]);
    });
  }

  it('asChild still renders the child element', () => {
    render(
      <Button asChild>
        <a href="/x">Open the page</a>
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'Open the page' })).toHaveAttribute(
      'data-slot',
      'button',
    );
  });

  // suppressHydrationWarning is a React prop, not a DOM attribute, so the element Button returns is
  // inspected directly (Button is a plain function component with no hooks).
  it('does not suppress hydration warnings in either branch (web-components-rest-46)', () => {
    const plain = Button({ children: 'Go' });
    const slotted = Button({ asChild: true, children: <a href="/x">Open the page</a> });
    expect(plain.props).not.toHaveProperty('suppressHydrationWarning');
    expect(slotted.props).not.toHaveProperty('suppressHydrationWarning');
  });
});
