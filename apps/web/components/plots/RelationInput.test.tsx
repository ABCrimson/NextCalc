/**
 * Component tests for RelationInput.
 * next-intl's useTranslations is globally mocked (vitest.setup.ts) to return
 * the message key itself (or "key:{...}" when interpolation values are
 * passed), so assertions match on those keys rather than rendered prose.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type RelationDefinition, RelationInput } from './RelationInput';

function makeRelation(overrides: Partial<RelationDefinition> = {}): RelationDefinition {
  return {
    id: 'r1',
    expression: '',
    label: 'R1',
    color: '#06b6d4',
    isValid: false,
    error: 'relation.errorEmpty',
    ...overrides,
  };
}

/**
 * Stateful parent: owns `relations` and feeds every onChange back in, the way
 * a real page does, so typing builds up through the parent. `spy` observes
 * each call.
 */
function Harness({
  initial,
  spy = vi.fn(),
  maxRelations,
}: {
  initial: RelationDefinition[];
  spy?: (relations: RelationDefinition[]) => void;
  maxRelations?: number;
}) {
  const [relations, setRelations] = useState(initial);
  return (
    <>
      <RelationInput
        relations={relations}
        onChange={(next) => {
          spy(next);
          setRelations(next);
        }}
        {...(maxRelations !== undefined ? { maxRelations } : {})}
      />
      <button type="button" onClick={() => setRelations([])}>
        reset
      </button>
    </>
  );
}

describe('RelationInput', () => {
  it('renders one row per relation with label and expression fields', () => {
    render(<RelationInput relations={[makeRelation()]} onChange={vi.fn()} />);

    expect(screen.getByLabelText('relation.labelField')).toBeInTheDocument();
    expect(screen.getByLabelText('relation.expressionField')).toBeInTheDocument();
  });

  it('shows the empty-state message when there are no relations', () => {
    render(<RelationInput relations={[]} onChange={vi.fn()} />);

    expect(screen.getByText('relation.emptyTitle')).toBeInTheDocument();
    expect(screen.getByText('relation.emptyHint')).toBeInTheDocument();
  });

  it('marks a valid single relation as valid and reports it via onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeRelation()]} spy={onChange} />);

    const input = screen.getByLabelText('relation.expressionField');
    await user.type(input, 'x^2 + y^2 = 25');

    expect(onChange).toHaveBeenCalled();
    const last = onChange.mock.calls.at(-1)?.[0] as RelationDefinition[];
    expect(last[0]?.isValid).toBe(true);
    expect(last[0]?.relationCount).toBe(1);
    expect(screen.getByText('relation.validSingle')).toBeInTheDocument();
  });

  it('surfaces a localized parse error inline without crashing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeRelation()]} spy={onChange} />);

    const input = screen.getByLabelText('relation.expressionField');
    await user.type(input, 'x^2 + = 5');

    const last = onChange.mock.calls.at(-1)?.[0] as RelationDefinition[];
    expect(last[0]?.isValid).toBe(false);
    expect(last[0]?.error).toBe('relation.errorInvalid');
    expect(screen.getByText('relation.errorInvalid')).toBeInTheDocument();
  });

  it('surfaces a "not a relation" error for a plain (non-relational) expression', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeRelation()]} spy={onChange} />);

    const input = screen.getByLabelText('relation.expressionField');
    await user.type(input, 'x^2 + 1');

    const last = onChange.mock.calls.at(-1)?.[0] as RelationDefinition[];
    expect(last[0]?.isValid).toBe(false);
    expect(last[0]?.error).toBe('relation.errorNotRelation');
  });

  it('reports a chained comparison as a multi-relation band', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeRelation()]} spy={onChange} />);

    const input = screen.getByLabelText('relation.expressionField');
    await user.type(input, '1 < x < 4');

    const last = onChange.mock.calls.at(-1)?.[0] as RelationDefinition[];
    expect(last[0]?.isValid).toBe(true);
    expect(last[0]?.relationCount).toBe(2);
    expect(screen.getByText('relation.validChained')).toBeInTheDocument();
  });

  it('adds a new relation entry up to maxRelations', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeRelation({ id: 'r1' })]} spy={onChange} maxRelations={2} />);

    await user.click(screen.getByRole('button', { name: 'relation.addButton' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it('disables the add button once maxRelations is reached', () => {
    render(
      <RelationInput
        relations={[makeRelation({ id: 'r1' }), makeRelation({ id: 'r2' })]}
        onChange={vi.fn()}
        maxRelations={2}
      />,
    );

    expect(screen.getByRole('button', { name: 'relation.addButton' })).toBeDisabled();
  });

  it('removes a relation entry when its remove button is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Harness
        initial={[makeRelation({ id: 'r1', label: 'R1' }), makeRelation({ id: 'r2', label: 'R2' })]}
        spy={onChange}
      />,
    );

    const removeButtons = screen.getAllByRole('button', { name: /relation.removeLabel/ });
    expect(removeButtons[0]).toBeDefined();
    await user.click(removeButtons[0] as HTMLElement);

    const updated = onChange.mock.calls.at(-1)?.[0] as RelationDefinition[];
    expect(updated).toHaveLength(1);
  });

  it('reports the edited row on every keystroke', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[makeRelation()]} spy={onChange} />);

    await user.type(screen.getByLabelText('relation.expressionField'), 'x^2');

    const expressions = onChange.mock.calls.map(
      (call) => (call[0] as RelationDefinition[])[0]?.expression,
    );
    expect(expressions).toEqual(['x', 'x^', 'x^2']);
  });

  it('clears the input when the parent resets relations to []', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[makeRelation()]} />);

    await user.type(screen.getByLabelText('relation.expressionField'), 'x^2 = y');
    expect(screen.getByLabelText('relation.expressionField')).toHaveValue('x^2 = y');

    await user.click(screen.getByRole('button', { name: 'reset' }));
    expect(screen.queryByLabelText('relation.expressionField')).not.toBeInTheDocument();
    expect(screen.getByText('relation.emptyTitle')).toBeInTheDocument();
  });

  it('is controlled: a parent that ignores onChange keeps the prop value', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <RelationInput relations={[makeRelation({ expression: 'y = x' })]} onChange={onChange} />,
    );

    const input = screen.getByLabelText('relation.expressionField');
    await user.type(input, '2');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue('y = x');
  });
});
