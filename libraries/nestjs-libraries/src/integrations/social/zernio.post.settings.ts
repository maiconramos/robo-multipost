/** Translate the shared composer/DTO contract without mutating persisted settings. */
export function zernioPostSettings(
  platform: string,
  settings: Record<string, any>
) {
  const data = { ...settings };
  const bool = (value: unknown) =>
    typeof value === 'string' ? value.toLowerCase() === 'true' : value === true;
  delete data.__type;
  if (typeof data.thumbnail === 'object') delete data.thumbnail;
  if (typeof data.cover === 'object') delete data.cover;
  let tags: string[] | undefined;
  if (platform === 'youtube') {
    if (settings.type !== undefined) data.visibility = settings.type;
    if (settings.selfDeclaredMadeForKids !== undefined)
      data.madeForKids = settings.selfDeclaredMadeForKids === 'yes';
    if (Array.isArray(settings.tags))
      tags = settings.tags
        .map((t) => (typeof t === 'string' ? t : t.value))
        .filter((t) => typeof t === 'string');
    delete data.type;
    delete data.selfDeclaredMadeForKids;
    delete data.tags;
  }
  if (platform === 'pinterest' && settings.board !== undefined) {
    data.boardId = settings.board;
    delete data.board;
  }
  if (platform === 'tiktok') {
    const map = {
      privacy_level: 'privacyLevel',
      duet: 'allowDuet',
      stitch: 'allowStitch',
      comment: 'allowComment',
      video_made_with_ai: 'videoMadeWithAi',
    };
    for (const [native, remote] of Object.entries(map)) {
      if (settings[native] !== undefined)
        data[remote] =
          native === 'privacy_level'
            ? settings[native]
            : bool(settings[native]);
      delete data[native];
    }
    if (settings.autoAddMusic !== undefined)
      data.autoAddMusic =
        settings.autoAddMusic === 'yes' || settings.autoAddMusic === true;
    if (settings.content_posting_method !== undefined)
      data.draft = settings.content_posting_method === 'UPLOAD';
    if (
      settings.brand_content_toggle !== undefined ||
      settings.brand_organic_toggle !== undefined
    ) {
      data.brandPartnerPromote = bool(settings.brand_content_toggle);
      data.isBrandOrganicPost = bool(settings.brand_organic_toggle);
      data.commercialContentType = data.brandPartnerPromote
        ? 'brand_content'
        : data.isBrandOrganicPost
        ? 'brand_organic'
        : 'none';
    }
    delete data.content_posting_method;
    delete data.brand_content_toggle;
    delete data.brand_organic_toggle;
  }
  return { platformSpecificData: data, ...(tags ? { tags } : {}) };
}
