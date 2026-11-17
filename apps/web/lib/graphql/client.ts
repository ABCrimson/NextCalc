/**
 * Apollo Client — Client Component Factory
 *
 * Creates an ApolloClient instance for use in Next.js Client Components.
 * Uses the @apollo/client-integration-nextjs patched ApolloClient/InMemoryCache
 * for proper SSR hydration in the Next.js App Router.
 *
 * AC4 modern features used:
 * - CombinedGraphQLErrors for unified error discrimination
 * - ErrorLink and SetContextLink classes (AC4 class-based links)
 * - ApolloLink.from() / ApolloLink.split() for link composition
 * - InMemoryCache typePolicies with offset-based pagination
 */

'use client';

import { ApolloLink, CombinedGraphQLErrors, HttpLink, Observable } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { getMainDefinition } from '@apollo/client/utilities';
import { ApolloClient, InMemoryCache } from '@apollo/client-integration-nextjs';
import { print } from 'graphql';
// Conditional module (package.json `imports`): the `browser` condition maps
// this specifier to ssr-schema-link.browser.ts (a dependency-free stub), so
// the server-only module graph (executable schema + Prisma) never enters the
// client bundle. Server bundles resolve the real ssr-schema-link.server.ts.
import { createSsrSchemaLink } from '#graphql/ssr-schema-link';
import { getSseClient } from './sse-client';

/**
 * Merge function for offset-based paginated lists.
 * Appends new nodes to existing ones based on offset args.
 */
function offsetPaginationMerge(
  existing: { nodes: unknown[]; pageInfo: unknown } | undefined,
  incoming: { nodes: unknown[]; pageInfo: unknown },
  { args }: { args: Record<string, unknown> | null },
) {
  const offset = (args?.['offset'] as number) ?? 0;

  if (!existing || offset === 0) {
    return incoming;
  }

  const mergedNodes = [...existing.nodes];
  for (let i = 0; i < incoming.nodes.length; i++) {
    mergedNodes[offset + i] = incoming.nodes[i];
  }

  return {
    ...incoming,
    nodes: mergedNodes,
  };
}

/**
 * Names of the operations whose root fields call `requireAuth` in the API
 * resolvers (packages/graphql/src/graphql/resolvers), so an anonymous or expired
 * session always gets UNAUTHENTICATED for them. Operations that are public
 * (GpuLabWorksheets, SharedCalculation, the forum reads), auth-optional
 * (ShareCalculation) or that answer FORBIDDEN instead (WorksheetSync) are not
 * listed.
 */
export const AUTH_REQUIRED_OPERATIONS: ReadonlySet<string> = new Set([
  'UpdateProfile',
  'SaveCalculation',
  'DashboardRecentActivity',
  'UserProfile',
  'UserActivity',
  'UserAnalytics',
  'CreateForumPost',
  'DeleteForumPost',
  'ToggleUpvote',
  'CreateComment',
  'DeleteComment',
]);

/**
 * Window event dispatched when an operation with `requiresAuth: true` in its
 * context is rejected as UNAUTHENTICATED. The client's auth-marker link sets
 * `requiresAuth: true` for every operation named in `AUTH_REQUIRED_OPERATIONS`
 * unless the caller already set `requiresAuth` (so `false` opts out); a caller
 * may also set `true` for any other operation. `useUnauthenticatedRedirect`
 * (mounted by the Apollo provider) listens and routes to the locale-aware
 * sign-in page with a `callbackUrl`, so the locale and the user's place are
 * preserved.
 */
export const UNAUTHENTICATED_EVENT = 'nextcalc:unauthenticated';

export interface UnauthenticatedEventDetail {
  operationName: string | undefined;
}

/**
 * Create Apollo Client instance for Client Components.
 *
 * Called by ApolloNextAppProvider's makeClient prop.
 * Returns a new instance per browser tab (no singleton needed —
 * the integration package handles SSR deduplication).
 */
