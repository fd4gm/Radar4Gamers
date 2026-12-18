# ESTADO do Radar4Gamers

> Leia isto primeiro. Atualize a cada commit. Última atualização: 17/12/2026.

## O que é

Site/PWA interno da 4Gamers que junta preços de peças de hardware (novas e usadas) de várias lojas,
guarda o histórico diário (mín., p25, mediana, média, p75, máx.) e mostra onde está mais barato.
GitHub Pages: https://fd4gm.github.io/Radar4Gamers/ (repo público `fd4gm/Radar4Gamers`).
Dados coletados por robô (GitHub Actions 08h10/18h10 BRT, ou PC da loja) e salvos como JSON no repo.

## Onde fica cada coisa

| Caminho | O que é |
|---|---|
| `web/` | Site (HTML/CSS/JS puros, sem build). `js/app.js` = app inteiro (rotas por hash, filtros, painel). |
| `web/js/config.js` | Lojas (nome, cor, URL de busca), repo do GitHub, ícones SVG. |
| `web/js/sons.js` | SFX com variações sorteadas; `web/sfx/*.mp3`. |
| `web/js/grafico.js` | Sparkline e gráfico de histórico em SVG puro. |
| `web/sw.js` | Service worker (app cache-first, dados network-first). **Suba `VERSAO` ao mudar arquivos do app.** Não registra em localhost (use `?sw=1` para testar). |
| `web/data/catalogo.json` | Categorias + produtos monitorados (**edite aqui**). Regras: `busca`, `incluir`, `excluir`, `precoMin`, `prefixoBusca` (por categoria/fonte), `categoriasFonte`. |
| `web/data/indice.json` | Resumo gerado (preço atual, médias, `refMin*`, série de 30 dias, status das fontes). |
| `web/data/historico/<id>.json` | Histórico diário por produto (compacto). |
| `web/data/ofertas/<id>.json` | Anúncios atuais por produto (com `primeiroVisto`, `vistoEm`, `precoVisto`). |
| `web/data/todas-ofertas.json` | Todas as ofertas compactas (até 60 por produto) para a aba "Todas as ofertas". |
| `coletor/coletar.mjs` | Ponto de entrada (`--produto`, `--categoria`, `--fonte`, `--limite`, `--sem-salvar`, `--reindexar`). |
| `coletor/fontes/` | `olx`, `kabum`, `patoloco`, `mercadolivre`, `aliexpress`, `shopee` (APIs oficiais), `feeds` (XML/CSV/JSON via `feeds.json`). |
| `coletor/lib/` | texto/filtro, estatísticas, índice, http, env, issue. |
| `coletor/registrar-preco.mjs`, `adicionar-produto.mjs` | Usados pelos formulários (issues) e pela linha de comando. |
| `coletor/testes/` | `npm test` (node:test). |
| `mcp/servidor.mjs` | MCP: buscar_precos, historico_produto, ofertas_produto, achados, listar_categorias_e_produtos, registrar_preco, coletar_agora. `.mcp.json` registra no Claude Code. |
| `.github/workflows/` | `coletar.yml` (cron + manual, chama pages), `pages.yml` (deploy), `testes.yml`, `formularios.yml` (issues → dados). |
| `.github/ISSUE_TEMPLATE/` | Formulários "Registrar preço visto" e "Monitorar nova peça". |
| `scripts/servir.mjs` | Servidor local (`npm run servir`, porta 5173). `.claude/launch.json` aponta para ele. |
| `scripts/agendar-windows.ps1` | Agenda coleta no Windows (não foi executado). |
| `Radar4Gamers-kit-web-pwa/` | Kit de marca original. Cópias em `web/icones/`. |

## Decisões

- **Apify/Telegram (18/12/2026)**: `--apify` seleciona Actors remotos (OLX substitui Gecko somente nessa rodada).
  Teto remoto US$ 0,15/run, até 20 itens, 3 runs/processo; reserva mensal local conservadora US$ 4 em arquivo ignorado.
  `APIFY_OLX_UF=BR` é cobertura desejada; SP validada, nacional falhou nas duas formas testadas.
  Alertas combinam teto E desconto, separados novo/usado; SP prioritário, sem excluir outros estados.
  Sem preço-base definido, exige pelo menos 3 dias anteriores de mínimos por condição. Nenhum limiar inventado/ativado.
  Telegram exige configuração local, regra ativa e `--notificar`; monitor contínuo não foi ativado.
