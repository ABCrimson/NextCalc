import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from '../design/colour-math';
import { RULES, stripCommentsAndStrings, violations, webSourceFiles } from './forbidden-patterns';

const FILES = webSourceFiles();

describe('webSourceFiles', () => {
  it('reads every non-test .ts and .tsx file at the web root', () => {
    const onDisk = readdirSync(WEB_ROOT, { withFileTypes: true })
      .filter(
        (entry) => entry.isFile() && /[.]tsx?$/.test(entry.name) && !entry.name.includes('.test.'),
      )
      .map((entry) => entry.name)
      .sort();
    const scanned = FILES.map((file) => file.rel)
      .filter((rel) => !rel.includes('/'))
      .sort();
    expect(scanned).toEqual(onDisk);
  });
});

describe('stripCommentsAndStrings', () => {
  it('keeps the length and every newline', () => {
    const text = ['const a = 1; // Date.now()', '/* new Date() */ const b = "x";'].join(
      String.fromCharCode(10),
    );
    const code = stripCommentsAndStrings(text);
    expect(code.length).toBe(text.length);
    expect(code.split(String.fromCharCode(10)).length).toBe(2);
  });

  it('blanks comments and string bodies', () => {
    const code = stripCommentsAndStrings("const s = 'Date.now()'; // new Date()");
    expect(code).not.toContain('Date');
    expect(code).toContain("const s = '");
  });

  it('keeps a template expression as code', () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the text under test is source code
    expect(stripCommentsAndStrings('const t = `at ${new Date()} now`;')).toContain('new Date()');
  });
});

describe.each(RULES)('$id (Task $task)', (rule) => {
  it('finds its hit example and not its clean example', () => {
    expect(rule.find(stripCommentsAndStrings(rule.examples.hit)).length).toBeGreaterThan(0);
    expect(rule.find(stripCommentsAndStrings(rule.examples.clean))).toEqual([]);
  });

  it('has no violation in apps/web', () => {
    expect(violations(rule, FILES)).toEqual([]);
  });

  it('gives every allowlist entry a reason', () => {
    for (const entry of rule.allow) expect(entry.reason.trim(), entry.file).not.toBe('');
  });
});

it('gives every rule a unique id', () => {
  const ids = RULES.map((rule) => rule.id);
  expect(new Set(ids).size).toBe(ids.length);
});
