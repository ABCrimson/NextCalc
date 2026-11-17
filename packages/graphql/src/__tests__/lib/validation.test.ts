/**
 * Validation Module Tests
 *
 * Tests the Zod schemas and the validate() helper exported from
 * src/lib/validation.ts.
 *
 * No external dependencies are required — these are pure functions
 * operating on in-memory data.
 */

import { worksheetJsonReplacer } from '@nextcalc/contracts';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../lib/errors';
import {
  calculationSchema,
  createCommentSchema,
  createFolderSchema,
  createForumPostSchema,
  createWorksheetSchema,
  emailSchema,
  forumPostFilterSchema,
  idSchema,
  markdownSchema,
  nameSchema,
  paginationSchema,
  saveCalculationSchema,
  shareCalculationSchema,
  shareWorksheetSchema,
  textSchema,
  updateCommentSchema,
  updateFolderSchema,
  updateForumPostSchema,
  updateUserProfileSchema,
  updateWorksheetSchema,
  urlSchema,
  validate,
  worksheetFilterSchema,
} from '../../lib/validation';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Returns a real cuid2, the id format Prisma generates for every model
 * (`@default(cuid(2))`): 24 lowercase alphanumerics starting with a letter.
 */
function fakeCuid(): string {
  return 'tz4a98xxat96iws9zmbrgj3a';
}

/** A text cell in the stored worksheet shape (`@nextcalc/contracts`). */
function textCell(id: string, content = 'notes') {
  return { id, kind: 'text', content, createdAt: 1, updatedAt: 1 };
}

/**
 * A cell array as the web editor stores it: a math cell whose bigint binding
 * is tagged by `worksheetJsonReplacer`, a text cell and a simulation cell.
 */
