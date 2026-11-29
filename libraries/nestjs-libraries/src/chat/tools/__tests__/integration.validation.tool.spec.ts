jest.mock('../../../integrations/integration.manager', () => ({
  socialIntegrationList: [
    { identifier: 'zernio-youtube', maxLength: () => 100000 },
  ],
}));
import { IntegrationValidationTool } from '../integration.validation.tool';
describe('schema Zernio no MCP', () => {
  it('expoe as mesmas configuracoes obrigatorias do DTO nativo', async () => {
    const tool: any = new IntegrationValidationTool({
      getAllTools: () => ({ 'zernio-youtube': [] as never[] }),
      getAllRulesDescription: () => ({ 'zernio-youtube': '' }),
    } as any).run();
    const result = await tool.execute(
      { platform: 'zernio-youtube', isPremium: false },
      {}
    );
    expect(result.output.settings.required).toEqual(
      expect.arrayContaining(['title', 'type'])
    );
  });
});
