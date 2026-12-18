import { executarActor } from '../lib/apify.mjs';
import { lerPreco } from '../lib/texto.mjs';

const texto = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const atributo = (s, nome) => s.match(new RegExp(`\\b${nome}="([^"]*)"`, 'i'))?.[1];
function precoClasse(card, classe) {
  const trecho = card.match(new RegExp(`<div[^>]+class="[^"]*${classe}[^"]*"[^>]*>([\\s\\S]*?)</div>`, 'i'))?.[1];
  const valor = texto(trecho).match(/R\$\s*([\d.,]+)/)?.[1];
  if (!valor) return null;
  if (/^(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(valor)) return lerPreco(valor);
  if (/^(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}$/.test(valor)) return Number(valor.replaceAll(',', ''));
  return null;
}

// Valores originais da página, nunca reconstruídos a partir de parcelas ou números truncados.
export function extrairLojasHtml(fonte, html) {
  const dominio = fonte === 'pichau' ? 'www.pichau.com.br' : fonte === 'terabyte' ? 'www.terabyteshop.com.br' : null;
  if (!dominio) throw new Error('Loja HTML desconhecida');
  const cards = fonte === 'pichau'
    ? [...html.matchAll(/<a\b[^>]*data-cy="list-product"[^>]*>[\s\S]*?<\/a>/gi)].map(m => m[0])
    : html.split(/<div\b[^>]*class="product-item-frame"[^>]*>/i).slice(1);
  if (!cards.length) throw new Error('Página sem cards reconhecidos; não interpretar como estoque vazio');
  return cards.flatMap(card => {
    if (/esgotado|indispon[ií]vel|avise.me|data-tss-estoque="0"/i.test(texto(card) + card.match(/data-tss-estoque="[01]"/)?.[0])) return [];
    const tag = fonte === 'pichau' ? card.match(/^<a[^>]+>/)?.[0] : card.match(/<a\b[^>]*class="product-item__name"[^>]*>/)?.[0];
    const href = atributo(tag ?? '', 'href');
    if (!href) return [];
    let url; try { url = new URL(href, `https://${dominio}`); } catch { return []; }
    if (url.protocol !== 'https:' || url.hostname !== dominio) return [];
    const titulo = texto(card.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1]);
    const preco = precoClasse(card, fonte === 'pichau' ? '-price_vista' : 'product-item__new-price');
    if (!titulo || !preco || !/PIX/i.test(texto(card))) return [];
    const estoque = fonte === 'pichau' ? true : /data-tss-estoque="1"|aria-label="Comprar"/.test(card);
    if (!estoque) return [];
    const imagem = atributo(card.match(/<img\b[^>]+>/)?.[0] ?? '', 'src');
    const frete = texto(card.match(/(?:Frete Gr[aá]tis|Frete gr[aá]tis)[^<]*/)?.[0]);
    return [{ product_id: fonte === 'pichau' ? url.pathname.slice(1) : url.pathname.match(/\/produto\/(\d+)/)?.[1],
      id: url.pathname.match(/\/produto\/(\d+)/)?.[1], title: titulo, price: preco, currency: 'BRL',
      available: true, availability: 'in stock', url: url.href, image: imagem,
      // Selo pode ser regional. Mantém texto, sem prometer frete grátis para todo CEP.
      free_shipping: null, shipping_note: frete || null }];
  });
}

export function entradaLojasHtml(fonte, termo) {
  if (fonte === 'pichau' && /^(rtx|gtx|rx)\s*\d/i.test(termo)) termo = `placa de video ${termo}`;
  const url = fonte === 'pichau' ? `https://www.pichau.com.br/search?q=${encodeURIComponent(termo)}`
    : fonte === 'terabyte' ? `https://www.terabyteshop.com.br/busca?str=${encodeURIComponent(termo)}` : null;
  if (!url) throw new Error('Loja HTML desconhecida');
  return { startUrls: [{ url }], linkSelector: '', maxPagesPerCrawl: 1, maxResultsPerCrawl: 1,
    maxConcurrency: 1, maxRequestRetries: 0, pageLoadTimeoutSecs: 60,
    proxyConfiguration: { useApifyProxy: true, apifyProxyGroups: ['UNBLOCKER'] }, ignoreSslErrors: true,
    pageFunction: 'async function pageFunction({ request, body }) { return { url: request.url, html: body }; }' };
}

export async function pesquisarLojasHtml(fonte, termo) {
  const pages = await executarActor('apify~cheerio-scraper', entradaLojasHtml(fonte, termo));
  if (pages.length !== 1 || typeof pages[0].html !== 'string') throw new Error('HTML da loja indisponível; preservar ofertas anteriores');
  return extrairLojasHtml(fonte, pages[0].html);
}
