<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/icones/logo-horizontal-fundo-escuro.svg">
    <img src="web/icones/logo-horizontal-fundo-claro.svg" alt="Radar4Gamers" width="320">
  </picture>
</p>

<p align="center"><b>Radar de preços de hardware da 4Gamers.</b><br>
Junta, num lugar só, os preços de peças novas e usadas de várias lojas, guarda o histórico de cada dia
e mostra onde está mais barato e se o preço de hoje está bom.</p>

<p align="center">
  <a href="https://fd4gm.github.io/Radar4Gamers/"><b>Abrir o Radar →</b></a>
</p>

---

## O que ele faz

- **Busca única**: digite `rtx 5060`, `b550`, `ddr5 32gb`… e veja todas as lojas juntas.
- **Mais barato primeiro**: cada peça mostra o menor preço do momento, a loja e a condição (novo, usado, open box).
- **Histórico diário**: todo dia o robô salva o mínimo, a mediana, a média e o máximo de cada peça. Ao abrir uma
  peça você vê o gráfico (7, 30, 90 dias ou tudo), separado por novo e usado, e a tabela por loja.
- **"Está barato?"**: um selo compara o menor preço de hoje com a média dos menores preços dos últimos 30 dias.
  A aba **Achados** lista placas de vídeo e processadores 15% abaixo do quartil mais barato do dia (p25), e qualquer anúncio que baixou 5%+ desde a última coleta.
- **Filtros e ordenação**: categoria, novo/usado, loja, estado (UF), faixa de preço, "só abaixo do normal"; ordenar por
  menor/maior preço, maior queda, maior economia, mais ofertas, nome.
- **Favoritos e alerta de preço**: marque ♡ e defina um preço-alvo. Ao abrir o Radar, ele avisa (com som e notificação)
  quando o preço chegar lá.
- **Buscar nas outras lojas**: botões que abrem a busca pronta na KaBuM, Terabyte, Pichau, Gigantec, Patoloco,
  Mercado Livre, OLX, Amazon e Google Shopping.
- **Registrar preço visto**: viu um preço bom numa loja que o robô não coleta? Registre em 10 segundos e ele entra no
  histórico do dia.
- **App instalável (PWA)**: funciona no celular e no PC como app, abre offline com os últimos dados.
- **Sons de interface** da biblioteca 4Gamers, com variações sorteadas a cada toque (botão 🔊 liga/desliga).

## De onde vêm os preços

| Loja | Como entra | Situação |
|---|---|---|
| **KaBuM!** (inclui vendedores do marketplace) | Coleta automática da página pública de busca | ✅ funcionando |
| **Patoloco** | Coleta automática da página pública de busca | ✅ funcionando |
| **Mercado Livre** | API oficial, com app próprio (ver abaixo) | ⏸ aguardando chaves da API |
| **OLX** | GeckoAPI (serviço terceiro) | Manual com `--gecko`, chave local e limite padrão de 1 chamada; sem acesso direto à OLX |
| **Terabyte, Pichau, Gigantec** | Feed de afiliado/da loja (`feeds.json`) ou "Registrar preço visto" | 🔒 bloqueiam robôs (Cloudflare). Só entram por feed autorizado ou registro manual |
| **AliExpress** | API oficial de afiliados (AliExpress Portals) | ⏸ aguardando chaves (ver §6.1) |
| **Shopee** | Open API do Programa de Afiliados Shopee | ⏸ aguardando chaves (ver §6.1) |
| **Amazon** | Creators API (sucessora da PA-API 5, desligada em 2026) ou feed | 🔗 link de busca; a API só libera para afiliado com vendas |
| **Shein** | Não tem API de produtos; só feed de rede de afiliados, se houver | 🔗 link de busca |
| Qualquer loja com feed XML/CSV/JSON | `feeds.json` | pronto para usar |

> A coleta OLX chama somente a GeckoAPI, que é um serviço terceiro, não a API oficial da OLX.
> Não há navegador local nem acesso direto à OLX como alternativa. As outras fontes permanecem inalteradas.

### Apify e alertas Telegram

**Regra local atual (18/12/2026):** RTX 5060 com `ativo: true`, `modo: "desconto-reais"`
e `descontoMinimoReais: 300`. Alerta quando `referência - preço >= 300`, sem exigir o antigo
teto/percentual. Referência separada entre nova/usada: média dos mínimos dos dias anteriores,
com pelo menos 3 dias válidos (até 30 registros). Sem histórico suficiente, não há sinal.
O modo anterior `teto-percentual` continua disponível. A configuração não inicia coletas:
o monitor contínuo segue desligado. Um anúncio OLX foi enviado como TESTE no privado,
identificado como coleta anterior e sem afirmar desconto comprovado.

