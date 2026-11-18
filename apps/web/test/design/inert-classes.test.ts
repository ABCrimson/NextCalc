/** No inert class strings (spec 5.5 rule 7, 5.8): the animate-in family, scrollbar-*, vt-main-content. */
import { describe, expect, it } from 'vitest';
import { lineOf, sourceFiles } from './scan';

const INERT =
  /(?<![A-Za-z0-9_-])(?:animate-in|animate-out|fade-in-0|fade-out-0|zoom-in-95|zoom-out-95|scrollbar-thin|vt-main-content)(?![A-Za-z0-9_-])|(?<![A-Za-z0-9_-])(?:slide-in-from-|slide-out-to-|scrollbar-thumb-|scrollbar-track-)/g;

describe('inert class strings (spec 5.5 rule 7)', () => {
  it('none remain in app/ or components/', () => {
    const hits = sourceFiles(['app', 'components'], ['.ts', '.tsx', '.css']).flatMap((file) =>
      [...file.text.matchAll(INERT)].map(
        (m) => `${file.rel}:${lineOf(file.text, m.index)} ${m[0]}`,
      ),
    );
    expect(hits).toEqual([]);
  });
});
