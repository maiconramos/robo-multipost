import { zernioPostSettings } from './zernio.post.settings';
describe('settings nativos para Zernio', () => {
  it('converte YouTube sem trocar nao listado por publico', () => {
    expect(
      zernioPostSettings('youtube', {
        __type: 'zernio-youtube',
        type: 'unlisted',
        title: 'Teste',
        thumbnail: { id: 'c', path: 'cover' },
        selfDeclaredMadeForKids: 'no',
        tags: [{ value: 'games', label: 'Games' }],
      })
    ).toEqual({
      platformSpecificData: {
        title: 'Teste',
        visibility: 'unlisted',
        madeForKids: false,
      },
      tags: ['games'],
    });
  });
  it('mapeia board para o destino correto e preserva coverImageUrl', () => {
    expect(
      zernioPostSettings('pinterest', {
        board: '123',
        boardId: 'old',
        coverImageUrl: 'cover',
      })
    ).toEqual({
      platformSpecificData: { boardId: '123', coverImageUrl: 'cover' },
    });
  });
  it('mapeia TikTok sem inventar consentimento e preserva os campos Zernio', () => {
    const { platformSpecificData: data } = zernioPostSettings('tiktok', {
      privacy_level: 'SELF_ONLY',
      duet: 'false',
      stitch: true,
      comment: false,
      autoAddMusic: 'no',
      brand_content_toggle: true,
      brand_organic_toggle: true,
      content_posting_method: 'UPLOAD',
      video_made_with_ai: 'false',
      videoCoverImageUrl: 'cover',
      contentPreviewConfirmed: false,
      expressConsentGiven: true,
    });
    expect(data).toEqual({
      privacyLevel: 'SELF_ONLY',
      allowDuet: false,
      allowStitch: true,
      allowComment: false,
      autoAddMusic: false,
      commercialContentType: 'brand_content',
      brandPartnerPromote: true,
      isBrandOrganicPost: true,
      draft: true,
      videoMadeWithAi: false,
      videoCoverImageUrl: 'cover',
      contentPreviewConfirmed: false,
      expressConsentGiven: true,
    });
    expect(
      zernioPostSettings('tiktok', { duet: true }).platformSpecificData
    ).not.toHaveProperty('expressConsentGiven');
  });
  it('nao muda objeto de origem ou configuracoes de outras redes', () => {
    const settings = { title: 'x', __type: 'zernio-facebook' };
    expect(zernioPostSettings('facebook', settings)).toEqual({
      platformSpecificData: { title: 'x' },
    });
    expect(settings.__type).toBe('zernio-facebook');
  });
});
