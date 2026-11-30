jest.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({
  IntegrationManager: class {},
}));
jest.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
}));
import { NoAuthIntegrationsController } from './no.auth.integrations.controller';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
describe('retorno da reconexao Zernio', () => {
  const target = {
    integrationId: 'local',
    internalId: 'remote_pclient',
    localProfileId: 'client',
    accountId: 'remote',
    provider: 'zernio-youtube',
  };
  const service = {
    completeZernioReconnect: jest.fn(),
    createOrUpdateIntegration: jest.fn(),
  };
  const provider = {
    authenticate: jest
      .fn()
      .mockResolvedValue({ id: 'remote_pclient', accessToken: 'key' }),
  };
  const controller = new NoAuthIntegrationsController(
    {
      getAllowedSocialsIntegrations: () => ['zernio-youtube'],
      getSocialIntegration: () => provider,
    } as any,
    service as any,
    {} as any,
    { getOrgById: async () => ({ id: 'org' }) } as any
  );
  beforeEach(() => {
    jest.clearAllMocks();
    (ioRedis.get as jest.Mock).mockImplementation(
      async (key: string) =>
        ({
          'login:st': 'cv',
          'organization:st': 'org',
          'refresh:st': 'remote_pclient',
          'profile:st': 'client',
          'external:st': JSON.stringify({
            zernioReconnect: target,
            instanceUrl: '',
          }),
        }[key])
    );
    service.completeZernioReconnect.mockResolvedValue({
      id: 'local',
      inBetweenSteps: false,
    });
  });
  it('preserva id e metadados, ignorando refresh enviado pelo navegador', async () => {
    expect(
      await controller.connectSocialMedia('zernio-youtube', {
        state: 'st',
        code: 'remote',
        timezone: '0',
        refresh: 'attacker',
      })
    ).toEqual({ id: 'local', inBetweenSteps: false });
    expect(service.completeZernioReconnect).toHaveBeenCalledWith(
      'org',
      target,
      'key'
    );
    expect(service.createOrUpdateIntegration).not.toHaveBeenCalled();
  });
  it('sem contexto externo nunca cai no upsert generico', async () => {
    (ioRedis.get as jest.Mock).mockImplementation(
      async (key: string) =>
        ({
          'login:st': 'cv',
          'organization:st': 'org',
          'refresh:st': 'remote_pclient',
          'profile:st': 'client',
        }[key])
    );
    await expect(
      controller.connectSocialMedia('zernio-youtube', {
        state: 'st',
        code: 'remote',
        timezone: '0',
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(service.completeZernioReconnect).not.toHaveBeenCalled();
    expect(service.createOrUpdateIntegration).not.toHaveBeenCalled();
  });
  it('recusa retorno para perfil ou alvo diferente sem upsert', async () => {
    (ioRedis.get as jest.Mock).mockImplementation(
      async (key: string) =>
        ({
          'login:st': 'cv',
          'organization:st': 'org',
          'refresh:st': 'remote_pclient',
          'profile:st': 'other',
          'external:st': JSON.stringify({ zernioReconnect: target }),
        }[key])
    );
    await expect(
      controller.connectSocialMedia('zernio-youtube', {
        state: 'st',
        code: 'remote',
        timezone: '0',
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(service.completeZernioReconnect).not.toHaveBeenCalled();
    expect(service.createOrUpdateIntegration).not.toHaveBeenCalled();
  });
});
