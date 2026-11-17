/**
 * Template engine: placeholder substitution is literal, never a regex or a
 * replacement pattern, and the default engine is a fresh registered instance.
 */

import { describe, expect, it } from 'vitest';
import { allTemplates, createDefaultTemplateEngine } from './index';
import { createTemplate, TemplateEngine } from './template-engine';

function textTemplate(template: string, name: string, choices: string[]) {
  return createTemplate({
    id: 'literal',
    category: 'test',
    difficulty: 1,
    template,
    parameters: [{ name, type: 'choice', choices }],
    solution: () => ({ answer: '', steps: [] }),
    hints: [],
    commonMistakes: [],
  });
}

describe('placeholder substitution', () => {
  it.each(['$&', '$1', '$$', "$'", '$`'])('inserts the value %s verbatim', (value) => {
    const engine = new TemplateEngine();
    engine.register(textTemplate('x = {{a}}; y = {{a}}', 'a', [value]));
    expect(engine.generate('literal', 1).statement).toBe(`x = ${value}; y = ${value}`);
  });

  it('treats regex metacharacters in a parameter name literally', () => {
    const engine = new TemplateEngine();
    engine.register(textTemplate('{{a.b}} and {{aXb}}', 'a.b', ['V']));
    expect(engine.generate('literal', 1).statement).toBe('V and {{aXb}}');
  });
});

describe('createDefaultTemplateEngine', () => {
  it('returns a fresh engine with every template registered', () => {
    const first = createDefaultTemplateEngine();
    const second = createDefaultTemplateEngine();
    expect(first).not.toBe(second);
    expect(first.getAll()).toHaveLength(allTemplates.length);
    expect(second.getAll()).toHaveLength(allTemplates.length);
  });
});
