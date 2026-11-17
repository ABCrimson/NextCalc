/**
 * AnnotationToolbar text: every visible string and accessible name is a
 * message key (the global next-intl mock echoes keys), and the count uses an
 * ICU plural message instead of string concatenation.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AnnotationToolbar } from './AnnotationToolbar';

describe('AnnotationToolbar localized text', () => {
  it('names its buttons and toolbar through message keys', () => {
    render(
      <AnnotationToolbar
        mode="placing-arrow-tail"
        onModeChange={vi.fn()}
        onClearAll={vi.fn()}
        annotationCount={2}
      />,
    );
    expect(screen.getByRole('toolbar', { name: 'toolbarLabel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addLabelTitle' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'addArrowTitle' })).toHaveTextContent('setStart');
    expect(screen.getByRole('button', { name: 'clearAllTitle' })).toBeEnabled();
    expect(screen.getByText('hintArrowTail')).toBeInTheDocument();
    expect(screen.getByText('count:{"count":2}')).toBeInTheDocument();
    expect(screen.queryByText(/annotations?$/)).toBeNull();
  });
});
