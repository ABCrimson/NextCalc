import { MathTopic } from '@nextcalc/math-engine/knowledge';
import { describe, expect, it } from 'vitest';
import { getTopicBySlug, getTopicSlug, TOPICS } from './topics';

describe('learn TOPICS table', () => {
  it('covers every MathTopic exactly once', () => {
    const tableTopics = TOPICS.map((t) => t.topic).sort();
    expect(tableTopics).toEqual(Object.values(MathTopic).sort());
  });

  it('has unique, URL-safe slugs and unique description keys', () => {
    const slugs = TOPICS.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
    const keys = TOPICS.map((t) => t.descriptionKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('resolves every topic from its slug and back (no 404 for any hub card)', () => {
    for (const def of TOPICS) {
      expect(getTopicBySlug(def.slug)?.topic).toBe(def.topic);
      expect(getTopicSlug(def.topic)).toBe(def.slug);
    }
  });

  it('returns undefined for unknown slugs, including Object.prototype keys', () => {
    expect(getTopicBySlug('does-not-exist')).toBeUndefined();
    expect(getTopicBySlug('constructor')).toBeUndefined();
  });

  it('lists the formerly missing topics', () => {
    for (const slug of ['discrete-math', 'set-theory', 'logic']) {
      expect(getTopicBySlug(slug)).toBeDefined();
    }
  });
});
