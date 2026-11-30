import { publicErrorMessage } from './public.error.message';
describe('mensagem publica de erro', () => {
  it.each([
    'X-API-Key: HEADERSECRET',
    'Authorization: Basic HEADERSECRET',
    'token: TOKENVALUE',
    'password: PASSWORDVALUE',
  ])('redige cabecalho ou objeto sem aspas %s', (text) => {
    expect(publicErrorMessage(text)).not.toMatch(
      /HEADERSECRET|TOKENVALUE|PASSWORDVALUE/
    );
  });
  it('redige segredos, URLs, emails e limita tamanho sem serializar objetos', () => {
    const text = publicErrorMessage(
      'Board not found token=SECRET Bearer ABCDE Basic YWJjOjEyMw== https://signed.example/path?sig=PRIVATE email@test.example ' +
        'x'.repeat(700)
    );
    expect(text).toContain('Board not found');
    expect(text).not.toMatch(
      /SECRET|ABCDE|YWJj|signed.example|PRIVATE|email@test/
    );
    expect(text!.length).toBeLessThanOrEqual(500);
    expect(publicErrorMessage({ token: 'SECRET' })).toBeNull();
    expect(publicErrorMessage('<html>private response</html>')).toBeNull();
  });
});