function editorCells(): unknown {
  const cells = [
    {
      id: 'm1',
      kind: 'math',
      input: 'n = 2^64',
      result: '18446744073709551616',
      latex: null,
      variables: [{ name: 'n', value: 18446744073709551616n }],
      status: 'success',
      errorMessage: null,
      createdAt: 1,
      updatedAt: 2,
    },
    textCell('t1', '# Notes'),
    {
      id: 's1',
      kind: 'simulation',
      sim: 'lorenz',
      preset: 'classic',
      params: { sigma: 10, rho: 28, beta: 8 / 3 },
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  return JSON.parse(JSON.stringify(cells, worksheetJsonReplacer));
}

/** Builds a minimal valid worksheet input. */
function validWorksheetInput() {
  return {
    title: 'My worksheet',
    content: [textCell('1', '2+2')],
  };
}

/** Builds a minimal valid forum post input. */
function validForumPostInput() {
  return {
    title: 'How do I solve this?',
    content: 'I have been trying to solve this integral for a while and need help.',
    tags: ['calculus'],
  };
}

// ============================================================================
// 1. Basic Schema Validations
// ============================================================================

describe('Basic schemas', () => {
  // ---------- idSchema ----------
  describe('idSchema', () => {
    it('accepts a valid cuid2', () => {
      const cuid = fakeCuid();
      expect(idSchema.safeParse(cuid).success).toBe(true);
    });

    it.each([
      'tz4a98xxat96iws9zmbrgj3a',
      'pfh0haxfpzowht3oi213cqos',
      'nc6bzmkmd014706rfda898to',
      'a1b2c3d4e5f6g7h8i9j0k1l2',
    ])('accepts the cuid2 %s, which does not start with "c"', (id) => {
      expect(idSchema.safeParse(id).success).toBe(true);
    });

    it('rejects uppercase characters', () => {
      expect(idSchema.safeParse('TZ4A98XXAT96IWS9ZMBRGJ3A').success).toBe(false);
    });

    it('rejects an id longer than 32 characters', () => {
      expect(idSchema.safeParse(`t${'a'.repeat(32)}`).success).toBe(false);
    });

    it('rejects an empty string', () => {
      expect(idSchema.safeParse('').success).toBe(false);
    });

    it('rejects a plain number string', () => {
      expect(idSchema.safeParse('12345').success).toBe(false);
    });
  });

  // ---------- emailSchema ----------
  describe('emailSchema', () => {
    it('accepts a standard email', () => {
      expect(emailSchema.safeParse('user@example.com').success).toBe(true);
    });

    it('rejects a string without @', () => {
      expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    });

    it('rejects an email exceeding 255 characters', () => {
      const longLocal = 'a'.repeat(250);
      const email = `${longLocal}@example.com`;
      expect(email.length).toBeGreaterThan(255);
      expect(emailSchema.safeParse(email).success).toBe(false);
    });

    it('accepts an email at exactly 255 characters', () => {
      // "x...x@e.co" — local part sized so total is 255
      const suffix = '@e.co';
      const local = 'a'.repeat(255 - suffix.length);
      const email = `${local}${suffix}`;
      expect(email.length).toBe(255);
      expect(emailSchema.safeParse(email).success).toBe(true);
    });
  });

  // ---------- nameSchema ----------
  describe('nameSchema', () => {
    it('accepts a normal name', () => {
      expect(nameSchema.safeParse('Alice').success).toBe(true);
    });

    it('trims leading/trailing whitespace', () => {
      const result = nameSchema.safeParse('  Bob  ');
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe('Bob');
      }
    });

    it('rejects an empty string', () => {
      expect(nameSchema.safeParse('').success).toBe(false);
    });

    it('rejects whitespace-only string (trim runs before the min check)', () => {
      // Zod 4: .trim() is an overwrite check that runs in declared order, so it
      // must precede .min(1) for a blank value to fail the length check.
      expect(nameSchema.safeParse('   ').success).toBe(false);
    });

    it('rejects a string exceeding 255 characters', () => {
      expect(nameSchema.safeParse('x'.repeat(256)).success).toBe(false);
    });

    it('accepts a string of exactly 255 characters', () => {
      expect(nameSchema.safeParse('x'.repeat(255)).success).toBe(true);
    });
  });

  // ---------- urlSchema ----------
  describe('urlSchema', () => {
    it('accepts a valid URL', () => {
      expect(urlSchema.safeParse('https://example.com').success).toBe(true);
    });

    it('rejects a non-URL string', () => {
      expect(urlSchema.safeParse('not a url').success).toBe(false);
    });

    it('rejects a URL exceeding 2048 characters', () => {
      const longUrl = `https://example.com/${'a'.repeat(2048)}`;
      expect(urlSchema.safeParse(longUrl).success).toBe(false);
    });
  });

  // ---------- textSchema ----------
  describe('textSchema', () => {
    it('accepts a normal string', () => {
      expect(textSchema.safeParse('Hello world').success).toBe(true);
    });

    it('trims whitespace', () => {
      const result = textSchema.safeParse('  trimmed  ');
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe('trimmed');
      }
    });

    it('rejects a string exceeding 10000 characters', () => {
      expect(textSchema.safeParse('x'.repeat(10001)).success).toBe(false);
    });

    it('accepts exactly 10000 characters', () => {
      expect(textSchema.safeParse('x'.repeat(10000)).success).toBe(true);
    });
  });

  // ---------- markdownSchema ----------
  describe('markdownSchema', () => {
    it('accepts normal markdown', () => {
      expect(markdownSchema.safeParse('# Hello\n\nParagraph text').success).toBe(true);
    });

    it('rejects content exceeding 50000 characters', () => {
      expect(markdownSchema.safeParse('x'.repeat(50001)).success).toBe(false);
    });

    it('accepts exactly 50000 characters', () => {
      expect(markdownSchema.safeParse('x'.repeat(50000)).success).toBe(true);
    });

    it('trims whitespace', () => {
      const result = markdownSchema.safeParse('  content  ');
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe('content');
      }
    });
  });
});

// ============================================================================
// 2. Domain Schema Validations
// ============================================================================

