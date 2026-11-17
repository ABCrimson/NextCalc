import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $queryRaw: vi.fn(),
    theorem: { findUnique: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock('../prisma', () => ({ prisma: prismaMock }));

import { KnowledgeBaseManager } from './knowledge-base';

// Chain thm0 <- thm1 <- thm2 <- thm3 <- thm4 (thmN requires thmN+1): depth 4
function chainFindMany({ where }: { where: { dependents: { some: { id: { in: string[] } } } } }) {
  const ids = where.dependents.some.id.in;
  return Promise.resolve(
    ids
      .map((id) => ({ id: `thm${Number(id.slice(3)) + 1}` }))
      .filter((t) => Number(t.id.slice(3)) <= 4),
  );
}

describe('KnowledgeBaseManager graph traversal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('collects prerequisites deeper than two levels', async () => {
    prismaMock.theorem.findUnique.mockResolvedValue({ id: 'thm0' });
    prismaMock.theorem.findMany.mockImplementation(chainFindMany);
    const result = await KnowledgeBaseManager.getTheoremPrerequisites('thm0');
    expect(result.map((t) => t.id)).toEqual(['thm1', 'thm2', 'thm3', 'thm4']);
    expect(prismaMock.theorem.findMany).toHaveBeenCalledTimes(5);
  });

  it('terminates on prerequisite cycles', async () => {
    prismaMock.theorem.findUnique.mockResolvedValue({ id: 'a' });
    prismaMock.theorem.findMany.mockImplementation(
      ({ where }: { where: { dependents: { some: { id: { in: string[] } } } } }) =>
        Promise.resolve(where.dependents.some.id.in.map((id) => ({ id: id === 'a' ? 'b' : 'a' }))),
    );
    const result = await KnowledgeBaseManager.getTheoremPrerequisites('a');
    expect(result.map((t) => t.id)).toEqual(['b']);
  });

  it('throws when the theorem does not exist', async () => {
    prismaMock.theorem.findUnique.mockResolvedValue(null);
    await expect(KnowledgeBaseManager.getTheoremPrerequisites('x')).rejects.toThrow(
      'Theorem not found',
    );
  });

  it('resolves the topic path with a single query, root first, without depth column', async () => {
    prismaMock.$queryRaw.mockResolvedValue([
      { id: 'leaf', parentId: 'mid', depth: 0 },
      { id: 'mid', parentId: 'root', depth: 1 },
      { id: 'root', parentId: null, depth: 2 },
    ]);
    const path = await KnowledgeBaseManager.getTopicPath('leaf');
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
    expect(path.map((t) => t.id)).toEqual(['root', 'mid', 'leaf']);
    expect(path[0]).not.toHaveProperty('depth');
  });

  it('stops at the first repeated id when the hierarchy has a cycle', async () => {
    prismaMock.$queryRaw.mockResolvedValue([
      { id: 'L', parentId: 'a', depth: 0 },
      { id: 'a', parentId: 'b', depth: 1 },
      { id: 'b', parentId: 'a', depth: 2 },
      { id: 'a', parentId: 'b', depth: 3 },
      { id: 'b', parentId: 'a', depth: 4 },
    ]);
    const path = await KnowledgeBaseManager.getTopicPath('L');
    expect(path.map((t) => t.id)).toEqual(['b', 'a', 'L']);
  });
});
