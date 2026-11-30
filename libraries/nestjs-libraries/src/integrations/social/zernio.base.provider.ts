import { publicErrorMessage } from '../../services/public.error.message';
import { zernioPostSettings } from './zernio.post.settings';
import {
  AuthTokenDetails,
  ClientInformation,
  GenerateAuthUrlResponse,
  PostDetails,
  PostResponse,
  PendingCheckResponse,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { EncryptionService } from '../../crypto/encryption.service';
import { NotEnoughScopes } from '../social.abstract';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';
import {
  BadBody,
  SocialAbstract,
} from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { Integration } from '@prisma/client';
import Zernio, { type MediaItem } from '@zernio/node';
import sharp from 'sharp';
import { fetchPublicUrl } from '../../upload/public-url.fetch';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';

// In-memory cache for usage stats (TTL: 5 minutes)
const usageCache = new Map<string, { data: any; expiresAt: number }>();
const USAGE_CACHE_TTL = 5 * 60 * 1000;

export class ZernioBaseProvider
  extends SocialAbstract
  implements SocialProvider
{
  identifier: string;
  name: string;
  isBetweenSteps = false;
  scopes: string[] = [];
  editor = 'normal' as const;
  override hiddenFromList = true;

  constructor(
    protected readonly platform: string,
    protected readonly platformName: string,
    protected readonly charLimit: number
  ) {
    super();
    this.identifier = `zernio-${platform}`;
    this.name = `${platformName} (via Zernio)`;
  }

  maxLength() {
    return this.charLimit;
  }

  /**
   * Regras da rede de destino que a Zernio repassaria como erro generico.
   * Subclasses sobrescrevem (ex.: ZernioTikTokProvider) e lancam `BadBody`
   * (nao retentavel) com a orientacao; padrao: sem regra.
   */
  protected assertPublishable(postDetails: PostDetails[]): void {
    void postDetails;
  }

  private async mediaItems(post: PostDetails): Promise<MediaItem[]> {
    const items: MediaItem[] = [];
    const checked = new Set<string>();
    const deadline = AbortSignal.timeout(30_000);
    const settings = post.settings || {};
    for (const media of post.media || []) {
      const item: MediaItem = { url: media.path };
      const video =
        media.type === 'video' ||
        (!media.type && /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i.test(media.path));
      const cover =
        video &&
        (media.thumbnail ||
          settings.thumbnail?.path ||
          (this.platform === 'instagram' ? settings.cover?.path : undefined));
      if (cover) {
        const maxBytes = (this.platform === 'youtube' ? 2 : 10) * 1024 * 1024;
        if (!checked.has(cover)) {
          let buffer: Buffer;
          try {
            ({ buffer } = await fetchPublicUrl(cover, {
              maxBytes,
              timeoutMs: 15_000,
              signal: AbortSignal.any([deadline, AbortSignal.timeout(15_000)]),
            }));
          } catch (error) {
            const oversized =
              (error as { reason?: string })?.reason === 'too-large';
            throw new BadBody(
              this.identifier,
              '{}',
              Buffer.from('{}'),
              oversized
                ? `Thumbnail size is too large. A capa deve ter no máximo ${
                    maxBytes / 1024 / 1024
                  } MiB.`
                : 'Não foi possível validar a capa. Use uma URL HTTPS pública de imagem JPG ou PNG.'
            );
          }
          try {
            const metadata = await sharp(buffer, {
              limitInputPixels: 40_000_000,
            }).metadata();
            if (!['jpeg', 'png'].includes(metadata.format || ''))
              throw new Error();
          } catch {
            throw new BadBody(
              this.identifier,
              '{}',
              Buffer.from('{}'),
              'A capa precisa ser uma imagem JPG ou PNG válida.'
            );
          }
          checked.add(cover);
        }
        item.thumbnail = cover;
        if (this.platform === 'instagram') item.instagramThumbnail = cover;
      }
      items.push(item);
    }
    return items;
  }

  async generateAuthUrl(
    clientInformation?: ClientInformation
  ): Promise<GenerateAuthUrlResponse> {
    const target = clientInformation?.zernioReconnect;
    const apiKey = clientInformation?.instanceUrl;
    if (!target || target.provider !== this.identifier || !apiKey) {
      throw new NotEnoughScopes(
        'Start reconnection from the existing Zernio channel. To add a channel, use the Zernio connector.'
      );
    }
    const zernio = new Zernio({ apiKey });
    const { data, error } = await zernio.accounts.listAccounts();
    const account =
      !error &&
      data?.accounts?.find(
        (a: { _id?: string; platform?: string }) =>
          a._id === target.accountId && a.platform === this.platform
      );
    const remoteProfile = account?.profileId;
    const profileId =
      typeof remoteProfile === 'string' ? remoteProfile : remoteProfile?._id;
    if (
      !account ||
      !profileId ||
      (target.remoteProfileId && target.remoteProfileId !== profileId)
    ) {
      throw new NotEnoughScopes(
        'The original Zernio account or profile is unavailable. Check the channel in Zernio.'
      );
    }
    const state = makeSecureId(32);
    const codeVerifier = makeSecureId(32);
    const redirect = new URL(
      `/integrations/social/${this.identifier}`,
      process.env.FRONTEND_URL
    );
    redirect.searchParams.set('state', state);
    const result = await zernio.connect.getConnectUrl({
      path: { platform: this.platform as any },
      query: {
        profileId,
        reconnectAccountId: target.accountId,
        redirect_url: redirect.href,
      } as any,
    });
    let url: URL;
    try {
      url = new URL(result.data?.authUrl || '');
    } catch {
      throw new NotEnoughScopes(
        'Could not start reconnection in Zernio. Check the account or reconnect it in the Zernio dashboard.'
      );
    }
    if (result.error || url.protocol !== 'https:')
      throw new NotEnoughScopes(
        'Zernio did not return a valid reconnection URL.'
      );
    await ioRedis.set(
      `zernio:${codeVerifier}`,
      JSON.stringify({
        target: { ...target, remoteProfileId: profileId },
        encryptedApiKey: new EncryptionService().encrypt(apiKey),
        state,
      }),
      'EX',
      3600
    );
    return { url: url.href, codeVerifier, state };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
    state?: string;
  }): Promise<AuthTokenDetails> {
    const key = `zernio:${params.codeVerifier}`;
    const raw = await ioRedis.get(key);
    if (!raw || (await ioRedis.del(key)) !== 1)
      throw new NotEnoughScopes(
        'This reconnection expired or was already used. Start again.'
      );
    const saved = JSON.parse(raw);
    const target = saved.target as ClientInformation['zernioReconnect'];
    if (
      !target ||
      target.provider !== this.identifier ||
      target.accountId !== params.code ||
      params.state !== saved.state
    ) {
      throw new NotEnoughScopes(
        'Reconnect the original Zernio account. No channel was changed.'
      );
    }
    const apiKey = new EncryptionService().decrypt(saved.encryptedApiKey);
    const zernio = new Zernio({ apiKey });
    const { data, error } = await zernio.accounts.listAccounts({
      query: { profileId: target.remoteProfileId },
    });
    const account =
      !error &&
      data?.accounts?.find(
        (a: { _id?: string; platform?: string }) =>
          a._id === target.accountId && a.platform === this.platform
      );
    const remoteProfile = account?.profileId;
    const profileId =
      typeof remoteProfile === 'string' ? remoteProfile : remoteProfile?._id;
    if (
      !account ||
      profileId !== target.remoteProfileId ||
      account.isActive !== true
    )
      throw new NotEnoughScopes(
        'The original Zernio account is still disconnected. No channel was changed.'
      );
    const health = await zernio.accounts.getAccountHealth({
      path: { accountId: target.accountId },
    });
    if (
      health.error ||
      health.data?.accountId !== target.accountId ||
      health.data?.platform !== this.platform ||
      health.data?.status === 'error' ||
      health.data?.tokenStatus?.valid !== true ||
      health.data?.permissions?.canPost !== true
    ) {
      throw new NotEnoughScopes(
        'Zernio has not confirmed that this account can publish. No channel was changed.'
      );
    }
    return {
      id: target.internalId,
      name: account.displayName || account.username || this.platformName,
      accessToken: apiKey,
      refreshToken: '',
      expiresIn: 999999999,
      picture:
        this.platform === 'youtube'
          ? '/icons/platforms/youtube.svg'
          : `/icons/platforms/${this.platform}.png`,
      username: account.username || '',
    };
  }

  async refreshToken(refreshToken: string): Promise<AuthTokenDetails> {
    return {
      id: '',
      name: '',
      accessToken: '',
      refreshToken: '',
      expiresIn: 999999999,
      picture: '',
      username: '',
    };
  }

  private async checkUsage(
    zernio: InstanceType<typeof Zernio>,
    apiKey: string
  ) {
    const cached = usageCache.get(apiKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const { data: usage } = await zernio.usage.getUsageStats();
    usageCache.set(apiKey, {
      data: usage,
      expiresAt: Date.now() + USAGE_CACHE_TTL,
    });
    return usage;
  }

  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    return this.sendPost(id, accessToken, postDetails, integration, false);
  }

  private async sendPost(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration,
    pending: boolean
  ): Promise<PostResponse[]> {
    // validacao da rede de destino antes de gastar chamadas na Zernio
    this.assertPublishable(postDetails);
    const firstPost = postDetails[0];
    const mediaItems = await this.mediaItems(firstPost);

    const zernio = new Zernio({ apiKey: accessToken });

    try {
      const usage = await this.checkUsage(zernio, accessToken);
      if (
        usage?.apiRequests &&
        usage.apiRequests.used >= usage.apiRequests.limit
      ) {
        throw new Error(
          `Zernio API request limit reached (${usage.apiRequests.used}/${usage.apiRequests.limit}). Upgrade your plan at zernio.com`
        );
      }
    } catch (err: any) {
      if (err?.message?.includes('limit reached')) {
        throw err;
      }
    }

    // Use the real Zernio accountId from customInstanceDetails if available,
    // otherwise fall back to internalId (backwards compat with old integrations).
    let realAccountId = id;
    if (integration.customInstanceDetails) {
      try {
        const details = JSON.parse(integration.customInstanceDetails);
        // Support both new (zernioAccountId) and legacy (lateAccountId) keys so
        // integrations migrated from Late keep working without touching the JSON.
        if (details.zernioAccountId) {
          realAccountId = details.zernioAccountId;
        } else if (details.lateAccountId) {
          realAccountId = details.lateAccountId;
        }
      } catch {}
    }

    const { platformSpecificData, tags } = zernioPostSettings(
      this.platform,
      firstPost.settings || {}
    );

    try {
      const { data } = await zernio.posts.createPost({
        body: {
          content: firstPost.message,
          ...(tags ? { tags } : {}),
          ...(this.platform === 'tiktok'
            ? { tiktokSettings: platformSpecificData }
            : {}),
          mediaItems: mediaItems as any,
          platforms: [
            {
              platform: this.platform as any,
              accountId: realAccountId,
              platformSpecificData,
            },
          ],
          publishNow: true,
        },
      });

      const zernioPostId = data?.post?._id || '';
      if (pending) {
        if (!zernioPostId) {
          throw new BadBody(
            this.identifier,
            '{}',
            Buffer.from('{}'),
            'A Zernio não devolveu o identificador da publicação. Confira o painel Zernio antes de tentar novamente.'
          );
        }
        return [
          {
            id: firstPost.id,
            postId: zernioPostId,
            releaseURL: '',
            status: 'pending',
            pendingData: { postId: zernioPostId },
          },
        ];
      }

      // Poll Zernio API to verify the post was actually published on the platform.
      // Zernio accepts the post immediately but publishing may fail asynchronously
      // (e.g. expired token, account disconnected).
      if (zernioPostId) {
        const finalStatus = await this.pollPostStatus(zernio, zernioPostId);
        if (finalStatus === 'failed') {
          const errorMsg = await this.getPostErrorMessage(zernio, zernioPostId);
          throw new Error(
            errorMsg ||
              `Post was sent to Zernio but failed to publish on ${this.platformName}. Check your Zernio dashboard for details.`
          );
        }
      }

      return [
        {
          id: firstPost.id,
          postId: zernioPostId,
          releaseURL: '',
          status: 'success',
        },
      ];
    } catch (err: any) {
      if (err?.status === 401) {
        throw new Error(
          'Zernio API key invalid or expired. Reconfigure in Settings > Zernio.'
        );
      }
      if (err?.status === 429) {
        throw new Error(
          'Zernio API rate limit reached. Please wait a few minutes.'
        );
      }
      throw err;
    }
  }

  async postPending(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    // Mesmo preparo do legado, mas sem aguardar/confirmar resultado no envio.
    return this.sendPost(id, accessToken, postDetails, integration, true);
  }

  async checkPostStatus(
    accessToken: string,
    pendingData: unknown,
    _integration: Integration
  ): Promise<PendingCheckResponse> {
    const state = pendingData as { postId?: unknown };
    if (!state || typeof state.postId !== 'string' || !state.postId) {
      throw new BadBody(
        this.identifier,
        '{}',
        Buffer.from('{}'),
        'Identificador de publicação Zernio ausente. Confira o painel Zernio antes de tentar novamente.'
      );
    }
    const zernio = new Zernio({ apiKey: accessToken });
    const { data } = await zernio.posts.getPost({
      path: { postId: state.postId },
    });
    const post = data?.post;
    if (['failed', 'partial', 'cancelled'].includes(post?.status || '')) {
      const remoteError = post?.platforms?.find(
        (p: { platform?: string }) => p.platform === this.platform
      )?.errorMessage;
      const diagnostic =
        typeof remoteError === 'string'
          ? publicErrorMessage(
              accessToken
                ? remoteError.split(accessToken).join('[redacted]')
                : remoteError
            )
          : null;
      throw new BadBody(
        this.identifier,
        '{}',
        Buffer.from('{}'),
        diagnostic ||
          'A publicação não foi concluída pela Zernio. Confira o resultado por plataforma no painel Zernio antes de tentar novamente.'
      );
    }
    if (post?.status !== 'published') {
      return { status: 'pending', pendingData: { postId: state.postId } };
    }
    const platform = post.platforms?.find(
      (p: { platform?: string; platformPostUrl?: string }) =>
        p.platform === this.platform
    );
    return {
      status: 'completed',
      postId: state.postId,
      releaseURL: platform?.platformPostUrl || '',
    };
  }

  private async pollPostStatus(
    zernio: InstanceType<typeof Zernio>,
    postId: string,
    maxAttempts = 10,
    intervalMs = 3000
  ): Promise<string> {
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
      try {
        const { data } = await zernio.posts.getPost({
          path: { postId },
        });
        const status = data?.post?.status;
        if (
          status === 'published' ||
          status === 'failed' ||
          status === 'partial'
        ) {
          return status;
        }
        // 'publishing' or 'scheduled' — keep polling
      } catch {
        // Ignore errors during polling, keep trying
      }
    }
    // Timed out — assume success since Zernio accepted the post
    return 'unknown';
  }

  private async getPostErrorMessage(
    zernio: InstanceType<typeof Zernio>,
    postId: string
  ): Promise<string | null> {
    try {
      const { data } = await zernio.logs.listLogs({
        query: {
          type: 'publishing',
          status: 'failed',
          search: postId,
          limit: 5,
        },
      });
      const logs = ((data as any)?.logs || []) as Array<any>;
      const failedLog =
        logs.find(
          (log) =>
            log.status === 'failed' &&
            (log.post_id === postId || log.postId === postId)
        ) || logs[0];
      return (
        failedLog?.error_message ||
        failedLog?.response?.errorMessage ||
        failedLog?.response?.rawBody ||
        null
      );
    } catch {
      return null;
    }
  }
}