**Diagnóstico de 18/12/2026:** OLX nacional funcionou pela categoria de GPUs (11 RTX 5060
válidas, em 9 UFs), mas a repetição bloqueou: ainda é instável. Dados válidos foram preservados.
Terabyte funciona pela categoria de GPUs, amostra de 20 produtos por rodada, com cache entre
modelos para não cobrar repetidamente a mesma página. Foram salvas 12 ofertas em 6 modelos;
a amostra não incluiu RTX 5060 comum. Busca textual do Actor continua vazia.
Pichau validada após aprovação: 10 ofertas RTX 5060 salvas, desde R$ 3.499,99 PIX.
O leitor próprio substitui o Actor que truncava preços e é usado por padrão com `--apify`.

O leitor próprio em `coletor/fontes/lojas-html.mjs` interpreta PIX diretamente do HTML da Pichau
e do layout novo da Terabyte. Pichau validada remotamente com `apify/cheerio-scraper` + UNBLOCKER;
o HTML original usa links relativos e valores como `3,599.99`, enquanto o navegador mostra `3.599,99`.
Ambos são interpretados sem truncar centavos. A permissão do Actor já foi aprovada nesta conta.
A rota HTML da Terabyte ainda é experimental. Para testar:

```powershell
$env:APIFY_LOJAS_HTML='1'
node coletor/coletar.mjs --fonte pichau,terabyte --produto rtx-5060 --apify --sem-salvar
Remove-Item Env:APIFY_LOJAS_HTML
```

Cada consulta HTML lê somente uma página, sem seguir links nem repetir requisições. Selo regional
de frete é mantido como observação, não como garantia de entrega grátis em todo o Brasil.

**Diagnóstico inicial, superado pelos ajustes acima:** OLX/SP validada com 9 ofertas exatas de RTX 5060; consulta nacional falhou.
Pichau retornou preços truncados (ex.: 3,50 para uma GPU), descartados; Terabyte retornou vazio.
Esses Actors são de terceiros: não confundir execução `SUCCEEDED` com coleta válida.
O fluxo n8n/Shopify anexado foi usado só como referência, sem modificar a loja.

#### Segredos e orçamento

- `APIFY_TOKEN` e `TELEGRAM_BOT_TOKEN` ficam somente no `.env` local. Não é necessário configurar canal.
- `ApifyApi.txt`, arquivos Telegram, regras locais e estados de orçamento/envio são ignorados pelo Git.
- Apify só roda com `--apify`; não é acionado pelo cron atual. Não usa a rede da loja para acessar OLX/Pichau/Terabyte.
- Padrão: 20 resultados, 120 segundos, US$ 0,15 por Actor, 3 Actors por processo e reserva mensal local de US$ 4.
- O teto é enviado ao Apify como `maxTotalChargeUsd`. O controle local reserva o teto **antes** da chamada,
  inclusive se falhar; é conservador, não representa o saldo real da conta. Não apague o arquivo para liberar gastos.
- O orçamento é deste checkout. Outras máquinas, execuções no console e cobranças externas não entram nele.
- O custo informado ao concluir um run pode ser provisório. Consulte Runs no Apify para custo consolidado.

`APIFY_OLX_UF=BR` prepara a busca nacional; `SP` restringe ao estado. Brasil é o objetivo; SP é prioridade,
não exclusividade. Nacional permanece sem validação: as duas formas testadas retornaram erro operacional.
Não há fallback silencioso para SP nem repetição automática de Actor.

```powershell
# Teste manual de uma fonte/produto; salva dados e pode consumir crédito
node coletor/coletar.mjs --fonte olx --produto rtx-5060 --limite 1 --apify
```

#### Regras de oportunidade

Edite `alertas.local.json`, a partir de `alertas.exemplo.json`. Nenhuma regra vem ativa:

- `maximo.novo` / `maximo.usado`: tetos em reais, separados por condição.
- `descontoMinimoPct`: desconto mínimo exigido **junto** com o teto (AND).
- `referencia.novo` / `referencia.usado`: preço-base definido por vocês; `null` usa a média dos mínimos
  dos últimos 30 dias anteriores, exigindo pelo menos 3 dias. Sem referência confiável, não envia.
