# Publicação via Zernio: capas e configuração

## Capas

Em vídeos, `media.thumbnail` tem prioridade sobre `settings.thumbnail.path`. Para Instagram, `settings.cover.path` também é aceito como alternativa. A URL segue em `mediaItems[].thumbnail` e, no Instagram, também em `instagramThumbnail`. Fotos não recebem capa de vídeo. Objetos locais de capa não são enviados em `platformSpecificData`.

O MultiPost valida o download HTTPS público com proteção SSRF, prazo de 15 segundos por download, 30 segundos no conjunto de capas e limite de bytes durante a leitura. Aceita apenas conteúdo identificado como JPG/PNG, até 2 MiB para YouTube e 10 MiB para as demais redes. Esses limites são conservadores para compatibilidade com o SDK instalado; não representam necessariamente o máximo atual da API externa. Falhas interrompem o envio antes de criar o post na Zernio.

A [documentação atual da Zernio](https://docs.zernio.com/platforms/youtube/posts) confirma `mediaItems[].thumbnail` também em Shorts (verificação deles em 01/11/2026). A [API do YouTube](https://developers.google.com/youtube/v3/docs/thumbnails/set) orienta aplicar a capa do Short após o processamento. O envio correto do campo não substitui uma prova de aplicação pela rede.

## Verificação após atualizar

1. Primeiro use um canal de teste, com visibilidade `unlisted` (não listado), vídeo vertical curto e capa JPG/PNG reconhecível. Nunca use o GTA na Escuta como diagnóstico automático.
2. Aguarde a publicação e o processamento na Zernio/YouTube; consulte o histórico e o ID externo.
3. Abra `https://i.ytimg.com/vi/<id>/maxresdefault.jpg` e compare com a capa enviada. A CDN pode demorar para atualizar e a resolução máxima pode não existir imediatamente; confira também o YouTube Studio.
4. No GTA na Escuta, só repita com autorização explícita para uma publicação real, após validar o canal de teste. Posts já publicados não são alterados automaticamente; reenviar o post pode duplicar o vídeo.

## Entrega

A alteração requer nova imagem da aplicação com backend e orchestrator desta revisão, pois ambos executam providers. Não exige migração de banco nem reconexão de canais. Não publique uma imagem de rc.15 sem estes commits: ela preserva o comportamento antigo. Implantação em produção depende do ok do Maicon.

## Settings e descoberta

O contrato nativo compartilhado permanece aceito: YouTube converte `type` em `visibility`, `selfDeclaredMadeForKids` em `madeForKids` e tags `{value,label}` em tags no corpo da requisição Zernio. Pinterest converte o `board` selecionado em `platformSpecificData.boardId`, sem escolher outro board automaticamente.

TikTok converte `privacy_level`, `duet`, `stitch`, `comment` e `video_made_with_ai` para os nomes Zernio; `autoAddMusic` aceita `yes/no`; `content_posting_method=UPLOAD` vira `draft=true` (Creator Inbox). As duas flags comerciais são preservadas, com `brand_content` como categoria quando há parceria. Configurações nativas prevalecem sobre aliases Zernio conflitantes. Campos próprios da Zernio, como `videoCoverImageUrl`, `contentPreviewConfirmed` e `expressConsentGiven`, permanecem disponíveis. O provider não presume que o usuário confirmou prévia ou consentimento: essas confirmações devem ser explícitas no fluxo que as coleta. Os settings TikTok também seguem em `tiktokSettings`, conforme o contrato atual da Zernio.

API `GET /public/v1/integration-settings/:id` e MCP `integrationSchema` consultam o mesmo mapa de DTOs usado para validar a publicação, incluindo canais Zernio. Nenhuma chave de API ou perfil adicional é necessária para descobrir esses campos.

## Diagnóstico seguro

`GET /public/v1/post-management/:id` e `getPostTool` acrescentam `error: string | null` ao lado de `hasError`. É uma mensagem limitada e redigida de uma falha conhecida (`bad_body`), nunca o `Post.error` bruto nem os detalhes serializados do workflow. Falhas não reconhecidas mantêm `hasError=true`, mas `error=null`.

Operações MCP retornam o código existente, como `HTTP_400`, e acrescentam `messages` (até 20 mensagens de 500 caracteres) para erros de validação. Os campos obrigatórios ficam visíveis sem expor valores privados. Estado terminal Zernio falho não causa um novo envio: confira o resultado remoto antes de autorizar qualquer tentativa que possa duplicar o post.

## Prova real em 29/11/2026

Após confirmar uma exceção à restrição inicial, Maicon autorizou um único vídeo sintético não listado no `@gtanaescuta`. O provider corrigido foi compilado e executado isoladamente no ambiente local com a credencial existente, sem implantar código em produção, alterar agendamentos ou editar o Short anterior.

- Vídeo vertical sintético de 6 segundos, com quadro azul e capa verde distinta, abaixo de 2 MiB.
- Zernio: `6b0c87da06237f065e1b0039`, estado `published`; retorno de `platformSpecificData.visibility=unlisted`.
- [Vídeo não listado](https://www.youtube.com/watch?v=DsOhIjmUkGw).
- [Miniatura entregue pelo YouTube](https://i.ytimg.com/vi/DsOhIjmUkGw/maxresdefault.jpg): capa verde personalizada confirmada visualmente. Diferença média absoluta entre pixels normalizados da capa enviada e da imagem do YouTube: 0,245 em escala de 0 a 255, compatível com recompressão JPEG.

A prova cobre envio e aplicação da capa pela rede, não apenas o aceite da Zernio. O teste permanece no canal; nenhum conteúdo foi excluído automaticamente.

## Verificações locais desta entrega

- Regressões do provider, mapeamentos, schema, gerenciamento, transporte e sanitização: 111 testes em 12 suítes aprovados; após acrescentar proteção de cabeçalho Basic, os cinco testes do sanitizador foram repetidos com aprovação.
- Contrato REST: 41 testes do controller público aprovados; descoberta MCP: um teste ponta a ponta do tool aprovado.
- Typecheck do backend e do orchestrator aprovado; `git diff --check` aprovado.
- Lint focado nos sete arquivos de produção alterados aprovado (parser TypeScript, verificações de fluxo/duplicação). O lint padrão permanece bloqueado por problemas preexistentes: não há script `lint` no package.json raiz e o ESLint do projeto falha com configuração circular do plugin React. Nenhuma regra do projeto foi alterada para contornar isso.
- Uma execução conjunta de testes de dois projetos excedeu o heap; as suítes afetadas foram executadas separadamente e passaram. Node local 22.22.3, abaixo do patch 22.23.4 declarado pelo projeto; o pipeline de release deve usar a versão fixada.

A próxima imagem sugerida, após revisão e autorização de release, é `ghcr.io/maiconramos/robo-multipost:0.7.0-rc.16` contendo este PR. Essa imagem não foi gerada nem publicada nesta tarefa. A tag `prerelease` atual não garante esta correção até uma nova release.

## Reconexão de canais existentes

O botão de reconexão do calendário e de Status usa o mesmo canal local (`GET /integrations/social/zernio-<rede>?refresh=<internalId>`). A API pública (`GET /public/v1/social/zernio-<rede>?refresh=<internalId>`) usa o mesmo contexto e exige alvo explícito. O servidor resolve a conta remota nos metadados do canal (incluindo o formato legado Late), verifica o acesso da organização/perfil e consulta o perfil Zernio real. O início envia `reconnectAccountId` para impedir que outra conta substitua a original. Não cria perfis remotos fictícios.

O retorno de autorização traz `accountId` e um state aleatório, de uso único e válido por uma hora. A chave Zernio fica cifrada no estado temporário. O servidor confirma ID, rede, perfil e saúde da conta na Zernio antes de limpar as pendências locais. O retorno não pode escolher outro canal pelo campo `refresh`.

A escrita condicional atualiza apenas token cifrado e flags de reconexão: mantém ID local, internalId, perfil, customInstanceDetails, estado manual de desativação, horários, histórico e todos os posts/agendamentos. A versão do canal (`updatedAt`) também é comparada: se outro fluxo/credencial alterou a linha, a reconexão antiga não a sobrescreve. Se o canal ou perfil foi excluído/movido durante a autorização, a conclusão falha sem recriar a linha.

A autorização de cada rede continua sendo feita no navegador da própria Zernio/rede. Quando o tipo de conta não oferece uma URL OAuth nesse endpoint (por exemplo, uma conexão por credenciais), a interface orienta conferir/reconectar no painel Zernio em vez de abrir uma página inválida. Nenhuma autorização externa é concluída automaticamente nesta validação local.

### Validação local da reconexão — 30/11/2026

- 99 testes de provider/service/repository, 7 dos controllers de reconexão, 45 da API pública e 7 do frontend aprovados (158 na seleção). Cobrem uso único, conta/perfil/rede errados, ausência do alvo, callback sem contexto, versão concorrente e escrita limitada sem upsert nem mudanças em posts.
- Typecheck de frontend, backend e orchestrator aprovado; lint focado e `git diff --check` aprovados. O lint global permanece bloqueado pela configuração preexistente descrita acima.
- Navegador: simulação local importando o helper real deste PR confirmou falha sem navegação e interpretação do retorno `accountId/state`, ignorando o `refresh` vindo da URL. Não foi uma reconexão OAuth real nem uma prova do diálogo externo; nenhuma conta externa foi reconectada, nenhum post foi publicado e não houve deploy.
