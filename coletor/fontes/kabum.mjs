// KaBuM: lê a página pública de busca (JSON __NEXT_DATA__ embutido no HTML).
import { buscar, Bloqueado } from '../lib/http.mjs';
import { slug } from '../lib/texto.mjs';

export const id = 'kabum';
export const nome = 'KaBuM!';

export function urlBusca(termo, { pagina = 1 } = {}) {
  const u = new URL(`https://www.kabum.com.br/busca/${slug(termo)}`);
  u.searchParams.set('page_number', String(pagina));
  u.searchParams.set('page_size', '60');
  return u.toString();
}

export function extrairProdutos(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let dados;
  try { dados = JSON.parse(m[1]); } catch { return []; }
  const pp = dados?.props?.pageProps ?? {};
  let catalogo = pp.data?.catalogServer ?? pp.data?.catalog ?? null;
  if (typeof catalogo === 'string') { try { catalogo = JSON.parse(catalogo); } catch { catalogo = null; } }
  return Array.isArray(catalogo?.data) ? catalogo.data : [];
}

export function normalizarProduto(p) {
  if (!p?.code || !p.available) return null;
  const avista = Number(p.priceWithDiscount) || 0;
  const prazo = Number(p.price) || 0;
  const preco = avista > 0 ? avista : prazo;
  if (!preco) return null;
  const openbox = Boolean(p.flags?.isOpenbox);
  const marketplace = Boolean(p.flags?.isMarketplace);
  return {
    id: `kabum-${p.code}`,
    fonte: id,
    titulo: p.name,
    preco,
    precoPrazo: prazo > preco ? prazo : null,
    precoAntigo: Number(p.oldPrice) > 0 ? Number(p.oldPrice) : null,
    condicao: openbox ? 'openbox' : 'novo',
    estado: openbox ? 'Open box' : 'Novo',
    url: `https://www.kabum.com.br/produto/${p.code}/${p.friendlyName ?? ''}`,
    imagem: p.image ?? p.images?.[0] ?? null,
    uf: null,
    cidade: null,
    categoriaFonte: p.category ?? null,
    loja: marketplace ? (p.sellerName ?? 'Marketplace KaBuM') : 'KaBuM!',
    marca: p.manufacturer?.name ?? null,
    entrega: Boolean(p.flags?.isFreeShipping),
    freteGratis: Boolean(p.flags?.isFreeShipping),
    avaliacao: p.rating || null,
  };
}

export async function pesquisar(termo) {
  const resp = await buscar(urlBusca(termo), { headers: { Accept: 'text/html' } });
  if ([401, 403, 429].includes(resp.status)) throw new Bloqueado(nome, `HTTP ${resp.status}`);
  if (!resp.ok) throw new Error(`KaBuM HTTP ${resp.status}`);
  const html = await resp.text();
  if (/challenge-platform|cf-chl/i.test(html) && !html.includes('__NEXT_DATA__')) throw new Bloqueado(nome, 'página de verificação');
  return extrairProdutos(html).map(normalizarProduto).filter(Boolean);
}
