import { executarActor } from '../lib/apify.mjs';
import { Bloqueado } from '../lib/http.mjs';
import { lerPreco } from '../lib/texto.mjs';
import { normalizarGecko } from './gecko-olx.mjs';

export const ACTORS = {
  pichau: 'latinamericadata~pichau-brasil',
  terabyte: 'dadhalfdev~terabyte-shop-scraper',
  olx: 'bgfc97~olx-brasil-scraper',
};

export function entradaApify(fonte, termo, uf = 'BR') {
  if (fonte === 'pichau') return { term: termo, maxItems: 20, maxPages: 1, startPage: 1, maxRuntimeSecs: 100, requestTimeoutSecs: 30, failOnNoResults: true };
  if (fonte === 'terabyte') return { query: termo, max_results: 20 };
  if (fonte === 'olx') {
    if (uf !== 'BR' && !/^[A-Z]{2}$/.test(uf)) throw new Error('APIFY_OLX_UF inválida');
    return { ...(uf === 'BR' ? { urls: [`https://www.olx.com.br/?q=${encodeURIComponent(termo)}&sf=1`] } : { search: [termo] }),
      state: uf === 'BR' ? '' : uf.toLowerCase(), sort: 'date', maxItems: 20,
      maxConcurrency: 1, maxRetries: 1, timeoutSecs: 30,
      proxyConfiguration: { useApifyProxy: true, apifyProxyGroups: ['RESIDENTIAL'], apifyProxyCountry: 'BR' } };
  }
  throw new Error('Fonte Apify desconhecida');
}

export function normalizarApify(fonte, a) {
  if (!a || a.error || (a.status && a.status !== 'success')) return null;
  if (fonte === 'olx') {
    const o = normalizarGecko({ id: a.listId ?? a.adId, title: a.title, price: a.price, oldPrice: a.oldPrice,
      url: a.url, condition: a.specs?.['Condição'], properties: a.attributes,
      images: a.thumbnail ? [{ url: a.thumbnail }] : [], location: { city: a.city, state: a.state },
      category: a.categoryName, professionalAd: a.professionalAd, olxDeliveryEnabled: a.olxDelivery,
      listedAt: a.publishedDate });
    return o ? { ...o, freteGratis: null } : null;
  }
  if (a.currency && a.currency !== 'BRL') return null;
  if (fonte === 'pichau' ? a.available !== true : a.availability !== 'in stock') return null;
  const dominio = fonte === 'pichau' ? 'pichau.com.br' : 'terabyteshop.com.br';
  let url;
  try { url = new URL(a.source_url ?? a.url); } catch { return null; }
  if (url.protocol !== 'https:' || !(url.hostname === dominio || url.hostname.endsWith('.' + dominio))) return null;
  const preco = lerPreco(a.price);
  // Evidência real: Actor Pichau retornou 3.50 para GPU parcelada em 12 x 343.14.
  // Não tentar reconstruir preço perdido/arredondado pelo fornecedor.
  if (fonte === 'pichau' && a.installment_price > 0 && preco < a.installment_price) return null;
  const id = a.product_id ?? a.id;
  if (!id || !a.title || !(preco > 0)) return null;
  return { id: `${fonte}-${id}`, fonte, titulo: a.title, preco, precoAntigo: lerPreco(a.list_price),
    condicao: 'novo', estado: 'Novo', url: url.href, imagem: a.image ?? a.image_url ?? null,
    uf: null, cidade: null, categoriaFonte: null, loja: fonte === 'pichau' ? 'Pichau' : 'Terabyte',
    entrega: true, freteGratis: typeof a.free_shipping === 'boolean' ? a.free_shipping : null,
    publicadoEm: null };
}

export async function pesquisarApify(fonte, termo, { apify = false } = {}) {
  if (!apify) throw new Bloqueado(fonte, 'Apify desligado; use --apify');
  try {
    const items = await executarActor(ACTORS[fonte], entradaApify(fonte, termo, process.env.APIFY_OLX_UF ?? 'BR'));
    if (items.some(a => a?.error || (a?.status && a.status !== 'success'))) throw new Error('Actor retornou erro operacional; ofertas anteriores preservadas');
    const ofertas = items.map(a => normalizarApify(fonte, a)).filter(Boolean);
    if (items.length && !ofertas.length) throw new Error('Sem ofertas válidas ou em estoque; confira dataset');
    return ofertas;
  } catch (e) { throw new Bloqueado(fonte, e.message); }
}

export const pichau = { id: 'pichau', nome: 'Pichau', pesquisar: (termo, op) => pesquisarApify('pichau', termo, op) };
export const terabyte = { id: 'terabyte', nome: 'Terabyte', pesquisar: (termo, op) => pesquisarApify('terabyte', termo, op) };
