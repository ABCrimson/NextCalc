import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/lib/stores/settings-store';
import { Display } from './display';

const intl = vi.hoisted(() => ({ locale: 'en' }));

vi.mock('./share-button', () => ({ ShareButton: () => null }));

// The shared setup mock pins the locale to 'en'; this file switches it per test.
vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useLocale: () => intl.locale,
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));

beforeEach(() => {
  intl.locale = 'en';
  useSettingsStore.setState({ thousandsSeparator: false });
});

describe('Display', () => {
  it('exposes a single live region and translated labels', () => {
    render(<Display expression="2+3" result={5} />);

    // One announcer; expression and result are plain labelled groups.
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'expression' })).toBeTruthy();
    // The test setup resolves keys to themselves, so raw English never reaches the DOM.
    expect(screen.getByRole('region', { name: 'display' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'plain' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'latex' })).toBeTruthy();
    expect(screen.queryByText('Plain')).toBeNull();
  });

  it('announces the empty state through the translated key', () => {
    render(<Display expression="" result={null} />);
    expect(screen.getByRole('status').textContent).toBe('ready');
  });

  it('renders the error key for status error', () => {
    render(<Display expression="1/0" result={null} status="error" />);
    expect(screen.getByRole('status').textContent).toContain('"error"');
  });

  it('renders the pending key for status evaluating', () => {
    render(<Display expression="1+1" result={null} status="evaluating" />);
    expect(screen.getByRole('status').textContent).toContain('"calculating"');
  });

  it('renders a result string "Error" literally when status is idle', () => {
    render(<Display expression="x" result="Error" status="idle" />);
    expect(screen.getByRole('status').textContent).toContain('"Error"');
  });

  it('groups digits by the active locale', () => {
    useSettingsStore.setState({ thousandsSeparator: true });
    intl.locale = 'de';
    render(<Display expression="x" result={1234567.5} />);
    expect(screen.getByRole('status').textContent).toContain('"1.234.567,5"');
  });
});

describe('Display tab list surface (spec 5.8: no glass)', () => {
  it('sets no black tint, backdrop blur or white hairline on the TabsList', () => {
    const source = readFileSync(resolve(import.meta.dirname, 'display.tsx'), 'utf8');
    const tabsList = source.match(/<TabsList className="([^"]*)"/);
    expect(tabsList).not.toBeNull();
    const classes = tabsList?.[1] ?? '';
    expect(classes).not.toContain('bg-black/');
    expect(classes).not.toContain('backdrop-blur');
    expect(classes).not.toContain('border-white/');
  });
});

describe('Display toolbar row (ruling 70: the tabs and the actions never overlap)', () => {
  const source = readFileSync(resolve(import.meta.dirname, 'display.tsx'), 'utf8');

  it('wraps the row, with a row gap, so the actions drop under the tabs', () => {
    const row = source.match(/<div className="([^"]*justify-between[^"]*)">\s*<Tabs /);
    expect(row).not.toBeNull();
    const classes = (row?.[1] ?? '').split(/\s+/);
    expect(classes).toContain('flex-wrap');
    expect(classes.some((name) => /^gap-(?:y-)?\d/.test(name))).toBe(true);
  });

  it('keeps the tabs at least as wide as their tab list, with the panels contained', () => {
    const tabs = source.match(/<Tabs defaultValue="plain" className="([^"]*)"/);
    expect(tabs?.[1]?.split(/\s+/)).toContain('min-w-fit');
    const panels = [...source.matchAll(/<TabsContent value="[a-z]+" className="([^"]*)"/g)];
    expect(panels).toHaveLength(2);
    for (const panel of panels) expect(panel[1]?.split(/\s+/)).toContain('contain-inline-size');
  });
});
