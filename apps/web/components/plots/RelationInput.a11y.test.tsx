/**
 * RelationInput row ids and error linkage: rows added within the same
 * millisecond get distinct ids, and the inline error is linked to its input
 * through aria-describedby with aria-invalid set. next-intl's useTranslations
 * is mocked globally (vitest.setup.ts) to return message keys.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RelationDefinition, RelationInput } from './RelationInput';

function Harness({
  initial,
  spy = vi.fn(),
}: {
  initial: RelationDefinition[];
  spy?: (relations: RelationDefinition[]) => void;
}) {
  const [relations, setRelations] = useState(initial);
  return (
    <RelationInput
      relations={relations}
      onChange={(next) => {
        spy(next);
        setRelations(next);
      }}
    />
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RelationInput ids and error linkage', () => {
  it('gives rows added within the same millisecond distinct ids', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial={[]} spy={onChange} />);

    const add = screen.getByRole('button', { name: /relation.addButton/ });
    await user.click(add);
    await user.click(add);

    const last = onChange.mock.calls.at(-1)?.[0] as RelationDefinition[];
    expect(last).toHaveLength(2);
    expect(new Set(last.map((rel) => rel.id)).size).toBe(2);
  });

  it('links the inline error to the expression input', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={[{ id: 'r1', expression: '', label: 'R1', color: '#06b6d4', isValid: false }]}
      />,
    );

    const input = screen.getByLabelText('relation.expressionField');
    await user.type(input, 'x + y');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')).toHaveTextContent(
      'relation.errorNotRelation',
    );
  });
});