describe('Domain schemas', () => {
  // ---------- createWorksheetSchema ----------
  describe('createWorksheetSchema', () => {
    it('accepts valid input', () => {
      const result = createWorksheetSchema.safeParse(validWorksheetInput());
      expect(result.success).toBe(true);
    });

    it('accepts input with all optional fields', () => {
      const input = {
        ...validWorksheetInput(),
        description: 'A description',
        visibility: 'PUBLIC' as const,
        folderId: fakeCuid(),
      };
      expect(createWorksheetSchema.safeParse(input).success).toBe(true);
    });

    it('rejects missing title', () => {
      const { title: _, ...noTitle } = validWorksheetInput();
      expect(createWorksheetSchema.safeParse(noTitle).success).toBe(false);
    });

    it('rejects empty title', () => {
      const input = { ...validWorksheetInput(), title: '' };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });

    it('rejects missing content', () => {
      const { content: _, ...noContent } = validWorksheetInput();
      expect(createWorksheetSchema.safeParse(noContent).success).toBe(false);
    });

    it('rejects more than 1000 cells', () => {
      const cells = Array.from({ length: 1_001 }, (_, i) => textCell(String(i)));
      const input = { ...validWorksheetInput(), content: cells };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });

    it('accepts exactly 1000 cells', () => {
      const cells = Array.from({ length: 1_000 }, (_, i) => textCell(String(i)));
      const input = { ...validWorksheetInput(), content: cells };
      expect(createWorksheetSchema.safeParse(input).success).toBe(true);
    });

    it('accepts a cell array in the web editor stored form, kept as sent', () => {
      const content = editorCells();
      const result = createWorksheetSchema.safeParse({ ...validWorksheetInput(), content });
      expect(result.success).toBe(true);
      // Stored as sent: the bigint binding keeps its JSON tag.
      expect(JSON.stringify(result.data?.content)).toContain('{"$bigint":"18446744073709551616"}');
    });

    it('accepts an empty cell array', () => {
      const input = { ...validWorksheetInput(), content: [] };
      expect(createWorksheetSchema.safeParse(input).success).toBe(true);
    });

    it('rejects the legacy { cells: [...] } object', () => {
      const input = { ...validWorksheetInput(), content: { cells: [textCell('1')] } };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });

    it('rejects a legacy type-discriminated cell', () => {
      const input = {
        ...validWorksheetInput(),
        content: [{ id: '1', type: 'expression', content: '2+2' }],
      };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });

    it('rejects invalid cell kind', () => {
      const input = {
        ...validWorksheetInput(),
        content: [{ ...textCell('1'), kind: 'unknown' }],
      };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });

    it('rejects a simulation cell with an unknown sim kind', () => {
      const input = {
        ...validWorksheetInput(),
        content: [
          {
            id: 's',
            kind: 'simulation',
            sim: 'quantum-foam',
            preset: 'p',
            params: {},
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });

    it('rejects invalid visibility enum', () => {
      const input = { ...validWorksheetInput(), visibility: 'HIDDEN' };
      expect(createWorksheetSchema.safeParse(input).success).toBe(false);
    });
  });

  // ---------- updateWorksheetSchema ----------
  describe('updateWorksheetSchema', () => {
    it('accepts a partial update with only title', () => {
      expect(updateWorksheetSchema.safeParse({ title: 'New Title' }).success).toBe(true);
    });

    it('accepts nullable folderId', () => {
      expect(updateWorksheetSchema.safeParse({ folderId: null }).success).toBe(true);
    });

    it('accepts empty object (all optional)', () => {
      expect(updateWorksheetSchema.safeParse({}).success).toBe(true);
    });

    it('accepts web editor content sent back unchanged', () => {
      expect(updateWorksheetSchema.safeParse({ content: editorCells() }).success).toBe(true);
    });

    it('rejects the legacy { cells: [...] } object', () => {
      expect(updateWorksheetSchema.safeParse({ content: { cells: [] } }).success).toBe(false);
    });
  });

  // ---------- createForumPostSchema ----------
  describe('createForumPostSchema', () => {
    it('accepts valid input', () => {
      expect(createForumPostSchema.safeParse(validForumPostInput()).success).toBe(true);
    });

    it('rejects title shorter than 3 characters', () => {
      const input = { ...validForumPostInput(), title: 'ab' };
      expect(createForumPostSchema.safeParse(input).success).toBe(false);
    });

    it('accepts title of exactly 3 characters', () => {
      const input = { ...validForumPostInput(), title: 'abc' };
      expect(createForumPostSchema.safeParse(input).success).toBe(true);
    });

    it('rejects title exceeding 255 characters', () => {
      const input = { ...validForumPostInput(), title: 'x'.repeat(256) };
      expect(createForumPostSchema.safeParse(input).success).toBe(false);
    });

    it('rejects content shorter than 10 characters', () => {
      const input = { ...validForumPostInput(), content: 'Too short' };
      expect(createForumPostSchema.safeParse(input).success).toBe(false);
    });

    it('accepts content of exactly 10 characters', () => {
      const input = { ...validForumPostInput(), content: 'x'.repeat(10) };
      expect(createForumPostSchema.safeParse(input).success).toBe(true);
    });

    it('rejects empty tags array', () => {
      const input = { ...validForumPostInput(), tags: [] };
      expect(createForumPostSchema.safeParse(input).success).toBe(false);
    });

    it('rejects more than 5 tags', () => {
      const input = { ...validForumPostInput(), tags: ['a', 'b', 'c', 'd', 'e', 'f'] };
      expect(createForumPostSchema.safeParse(input).success).toBe(false);
    });

    it('accepts exactly 5 tags', () => {
      const input = { ...validForumPostInput(), tags: ['a', 'b', 'c', 'd', 'e'] };
      expect(createForumPostSchema.safeParse(input).success).toBe(true);
    });

    it('rejects a tag exceeding 50 characters', () => {
      const input = { ...validForumPostInput(), tags: ['x'.repeat(51)] };
      expect(createForumPostSchema.safeParse(input).success).toBe(false);
    });

    it('rejects missing tags field', () => {
      const { tags: _, ...noTags } = validForumPostInput();
      expect(createForumPostSchema.safeParse(noTags).success).toBe(false);
    });
  });

  // ---------- updateForumPostSchema ----------
  describe('updateForumPostSchema', () => {
    it('accepts partial update with only title', () => {
      expect(updateForumPostSchema.safeParse({ title: 'New title' }).success).toBe(true);
    });

    it('accepts empty object', () => {
      expect(updateForumPostSchema.safeParse({}).success).toBe(true);
    });

    it('rejects invalid tag length', () => {
      expect(updateForumPostSchema.safeParse({ tags: ['x'.repeat(51)] }).success).toBe(false);
    });
  });

  // ---------- createCommentSchema ----------
  describe('createCommentSchema', () => {
    it('accepts valid input', () => {
      const input = { postId: fakeCuid(), content: 'Great post!' };
      expect(createCommentSchema.safeParse(input).success).toBe(true);
    });

    it('requires postId', () => {
      expect(createCommentSchema.safeParse({ content: 'Great post!' }).success).toBe(false);
    });

    it('requires content', () => {
      expect(createCommentSchema.safeParse({ postId: fakeCuid() }).success).toBe(false);
    });

    it('rejects empty content', () => {
      const input = { postId: fakeCuid(), content: '' };
      expect(createCommentSchema.safeParse(input).success).toBe(false);
    });

    it('rejects content exceeding 5000 characters', () => {
      const input = { postId: fakeCuid(), content: 'x'.repeat(5001) };
      expect(createCommentSchema.safeParse(input).success).toBe(false);
    });

    it('accepts content of exactly 5000 characters', () => {
      const input = { postId: fakeCuid(), content: 'x'.repeat(5000) };
      expect(createCommentSchema.safeParse(input).success).toBe(true);
    });

    it('accepts optional parentId for nested comments', () => {
      const input = { postId: fakeCuid(), content: 'Reply', parentId: fakeCuid() };
      expect(createCommentSchema.safeParse(input).success).toBe(true);
    });

    it('trims content whitespace', () => {
      const input = { postId: fakeCuid(), content: '  trimmed  ' };
      const result = createCommentSchema.safeParse(input);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.content).toBe('trimmed');
      }
    });
  });

  // ---------- updateCommentSchema ----------
  describe('updateCommentSchema', () => {
    it('accepts valid content', () => {
      expect(updateCommentSchema.safeParse({ content: 'Updated' }).success).toBe(true);
    });

    it('rejects empty content', () => {
      expect(updateCommentSchema.safeParse({ content: '' }).success).toBe(false);
    });
  });

  // ---------- shareCalculationSchema ----------
  describe('shareCalculationSchema', () => {
    it('accepts valid input with required fields', () => {
      const input = { latex: '\\frac{1}{2}', expression: '1/2' };
      expect(shareCalculationSchema.safeParse(input).success).toBe(true);
    });

    it('requires latex', () => {
      expect(shareCalculationSchema.safeParse({ expression: '1/2' }).success).toBe(false);
    });

    it('requires expression', () => {
      expect(shareCalculationSchema.safeParse({ latex: '\\frac{1}{2}' }).success).toBe(false);
    });

    it('rejects empty latex', () => {
      const input = { latex: '', expression: '1/2' };
      expect(shareCalculationSchema.safeParse(input).success).toBe(false);
    });

    it('rejects empty expression', () => {
      const input = { latex: '\\frac{1}{2}', expression: '' };
      expect(shareCalculationSchema.safeParse(input).success).toBe(false);
    });

    it('accepts all optional fields', () => {
      const input = {
        latex: '\\frac{1}{2}',
        expression: '1/2',
        title: 'Half',
        description: 'One divided by two',
        result: '0.5',
      };
      expect(shareCalculationSchema.safeParse(input).success).toBe(true);
    });

    it('rejects latex exceeding 10000 characters', () => {
      const input = { latex: 'x'.repeat(10001), expression: '1/2' };
      expect(shareCalculationSchema.safeParse(input).success).toBe(false);
    });
  });

  // ---------- shareWorksheetSchema ----------
  describe('shareWorksheetSchema', () => {
    it('accepts valid input', () => {
      const input = {
        worksheetId: fakeCuid(),
        sharedWith: 'user@example.com',
        permission: 'VIEW' as const,
      };
      expect(shareWorksheetSchema.safeParse(input).success).toBe(true);
    });

    it('rejects invalid permission enum', () => {
      const input = {
        worksheetId: fakeCuid(),
        sharedWith: 'user@example.com',
        permission: 'ADMIN',
      };
      expect(shareWorksheetSchema.safeParse(input).success).toBe(false);
    });
  });

  // ---------- calculationSchema ----------
  describe('calculationSchema', () => {
    it('accepts a simple expression', () => {
      expect(calculationSchema.safeParse({ expression: '2+2' }).success).toBe(true);
    });

    it('accepts expression with optional fields', () => {
      const input = { expression: 'x+1', variables: { x: 5 }, precision: 32 };
      expect(calculationSchema.safeParse(input).success).toBe(true);
    });

    it('rejects precision above 64', () => {
      const input = { expression: '2+2', precision: 65 };
      expect(calculationSchema.safeParse(input).success).toBe(false);
    });

    it('rejects precision below 1', () => {
      const input = { expression: '2+2', precision: 0 };
      expect(calculationSchema.safeParse(input).success).toBe(false);
    });

    it('rejects non-integer precision', () => {
      const input = { expression: '2+2', precision: 10.5 };
      expect(calculationSchema.safeParse(input).success).toBe(false);
    });

    it('strips the history-only fields, which belong to saveCalculationSchema', () => {
      expect(calculationSchema.parse({ expression: '2+2', mode: 'exact', latex: 'x' })).toEqual({
        expression: '2+2',
      });
    });
  });

  // ---------- saveCalculationSchema ----------
  describe('saveCalculationSchema', () => {
    const saved = { expression: 'sin(30)', result: '0.5' };

    it('accepts an expression with the result the calculator displayed', () => {
      expect(saveCalculationSchema.parse(saved)).toEqual(saved);
    });

    it('rejects a missing, empty or over-10000-character result', () => {
      expect(saveCalculationSchema.safeParse({ expression: '2+2' }).success).toBe(false);
      expect(saveCalculationSchema.safeParse({ ...saved, result: '' }).success).toBe(false);
      expect(saveCalculationSchema.safeParse({ ...saved, result: '1'.repeat(10000) }).success).toBe(
        true,
      );
      expect(saveCalculationSchema.safeParse({ ...saved, result: '1'.repeat(10001) }).success).toBe(
        false,
      );
    });

    it('accepts null mode and latex', () => {
      expect(saveCalculationSchema.safeParse({ ...saved, mode: null, latex: null }).success).toBe(
        true,
      );
    });

    it.each(['approximate', 'exact', 'scientific'])('accepts mode %s', (mode) => {
      expect(saveCalculationSchema.safeParse({ ...saved, mode }).success).toBe(true);
    });

    it('rejects a mode outside the enum, including one over the 50-char column', () => {
      expect(saveCalculationSchema.safeParse({ ...saved, mode: 'bogus' }).success).toBe(false);
      expect(saveCalculationSchema.safeParse({ ...saved, mode: 'x'.repeat(51) }).success).toBe(
        false,
      );
    });

    it('accepts latex up to 10000 chars and rejects longer', () => {
      expect(saveCalculationSchema.safeParse({ ...saved, latex: 'x'.repeat(10000) }).success).toBe(
        true,
      );
      expect(saveCalculationSchema.safeParse({ ...saved, latex: 'x'.repeat(10001) }).success).toBe(
        false,
      );
    });
  });

  // ---------- paginationSchema ----------
  describe('paginationSchema', () => {
    it('defaults limit to 20 when not provided', () => {
      const result = paginationSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.limit).toBe(20);
      }
    });

    it('accepts a custom limit within range', () => {
      const result = paginationSchema.safeParse({ limit: 50 });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.limit).toBe(50);
      }
    });

    it('rejects limit above 100', () => {
      expect(paginationSchema.safeParse({ limit: 101 }).success).toBe(false);
    });

    it('rejects limit below 1', () => {
      expect(paginationSchema.safeParse({ limit: 0 }).success).toBe(false);
    });

    it('accepts an optional cursor', () => {
      const result = paginationSchema.safeParse({ cursor: fakeCuid() });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.cursor).toBe(fakeCuid());
      }
    });

    it('rejects invalid cursor format', () => {
      expect(paginationSchema.safeParse({ cursor: 'not-a-cuid' }).success).toBe(false);
    });
  });

  // ---------- createFolderSchema ----------
  describe('createFolderSchema', () => {
    it('accepts valid input', () => {
      expect(createFolderSchema.safeParse({ name: 'My Folder' }).success).toBe(true);
    });

    it('rejects empty name', () => {
      expect(createFolderSchema.safeParse({ name: '' }).success).toBe(false);
    });

    it('rejects name exceeding 100 characters', () => {
      expect(createFolderSchema.safeParse({ name: 'x'.repeat(101) }).success).toBe(false);
    });

    it('accepts optional parentId', () => {
      const input = { name: 'Sub Folder', parentId: fakeCuid() };
      expect(createFolderSchema.safeParse(input).success).toBe(true);
    });
  });

  // ---------- updateFolderSchema ----------
  describe('updateFolderSchema', () => {
    it('accepts partial update', () => {
      expect(updateFolderSchema.safeParse({ name: 'Renamed' }).success).toBe(true);
    });

    it('accepts nullable parentId to move to root', () => {
      expect(updateFolderSchema.safeParse({ parentId: null }).success).toBe(true);
    });
  });

  // ---------- worksheetFilterSchema ----------
  describe('worksheetFilterSchema', () => {
    it('accepts empty object', () => {
      expect(worksheetFilterSchema.safeParse({}).success).toBe(true);
    });

    it('accepts visibility filter', () => {
      expect(worksheetFilterSchema.safeParse({ visibility: 'PUBLIC' }).success).toBe(true);
    });

    it('rejects search query exceeding 100 characters', () => {
      expect(worksheetFilterSchema.safeParse({ search: 'x'.repeat(101) }).success).toBe(false);
    });
  });

  // ---------- forumPostFilterSchema ----------
  describe('forumPostFilterSchema', () => {
    it('accepts empty object', () => {
      expect(forumPostFilterSchema.safeParse({}).success).toBe(true);
    });

    it('accepts boolean filters', () => {
      const input = { isPinned: true, isClosed: false };
      expect(forumPostFilterSchema.safeParse(input).success).toBe(true);
    });
  });

  // ---------- updateUserProfileSchema ----------
  describe('updateUserProfileSchema', () => {
    it('accepts valid name', () => {
      expect(updateUserProfileSchema.safeParse({ name: 'Alice' }).success).toBe(true);
    });

    it('rejects name exceeding 100 characters', () => {
      expect(updateUserProfileSchema.safeParse({ name: 'x'.repeat(101) }).success).toBe(false);
    });

    it('accepts a null bio so a saved bio can be cleared', () => {
      expect(updateUserProfileSchema.safeParse({ bio: null }).success).toBe(true);
    });

    it('rejects bio exceeding 500 characters', () => {
      expect(updateUserProfileSchema.safeParse({ bio: 'x'.repeat(501) }).success).toBe(false);
    });

    it('validates image as URL', () => {
      expect(updateUserProfileSchema.safeParse({ image: 'not-a-url' }).success).toBe(false);
    });

    it('accepts valid image URL', () => {
      expect(
        updateUserProfileSchema.safeParse({ image: 'https://example.com/avatar.png' }).success,
      ).toBe(true);
    });
  });
});

