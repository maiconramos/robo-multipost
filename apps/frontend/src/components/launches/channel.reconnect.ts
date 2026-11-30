import type { useFetch } from '@gitroom/helpers/utils/custom.fetch';

export async function channelReconnectUrl(
  fetchApi: ReturnType<typeof useFetch>,
  identifier: string,
  internalId: string
) {
  const response = await fetchApi(
    `/integrations/social/${encodeURIComponent(
      identifier
    )}?refresh=${encodeURIComponent(internalId)}`,
    { method: 'GET' }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.err || typeof data.url !== 'string')
    throw new Error('RECONNECT_UNAVAILABLE');
  const url = new URL(data.url);
  if (
    url.protocol !== 'https:' &&
    (identifier.startsWith('zernio-') || url.protocol !== 'http:')
  )
    throw new Error('RECONNECT_UNAVAILABLE');
  return url.href;
}

export function zernioCallbackParams(params: Record<string, unknown>) {
  return {
    state: typeof params.state === 'string' ? params.state : '',
    code:
      !params.error && typeof params.accountId === 'string'
        ? params.accountId
        : '',
  };
}
