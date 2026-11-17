import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getTranslations } = vi.hoisted(() => ({
  getTranslations: vi.fn(async (arg: string | { namespace: string }) => {
    const ns = typeof arg === 'string' ? arg : arg.namespace;
    return (key: string) => `${ns}.${key}`;
  }),
}));

vi.mock('next-intl/server', () => ({ getTranslations }));
vi.mock('@/components/algorithms/AlgorithmPage', () => ({
  AlgorithmPage: ({
    title,
    applications,
    relatedAlgorithms,
    children,
  }: {
    title: string;
    applications: string[];
    relatedAlgorithms: { title: string; href: string }[];
    children?: ReactNode;
  }) => (
    <div>
      <h1 data-testid="title">{title}</h1>
      <div data-testid="applications">{applications.join('|')}</div>
      {relatedAlgorithms.map((r) => (
        <a key={r.href} data-testid="related" href={r.href}>
          {r.title}
        </a>
      ))}
      {children}
    </div>
  ),
}));
vi.mock('./zero-knowledge-content', () => ({
  ZeroKnowledgeContent: () => <div data-testid="content" />,
}));

import ZeroKnowledgePage, { generateMetadata } from './page';

beforeEach(() => {
  getTranslations.mockClear();
});

describe('ZeroKnowledgePage', () => {
  it('builds metadata from the algorithms.zkp namespace for the requested locale', async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ locale: 'ru' }) });
    expect(metadata).toEqual({
      title: 'algorithms.zkp.title',
      description: 'algorithms.zkp.description',
    });
    expect(getTranslations).toHaveBeenCalledWith({ locale: 'ru', namespace: 'algorithms.zkp' });
  });

  it('passes eight translated applications', async () => {
    render(await ZeroKnowledgePage());
    const applications = screen.getByTestId('applications').textContent?.split('|') ?? [];
    expect(applications).toHaveLength(8);
    for (const application of applications) {
      expect(application.startsWith('algorithms.zkp.applications.')).toBe(true);
    }
  });

  it('links related algorithms to canonical routes, never the crypto alias', async () => {
    render(await ZeroKnowledgePage());
    const hrefs = screen.getAllByTestId('related').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/algorithms/quantum', '/algorithms/pagerank']);
    expect(hrefs).not.toContain('/algorithms/crypto');
  });
});
