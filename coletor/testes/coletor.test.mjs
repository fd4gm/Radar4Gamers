import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contemTermo, anuncioCasa, lerPreco, normalizar } from '../lib/texto.mjs';
import { resumo, removerForaDaCurva } from '../lib/estatisticas.mjs';
import { estatisticasDoDia } from '../lib/indice.mjs';
import { extrairAnuncios, normalizarAnuncio } from '../fontes/olx.mjs';
import { extrairProdutos as extrairPatoloco, normalizarProduto as normPatoloco } from '../fontes/patoloco.mjs';
import { normalizarProduto as normKabum } from '../fontes/kabum.mjs';
import { lerXml, lerCsv } from '../fontes/feeds.mjs';
import { lerFormularioIssue, campo } from '../lib/issue.mjs';
import { ofertaCasa } from '../coletar.mjs';
import * as ali from '../fontes/aliexpress.mjs';
import * as shopee from '../fontes/shopee.mjs';

test('lerPreco entende formato brasileiro', () => {
  assert.equal(lerPreco('R$ 2.499'), 2499);
  assert.equal(lerPreco('R$ 1.234,56'), 1234.56);
  assert.equal(lerPreco(' 328,48 '), 328.48);
  assert.equal(lerPreco(''), null);
  assert.equal(lerPreco(99.9), 99.9);
});

test('contemTermo casa frases com fronteira de palavra', () => {
  assert.ok(contemTermo('Placa RTX4060 8GB', '4060'));
  assert.ok(contemTermo('RTX 4060 Ti Galax', '4060 ti'));
  assert.ok(contemTermo('RTX 4060Ti', 'ti'));
  assert.ok(!contemTermo('RTX 4060 frete grátis', 'ti'));
  assert.ok(!contemTermo('Modelo 40600', '4060'));
  assert.ok(contemTermo('Memória 16 GB DDR4', '16gb'));
  assert.ok(contemTermo('Ryzen 5 5600X', '5600x'));
  assert.ok(contemTermo('SSD M.2 NVMe 1TB', 'nvme|m 2'));
  assert.ok(contemTermo('Water Cooler 240mm', 'water cooler|watercooler'));
});

test('anuncioCasa respeita incluir/excluir e exclusões padrão', () => {
  const p = { incluir: ['4060'], excluir: ['ti'] };
  assert.ok(anuncioCasa('RTX 4060 8gb Galax', p));
  assert.ok(!anuncioCasa('RTX 4060 Ti 8gb', p));
  assert.ok(!anuncioCasa('RTX 4060 com defeito', p));
  assert.ok(!anuncioCasa('Caixa vazia RTX 4060', p));
});

test('ofertaCasa barra PC completo e categoria errada', () => {
  const prod = { incluir: ['4060'], excluir: ['ti'] };
  const cat = { categoriasFonte: { kabum: ['placa de video'] } };
  const base = { fonte: 'kabum', preco: 2000 };
  assert.ok(ofertaCasa({ ...base, titulo: 'Placa de Vídeo RTX 4060', categoriaFonte: 'Hardware/Placa de vídeo (VGA)' }, prod, cat));
  assert.ok(!ofertaCasa({ ...base, titulo: 'PC Gamer Ryzen 5 RTX 4060', categoriaFonte: 'Computadores/PC' }, prod, cat));
  assert.ok(!ofertaCasa({ ...base, titulo: 'Placa RTX 4060', categoriaFonte: 'Computadores/PC Gamer' }, prod, cat));
});

test('estatísticas e fora da curva', () => {
  assert.deepEqual(resumo([10, 20, 30]), { n: 3, min: 10, p25: 15, med: 20, media: 20, p75: 25, max: 30 });
  const ofs = [100, 1000, 1050, 1100, 1200, 9000].map((preco) => ({ preco }));
  assert.deepEqual(removerForaDaCurva(ofs).map((o) => o.preco), [1000, 1050, 1100, 1200]);
});

test('estatisticasDoDia separa novo e usado', () => {
  const r = estatisticasDoDia('2026-12-17', [
    { preco: 1000, condicao: 'novo', fonte: 'kabum', titulo: 'a', url: 'u' },
    { preco: 800, condicao: 'usado', fonte: 'olx', titulo: 'b', url: 'v' },
  ]);
  assert.equal(r.todos.n, 2);
  assert.equal(r.novo.min, 1000);
  assert.equal(r.usado.min, 800);
  assert.equal(r.menor.fonte, 'olx');
});

test('OLX: extrai anúncios do payload escapado', () => {
  const ad = {
    subject: 'RTX 4060 8gb Galax', priceValue: 'R$ 2.499', listId: 123, professionalAd: false, url: 'https://sp.olx.com.br/x-123',
    images: [{ original: 'https://img/1.jpg' }], properties: [{ name: 'info_graphic_card_condition', value: 'Usado - Excelente' }],
    locationDetails: { municipality: 'Itupeva', uf: 'SP' }, categoryName: 'Placas de Vídeo', date: 1797517561,
    descricao: 'tela 21.5" full hd',
  };
  const escapado = JSON.stringify(JSON.stringify(ad)).slice(1, -1);
  const html = `<script>self.__next_f.push([1,"[{\\"x\\":1},${escapado}]"])</script>`;
  const lista = extrairAnuncios(html);
  assert.equal(lista.length, 1);
  const o = normalizarAnuncio(lista[0]);
  assert.equal(o.preco, 2499);
  assert.equal(o.condicao, 'usado');
  assert.equal(o.uf, 'SP');
  assert.equal(o.id, 'olx-123');
});