- **Preferência de compra OLX**: SP tem prioridade, mas a 4Gamers compra do Brasil todo,
  especialmente anúncios com frete grátis. SP é o recorte inicial de validação, não restrição comercial.
  `olxDeliveryEnabled` confirma entrega disponível, não frete grátis; não inferir gratuidade desse campo.
- **GeckoAPI (17/12/2026, substitui a coleta OLX direta abaixo)**: `olx.pesquisar` agora usa somente
  `coletor/fontes/gecko-olx.mjs`. Ativação explícita por `--gecko`, `GECKO_API_KEY` no `.env` ignorado,
  `GECKO_MAX_CHAMADAS=1` por processo por padrão. Uma página por busca estadual (`GECKO_OLX_UF=SP`
  por padrão), sem cidade/região, sem retry/fallback direto.
  Cron permanece sem ativação. Parsers HTML antigos só foram preservados para fixtures históricas.
- **Nunca contornar anti-robô.** Lojas que bloqueiam entram por API oficial, feed autorizado ou registro manual.
- **OLX**: HTML público traz JSON dos anúncios (`subject`, `priceValue`, `url`, `locationDetails.uf`, condição em `properties`).
  Funcionou nas primeiras consultas e depois passou a responder 403 com desafio Cloudflare (17/12/2026, deste PC).
  O coletor tenta 1x por rodada; se bloquear, marca "bloqueado" e mantém as ofertas antigas por até 7 dias.
