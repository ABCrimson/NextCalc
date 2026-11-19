'use client';

/**
 * The Line's input (spec 4.3 Element): a one-row textarea that grows with its content
 * (`field-sizing: content`; where the engine lacks it, a layout effect sets the height from
 * `scrollHeight` on each value: spec 0.4, ruling 110 b), in IBM Plex Mono. Enter commits and never
 * inserts a newline; a pasted newline is kept, so the classifier reports `multiline`. An input error
 * is underlined in ink, from its position to the end, in a mirror line under the field (P11: an input
 * error is ink). IME composition events go to useLine through compositionProps (ruling 108 g).
 * @module components/line/line-input
 */

import { useTranslations } from 'next-intl';
import { type KeyboardEvent, type ReactElement, useLayoutEffect, useRef } from 'react';

export interface LineInputProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onCommit: () => void;
  /** Where the error underline starts (a raw index); null: no error. An error with no position passes 0. */
  readonly errorAt: number | null;
  readonly describedBy: string;
  /** useLine's member (ruling 108 g), spread on the textarea. */
  readonly compositionProps: {
    readonly onCompositionStart: () => void;
    readonly onCompositionEnd: () => void;
  };
}

/** The textarea's id: the E18 hook, and the element the page keys `/` and Escape act on. */
export const LINE_INPUT_ID = 'line-input';

/** True where the engine sizes a textarea to its content (`field-sizing: content`, spec 4.3). */
export function supportsFieldSizing(): boolean {
  return CSS.supports('field-sizing', 'content');
}

export function LineInput({
  value,
  onChange,
  onCommit,
  errorAt,
  describedBy,
  compositionProps,
}: LineInputProps): ReactElement {
  const t = useTranslations('line');
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `value` is the trigger; the height is read from the element React has just updated.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (field === null || supportsFieldSizing()) return;
    // The scrollHeight fallback of spec 4.3: collapse, then fit the content plus the borders.
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
  }, [value]);
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onCommit();
  };
  return (
    <div className="flex flex-col gap-1">
      <textarea
        ref={fieldRef}
        id={LINE_INPUT_ID}
        rows={1}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        {...compositionProps}
        aria-label={t('input.label')}
        aria-describedby={describedBy}
        aria-invalid={errorAt !== null}
        placeholder={t('input.placeholder')}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        enterKeyHint="go"
        className="field-sizing-content w-full resize-none rounded-md border border-input bg-background px-3 py-2 font-mono text-lg text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      {errorAt !== null && (
        <p
          data-testid="line-error-underline"
          aria-hidden="true"
          className="whitespace-pre-wrap px-3 font-mono text-lg text-muted-foreground"
        >
          {value.slice(0, errorAt)}
          <span className="text-foreground underline decoration-wavy decoration-foreground underline-offset-4">
            {value.slice(errorAt) === '' ? ' ' : value.slice(errorAt)}
          </span>
        </p>
      )}
    </div>
  );
}
