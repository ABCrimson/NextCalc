import { act, fireEvent, screen } from '@testing-library/react';
import { Activity, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import FormulasPage from './page';

vi.unmock('next-intl');
vi.mock('motion/react', () => {
  const motionProps = new Set([
    'initial',
    'animate',
    'exit',
    'transition',
    'whileInView',
    'viewport',
  ]);
  // One component per tag: a Proxy that returned a new function on every read would remount a card on each
  // render and hide the state this test inspects.
  const byTag = new Map<string, (props: Record<string, unknown>) => unknown>();
  const m = new Proxy(
    {},
    {
      get: (_target, tag: string) => {
        let component = byTag.get(tag);
        if (component === undefined) {
          component = ({ children, ...props }) =>
            createElement(
              tag,
              Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key))),
              children as never,
            );
          byTag.set(tag, component);
        }
        return component;
      },
    },
  );
  return { m, AnimatePresence: ({ children }: { children?: unknown }) => children };
});
vi.mock('@/components/ui/math-renderer', () => ({
  MathRenderer: ({ expression }: { expression: string }) => createElement('span', null, expression),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The formulas page as its route renders it, inside the Activity boundary a client navigation toggles. */
function Route({ mode }: { mode: 'visible' | 'hidden' }) {
  return (
    <Activity mode={mode}>
      <FormulasPage />
    </Activity>
  );
}

describe('FormulasPage under Activity (S11)', () => {
  it('drops the copied overlay when hidden within 2 s of a copy and shown again', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: async () => {} } });
    const { rerender } = renderWithIntl(<Route mode="visible" />, { messages: en });
    fireEvent.click(screen.getByRole('button', { name: /Quadratic Formula/i }));
    expect(await screen.findByText('Copied!')).toBeInTheDocument();

    await act(async () => {
      rerender(<Route mode="hidden" />);
    });
    await act(async () => {
      rerender(<Route mode="visible" />);
    });
    expect(screen.queryByText('Copied!')).not.toBeInTheDocument();
  });
});