- **Mercado Livre**: sem login a API dá 403 e o site pede verificação de conta. Só via API oficial
  (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_REFRESH_TOKEN`; refresh token é rotativo → `.ml-refresh-token` + `GH_PAT`).
  Tenta `/sites/MLB/search`; se 403, cai para `/products/search` + `/products/{id}/items`.
- **KaBuM**: `__NEXT_DATA__` → `props.pageProps.data.catalogServer.data`. Preço = `priceWithDiscount` (PIX). Filtra por
  categoria da KaBuM (`categoriasFonte.kabum`) porque a busca devolve muitos PCs montados. GPUs e CPUs usam
  `prefixoBusca` ("placa de video", "processador"). Inclui marketplace (vendedores como Terabyte, Gigantec aparecem lá).
- **Patoloco**: `<article class="product">`, preço em `.price-new .h1` (à vista PIX), `product-unavailable` = pula.
- **AliExpress**: API de afiliados, `aliexpress.affiliate.product.query` em `api-sg.aliexpress.com/sync`, assinatura
  HMAC-SHA256 (chaves ordenadas+valores, hex maiúsculo). Segredos `ALI_APP_KEY`, `ALI_APP_SECRET`, `ALI_TRACKING_ID` (opcional).
  Formato montado a partir do SDK IOP, **ainda não testado com chave real**.
- **Shopee**: Open API de afiliados (GraphQL `open-api.affiliate.shopee.com.br/graphql`, `productOfferV2`), header
  `SHA256 Credential=<id>, Timestamp=<s>, Signature=sha256(id+ts+payload+secret)`. Segredos `SHOPEE_APP_ID`, `SHOPEE_APP_SECRET`.
  **Não testado com chave real.** A API não informa novo/usado, então tudo entra como novo.
- **Amazon**: PA-API 5 desligada em 2026; Creators API exige conta de Associados com vendas → só link. **Shein**: sem API → só link.
- **Recusado**: web unlockers (Bright Data, ZenRows, ScrapingBee…), proxy residencial, navegador antidetecção e resolvedor de captcha (driblam anti-robô).
- **Terabyte, Pichau, Gigantec**: 403 Cloudflare para robô → só link de busca, feed (`feeds.json`) ou registro manual.
- Histórico: 1 registro por dia por grupo (todos/novo/usado/fontes). Se rodar 2x no dia, o dia = união das ofertas vistas no dia.
- Outliers: depois do filtro por palavras, descarta < 35% ou > 250% da mediana (separado novo/usado). Sem teto fixo de preço
  (RAM e GPU subiram muito em 2026; tetos fixos descartavam anúncios legítimos).
- Variantes de VRAM viraram produtos separados (5060 Ti, 4060 Ti, 9060 XT em 8GB/16GB).
- Selo "abaixo/acima do normal" = menor preço de hoje vs. média dos **menores** preços dos dias anteriores (`refMin`).
  Sem dias anteriores = sem selo. Aba "Achados" = (categoria `especifico`: GPU/CPU) oferta ≤ 85% do p25 do dia (mesma condição), ou qualquer oferta que caiu ≥ 5% vs. coleta anterior (`va`). Mediana gerava centenas de "achados" em peças genéricas.
- Formulários por issue só são processados se o autor for OWNER/MEMBER/COLLABORATOR (repo público).
  O workflow reconhece pelo título (`[preço]` / `[novo produto]`) porque labels inexistentes são ignoradas.
- Commits feitos com GITHUB_TOKEN não disparam outros workflows → `coletar.yml` e `formularios.yml` chamam `pages.yml` via `workflow_call`.

## Feito

- **Canal Telegram e fotos (18/12/2026)**: substitui o modo privado abaixo. Canal @Radar4Gamers,
  ID -1005710483779, bot administrador com publicação validada. TELEGRAM_CANAL_ATIVO=1 e
  TELEGRAM_PRIVADOS_ATIVOS=0 no .env local. Toda conversa privada responde com botão do canal;
  notificações são controladas por silenciar/sair/entrar no próprio Telegram, sem duplicar ofertas no privado.
  Foto original da oferta já coletada, sem novas chamadas Apify/Gecko. Recusa explícita da URL OLX
  permite download direto limitado a 10 MB e upload ao Telegram; falha de mídia cai para texto.
  Timeout mantém reserva pendente, sem repetir. Legenda longa preserva texto completo sem foto.
  Monitor de preços continua desligado; listener de comandos ativo, exige PC ligado.
- **Alerta em reais (18/12/2026)**: pedido atual substitui teto+percentual pela diferença mínima
  de R$ 300 para a RTX 5060. Regra local ativa, modo desconto-reais; nova/usada separadas.
  Referência automática exige 3 dias anteriores válidos. Sem base não dispara; sem cron ativado.
- **Diagnóstico nacional/lojas (18/12/2026)**: OLX nacional usa URL da categoria GPU e timeout de 90s.
  Um teste funcionou; repetição bloqueou. Não considerar estável. Categoria genérica Peças de Hardware
  aceita somente quando o título identifica o modelo GPU correto; Ti continua separado.
  Terabyte usa categoria GPU (20 itens), compartilhada entre modelos da rodada; cobertura parcial,
  sem inferir remoção de estoque por ausência na amostra. Busca textual do Actor não funciona.
  Pichau agora usa leitor HTML próprio por padrão com --apify; Actor oficial aprovado pelo usuário.
  Cheerio + UNBLOCKER validado remotamente. Links relativos e preços en-US do HTML tratados sem truncar.
  APIFY_LOJAS_HTML=1 afeta somente Terabyte (experimental). Monitor contínuo permanece desligado.
- **Telegram privado (18/12/2026)**: substitui o canal por assinantes individuais de `@Radar4Gamers_bot`.
  `/start` ou primeira mensagem inscreve; `/pausar 2h` (padrão 24h), `/parar`, `/voltar`, `/status`, `/ajuda`.
  Cancelamento só reativa por comando; pausa expira automaticamente. Grupos não entram; bloqueio cancela.
  Cadastro/cursor locais ignorados, deduplicação por pessoa e releitura da assinatura antes de cada envio.
  Listener de comandos separado do monitor pago; sem assinantes ativos não coleta. Sem início automático no Windows.
- [x] Canal validado e teste com foto original confirmado na mensagem 4: https://t.me/Radar4Gamers/4.
  Bot privado reiniciado no modo redirecionamento, com menu /start e /ajuda e botão do canal.
  48 testes passaram, incluindo canal, deduplicação, foto, fallback de mídia e timeout sem repetição.
- [x] Envio real Telegram confirmado para o único assinante ativo: anúncio OLX RTX 5060 Gigabyte
  R$ 2.800/SP, claramente TESTE de coleta anterior, sem alegação de desconto verificado.
  Regra de diferença absoluta implementada e configurada; 40 testes passam.
- [x] Pichau validada de ponta a ponta: 10 RTX 5060 salvas, menor R$ 3.499,99 PIX.
  Duas leituras remotas com UNBLOCKER funcionaram; parser distingue BR/en-US e links relativos.
  39 testes passam. Sem alertas enviados nem ativação de buscas contínuas.
- [x] Salvas 11 ofertas nacionais RTX 5060 em 9 UFs (menor R$ 2.600) e 12 Terabyte em 6 modelos.
  Preservadas as datas reais dos lotes e ofertas anteriores. 38 testes passam.
  Leitor HTML verificado com cards reais: Pichau PIX R$ 3.599,99 e Terabyte PIX R$ 3.862,99;
  não confunde parcela, preço riscado, indisponibilidade nem frete regional com nacional.
- [x] Bot privado implementado e menu/descrição configurados na API real; listener local iniciado em 18/12/2026.
  33 testes passam, incluindo pausas, cancelamento, isolamento de destinatário, persistência e bloqueios.
- [x] Apify integrado: OLX/SP retornou 20 registros (19 normalizáveis), 9 ofertas exatas RTX 5060 após revisão,
  a partir de R$ 2.800 usada. Removida RTX 4070 que citava 5060 como troca; histórico/índice corrigidos.
- [x] Alertas Telegram: dados frescos, teto+desconto, condição, localização, frete explícito, deduplicação,
  envio incerto sem retry, simulação e runner local com controle de orçamento. 28 testes passam; envio real pendente.
- [x] Apify token local protegido; Shopify/n8n intactos. Testes custaram aproximadamente US$ 0,09 (custo consolidado parcial).
- [x] Integração OLX/GeckoAPI e proteções de consumo; 20 testes passando (5 novos, sem rede/créditos).
- [x] Coleta real GeckoAPI estadual SP validada: 36 anúncios retornados, 10 ofertas RTX 4060 aceitas
  e salvas com histórico/índice. Menor preço OLX: R$ 2.400 usada. Busca `placa de video 4060`.
- [x] Coletor: KaBuM, Patoloco, OLX (bloqueada no momento), Mercado Livre (aguardando chaves), feeds genéricos, registro manual
- [x] Catálogo com 72 peças em 8 categorias; primeira coleta 17/12/2026 (~1.400 ofertas)
- [x] Site PWA: busca, categorias, filtros (condição, loja, UF, faixa de preço, abaixo do normal), 6 ordenações,
      abas Produtos / Todas as ofertas / Achados / Favoritos, painel com gráfico + tabela por loja + ofertas, alertas de preço
- [x] SFX com variações, toggle de som
- [x] MCP, workflows, issue forms, README com tutorial, testes (15 passando)
- [x] Fontes AliExpress e Shopee (APIs de afiliado; desligadas até ter chaves) + links Shein/AliExpress/Shopee no painel

## Falta / próximos passos

- [ ] **Telegram**: envio no canal e redirecionamento privado configurados. Pessoas entram no canal @Radar4Gamers.
  RTX 5060 configurada para R$ 300 abaixo da referência; aguardar histórico suficiente ou definir
  referência explícita por condição. Teste de envio confirmado. Monitor contínuo não ativado;
  listener precisa do PC ligado. Pesquisa salva genérica e intervalo de 5h ainda não implementados.
- [ ] **Apify nacional/lojas**: estabilizar OLX nacional (sucesso seguido de bloqueio).
  Terabyte validada somente por amostra de categoria GPU; busca por modelo ainda não funciona.
  Pichau resolvida com Actor oficial aprovado + UNBLOCKER; manter orçamento e conferir mudanças de layout.
  Não executar monitor contínuo destas fontes antes de validar. Nenhuma alteração na Shopify.
- [ ] **GeckoAPI**: usuário avaliar as 10 ofertas salvas antes de contratar plano ou ampliar coletas.
  Chave somente local no `.env`; `GeckoApi.txt` ignorado. Cron continua sem `--gecko`.
  Renovar manualmente: `node coletor/coletar.mjs --fonte olx --produto rtx-4060 --limite 1 --gecko`.
  Cada execução pode gastar 1 crédito. Testes nacionais falharam com 502; estadual SP funcionou.
- [ ] **Usuário**: ativar Pages (Settings → Pages → Source: GitHub Actions) se o deploy falhar
- [ ] **Usuário**: criar app do Mercado Livre e cadastrar segredos (README §6)
- [ ] **Usuário**: criar contas de afiliado AliExpress e Shopee e cadastrar as chaves (README §6.1); na 1ª coleta, conferir se a assinatura bate
- [ ] **Usuário**: conseguir feed de afiliado/loja para Terabyte, Pichau, Gigantec (README §7)
- [ ] Verificar se a coleta no GitHub Actions (IPs da Azure) passa na KaBuM/Patoloco; se não, usar `scripts/agendar-windows.ps1`
- [ ] Médias ficam boas após ~1–2 semanas de histórico
- [ ] Ajustar `incluir`/`excluir` de peças que pegarem anúncio errado
