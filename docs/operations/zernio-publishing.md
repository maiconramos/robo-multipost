# Publicação via Zernio: capas e configuração

## Capas

Em vídeos, `media.thumbnail` tem prioridade sobre `settings.thumbnail.path`. Para Instagram, `settings.cover.path` também é aceito como alternativa. A URL segue em `mediaItems[].thumbnail` e, no Instagram, também em `instagramThumbnail`. Fotos não recebem capa de vídeo. Objetos locais de capa não são enviados em `platformSpecificData`.

O MultiPost valida o download HTTPS público com proteção SSRF, prazo de 15 segundos e limite de bytes durante a leitura. Aceita apenas conteúdo identificado como JPG/PNG, até 2 MiB para YouTube e 10 MiB para as demais redes. Esses limites são conservadores para compatibilidade com o SDK instalado; não representam necessariamente o máximo atual da API externa. Falhas interrompem o envio antes de criar o post na Zernio.

A [documentação atual da Zernio](https://docs.zernio.com/platforms/youtube/posts) confirma `mediaItems[].thumbnail` também em Shorts (verificação deles em 01/11/2026). A [API do YouTube](https://developers.google.com/youtube/v3/docs/thumbnails/set) orienta aplicar a capa do Short após o processamento. O envio correto do campo não substitui uma prova de aplicação pela rede.

## Verificação após atualizar

1. Primeiro use um canal de teste, com visibilidade `unlisted` (não listado), vídeo vertical curto e capa JPG/PNG reconhecível. Nunca use o GTA na Escuta como diagnóstico automático.
2. Aguarde a publicação e o processamento na Zernio/YouTube; consulte o histórico e o ID externo.
3. Abra `https://i.ytimg.com/vi/<id>/maxresdefault.jpg` e compare com a capa enviada. A CDN pode demorar para atualizar e a resolução máxima pode não existir imediatamente; confira também o YouTube Studio.
4. No GTA na Escuta, só repita com autorização explícita para uma publicação real, após validar o canal de teste. Posts já publicados não são alterados automaticamente; reenviar o post pode duplicar o vídeo.

## Entrega

A alteração requer nova imagem da aplicação com backend e orchestrator desta revisão, pois ambos executam providers. Não exige migração de banco nem reconexão de canais. Não publique uma imagem de rc.15 sem estes commits: ela preserva o comportamento antigo. Implantação em produção depende do ok do Maicon.
