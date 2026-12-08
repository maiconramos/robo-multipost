import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Position } from '@xyflow/react';

const state = vi.hoisted(() => ({ setEdges: vi.fn() }));

vi.mock('@gitroom/react/translation/get.transation.service.client', () => ({
  useT: () => (key: string) => key,
}));
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@xyflow/react')>()),
  useReactFlow: () => ({ setEdges: state.setEdges }),
  BaseEdge: (): null => null,
  EdgeLabelRenderer: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import { DeletableEdge } from './deletable-edge';

const props = {
  id: 'e1',
  source: 'a',
  target: 'b',
  sourceX: 0,
  sourceY: 0,
  targetX: 100,
  targetY: 100,
  sourcePosition: Position.Bottom,
  targetPosition: Position.Top,
};

afterEach(() => {
  cleanup();
  state.setEdges.mockReset();
});

describe('conexao removivel do construtor legado', () => {
  it('mostra o botao traduzido e remove a conexao quando pode apagar', () => {
    render(
      <svg>
        <DeletableEdge {...props} />
      </svg>
    );
    fireEvent.click(screen.getByTitle('flow_remove_connection'));
    expect(state.setEdges).toHaveBeenCalledTimes(1);
  });
  it('nao mostra o botao quando a conexao nao pode ser apagada (Visualizador)', () => {
    render(
      <svg>
        <DeletableEdge {...props} deletable={false} />
      </svg>
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(state.setEdges).not.toHaveBeenCalled();
  });
});
