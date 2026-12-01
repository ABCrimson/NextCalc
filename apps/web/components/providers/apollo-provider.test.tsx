/**
 * ApolloWrapper: hands the request's CSP nonce to the SSR data transport,
 * whose inline scripts the enforced policy (proxy.ts) blocks without it.
 */

import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ extraScriptProps: undefined as unknown }));

vi.mock('@apollo/client-integration-nextjs', () => ({
  ApolloNextAppProvider: ({
    children,
    extraScriptProps,
  }: {
    children: ReactNode;
    extraScriptProps?: unknown;
  }) => {
    seen.extraScriptProps = extraScriptProps;
    return children;
  },
}));
vi.mock('@/lib/graphql/client', () => ({ makeClient: vi.fn() }));
vi.mock('@/lib/hooks/use-unauthenticated-redirect', () => ({
  useUnauthenticatedRedirect: vi.fn(),
}));

import { ApolloWrapper } from './apollo-provider';

describe('ApolloWrapper', () => {
  it('hands the CSP nonce to the SSR data transport scripts', () => {
    const { getByText } = render(
      <ApolloWrapper nonce="abc">
        <p>child</p>
      </ApolloWrapper>,
    );
    expect(getByText('child')).toBeDefined();
    expect(seen.extraScriptProps).toEqual({ nonce: 'abc' });
  });
});
