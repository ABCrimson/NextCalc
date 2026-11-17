/**
 * Validates the sample operations in test-queries.graphql against the schema so
 * the file cannot drift from the API it documents (api-database-types-40).
 */

import { readFileSync } from 'node:fs';
import { buildASTSchema, parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { typeDefs } from './schema';

const schema = buildASTSchema(typeDefs);
const operations = parse(readFileSync(new URL('./test-queries.graphql', import.meta.url), 'utf8'));

describe('test-queries.graphql', () => {
  it('contains operations', () => {
    expect(operations.definitions.length).toBeGreaterThan(0);
  });

  it('validates against the schema', () => {
    const errors = validate(schema, operations).map((e) => e.message);
    expect(errors).toEqual([]);
  });
});
