import { describe, it, expect, vi } from 'vitest';
import { channelReconnectUrl, zernioCallbackParams } from './channel.reconnect';
describe('reconectar canal', () => {
  it.each([
    { err: true },
    { url: '' },
    { url: 'javascript:alert(1)' },
    { url: 'http://unsafe.example' },
  ])('nao navega com retorno invalido %j', async (data) => {
    const fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => data });
    await expect(
      channelReconnectUrl(fetch as any, 'zernio-youtube', 'acc_pclient')
    ).rejects.toThrow();
  });
  it('codifica alvo e aceita URL HTTPS', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://accounts.google.com/auth' }),
    });
    expect(
      await channelReconnectUrl(fetch as any, 'zernio-youtube', 'acc pclient')
    ).toBe('https://accounts.google.com/auth');
    expect(fetch.mock.calls[0][0]).toContain('refresh=acc%20pclient');
  });
  it('preserva HTTP no OAuth nativo de instancia propria', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'http://selfhost.example/oauth' }),
    });
    expect(await channelReconnectUrl(fetch as any, 'mastodon', 'self')).toBe(
      'http://selfhost.example/oauth'
    );
  });
  it('retorno Zernio usa accountId e nunca o refresh vindo da URL', () => {
    expect(
      zernioCallbackParams({
        accountId: 'remote',
        state: 'st',
        refresh: 'other',
      })
    ).toEqual({ code: 'remote', state: 'st' });
    expect(
      zernioCallbackParams({
        error: 'oauth_denied',
        state: 'st',
        accountId: 'remote',
      })
    ).toEqual({ code: '', state: 'st' });
  });
});
