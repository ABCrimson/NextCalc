import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Tabs, TabsList, TabsTrigger } from './tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

const FOCUS_OUTLINE = ['focus:outline-2', 'focus:-outline-offset-2', 'focus:outline-ring'];
const INERT =
  /^(?:.*:)?(?:animate-in|animate-out|fade-(?:in|out)-0|zoom-(?:in|out)-95|slide-(?:in|out)-)/;
// The fix wave's native entry (transition-[opacity,scale] duration-150 ease-out starting:* motion-reduce:*):
// pop owns the transition, its duration (--dur-pop) and reduced motion, so none of these may sit beside it.
const SECOND_ENTRY = /^(?:starting:|motion-reduce:|transition|duration-|ease-)/;

function classesOf(element: Element | null): string[] {
  return (element?.getAttribute('class') ?? '').split(' ').filter((c) => c !== '');
}

function expectPop(element: Element | null): void {
  const classes = classesOf(element);
  expect(classes).toContain('pop');
  expect(classes.filter((c) => INERT.test(c) || SECOND_ENTRY.test(c))).toEqual([]);
}

function expectOverlay(element: Element | null): void {
  expectPop(element);
  const classes = classesOf(element);
  expect(classes).toContain('shadow-overlay');
  expect(classes.filter((c) => /(^|:)shadow-(sm|md|lg|xl|2xl)$/.test(c))).toEqual([]);
}

describe('overlays enter and exit through pop (spec 5.5 rule 7)', () => {
  it('dialog content is paper-raised with the overlay shadow', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Description</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const content = screen.getByRole('dialog');
    expectOverlay(content);
    expect(classesOf(content)).toContain('bg-popover');
    expectPop(document.querySelector('[data-slot="dialog-overlay"]'));
  });

  it('dropdown content, and items with an ink focus outline instead of outline-none', () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Alpha</DropdownMenuItem>
          <DropdownMenuCheckboxItem checked>Beta</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup value="c">
            <DropdownMenuRadioItem value="c">Gamma</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expectOverlay(document.querySelector('[data-slot="dropdown-menu-content"]'));
    for (const [role, name] of [
      ['menuitem', 'Alpha'],
      ['menuitemcheckbox', 'Beta'],
      ['menuitemradio', 'Gamma'],
      ['menuitem', 'More'],
    ] as const) {
      const classes = classesOf(screen.getByRole(role, { name }));
      expect(classes).toEqual(expect.arrayContaining(FOCUS_OUTLINE));
      expect(classes).not.toContain('outline-none');
    }
  });

  it('select content, and options with an ink focus outline', () => {
    render(
      <Select open defaultValue="a">
        <SelectTrigger aria-label="Pick">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
          <SelectItem value="b">B</SelectItem>
        </SelectContent>
      </Select>,
    );
    expectOverlay(document.querySelector('[data-slot="select-content"]'));
    const option = classesOf(document.querySelector('[data-slot="select-item"]'));
    expect(option).toEqual(expect.arrayContaining(FOCUS_OUTLINE));
    expect(option).not.toContain('outline-none');
  });

  it('tooltip content', () => {
    render(
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>t</TooltipTrigger>
          <TooltipContent>tip</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    expectOverlay(document.querySelector('[data-slot="tooltip-content"]'));
  });
});

describe('tabs mark the active tab with an ink underline (spec 5.9 step 1)', () => {
  it('list is a rule, not a muted fill; trigger underlines when active and has no shadow', () => {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const list = classesOf(screen.getByRole('tablist'));
    expect(list).toEqual(expect.arrayContaining(['border-b', 'border-border']));
    expect(list).not.toContain('bg-muted');
    const active = classesOf(screen.getByRole('tab', { name: 'A' }));
    expect(active).toEqual(
      expect.arrayContaining([
        'border-b-2',
        'border-transparent',
        'data-[state=active]:border-foreground',
      ]),
    );
    expect(active.filter((c) => c.includes('shadow'))).toEqual([]);
  });
});

describe('command palette (spec 5.9 step 1)', () => {
  const source = readFileSync(
    path.resolve(import.meta.dirname, '../layout/command-palette.tsx'),
    'utf8',
  );

  it('outlines the active item in ink', () => {
    for (const token of [
      '[&[data-active]]:outline-2',
      '[&[data-active]]:-outline-offset-2',
      '[&[data-active]]:outline-ring',
    ]) {
      expect(source).toContain(token);
    }
  });

  it('is an overlay with pop and the overlay shadow, and no coloured glow', () => {
    for (const token of ['pop', 'overlay', 'shadow-overlay'])
      expect(source).toMatch(new RegExp(`['" ]${token}['" ]`));
    expect(source).not.toMatch(/shadow-2xl|shadow-primary|ring-white/);
  });
});