export function makeClient() {
  // Terminating link for queries/mutations:
  // - Browser: HTTP to the same-origin /api/graphql route (session cookies
  //   flow automatically).
  // - SSR (streaming useSuspenseQuery execution): in-process SchemaLink over
  //   the executable schema with an anonymous context — no HTTP self-fetch,
  //   which on Vercel would hit the deployment-protected VERCEL_URL origin
  //   and receive a 401 challenge instead of data (the "Post not found in
  //   streamed HTML" SEO defect). See ssr-schema-link.server.ts.
  const terminatingLink =
    typeof window === 'undefined'
      ? createSsrSchemaLink()
      : new HttpLink({
          uri: '/api/graphql',
          fetchOptions: { cache: 'no-store' },
        });

  // Client marker link: tags browser requests with x-apollo-client. Auth needs
  // no header here: /api/graphql is same-origin, so the browser sends the
  // session cookie automatically.
  const authLink = new SetContextLink((prevContext) => {
    return {
      headers: {
        ...prevContext['headers'],
        'x-apollo-client': 'browser',
      },
    };
  });

  // Auth marker: operations in AUTH_REQUIRED_OPERATIONS default to
  // `requiresAuth: true`; an explicit caller value (including `false`) wins.
  const authRequiredLink = new ApolloLink((operation, forward) => {
    if (
      operation.operationName !== undefined &&
      AUTH_REQUIRED_OPERATIONS.has(operation.operationName) &&
      operation.getContext()['requiresAuth'] === undefined
    ) {
      operation.setContext({ requiresAuth: true });
    }
    return forward(operation);
  });

  // AC4 ErrorLink: uses CombinedGraphQLErrors.is() for type-safe
  // unified error discrimination (replaces AC3's separate graphqlErrors/networkError)
  const errorLink = new ErrorLink(({ error, operation }) => {
    if (CombinedGraphQLErrors.is(error)) {
      let authNotified = false;
      for (const gqlError of error.errors) {
        const code = gqlError.extensions?.['code'];
        console.error(`[GraphQL Error] ${operation.operationName}: ${gqlError.message}`, {
          code,
          path: gqlError.path,
        });

        // Auth errors: only operations marked `requiresAuth` (by the auth
        // marker link or the caller) ask for sign-in; auth-optional fields
        // on public pages stay quiet.
        if (
          !authNotified &&
          code === 'UNAUTHENTICATED' &&
          typeof window !== 'undefined' &&
          operation.getContext()['requiresAuth'] === true
        ) {
          window.dispatchEvent(
            new CustomEvent<UnauthenticatedEventDetail>(UNAUTHENTICATED_EVENT, {
              detail: { operationName: operation.operationName },
            }),
          );
          authNotified = true;
        }
      }
    } else {
      // Network or unknown error — surface all errors so they reach logging/Sentry
      console.error(`[Network Error] ${operation.operationName}:`, error.message);
    }
  });

  // SSE link for GraphQL subscriptions, over the tab-wide shared graphql-sse
  // client (browser only; subscriptions never execute during SSR).
  // Wrap graphql-sse client in an Apollo Link.
  // graphql-sse ExecutionResult uses Record<string, unknown> while Apollo's
  // FormattedExecutionResult uses Record<string, any>. Cast through
  // ApolloLink.Result to bridge the two under exactOptionalPropertyTypes.
  const sseLink = new ApolloLink((operation) => {
    return new Observable((observer) => {
      const sseClient = getSseClient();
      if (!sseClient) {
        observer.error(new Error('GraphQL subscriptions are only available in the browser'));
        return;
      }
      const { query, variables } = operation;
      const dispose = sseClient.subscribe(
        {
          query: print(query),
          ...(variables ? { variables } : {}),
        },
        {
          next: (value) => observer.next(value as unknown as ApolloLink.Result),
          error: (err) => observer.error(err instanceof Error ? err : new Error(String(err))),
          complete: () => observer.complete(),
        },
      );
      return () => dispose();
    });
  });

  // Split: subscriptions -> SSE, everything else -> HTTP
  const splitLink = ApolloLink.split(
    ({ query }) => {
      const definition = getMainDefinition(query);
      return definition.kind === 'OperationDefinition' && definition.operation === 'subscription';
    },
    sseLink,
    ApolloLink.from([authRequiredLink, errorLink, authLink, terminatingLink]),
  );

  return new ApolloClient({
    cache: new InMemoryCache({
      typePolicies: {
        Query: {
          fields: {
            worksheets: {
              keyArgs: ['visibility', 'userId', 'folderId', 'searchQuery'],
              merge: offsetPaginationMerge,
            },
            publicWorksheets: {
              keyArgs: ['searchQuery'],
              merge: offsetPaginationMerge,
            },
            forumPosts: {
              keyArgs: ['tags', 'searchQuery'],
              merge: offsetPaginationMerge,
            },
          },
        },
        User: { keyFields: ['id'] },
        Worksheet: { keyFields: ['id'] },
        Folder: { keyFields: ['id'] },
        ForumPost: { keyFields: ['id'] },
        Comment: { keyFields: ['id'] },
        SharedCalculation: { keyFields: ['id'] },
      },
    }),
    link: splitLink,
    defaultOptions: {
      watchQuery: {
        // AC4: errorPolicy 'all' returns both partial data and errors
        errorPolicy: 'all',
      },
      query: {
        errorPolicy: 'all',
      },
      mutate: {
        errorPolicy: 'all',
      },
    },
  });
}
