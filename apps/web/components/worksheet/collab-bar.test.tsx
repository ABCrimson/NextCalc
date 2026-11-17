import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const joinSession = vi.fn();
vi.mock('@/lib/hooks/use-worksheet-collab', () => ({
  useWorksheetCollab: () => ({ joinSession }),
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
