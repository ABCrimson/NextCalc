import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useLocale: () => 'de',
  useTranslations: () => (key: string) => (key === 'you' ? 'Du' : key),
}));
vi.mock('@/lib/hooks/use-worksheet-collab', () => ({
  useWorksheetCollab: () => ({ startCollab: vi.fn(), stopCollab: vi.fn() }),
}));

import {
  type CollabSession,
  type RemoteCollaborator,
  useCollabStore,
} from '@/lib/stores/collab-store';
import { ShareDialog } from './share-dialog';

function goLive(peers: Record<string, RemoteCollaborator> = {}) {
  const url = new URL(window.location.href);
  url.searchParams.set('collab', 'ws1');
  const session: CollabSession = {
    worksheetSessionId: 'ws1',
    shareUrl: url.toString(),
    transport: 'broadcastchannel',
    status: 'live',
    peers,
    startedAt: '2026-11-16T00:00:00.000Z',
  };
  useCollabStore.setState({ session });
}

beforeEach(() => {
  window.history.replaceState(null, '', '/de/worksheet');
});

describe('ShareDialog share URL', () => {
  it('shows the session URL with the active locale path', () => {
    goLive();
    render(<ShareDialog open onOpenChange={() => {}} />);
    const input = screen.getByLabelText(/Shareable collaboration URL/);
    if (!(input instanceof HTMLInputElement)) throw new Error('url input missing');
    expect(new URL(input.value).pathname).toBe('/de/worksheet');
    expect(new URL(input.value).searchParams.get('collab')).toBe('ws1');
  });
});

describe('ShareDialog local peer label', () => {
  it('renders the translated "you" key for the store default name', () => {
    useCollabStore.setState({ localPeer: { ...useCollabStore.getState().localPeer, name: 'You' } });
    goLive({
      p2: {
        id: 'p2',
        name: 'Ann',
        color: '#fff' as RemoteCollaborator['color'],
        activeCellId: null,
        lastSeenAt: 0,
      },
    });
    render(<ShareDialog open onOpenChange={() => {}} />);
    expect(screen.getByRole('img', { name: 'Du' })).toBeInTheDocument();
  });
});
