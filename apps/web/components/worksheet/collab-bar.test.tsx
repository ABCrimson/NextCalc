import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const joinSession = vi.fn();
vi.mock('@/lib/hooks/use-worksheet-collab', () => ({
  useWorksheetCollab: () => ({ startCollab: vi.fn(), stopCollab: vi.fn(), joinSession }),
}));
vi.mock('./share-dialog', () => ({ ShareDialog: () => null }));

import { useCollabStore } from '@/lib/stores/collab-store';
import { CollabBar } from './collab-bar';

beforeEach(() => {
  joinSession.mockClear();
  useCollabStore.setState({ session: null });
  window.history.replaceState(null, '', '/?collab=abc');
});

describe('CollabBar auto-join', () => {
  it('does not re-join after Disconnect while ?collab= is still in the URL', async () => {
    render(<CollabBar />);
    expect(joinSession).toHaveBeenCalledTimes(1);

    // Joined, then Disconnect: session goes from set to null.
    act(() => {
      useCollabStore.setState({ session: { sessionId: 'abc', peers: {} } as never });
    });
    act(() => {
      useCollabStore.setState({ session: null });
    });
    expect(joinSession).toHaveBeenCalledTimes(1);
  });
});

describe('CollabBar live indicator', () => {
  it('shows a still dot: no endless ping on a steady Live status (ruling 80)', () => {
    window.history.replaceState(null, '', '/');
    useCollabStore.setState({
      session: { sessionId: 'abc', status: 'live', peers: {} } as never,
    });
    const { container } = render(<CollabBar />);
    expect(container.querySelector('.animate-ping')).toBeNull();
    expect(container.querySelector('[role="status"] .bg-emerald-500')).not.toBeNull();
  });
});
