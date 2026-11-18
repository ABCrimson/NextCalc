import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card, CardContent, CardFooter, CardHeader } from './card';

function classesOf(element: Element | null): string[] {
  return (element?.getAttribute('class') ?? '').split(' ').filter((c) => c !== '');
}

describe('Card is a hairline section (spec 5.9 step 1)', () => {
  it('renders border-t in the rule colour on transparent paper', () => {
    const { container } = render(<Card>body</Card>);
    const classes = classesOf(container.firstElementChild);
    expect(classes).toEqual(
      expect.arrayContaining([
        'border-t',
        'border-border',
        'bg-transparent',
        'text-card-foreground',
      ]),
    );
  });

  it('has no rounded-*, shadow-*, transition-*, duration-* or hover: class under any variant', () => {
    const { container } = render(<Card>body</Card>);
    const offenders = classesOf(container.firstElementChild).filter((c) => {
      // The base class after the last variant: md:rounded-xl judges as rounded-xl.
      const base = c.slice(c.lastIndexOf(':') + 1);
      return (
        base.startsWith('rounded') ||
        /(^|-)shadow(-|$)/.test(base) ||
        base.startsWith('transition') ||
        base.startsWith('duration-') ||
        c.includes('hover:')
      );
    });
    expect(offenders).toEqual([]);
  });

  it('spaces header, content and footer vertically only', () => {
    const { container } = render(
      <Card>
        <CardHeader>h</CardHeader>
        <CardContent>c</CardContent>
        <CardFooter>f</CardFooter>
      </Card>,
    );
    const [header, content, footer] = [...(container.firstElementChild?.children ?? [])];
    expect(classesOf(header ?? null)).toEqual(['flex', 'flex-col', 'gap-1', 'py-4']);
    expect(classesOf(content ?? null)).toEqual(['pb-4']);
    expect(classesOf(footer ?? null)).toEqual(['flex', 'items-center', 'pb-4']);
  });
});
