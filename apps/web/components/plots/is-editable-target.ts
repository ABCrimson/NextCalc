/**
 * Whether a keyboard event target accepts text or a choice from the keyboard,
 * so global shortcuts (Delete / Backspace) must leave the event alone.
 * @module components/plots/is-editable-target
 */

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || EDITABLE_TAGS.has(target.tagName);
}
