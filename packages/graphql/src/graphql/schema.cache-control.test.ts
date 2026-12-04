/**
 * The schema's `@cacheControl` hints.
 *
 * Definition: ApolloServerPluginCacheControl in Apollo Server 6 validates the
 * schema's `@cacheControl` definition at startup and rejects a nullable `scope`,
 * so the definition declares `scope: CacheControlScope!` and every
 * `inheritMaxAge: true` usage names its scope.
 *
 * Headers: the plugin, configured as server.ts configures it, turns the static
 * hints plus the resolvers' dynamic hints into the same Cache-Control values
 * the public listings have always sent; a selection that reaches viewer data
 * or a root without a hint stays `no-store`.
 */

import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginCacheControl } from '@apollo/server/plugin/cacheControl';
import { makeExecutableSchema } from '@graphql-tools/schema';
import {
  type ArgumentNode,
  buildASTSchema,
  type DirectiveNode,
  type GraphQLResolveInfo,
  isNonNullType,
  Kind,
  visit,
} from 'graphql';
import { describe, expect, it } from 'vitest';
import { setCacheHint } from '../lib/cache-control';
import { typeDefs } from './schema';

const argument = (node: DirectiveNode, name: string): ArgumentNode | undefined =>
  node.arguments?.find((arg) => arg.name.value === name);

/** Every `@cacheControl(inheritMaxAge: true ...)` usage, keyed by the type or field carrying it. */
function inheritUsages(): Array<{ owner: string; directive: DirectiveNode }> {
  const usages: Array<{ owner: string; directive: DirectiveNode }> = [];
  const collect = (owner: string, directives: readonly DirectiveNode[] | undefined) => {
    for (const directive of directives ?? []) {
      const inherit = argument(directive, 'inheritMaxAge');
      if (
        directive.name.value === 'cacheControl' &&
        inherit?.value.kind === Kind.BOOLEAN &&
        inherit.value.value
      ) {
        usages.push({ owner, directive });
      }
    }
  };
  visit(typeDefs, {
    ObjectTypeDefinition(node) {
      collect(node.name.value, node.directives);
      for (const field of node.fields ?? []) {
        collect(`${node.name.value}.${field.name.value}`, field.directives);
      }
    },
  });
  return usages;
}

describe('@cacheControl definition', () => {
  it('declares a non-null scope argument', () => {
    const directive = buildASTSchema(typeDefs).getDirective('cacheControl');
    const scope = directive?.args.find((arg) => arg.name === 'scope');
    expect(scope).toBeDefined();
    expect(isNonNullType(scope?.type)).toBe(true);
    expect(String(scope?.type)).toBe('CacheControlScope!');
  });

  it('names a scope on every inheritMaxAge usage', () => {
    const usages = inheritUsages();
    expect(usages.length).toBeGreaterThan(0);
    const withoutScope = usages
      .filter(({ directive }) => argument(directive, 'scope') === undefined)
      .map(({ owner }) => owner);
    expect(withoutScope).toEqual([]);
  });
});

const post = {
  id: 'post-1',
  title: 'Title',
  content: 'Body',
  tags: [],
  views: 0,
  isPinned: false,
  isClosed: false,
};
const worksheet = { id: 'ws-1', title: 'Sheet', content: [], visibility: 'PUBLIC', views: 0 };

/** Root resolvers that set the same dynamic hints as resolvers/forum.ts and resolvers/worksheet.ts. */
const resolvers = {
  Query: {
    forumPosts: (_p: unknown, _a: unknown, _c: unknown, info: GraphQLResolveInfo) => {
      setCacheHint(info, { maxAge: 30, scope: 'PUBLIC' });
      return {
        nodes: [post],
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          totalCount: 1,
          currentPage: 1,
          totalPages: 1,
        },
      };
    },
    publicWorksheetsConnection: (
      _p: unknown,
      _a: unknown,
      _c: unknown,
      info: GraphQLResolveInfo,
    ) => {
      setCacheHint(info, { maxAge: 60, scope: 'PUBLIC' });
      return {
        edges: [{ node: worksheet, cursor: 'c1' }],
        pageInfo: {
          hasNextPage: false,
          hasPreviousPage: false,
          startCursor: 'c1',
          endCursor: 'c1',
        },
        totalCount: 1,
      };
    },
    worksheet: () => worksheet,
  },
  ForumPost: { hasUpvoted: () => false },
};

async function cacheControlOf(query: string): Promise<string | undefined> {
  const server = new ApolloServer({
    schema: makeExecutableSchema({ typeDefs, resolvers }),
    plugins: [ApolloServerPluginCacheControl({ defaultMaxAge: 0, calculateHttpHeaders: true })],
  });
  await server.start();
  try {
    const response = await server.executeOperation({ query });
    expect(response.body.kind === 'single' && response.body.singleResult.errors).toBeFalsy();
    return response.http.headers.get('cache-control');
  } finally {
    await server.stop();
  }
}

describe('Cache-Control from the schema hints', () => {
  it('caches the forum listing for 30 s publicly', async () => {
    await expect(
      cacheControlOf('{ forumPosts { nodes { id title } pageInfo { totalCount } } }'),
    ).resolves.toBe('max-age=30, public');
  });

  it('caches the worksheet gallery connection for 60 s publicly', async () => {
    await expect(
      cacheControlOf(
        '{ publicWorksheetsConnection { edges { cursor node { id title } } pageInfo { endCursor } totalCount } }',
      ),
    ).resolves.toBe('max-age=60, public');
  });

  it('stays uncacheable when the selection reaches per-viewer data', async () => {
    await expect(cacheControlOf('{ forumPosts { nodes { id hasUpvoted } } }')).resolves.toBe(
      'no-store',
    );
  });

  it('stays uncacheable when the root sets no hint', async () => {
    await expect(cacheControlOf('{ worksheet(id: "ws-1") { id title } }')).resolves.toBe(
      'no-store',
    );
  });
});
