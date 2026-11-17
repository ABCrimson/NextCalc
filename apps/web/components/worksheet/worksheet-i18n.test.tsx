/**
 * The worksheet's cell-kind labels and empty state render from the message
 * catalogue. The real next-intl provider runs with German strings passed in
 * the test's own messages, so an English literal left in the UI fails here.
 */

import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCollabStore } from '@/lib/stores/collab-store';
import { useWorksheetStore } from '@/lib/stores/worksheet-store';
import en from '@/messages/en.json';
import { renderWithIntl } from '@/test/renderWithIntl';
import { WorksheetCell } from './cell';
import { WorksheetEditor } from './worksheet-editor';

vi.unmock('next-intl');
vi.mock('@/app/actions/worksheet', () => ({ setWorksheetVisibility: vi.fn() }));
vi.mock('./collab-bar', () => ({ CollabBar: () => null }));

const messages = {
  ...en,
  worksheet: {
    ...en.worksheet,
    cellKind: { math: 'Mathe', text: 'Text', plot: 'Diagramm', simulation: 'Simulation' },
    cellPosition: '{kind}-Zelle {index, number} von {total, number}',
    empty: {
      title: 'Dein Arbeitsblatt ist leer',
      description:
        'Füge Zellen hinzu, um mit dem Rechnen zu beginnen. Mathe-Zellen werten Ausdrücke aus und teilen Variablen mit den folgenden Zellen.',
      label: {
        math: 'Mathe-Zelle',
        text: 'Textzelle',
        plot: 'Diagrammzelle',
        simulation: 'Simulationszelle',
      },
      add: {
        math: 'Mathe-Zelle hinzufügen',
        text: 'Textzelle hinzufügen',
        plot: 'Diagrammzelle hinzufügen',
        simulation: 'Simulationszelle hinzufügen',
      },
    },
  },
};

beforeEach(() => {
  useWorksheetStore.getState().resetWorksheet();
  useCollabStore.setState({ session: null });
});

describe('worksheet labels come from the messages', () => {
  it('names a cell region and its kind badge in the active locale', () => {
    const { addCell } = useWorksheetStore.getState();
    const id = addCell('plot');
    const cell = useWorksheetStore.getState().worksheet.cells.find((c) => c.id === id);
    if (!cell) throw new Error('plot cell missing');

    renderWithIntl(
      <WorksheetCell
        cell={cell}
        cellIndex={1}
        totalCells={3}
        isFirst={false}
        isLast={false}
        getVariablesUpTo={() => ({})}
      />,
      { locale: 'de', messages },
    );

    const region = screen.getByRole('region', { name: 'Diagramm-Zelle 2 von 3' });
    expect(within(region).getByText('Diagramm')).toBeInTheDocument();
    expect(within(region).queryByText('Plot')).toBeNull();
  });

  it('renders the empty state in the active locale', () => {
    useWorksheetStore.setState((s) => {
      s.worksheet.cells = [];
    });

    renderWithIntl(<WorksheetEditor />, { locale: 'de', messages });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Dein Arbeitsblatt ist leer' }),
    ).toBeInTheDocument();
    expect(screen.getByText(messages.worksheet.empty.description)).toBeInTheDocument();
    for (const kind of ['math', 'text', 'plot', 'simulation'] as const) {
      const button = screen.getByRole('button', { name: messages.worksheet.empty.add[kind] });
      expect(button).toHaveTextContent(messages.worksheet.empty.label[kind]);
    }
  });
});
