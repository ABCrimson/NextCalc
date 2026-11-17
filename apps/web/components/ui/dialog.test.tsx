import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from './dropdown-menu';
import { Input } from './input';
import { Select, SelectContent, SelectItem, SelectTrigger } from './select';
import { Textarea } from './textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

const TAILWIND_ANIMATE_PLUGIN_CLASS = /animate-(in|out)|fade-|zoom-|slide-in|slide-out/;

describe('DialogContent', () => {
  it('labels the close button through the translation function', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Description</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByText('close')).toBeTruthy();
    expect(screen.queryByText('Close')).toBeNull();
  });

  it('enters with native Tailwind transitions on content and overlay', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Description</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const content = document.querySelector('[data-slot="dialog-content"]');
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(content?.className).toContain('starting:opacity-0');
    expect(content?.className).not.toMatch(TAILWIND_ANIMATE_PLUGIN_CLASS);
    expect(overlay?.className).toContain('starting:opacity-0');
    expect(overlay?.className).not.toMatch(TAILWIND_ANIMATE_PLUGIN_CLASS);
  });
});

describe('overlay primitives', () => {
  it('SelectContent uses native entry transitions', () => {
    render(
      <Select open value="a">
        <SelectTrigger>trigger</SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>,
    );
    const content = document.querySelector('[data-slot="select-content"]');
    expect(content?.className).toContain('starting:opacity-0');
    expect(content?.className).not.toMatch(TAILWIND_ANIMATE_PLUGIN_CLASS);
  });

  it('TooltipContent uses native entry transitions', () => {
    render(
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>trigger</TooltipTrigger>
          <TooltipContent>tip</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    const content = document.querySelector('[data-slot="tooltip-content"]');
    expect(content?.className).toContain('starting:opacity-0');
    expect(content?.className).not.toMatch(TAILWIND_ANIMATE_PLUGIN_CLASS);
  });

  it('DropdownMenuContent uses native entry transitions', () => {
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <DropdownMenuItem>Item</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    const content = document.querySelector('[data-slot="dropdown-menu-content"]');
    expect(content?.className).toContain('starting:opacity-0');
    expect(content?.className).not.toMatch(TAILWIND_ANIMATE_PLUGIN_CLASS);
  });
});

describe('form controls', () => {
  it('use 16px text below md so iOS Safari does not zoom on focus', () => {
    render(
      <>
        <Input aria-label="i" />
        <Textarea aria-label="t" />
        <Select>
          <SelectTrigger aria-label="s">x</SelectTrigger>
        </Select>
      </>,
    );
    for (const el of [
      screen.getByLabelText('i'),
      screen.getByLabelText('t'),
      screen.getByLabelText('s'),
    ]) {
      expect(el.className).toContain('text-base');
      expect(el.className).toContain('md:text-sm');
      expect(el.className).not.toMatch(/(^|\s)text-sm(\s|$)/);
    }
  });
});
