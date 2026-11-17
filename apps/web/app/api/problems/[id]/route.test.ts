import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { afterMock, authMock, managerMock } = vi.hoisted(() => ({
  afterMock: vi.fn(),
  authMock: vi.fn(),
  managerMock: {
    getProblemBySlug: vi.fn(),
    getProblemById: vi.fn(),
    recordProblemView: vi.fn(),
  },
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: afterMock,
}));
vi.mock('@/auth', () => ({ auth: authMock }));
vi.mock('@/lib/cms/problem-manager', () => ({ ProblemManager: managerMock }));

import { GET } from './route';

function get(id: string) {
  return GET({} as NextRequest, { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  authMock.mockResolvedValue(null);
  managerMock.getProblemBySlug.mockResolvedValue(null);
  managerMock.getProblemById.mockResolvedValue(null);
  managerMock.recordProblemView.mockResolvedValue(undefined);
});

describe('GET /api/problems/[id] view counting', () => {
  it('counts a public view after the response, for slug and id lookups alike', async () => {
    managerMock.getProblemById.mockResolvedValue({ id: 'cuid-1' });

    const response = await get('cuid-1');

    expect(response.status).toBe(200);
    // Nothing is written while the response is being built
    expect(managerMock.recordProblemView).not.toHaveBeenCalled();
    expect(afterMock).toHaveBeenCalledTimes(1);
    const deferred = afterMock.mock.calls[0]?.[0] as () => Promise<void>;
    await deferred();
    expect(managerMock.recordProblemView).toHaveBeenCalledWith('cuid-1');
  });

  it('does not count admin reads or misses', async () => {
    authMock.mockResolvedValue({ user: { role: 'ADMIN' } });
    managerMock.getProblemBySlug.mockResolvedValue({ id: 'cuid-1' });
    expect((await get('limits-1')).status).toBe(200);

    authMock.mockResolvedValue(null);
    managerMock.getProblemBySlug.mockResolvedValue(null);
    expect((await get('missing')).status).toBe(404);

    expect(afterMock).not.toHaveBeenCalled();
  });
});
