jest.mock('../../upload/public-url.fetch', () => ({
  fetchPublicUrl: jest.fn(),
}));
jest.mock('@zernio/node', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({
  ioRedis: {},
}));
import Zernio from '@zernio/node';
import { ZernioBaseProvider } from './zernio.base.provider';
import { BadBody } from '../social.abstract';

describe('ZernioBaseProvider V112', () => {
  let provider: ZernioBaseProvider;
  const createPost = jest.fn();
  const getPost = jest.fn();
  beforeEach(() => {
    jest.clearAllMocks();
    (Zernio as unknown as jest.Mock).mockImplementation(() => ({
      posts: { createPost, getPost },
    }));
    provider = new ZernioBaseProvider('tiktok', 'TikTok', 2200);
    jest.spyOn(provider as any, 'checkUsage').mockResolvedValue({});
  });
  const publish = () =>
    provider.postPending(
      'account',
      'SECRET',
      [{ id: 'db-post', message: 'oi', settings: {}, media: [] }],
      {} as any
    );
  it('envia uma vez e guarda apenas id no pendingData', async () => {
    createPost.mockResolvedValue({
      data: { post: { _id: 'remote', status: 'publishing' } },
    });
    expect(await publish()).toEqual([
      {
        id: 'db-post',
        postId: 'remote',
        releaseURL: '',
        status: 'pending',
        pendingData: { postId: 'remote' },
      },
    ]);
    expect(createPost).toHaveBeenCalledTimes(1);
    expect(getPost).not.toHaveBeenCalled();
  });
  it.each(['publishing', 'scheduled', 'unknown', undefined])(
    'nao confirma estado %s nem reenvia',
    async (status) => {
      getPost.mockResolvedValue({ data: { post: { status } } });
      expect(
        await provider.checkPostStatus(
          'SECRET',
          { postId: 'remote' },
          {} as any
        )
      ).toEqual({ status: 'pending', pendingData: { postId: 'remote' } });
      expect(createPost).not.toHaveBeenCalled();
    }
  );
  it('confirma apenas published preservando id Zernio e URL', async () => {
    getPost.mockResolvedValue({
      data: {
        post: {
          status: 'published',
          platforms: [
            {
              platform: 'tiktok',
              platformPostUrl: 'https://tiktok.com/video/1',
            },
          ],
        },
      },
    });
    expect(
      await provider.checkPostStatus('SECRET', { postId: 'remote' }, {} as any)
    ).toEqual({
      status: 'completed',
      postId: 'remote',
      releaseURL: 'https://tiktok.com/video/1',
    });
  });
  it.each(['failed', 'partial', 'cancelled'])(
    'encerra %s sem nova publicacao',
    async (status) => {
      getPost.mockResolvedValue({ data: { post: { status } } });
      await expect(
        provider.checkPostStatus('SECRET', { postId: 'remote' }, {} as any)
      ).rejects.toBeInstanceOf(BadBody);
      expect(createPost).not.toHaveBeenCalled();
    }
  );
  it.each(['failed', 'partial'])(
    'aceite inicial %s nao repete createPost e aguarda consulta',
    async (status) => {
      createPost.mockResolvedValue({
        data: { post: { _id: 'remote', status } },
        response: { status: 207 },
      });
      const result = await publish();
      expect(result[0].status).toBe('pending');
      getPost.mockResolvedValue({ data: { post: { status } } });
      await expect(
        provider.checkPostStatus('SECRET', result[0].pendingData, {} as any)
      ).rejects.toBeInstanceOf(BadBody);
      expect(createPost).toHaveBeenCalledTimes(1);
    }
  );
  it('erro externo malformado usa orientacao estatica', async () => {
    getPost.mockResolvedValue({
      data: {
        post: {
          status: 'failed',
          platforms: [
            { platform: 'tiktok', errorMessage: { token: 'PRIVATE' } },
          ],
        },
      },
    });
    await expect(
      provider.checkPostStatus('SECRET', { postId: 'remote' }, {} as any)
    ).rejects.toBeInstanceOf(BadBody);
  });
  it('falha terminal expoe diagnostico seguro sem nova tentativa', async () => {
    getPost.mockResolvedValue({
      data: {
        post: {
          status: 'failed',
          platforms: [
            {
              platform: 'tiktok',
              errorMessage:
                'Custom thumbnails require a phone-verified YouTube channel token=PRIVATE https://signed.example/file?sig=PRIVATE SECRET',
            },
          ],
        },
      },
    });
    try {
      await provider.checkPostStatus('SECRET', { postId: 'remote' }, {} as any);
      throw new Error('Expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(BadBody);
      expect((error as Error).message).toContain('phone-verified');
      expect((error as Error).message).not.toMatch(
        /SECRET|PRIVATE|signed.example/
      );
    }
    expect(createPost).not.toHaveBeenCalled();
  });
  it('resposta aceita sem identificador nao vira sucesso nem nova tentativa', async () => {
    createPost.mockResolvedValue({ data: {} });
    await expect(publish()).rejects.toBeInstanceOf(BadBody);
    expect(createPost).toHaveBeenCalledTimes(1);
  });
});

import { fetchPublicUrl } from '../../upload/public-url.fetch';
import sharp from 'sharp';
describe('capas Zernio', () => {
  const createPost = jest.fn();
  const fetchCover = fetchPublicUrl as jest.Mock;
  let png: Buffer;
  beforeAll(async () => {
    png = await sharp({
      create: { width: 10, height: 10, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    createPost.mockResolvedValue({ data: { post: { _id: 'remote' } } });
    (Zernio as unknown as jest.Mock).mockImplementation(() => ({
      posts: { createPost },
    }));
    fetchCover.mockResolvedValue({ buffer: png, contentType: 'image/png' });
  });
  const send = async (
    media: any[],
    settings: any = {},
    platform = 'youtube'
  ) => {
    const provider = new ZernioBaseProvider(platform, platform, 2200);
    jest.spyOn(provider as any, 'checkUsage').mockResolvedValue({});
    await provider.postPending(
      'account',
      'SECRET',
      [{ id: 'post', message: 'oi', settings, media }],
      {} as any
    );
    return createPost.mock.calls[0][0].body;
  };
  it('encaminha capa do video com prioridade e nao muda os settings originais', async () => {
    const settings = {
      thumbnail: { id: 'cover', path: 'https://cdn.example/fallback.jpg' },
    };
    const body = await send(
      [
        {
          type: 'video',
          path: 'https://cdn.example/v.mp4',
          thumbnail: 'https://cdn.example/cover.png',
        },
      ],
      settings
    );
    expect(body.mediaItems[0]).toEqual({
      url: 'https://cdn.example/v.mp4',
      thumbnail: 'https://cdn.example/cover.png',
    });
    expect(body.platforms[0].platformSpecificData).not.toHaveProperty(
      'thumbnail'
    );
    expect(settings.thumbnail.id).toBe('cover');
    expect(fetchCover).toHaveBeenCalledWith(
      'https://cdn.example/cover.png',
      expect.objectContaining({ maxBytes: 2 * 1024 * 1024 })
    );
  });
  it('usa settings.thumbnail.path para video legado sem type', async () => {
    const body = await send([{ path: 'https://cdn.example/v.mp4?x=1' }], {
      thumbnail: { id: 'c', path: 'https://cdn.example/c.png' },
    });
    expect(body.mediaItems[0].thumbnail).toBe('https://cdn.example/c.png');
  });
  it('preserva envio sem capa e nao aplica capa em fotos', async () => {
    const body = await send([
      { type: 'image', path: 'https://cdn.example/f.jpg' },
      { type: 'video', path: 'https://cdn.example/v.mp4' },
    ]);
    expect(body.mediaItems).toEqual([
      { url: 'https://cdn.example/f.jpg' },
      { url: 'https://cdn.example/v.mp4' },
    ]);
    expect(fetchCover).not.toHaveBeenCalled();
  });
  it('replica capa para instagramThumbnail e aceita settings.cover', async () => {
    const body = await send(
      [{ type: 'video', path: 'https://cdn.example/v.mp4' }],
      { cover: { id: 'c', path: 'https://cdn.example/c.png' } },
      'instagram'
    );
    expect(body.mediaItems[0]).toMatchObject({
      thumbnail: 'https://cdn.example/c.png',
      instagramThumbnail: 'https://cdn.example/c.png',
    });
    expect(body.platforms[0].platformSpecificData).not.toHaveProperty('cover');
    expect(fetchCover).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ maxBytes: 10 * 1024 * 1024 })
    );
  });
  it('recusa foto com capa de video sem baixar a imagem de capa', async () => {
    const body = await send([
      {
        type: 'image',
        path: 'https://cdn.example/f.jpg',
        thumbnail: 'https://cdn.example/c.png',
      },
    ]);
    expect(body.mediaItems[0]).not.toHaveProperty('thumbnail');
    expect(fetchCover).not.toHaveBeenCalled();
  });
  it.each(['network', 'unsafe', 'too-large'])(
    'falha %s antes de chamar createPost sem expor URL',
    async (reason) => {
      const err: any = new Error('https://secret.example/?token=SECRET');
      err.reason = reason;
      fetchCover.mockRejectedValue(err);
      await expect(
        send([
          {
            type: 'video',
            path: 'https://cdn.example/v.mp4',
            thumbnail: 'https://cdn.example/c.png',
          },
        ])
      ).rejects.toThrow(/capa|Thumbnail/i);
      expect(createPost).not.toHaveBeenCalled();
    }
  );
  it('recusa conteudo que nao e JPG ou PNG', async () => {
    fetchCover.mockResolvedValue({
      buffer: Buffer.from('<html>login</html>'),
      contentType: 'image/png',
    });
    await expect(
      send([
        {
          type: 'video',
          path: 'https://cdn.example/v.mp4',
          thumbnail: 'https://cdn.example/c.png',
        },
      ])
    ).rejects.toThrow(/JPG|PNG/);
    expect(createPost).not.toHaveBeenCalled();
  });
});

describe('configuracao no envio Zernio', () => {
  it('encaminha visibilidade e tags na posicao da API', async () => {
    const createPost = jest
      .fn()
      .mockResolvedValue({ data: { post: { _id: 'remote' } } });
    (Zernio as unknown as jest.Mock).mockImplementation(() => ({
      posts: { createPost },
    }));
    const provider = new ZernioBaseProvider('youtube', 'YouTube', 1000);
    jest.spyOn(provider as any, 'checkUsage').mockResolvedValue({});
    await provider.postPending(
      'acc',
      'key',
      [
        {
          id: 'p',
          message: 'test',
          media: [],
          settings: {
            title: 'Teste',
            type: 'unlisted',
            tags: [{ value: 'gta', label: 'GTA' }],
          },
        },
      ],
      {} as any
    );
    expect(createPost.mock.calls[0][0].body).toMatchObject({
      tags: ['gta'],
      platforms: [
        { platformSpecificData: { title: 'Teste', visibility: 'unlisted' } },
      ],
    });
    expect(
      createPost.mock.calls[0][0].body.platforms[0].platformSpecificData
    ).not.toHaveProperty('type');
  });
});
