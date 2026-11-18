import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { useWitnessTranslator } from './use-witness-translator';

vi.unmock('next-intl');

function Probe({ id, values }: { readonly id: string; readonly values?: Record<string, number> }) {
  const t = useWitnessTranslator();
  return <p>{t(id, values)}</p>;
}

describe('useWitnessTranslator', () => {
  it('translates a runtime-built witness key with its ICU values', () => {
    renderWithIntl(<Probe id="checks.roots.substitute.line" values={{ count: 3 }} />);
    expect(screen.getByText('Substituted 3 claimed values')).toBeInTheDocument();
  });

  it('returns an unknown key unchanged instead of asking next-intl for it', () => {
    renderWithIntl(<Probe id="checks.roots.noSuchCheck.line" />);
    expect(screen.getByText('checks.roots.noSuchCheck.line')).toBeInTheDocument();
  });
});