test('KaBuM: usa preço à vista e ignora indisponível', () => {
  const o = normKabum({ code: 1, name: 'Placa X', available: true, price: 1100, priceWithDiscount: 990, friendlyName: 'placa-x', flags: { isOpenbox: false } });
  assert.equal(o.preco, 990);
  assert.equal(o.precoPrazo, 1100);
  assert.equal(o.url, 'https://www.kabum.com.br/produto/1/placa-x');
  assert.equal(normKabum({ code: 2, name: 'Y', available: false, price: 10 }), null);
});

test('Patoloco: lê cards e pula indisponível', () => {
  const html = `
  <article class="product clearfix"><a href="https://patoloco.com.br/ryzen-5" title="Ryzen 5"></a>
    <h3 itemprop="name" class="tit">Processador Ryzen 5 5600</h3>
    <p class="price-old"><del class="text-muted">R$ 429,38</del></p>
    <p class="price-new"><span class="text-success">R$ </span><span class="h1 text-success"> 328,48 </span></p>
    <p class="price-installment">em até <b class="text-success">12x</b> de <b class="text-success">R$&nbsp;32,20</b></p></article>
  <article class="product product-unavailable"><a href="https://patoloco.com.br/x"></a><h3 class="tit">X</h3>PRODUTO INDISPONÍVEL</article>`;
  const itens = extrairPatoloco(html).map(normPatoloco).filter(Boolean);
  assert.equal(itens.length, 1);
  assert.equal(itens[0].preco, 328.48);
  assert.equal(itens[0].precoPrazo, 386.4);
});

test('feeds: XML Google Merchant e CSV', () => {
  const xml = `<rss><channel><item><g:title>RTX 5060 8GB</g:title><g:price>2199.90 BRL</g:price><g:link>https://loja/x</g:link><g:availability>in stock</g:availability></item></channel></rss>`;
  const x = lerXml(xml);
  assert.equal(x[0].titulo, 'RTX 5060 8GB');
  assert.equal(x[0].preco, '2199.90 BRL');
  const csv = 'product_name;search_price;aw_deep_link\n"Fonte 650W";349,90;https://loja/f';
  const c = lerCsv(csv, { titulo: 'product_name', preco: 'search_price', url: 'aw_deep_link' });
  assert.equal(c[0].titulo, 'Fonte 650W');
  assert.equal(c[0].preco, '349,90');
});

test('formulário de issue', () => {
  const f = lerFormularioIssue('### Produto (id)\n\nrtx-5060\n\n### Preço\n\nR$ 2.199,90\n\n### Loja\n\nTerabyte\n\n### Link\n\n_No response_');
  assert.equal(campo(f, 'produto'), 'rtx-5060');
  assert.equal(campo(f, 'preço'), 'R$ 2.199,90');
  assert.equal(campo(f, 'link'), '');
});

test('normalizar remove acentos', () => {
  assert.equal(normalizar('Memória RAM'), 'memoria ram');
});

test('AliExpress: assinatura HMAC-SHA256 ordenada e leitura da resposta', async () => {
  const { createHmac } = await import('node:crypto');
  const p = { method: 'm', app_key: 'k', timestamp: '1', vazio: '' };
  const esperado = createHmac('sha256', 's').update('app_keykmethodmtimestamp1').digest('hex').toUpperCase();
  assert.equal(ali.assinar(p, 's'), esperado);
  const json = { aliexpress_affiliate_product_query_response: { resp_result: { resp_code: 200, result: { products: { product: [
    { product_id: 1, product_title: 'Placa de Video RTX 4060 8GB', target_sale_price: '1599.90', target_original_price: '2100.00', promotion_link: 'https://s.click.aliexpress.com/x', shop_name: 'Loja X' },
    { product_id: 2, product_title: 'sem preço' },
  ] } } } } };
  const r = ali.extrairProdutos(json);
  assert.equal(r.length, 1);
  assert.equal(r[0].preco, 1599.9);
  assert.equal(r[0].precoAntigo, 2100);
  assert.equal(r[0].url, 'https://s.click.aliexpress.com/x');
  assert.equal(ali.extrairProdutos({ aliexpress_affiliate_product_query_response: { resp_result: { resp_code: 405 } } }).length, 0);
  assert.throws(() => ali.extrairProdutos({ error_response: { code: 'IncompleteSignature', msg: 'x' } }), /bloqueou/);
});

test('Shopee: assinatura SHA256 e leitura do GraphQL', async () => {
  const { createHash } = await import('node:crypto');
  assert.equal(shopee.assinar('id', 10, '{}', 'seg'), createHash('sha256').update('id10{}seg').digest('hex'));
  const r = shopee.extrairProdutos({ data: { productOfferV2: { nodes: [
    { itemId: 9, shopId: 3, productName: 'Memoria DDR5 32GB', priceMin: '899.9', priceMax: '999.9', offerLink: 'https://s.shopee.com.br/abc', shopName: 'Loja Y' },
    { itemId: 10, productName: 'sem preço' },
  ] } } });
  assert.equal(r.length, 1);
  assert.equal(r[0].id, 'shopee-3-9');
  assert.equal(r[0].preco, 899.9);
  assert.equal(r[0].loja, 'Shopee · Loja Y');
  assert.throws(() => shopee.extrairProdutos({ errors: [{ message: 'Invalid Signature', extensions: { code: 10020 } }] }), /bloqueou/);
});

test('fontes de API ficam desligadas sem chaves', async () => {
  delete process.env.ALI_APP_KEY; delete process.env.SHOPEE_APP_ID;
  await assert.rejects(ali.pesquisar('rtx'), /sem chaves/);
  await assert.rejects(shopee.pesquisar('rtx'), /sem chaves/);
});
