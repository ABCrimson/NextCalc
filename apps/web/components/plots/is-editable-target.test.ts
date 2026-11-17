import { describe, expect, it } from 'vitest';
import { isEditableTarget } from './is-editable-target';

describe('isEditableTarget', () => {
  it.each(['input', 'textarea', 'select'])('treats <%s> as editable', (tag) => {
    expect(isEditableTarget(document.createElement(tag))).toBe(true);
  });

  it('treats a contenteditable element as editable', () => {
    const el = document.createElement('div');
    // jsdom does not implement isContentEditable; define it as browsers do.
    Object.defineProperty(el, 'isContentEditable', { value: true });
    expect(isEditableTarget(el)).toBe(true);
  });

  it('treats plain elements, window and null as not editable', () => {
    expect(isEditableTarget(document.createElement('div'))).toBe(false);
    expect(isEditableTarget(document.createElement('button'))).toBe(false);
    expect(isEditableTarget(window)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
