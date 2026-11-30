import { Integration } from '@prisma/client';

export interface ZernioReconnectContext {
  integrationId: string;
  internalId: string;
  localProfileId: string | null;
  provider: string;
  accountId: string;
  remoteProfileId?: string;
  expectedUpdatedAt: string | null;
}

export interface ClientInformation {
  client_id: string;
  client_secret: string;
  instanceUrl: string;
  /** Explicit, separate consent for Facebook comment automations. */
  facebookAutomation?: boolean;
  /** Server-derived reconnect target; never accepted from the browser. */
  zernioReconnect?: ZernioReconnectContext;
}
export interface IAuthenticator {
  authenticate(
    params: {
      code: string;
      codeVerifier: string;
      refresh?: string;
      // state do fluxo de conexao (Farcaster amarra o code a ele)
      state?: string;
    },
    clientInformation?: ClientInformation
  ): Promise<AuthTokenDetails | string>;
  refreshToken(
    refreshToken: string,
    clientInformation?: ClientInformation
  ): Promise<AuthTokenDetails>;
  reConnect?(
    id: string,
    requiredId: string,
    accessToken: string
  ): Promise<Omit<AuthTokenDetails, 'refreshToken' | 'expiresIn'>>;
  generateAuthUrl(
    clientInformation?: ClientInformation
  ): Promise<GenerateAuthUrlResponse>;
  analytics?(
    id: string,
    accessToken: string,
    date: number,
    integration?: Integration
  ): Promise<AnalyticsData[]>;
  postAnalytics?(
    integrationId: string,
    accessToken: string,
    postId: string,
    fromDate: number,
    integration?: Integration
  ): Promise<AnalyticsData[]>;
  // Id publico + URL definitiva para persistir quando o releaseId guardado
  // ainda e um publish id; pending quando a plataforma ainda nao liberou o id,
  // unavailable quando o post nunca tera link publico, undefined quando nao ha
  // o que resolver (upstream #2186, #2211, #2212).
  resolveReleaseId?(
    accessToken: string,
    releaseId: string,
    integration: Integration,
    settings?: any,
    releaseURL?: string | null
  ): Promise<
    | { postId: string; releaseURL: string }
    | { pending: true }
    | { unavailable: true }
    | undefined
  >;
  // URL de um post que o usuario conectou a mao ("Conectar post")
  releaseUrl?(
    accessToken: string,
    releaseId: string,
    integration: Integration
  ): Promise<string | undefined>;
  changeNickname?(
    id: string,
    accessToken: string,
    name: string
  ): Promise<{ name: string }>;
  changeProfilePicture?(
    id: string,
    accessToken: string,
    url: string
  ): Promise<{ url: string }>;
  missing?(
    id: string,
    accessToken: string
  ): Promise<{ id: string; url: string }[]>;
}

export interface AnalyticsData {
  label: string;
  data: Array<{ total: string; date: string }>;
  percentageChange?: number;
}

export type GenerateAuthUrlResponse = {
  url: string;
  codeVerifier: string;
  state: string;
};

export type AuthTokenDetails = {
  id: string;
  name: string;
  error?: string;
  accessToken: string; // The obtained access token
  refreshToken?: string; // The refresh token, if applicable
  expiresIn?: number; // The duration in seconds for which the access token is valid
  picture?: string;
  username: string;
  additionalSettings?: {
    title: string;
    description: string;
    type: 'checkbox' | 'text' | 'textarea';
    value: any;
    regex?: string;
  }[];
};

export interface ISocialMediaIntegration {
  post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]>; // Schedules a new post

  postPending?(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]>; // May return status=pending for workflow polling

  comment?(
    id: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]>; // Schedules a new post
}

export type PostResponse = {
  id: string; // The db internal id of the post
  postId: string; // The ID of the scheduled post returned by the platform
  releaseURL: string; // The URL of the post on the platform
  status: string; // Status of the operation or initial post status
  pendingData?: unknown; // Small provider state; credentials are forbidden
};

export type PendingCheckResponse =
  | { status: 'pending'; pendingData: unknown }
  | { status: 'ready'; pendingData: unknown }
  | { status: 'completed'; postId: string; releaseURL: string };

export type PostDetails<T = any> = {
  id: string;
  message: string;
  settings: T;
  media?: MediaContent[];
  poll?: PollDetails;
};

export type PollDetails = {
  options: string[]; // Array of poll options
  duration: number; // Duration in hours for which the poll will be active
};

export type MediaContent = {
  type: 'image' | 'video'; // Type of the media content
  path: string;
  alt?: string;
  thumbnail?: string;
  thumbnailTimestamp?: number;
};

export type FetchPageInformationResult = {
  id: string;
  name: string;
  access_token: string;
  picture: string;
  username: string;
};

export interface SocialProvider
  extends IAuthenticator,
    ISocialMediaIntegration {
  identifier: string;
  refreshWait?: boolean;
  convertToJPEG?: boolean;
  checkPostStatus?(
    accessToken: string,
    pendingData: unknown,
    integration: Integration
  ): Promise<PendingCheckResponse>;
  finalizePost?(
    accessToken: string,
    pendingData: unknown,
    integration: Integration
  ): Promise<PendingCheckResponse>;
  refreshCron?: boolean;
  // Provider cujo refreshToken() e stub (sem mecanismo nativo de renovacao —
  // ex.: facebook/instagram via Facebook Login, cujo Page Access Token nao se
  // renova por refresh_token). O cron em lote NAO deve tratar o retorno vazio
  // do stub como falha real e desconectar (falso positivo); a renovacao
  // acontece via MetaSystemUserService (System User token) ou no post-time.
  noNativeRefresh?: boolean;
  dto?: any;
  maxLength: (additionalSettings?: any, settings?: any) => number;
  isWeb3?: boolean;
  isChromeExtension?: boolean;
  extensionCookies?: { name: string; domain: string }[];
  editor: 'none' | 'normal' | 'markdown' | 'html';
  inlineImages?: (settings?: any) => boolean;
  customFields?: () => Promise<
    {
      key: string;
      label: string;
      defaultValue?: string;
      validation: string;
      type: 'text' | 'password';
      hint?: string;
    }[]
  >;
  name: string;
  toolTip?: string;
  oneTimeToken?: boolean;
  isBetweenSteps: boolean;
  // Quando true, o controller de OAuth usa refreshToken/expiresIn vindos do
  // authenticate() em vez de body.refresh/default no fluxo de reConnect.
  // Necessario para providers cujo access token expira em horas (YouTube/GMB),
  // onde perder o refresh_token real do OAuth quebra a renovacao automatica.
  keepReconnectAuthTokens?: boolean;
  // Motivo legivel para uma falha de refresh conhecida (ex.: politica do
  // Google Workspace); vira o refreshError do canal. undefined = motivo padrao.
  refreshErrorMessage?(err: any): string | undefined;
  // Revoga programaticamente o token antigo antes da reconexao. Forca o
  // provider a exibir tela de consent e emitir refresh_token novo, mesmo
  // quando a conta ja autorizou o app antes (Google pula consent silencioso).
  revokeToken?(accessToken: string): Promise<void>;
  scopes: string[];
  externalUrl?: (
    url: string
  ) => Promise<{ client_id: string; client_secret: string }>;
  mention?: (
    token: string,
    data: { query: string },
    id: string,
    integration: Integration
  ) => Promise<
    | { id: string; label: string; image: string; doNotCache?: boolean }[]
    | { none: true }
  >;
  mentionFormat?(idOrHandle: string, name: string): string;
  fetchPageInformation?(
    accessToken: string,
    data: any
  ): Promise<FetchPageInformationResult>;
}
