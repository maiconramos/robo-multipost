import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const state = vi.hoisted(() => ({ viewer: false }));

vi.mock('@gitroom/react/translation/get.transation.service.client', () => ({
  useT: () => (key: string) => key,
}));
vi.mock('@gitroom/helpers/utils/custom.fetch', () => ({
  useFetch: () => vi.fn(),
}));
vi.mock('@gitroom/react/toaster/toaster', () => ({
  useToaster: () => ({ show: vi.fn() }),
}));
vi.mock('@gitroom/frontend/hooks/use-profile-permissions', () => ({
  useProfilePermissions: () => ({
    role: state.viewer ? 'VIEWER' : 'EDITOR',
    canWrite: !state.viewer,
    canManageProfile: false,
    isViewer: state.viewer,
  }),
}));
vi.mock(
  '@gitroom/frontend/components/automations/hooks/use-repost',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('@gitroom/frontend/components/automations/hooks/use-repost')
    >()),
    useRepostSourceCandidates: () => ({ data: [] as unknown[], isLoading: false }),
    useRepostDestinationCandidates: () => ({
      data: [] as unknown[],
      isLoading: false,
    }),
  })
);

import { RepostRuleForm } from './repost-rule-form.component';

beforeEach(() => {
  state.viewer = false;
});
afterEach(cleanup);

describe('formulario de regra de Repost', () => {
  it('Visualizador ve o aviso, sem Salvar nem Cancelar inerte, e campos travados', () => {
    state.viewer = true;
    render(<RepostRuleForm mode="create" onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText('repost_view_only')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'save' })).toBeNull();
    // dentro do fieldset travado o Cancelar nao responde; a seta de voltar da pagina cobre a saida
    expect(screen.queryByRole('button', { name: 'cancel' })).toBeNull();
    const fields = screen.getAllByRole('textbox');
    expect(fields.length).toBeGreaterThan(0);
    fields.forEach((f) => expect(f.matches(':disabled')).toBe(true));
  });
  it('Editor ve Salvar e Cancelar com campos liberados', () => {
    render(<RepostRuleForm mode="create" onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText('repost_view_only')).toBeNull();
    expect(screen.getByRole('button', { name: 'save' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'cancel' })).toBeTruthy();
    screen
      .getAllByRole('textbox')
      .forEach((f) => expect(f.matches(':disabled')).toBe(false));
  });
});
