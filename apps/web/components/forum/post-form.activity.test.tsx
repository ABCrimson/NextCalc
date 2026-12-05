import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface MutationOptions {
  onCompleted?: (data: { createForumPost: { id: string } }) => void;
  onError?: (error: Error) => void;
}

let lastOptions: MutationOptions = {};

vi.mock('@apollo/client/react', () => ({
  useMutation: (_doc: unknown, options: MutationOptions) => {
    lastOptions = options;
    return [vi.fn(), { loading: false }];
  },
}));
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));
const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('motion/react', async () => (await import('@/test/mocks/motion')).motionMock);
vi.mock('@/lib/graphql/forum-operations', () => ({ CREATE_FORUM_POST_MUTATION: {} }));

import { PostForm } from './post-form';

/** The new-post form as /forum/new renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <PostForm />
    </Activity>
  );
}

async function hideAndShow(rerender: (ui: ReactNode) => void): Promise<void> {
  await act(async () => {
    rerender(<Route mode="hidden" />);
  });
  await act(async () => {
    rerender(<Route mode="visible" />);
  });
}

function fillForm(): void {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'A published post' } });
  fireEvent.change(screen.getByLabelText('Content'), { target: { value: 'Body of the post' } });
  fireEvent.click(screen.getAllByRole('button', { name: /^#/ })[0] as HTMLElement);
}

describe('PostForm under Activity (spec 6.6 A4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastOptions = {};
  });

  it('starts the next post empty after a publish, so Back does not offer it again', async () => {
    const { rerender } = render(<Route mode="visible" />);
    fillForm();
    expect(screen.getByText(/^Selected:/)).toBeInTheDocument();

    await act(async () => {
      lastOptions.onCompleted?.({ createForumPost: { id: 'n1' } });
    });
    expect(push).toHaveBeenCalledWith('/forum/n1');

    await hideAndShow(rerender);
    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(screen.getByLabelText('Content')).toHaveValue('');
    expect(screen.queryByText(/^Selected:/)).not.toBeInTheDocument();
  });

  it('drops a failed publish message and keeps the typed draft when hidden and shown again', async () => {
    const { rerender } = render(<Route mode="visible" />);
    fillForm();
    await act(async () => {
      lastOptions.onError?.(new TypeError('Failed to fetch'));
    });
    expect(screen.getByText('postFormDemoMode')).toBeInTheDocument();

    await hideAndShow(rerender);
    expect(screen.queryByText('postFormDemoMode')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('A published post');
    expect(screen.getByLabelText('Content')).toHaveValue('Body of the post');
    expect(screen.getByText(/^Selected:/)).toBeInTheDocument();
  });

  it('keeps a typed title across hide and show', async () => {
    const { rerender } = render(<Route mode="visible" />);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Draft title' } });

    await hideAndShow(rerender);
    expect(screen.getByLabelText('Title')).toHaveValue('Draft title');
  });
});