// ============================================================================
// 3. validate() function
// ============================================================================

describe('whitespace-only strings are rejected (trim runs before min)', () => {
  const blank = '   ';

  it('rejects a blank name in the profile, folder and nameSchema', () => {
    expect(updateUserProfileSchema.safeParse({ name: blank }).success).toBe(false);
    expect(createFolderSchema.safeParse({ name: blank }).success).toBe(false);
    expect(updateFolderSchema.safeParse({ name: blank }).success).toBe(false);
    expect(nameSchema.safeParse(blank).success).toBe(false);
  });

  it('rejects a blank worksheet title', () => {
    const content = { cells: [] };
    expect(createWorksheetSchema.safeParse({ title: blank, content }).success).toBe(false);
    expect(updateWorksheetSchema.safeParse({ title: blank }).success).toBe(false);
  });

  it('rejects a blank comment, forum title, tag, share target and shared latex', () => {
    expect(createCommentSchema.safeParse({ postId: 'a1234567890', content: blank }).success).toBe(
      false,
    );
    expect(updateCommentSchema.safeParse({ content: blank }).success).toBe(false);
    expect(
      createForumPostSchema.safeParse({ title: blank, content: 'valid content here', tags: ['a'] })
        .success,
    ).toBe(false);
    expect(
      createForumPostSchema.safeParse({
        title: 'Valid title',
        content: 'valid content here',
        tags: [blank],
      }).success,
    ).toBe(false);
    expect(shareCalculationSchema.safeParse({ latex: blank, expression: '1+1' }).success).toBe(
      false,
    );
  });

  it('trims surrounding whitespace on valid values', () => {
    expect(updateUserProfileSchema.parse({ name: '  Ada  ' }).name).toBe('Ada');
  });
});