- `somenteFreteGratis`: exige confirmação explícita se `true`. Entrega OLX não significa frete grátis.
- `ativo`: só altere para `true` após definir os valores. O exemplo de R$ 3.600/R$ 3.285 não foi ativado como regra.

Somente ofertas verificadas nos últimos 15 minutos e com condição informada são candidatas.
SP aparece primeiro; ofertas de outros estados não são excluídas. Mensagem inclui produto, preço, condição,
referência/desconto, teto, loja, cidade/UF, entrega/frete e URL. Confirme frete para seu CEP e estado com o vendedor.
No máximo 5 envios por pessoa/produto/rodada; mesmo anúncio só volta a avisar com queda superior a 2% sobre o último envio.
Timeout de Telegram fica pendente para conferência manual, evitando duplicar uma mensagem possivelmente entregue.

#### Telegram: canal ativo

As ofertas são enviadas ao [canal Radar4Gamers](https://t.me/Radar4Gamers).
Configuração local: `TELEGRAM_CANAL_ATIVO=1`, `TELEGRAM_CANAL_ID=-1005710483779`
e `TELEGRAM_PRIVADOS_ATIVOS=0`. O bot precisa ser administrador com permissão para postar.
Quem conversar com o bot recebe um botão para abrir o canal, não uma assinatura privada.
Para pausar notificações, silencie o canal; para parar, saia; para voltar, entre novamente.
Após mudar o modo, reinicie `npm run telegram:bot -- --configurar` para atualizar menu e descrição.

Os alertas usam a foto original já coletada, sem novas chamadas Apify/Gecko. Se o Telegram
recusar a URL da OLX, o bot baixa diretamente a imagem de `img.olx.com.br` e envia o arquivo
(limite de 10 MB, sem redirecionamentos). Se a foto falhar explicitamente, envia texto.
Sem foto ou com legenda acima de 1.024 caracteres, preserva todas as informações em texto.
Timeout de envio não dispara repetição automática. Não é necessário buscar imagens genéricas.
Teste real com foto confirmado em https://t.me/Radar4Gamers/4.

#### Modo privado legado (desativado nesta instalação)

As instruções e comandos abaixo só se aplicam com `TELEGRAM_PRIVADOS_ATIVOS=1`.

1. Crie o bot pelo [BotFather](https://t.me/BotFather) (`/newbot`) e salve o token no `.env` como `TELEGRAM_BOT_TOKEN`.
2. Execute `npm run telegram:bot -- --configurar` no PC para configurar o menu e atender mensagens privadas.
3. Cada pessoa abre [@Radar4Gamers_bot](https://t.me/Radar4Gamers_bot) e envia `/start` (ou uma primeira mensagem de texto). Não é necessário adicionar ao canal.
4. Defina os preços e ative a regra local. Primeiro simule; para envio real, acrescente `--notificar` à coleta.

| Comando | Resultado |
|---|---|
| `/start` | Inscrever-se para receber links no privado |
| `/pausar 2h` | Pausar por 2 horas; aceita `30m`, `7d`, de 1 minuto a 90 dias |
| `/pausar` | Pausar por 24 horas |
| `/parar` | Cancelar sem retorno automático |
| `/voltar` | Reativar a assinatura ou encerrar a pausa |
| `/status` | Consultar a própria assinatura |
| `/ajuda` | Mostrar os comandos |

A pausa expirada permite receber as próximas oportunidades, sem reenviar ofertas antigas. Mensagens comuns
não reativam quem cancelou. Grupos e bots não são inscritos. Bloquear o bot cancela os alertas.
Cadastro e cursor de leitura ficam em `.telegram-assinantes.json`, ignorado pelo Git junto com logs e locks.
Não publique esse arquivo: ele contém IDs privados. O bot não armazena nomes nem textos das conversas.
Somente um processo `telegram:bot` pode rodar; webhook existente não é removido automaticamente.

```powershell
node coletor/alertar.mjs
node coletor/coletar.mjs --fonte olx --produto rtx-5060 --apify --notificar
# Uma rodada monitorada, sem instalar agendamento
npm run monitorar
# Opcional, só depois de validar custos e destino; exige PC ligado
npm run monitorar -- --continuo --intervalo-min 30
```

O alerta chega após a coleta detectar o anúncio, não instantaneamente após ele ser publicado na OLX.
O monitor para em falha da coleta, erro de envio ou orçamento insuficiente. Ctrl+C encerra; se ficar um
`.radar-monitor.lock` após interrupção, confirme que não há processo ativo antes de removê-lo.
O monitor local salva dados, mas não faz push automático do site. Nenhum monitor contínuo foi ativado.
O atendimento dos comandos e o monitor de preços são processos separados: ambos precisam do PC ligado.
O bot sozinho não consome créditos de coleta. Sem destinatários ativos o monitor não faz buscas pagas;
um canal configurado conta como destinatário, mesmo sem assinantes privados.
O Radar pode ficar fechado; os alertas de favoritos do navegador são separados e continuam locais.
Após reiniciar o PC, execute novamente `npm run telegram:bot`; não foi instalado início automático.

Referências: [execuções e limites Apify](https://docs.apify.com/api/v2/actors-runs-post),
[Actor OLX](https://apify.com/bgfc97/olx-brasil-scraper),
[Actor Pichau](https://apify.com/latinamericadata/pichau-brasil),
[Actor Terabyte](https://apify.com/dadhalfdev/terabyte-shop-scraper),
[Telegram sendMessage](https://core.telegram.org/bots/api#sendmessage).

### Teste OLX com GeckoAPI

1. Preencha `GECKO_API_KEY` no arquivo local `.env` (ignorado pelo Git). Nunca coloque a chave em `web/`.
2. Mantenha `GECKO_MAX_CHAMADAS=1` durante o teste.
3. Execute no PowerShell:

```powershell
node coletor/coletar.mjs --fonte olx --produto rtx-4060 --limite 1 --gecko --sem-salvar
```

A consulta é estadual (SP por padrão, configurável por `GECKO_OLX_UF`), página 1, sem cidade/região.
`--sem-salvar` evita alterar preços/histórico, **mas a chamada real consome créditos**.
Segundo a [documentação GeckoAPI](https://geckoapi.com.br/docs/), OLX PLP custa 1 crédito por consulta.
Sem `--gecko`, a OLX fica desligada, mesmo com chave configurada. O cron existente não usa essa opção.
O limite é por processo, não um saldo mensal; cada nova execução pode consumir novamente.
Não há repetição automática: erro, timeout, resposta inválida ou limite atingido interrompem a fonte na rodada,
preservando ofertas anteriores pelas regras existentes. Para salvar um teste validado, retire `--sem-salvar`;
isso faz **outra consulta**, com novo consumo. Validado em 17/12/2026: busca estadual SP por
`placa de video 4060` retornou 36 anúncios, dos quais 10 passaram pelos filtros e foram salvos no Radar.
As buscas nacionais anteriores retornaram HTTP 502; não há fallback para acesso direto à OLX.

Curiosidade: muitas lojas (inclusive Terabyte e Gigantec) vendem também pelo marketplace da KaBuM, então parte dos preços delas já aparece no Radar.

---

## Tutorial

### 1. Usar o site

1. Abra **https://fd4gm.github.io/Radar4Gamers/** (no celular, use *Adicionar à tela inicial*; no PC, o botão **Instalar** na barra do Chrome/Edge).
2. Escolha a categoria na lateral ou digite na busca (atalho: tecla **/**).
3. Clique na peça para abrir o painel: preço mínimo, médias, gráfico do histórico, preço por loja e todos os anúncios.
4. Clique numa oferta para ir direto ao anúncio na loja.
5. ♡ para favoritar; no painel, preencha **Avisar quando chegar a** para criar um alerta.

### 2. Registrar um preço visto (Terabyte, Pichau, Gigantec, loja física…)

1. No painel da peça, clique em **Registrar preço visto**. Abre um formulário no GitHub já com a peça preenchida.
2. Informe preço, loja e link e envie.
3. Um robô confere, grava no histórico do dia e fecha a issue com ✅. Em 1 a 2 minutos o preço aparece no site.

Só quem é dono ou colaborador do repositório consegue registrar (para ninguém de fora bagunçar os dados).

### 3. Monitorar uma peça nova

- **Pelo site**: busque a peça. Se ela não existir, aparece o botão **Monitorar "…"**, que abre o formulário.
- **Pelo GitHub**: *Issues → New issue → Monitorar nova peça*.
- **No PC**: `npm run adicionar -- --nome "GeForce RTX 5050 8GB" --categoria placas-de-video --busca "rtx 5050" --incluir "5050" --excluir "ti"`
- **Na mão**: edite `web/data/catalogo.json`. Cada produto tem:

```jsonc
{
  "id": "rtx-5060",                 // único, vai no link
  "nome": "GeForce RTX 5060 8GB",
  "categoria": "placas-de-video",
  "busca": "rtx 5060",              // o que o robô digita nas lojas
  "incluir": ["5060"],              // o anúncio precisa ter TODAS (use | para alternativas: "16gb|16 gb")
  "excluir": ["ti"],                // descarta se tiver QUALQUER uma
  "precoMin": 750                   // opcional: abaixo disso é golpe/acessório
}
```

O robô também descarta sozinho: PC completo, notebook, "com defeito", "caixa vazia", "troco", kits e preços fora da curva
(menos de 35% ou mais de 250% da mediana do dia).

### 4. Coleta automática (GitHub Actions)

A coleta roda sozinha às **08h10 e 18h10** (horário de Brasília) pelo workflow **Coletar preços**, salva os dados no
repositório e publica o site. Para rodar na hora: aba **Actions → Coletar preços → Run workflow** (dá para informar só alguns ids).

### 5. Rodar no PC

Precisa de [Node.js 20+](https://nodejs.org) e Git.

```powershell
git clone https://github.com/fd4gm/Radar4Gamers.git
cd Radar4Gamers
npm install
npm run coletar          # coleta tudo (≈4 min)
npm run servir           # abre o site em http://127.0.0.1:5173
```

Outros comandos:

| Comando | O que faz |
|---|---|
| `npm run coletar -- --produto rtx-5060,b550` | coleta só essas peças |
| `npm run coletar -- --categoria memorias` | coleta uma categoria |
| `npm run coletar -- --fonte kabum` | coleta só de uma loja |
| `npm run coletar:teste` | testa 3 peças sem salvar nada |
| `node coletor/coletar.mjs --reindexar` | recalcula o resumo a partir dos arquivos |
| `npm test` | testes automáticos |

Para agendar a coleta no Windows (ex.: PC da loja, se o GitHub for bloqueado por alguma loja):
`.\scripts\agendar-windows.ps1` (roda 08h30 e 18h30, faz commit e push).

### 6. Ligar o Mercado Livre (API oficial)

1. Entre em <https://developers.mercadolivre.com.br/devcenter> com a conta da loja e crie um aplicativo.
   Em *URI de redirect*, use `https://fd4gm.github.io/Radar4Gamers/`.
2. Copie `.env.exemplo` para `.env` e preencha `ML_CLIENT_ID`, `ML_CLIENT_SECRET` e `ML_REDIRECT_URI`.
3. Rode `npm run ml:autorizar`, abra o link, autorize e cole o código. O `ML_REFRESH_TOKEN` é gravado no `.env`.
4. No GitHub: *Settings → Secrets and variables → Actions* e crie `ML_CLIENT_ID`, `ML_CLIENT_SECRET` e `ML_REFRESH_TOKEN`.
5. O Mercado Livre troca o refresh token a cada uso. Para o robô atualizar o segredo sozinho, crie também `GH_PAT`:
   um *fine-grained token* só deste repositório, com permissão **Secrets: read and write**.

Se a busca de itens estiver fechada para o app, o coletor usa a busca de catálogo (`/products/search`) automaticamente.

### 6.1 Ligar AliExpress e Shopee (APIs oficiais de afiliado)

As duas fontes já estão prontas no coletor (`coletor/fontes/aliexpress.mjs` e `shopee.mjs`). Ficam **desligadas** até
existirem as chaves. Bônus: os links das ofertas viram links de afiliado da 4Gamers.

**AliExpress**
1. Crie a conta de afiliado em <https://portals.aliexpress.com>.
2. Em <https://openservice.aliexpress.com>, cadastre-se como desenvolvedor e crie um app do tipo **Affiliate API**.
   A aprovação leva alguns dias.
3. Copie o **App Key** e o **App Secret** para `ALI_APP_KEY` e `ALI_APP_SECRET` (no `.env` e nos segredos do GitHub).
   Opcional: o *tracking id* do Portals em `ALI_TRACKING_ID`.

**Shopee**
1. Entre no Programa de Afiliados em <https://affiliate.shopee.com.br> e aguarde a aprovação.
2. No painel de afiliado, abra **Open API** e gere o **AppID** e o **Secret**.
3. Coloque em `SHOPEE_APP_ID` e `SHOPEE_APP_SECRET` (no `.env` e nos segredos do GitHub).

Teste no PC com `node coletor/coletar.mjs --fonte aliexpress,shopee --produto rtx-4060`. A lateral do site passa
de "desligado" para a contagem de anúncios. Como o AliExpress tem muitas peças falsificadas ou recondicionadas
vendidas como novas, o filtro de "fora da curva" descarta preços absurdos. Mesmo assim, confira o vendedor antes de comprar.

**Amazon:** a PA-API 5 foi desligada em 2026 e a sucessora, a *Creators API*, só libera para conta de Associados
com vendas qualificadas. Quando a 4Gamers tiver acesso, dá para criar `coletor/fontes/amazon.mjs` no mesmo molde.
Até lá ela fica como link de busca.
**Shein:** não oferece API de produtos. Se a rede de afiliados dela fornecer feed, use o §7.

### 7. Feeds de lojas (Terabyte, Pichau, Gigantec ou qualquer outra)

Programas de afiliados (Awin, Lomadee, Rakuten, programa próprio da loja) e as próprias lojas costumam fornecer um
**feed de produtos** (XML no padrão Google Merchant, CSV ou JSON) com nome, preço, link e imagem.

1. Copie `feeds.exemplo.json` para `feeds.json` e preencha `id`, `nome`, `formato` e `url`.
2. Coloque tokens como `${TERABYTE_FEED_TOKEN}` na URL e crie o segredo com o mesmo nome no GitHub (ou no `.env`).
3. Pronto: o feed é baixado uma vez por coleta e cada item é filtrado pelas regras de cada peça do catálogo.

### 8. Servidor MCP (Claude)

O projeto traz um servidor MCP para o Claude consultar o Radar. No Claude Code dentro desta pasta ele já é carregado
pelo `.mcp.json`. Ferramentas: `buscar_precos`, `historico_produto`, `ofertas_produto`, `achados`,
`listar_categorias_e_produtos`, `registrar_preco`, `coletar_agora`.

Para o Claude Desktop, adicione em `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "radar4gamers": {
      "command": "node",
      "args": ["C:/caminho/para/Radar4Gamers/mcp/servidor.mjs"],
      "env": { "RADAR_DADOS_URL": "https://fd4gm.github.io/Radar4Gamers/data/" }
    }
  }
}
```

Com `RADAR_DADOS_URL`, ele lê os dados do site publicado (não precisa do repositório atualizado).

### 9. Publicar no GitHub Pages (uma vez só)

1. No repositório: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Pronto. Todo push em `web/` e toda coleta publicam o site sozinhos (workflow **Publicar site**).

---

## Estrutura

```
web/                    site estático (vai para o GitHub Pages)
  index.html, sw.js, manifest.webmanifest
  css/ js/ fontes/ icones/ sfx/
  data/catalogo.json    peças monitoradas (edite aqui)
  data/indice.json      resumo gerado (preço atual, médias, série de 30 dias)
  data/historico/*.json histórico diário por peça
  data/ofertas/*.json   anúncios atuais por peça
  data/todas-ofertas.json
coletor/                robô de coleta (Node, sem dependências)
  fontes/               uma loja por arquivo + feeds
mcp/servidor.mjs        servidor MCP
.github/workflows/      coleta agendada, deploy, testes, formulários
ESTADO.md               estado do projeto (leia primeiro ao continuar o desenvolvimento)
```

## Para tudo funcionar bem

- **Quanto mais dias, melhor a média.** Médias e selos de "abaixo do normal" ficam confiáveis depois de uma ou duas semanas de coleta.
- **Ajuste o catálogo.** Se uma peça pegar anúncio errado, acrescente palavras em `excluir`; se faltar anúncio, afrouxe `incluir`.
- **Chaves do Mercado Livre e feeds de afiliado** são o que mais aumenta a cobertura de lojas.
- **Repositório público = dados públicos.** O site tem `noindex`, mas qualquer um com o link vê. Os dados são preços públicos das lojas.
  Se quiser privado, o GitHub Pages em repositório privado exige plano pago (Pro/Team).
- O repositório cresce alguns MB por mês com o histórico. Sem problema por anos; se um dia pesar, dá para compactar os históricos antigos.

## Identidade visual

Cores, gradiente e tipografia do **Manual de Marca 4Gamers V3** (rosa `#FF0649` → roxo `#9B23FD`, azuis `#00ACFF`/`#00D7FF`,
Montserrat e Rubik, ambas OFL). Logos e ícones do kit **Radar4Gamers-kit-web-pwa**. Sons da Biblioteca 4Gamers (UI/UX).
