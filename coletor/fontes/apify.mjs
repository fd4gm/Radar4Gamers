import { executarActor } from '../lib/apify.mjs';
import { Bloqueado } from '../lib/http.mjs';
import { lerPreco } from '../lib/texto.mjs';
import { normalizarGecko } from './gecko-olx.mjs';
import { pesquisarLojasHtml } from './lojas-html.mjs';

export const ACTORS = {
  pichau: 'latinamericadata~pichau-brasil',
  terabyte: 'dadhalfdev~terabyte-shop-scraper',
  olx: 'bgfc97~olx-brasil-scraper',
};

export function entradaApify(fonte, termo, uf = 'BR', categoria) {
  if (fonte === 'pichau') return { term: termo, maxItems: 20, maxPages: 1, startPage: 1, maxRuntimeSecs: 100, requestTimeoutSecs: 30, failOnNoResults: true };
  if (fonte === 'terabyte') {
    const paginas = { 'placas-de-video': 'hardware/placas-de-video' };
    const selecionada = categoria ?? (/\b(rtx|gtx|rx)\s*\d/i.test(termo) ? 'placas-de-video' : null);
    if (!paginas[selecionada]) throw new Error('Terabyte: somente categoria de GPUs validada; busca textual do Actor não funciona');
    return { input_url: `https://www.terabyteshop.com.br/${paginas[selecionada]}`, max_results: 20 };
  }
  if (fonte === 'olx') {
    if (uf !== 'BR' && !/^[A-Z]{2}$/.test(uf)) throw new Error('APIFY_OLX_UF inválida');
    const categoria = /\b(rtx|gtx|rx)\s*\d|placa\s+de\s+v[ií]deo/i.test(termo)
      ? 'informatica/pecas-de-hardware/placas-de-video' : 'informatica';
    return { ...(uf === 'BR' ? { urls: [`https://www.olx.com.br/${categoria}?q=${encodeURIComponent(termo)}`] } : { search: [termo] }),
      state: uf === 'BR' ? '' : uf.toLowerCase(), sort: 'date', maxItems: 20,
      maxConcurrency: 1, maxRetries: 1, timeoutSecs: 90,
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
    freteObservacao: a.shipping_note ?? null, publicadoEm: null };
}

// Uma categoria Terabyte é reaproveitada na mesma rodada; nunca paga uma consulta por GPU.
const paginasDaRodada = new Map();
export async function pesquisarApify(fonte, termo, { apify = false, categoria } = {}) {
  if (!apify) throw new Bloqueado(fonte, 'Apify desligado; use --apify');
  try {
    if (fonte === 'pichau' || (fonte === 'terabyte' && process.env.APIFY_LOJAS_HTML === '1')) {
      return (await pesquisarLojasHtml(fonte, termo)).map(a => normalizarApify(fonte, a)).filter(Boolean);
    }
    const entrada = entradaApify(fonte, termo, process.env.APIFY_OLX_UF ?? 'BR', categoria);
    const chave = `${fonte}:${JSON.stringify(entrada)}`;
    if (!paginasDaRodada.has(chave)) paginasDaRodada.set(chave, executarActor(ACTORS[fonte], entrada));
    const items = await paginasDaRodada.get(chave);
    if (items.some(a => a?.error || (a?.status && a.status !== 'success'))) throw new Error('Actor retornou erro operacional; ofertas anteriores preservadas');
    const ofertas = items.map(a => normalizarApify(fonte, a)).filter(Boolean);
    if (items.length && !ofertas.length) throw new Error('Sem ofertas válidas ou em estoque; confira dataset');
    return ofertas;
  } catch (e) { throw new Bloqueado(fonte, e.message); }
}

export const pichau = { id: 'pichau', nome: 'Pichau', pesquisar: (termo, op) => pesquisarApify('pichau', termo, op) };
export const terabyte = { id: 'terabyte', nome: 'Terabyte', pesquisar: (termo, op) => pesquisarApify('terabyte', termo, op) };