describe('validate()', () => {
  it('returns parsed data on valid input', () => {
    const data = validate(nameSchema, '  Alice  ');
    expect(data).toBe('Alice');
  });

  it('returns parsed data with defaults applied', () => {
    const data = validate(paginationSchema, {});
    expect(data.limit).toBe(20);
  });

  it('throws ValidationError on invalid input', () => {
    expect(() => validate(nameSchema, '')).toThrow(ValidationError);
  });

  it('thrown error has code BAD_USER_INPUT', () => {
    try {
      validate(nameSchema, '');
      expect.fail('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const ve = error as InstanceType<typeof ValidationError>;
      expect(ve.extensions?.['code']).toBe('BAD_USER_INPUT');
    }
  });

  it('thrown error message contains "Validation failed"', () => {
    try {
      validate(emailSchema, 'bad');
      expect.fail('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as Error).message).toContain('Validation failed');
    }
  });

  it('groups errors by field path in validationErrors extension', () => {
    try {
      validate(createForumPostSchema, { title: 'ab', content: 'short', tags: [] });
      expect.fail('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const ve = error as InstanceType<typeof ValidationError>;
      const fieldErrors = ve.extensions?.['validationErrors'] as Record<string, string[]>;

      // title too short => "title" key
      expect(fieldErrors).toHaveProperty('title');
      expect(Array.isArray(fieldErrors['title'])).toBe(true);
      expect(fieldErrors['title']!.length).toBeGreaterThan(0);

      // content too short => "content" key
      expect(fieldErrors).toHaveProperty('content');

      // tags empty => "tags" key
      expect(fieldErrors).toHaveProperty('tags');
    }
  });

  it('uses _root path for top-level schema errors', () => {
    try {
      // idSchema has no nested path — error should be keyed as "_root"
      validate(idSchema, 'not-a-cuid');
      expect.fail('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const ve = error as InstanceType<typeof ValidationError>;
      const fieldErrors = ve.extensions?.['validationErrors'] as Record<string, string[]>;
      expect(fieldErrors).toHaveProperty('_root');
    }
  });

  it('includes nested field paths with dot notation', () => {
    try {
      // Missing required cell fields triggers nested path errors
      validate(createWorksheetSchema, {
        title: 'Test',
        content: [{ id: '1', kind: 'text' }],
      });
      expect.fail('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const ve = error as InstanceType<typeof ValidationError>;
      const fieldErrors = ve.extensions?.['validationErrors'] as Record<string, string[]>;
      // Should have paths like "content.0.content" or "content.0.createdAt"
      const paths = Object.keys(fieldErrors);
      const hasNestedPath = paths.some((p) => p.includes('.'));
      expect(hasNestedPath).toBe(true);
    }
  });
});
