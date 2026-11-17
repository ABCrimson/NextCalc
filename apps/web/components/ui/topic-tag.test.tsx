import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getAllTopics, TopicTag, TopicTagGroup } from './topic-tag';

describe('TopicTag', () => {
  it('renders the translated label key instead of a hard-coded English label', () => {
    render(<TopicTag topic="number-theory" />);
    expect(screen.getByText('labels.number-theory')).toBeTruthy();
    expect(screen.queryByText('Number Theory')).toBeNull();
  });

  it('labels the remove button through the translation function', () => {
    const onRemove = vi.fn();
    render(<TopicTag topic="calculus" removable onRemove={onRemove} />);
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-label')).toContain('removeTag');
    fireEvent.click(button);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('labels the group through the translation function', () => {
    render(<TopicTagGroup topics={['calculus', 'algebra']} />);
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe('groupLabel');
  });

  it('lists every topic', () => {
    expect(getAllTopics()).toHaveLength(14);
  });
});
