import { getProviderSettingsSchema } from './validation.schemas.helper';
describe('schema usa o mesmo contrato da validacao de posts', () => {
  it.each([
    ['zernio-youtube', ['title', 'type']],
    [
      'zernio-tiktok',
      [
        'privacy_level',
        'duet',
        'stitch',
        'comment',
        'autoAddMusic',
        'brand_content_toggle',
        'brand_organic_toggle',
        'content_posting_method',
      ],
    ],
    ['zernio-pinterest', ['board']],
  ])('expoe obrigatorios de %s', (id, keys) => {
    const schema = getProviderSettingsSchema(id as string);
    expect(schema.required).toEqual(expect.arrayContaining(keys as string[]));
  });
  it('canais sem DTO nao inventam obrigatorios', () => {
    expect(getProviderSettingsSchema('zernio-bluesky')).toBeUndefined();
  });
});
