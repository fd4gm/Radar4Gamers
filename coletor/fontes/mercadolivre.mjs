// Mercado Livre: SOMENTE pela API oficial, com app próprio (https://developers.mercadolivre.com.br).
// Sem chaves configuradas a fonte fica desligada. Não acessamos as páginas do site
// (elas pedem verificação de conta para robôs).
import { buscar, Bloqueado } from '../lib/http.mjs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RAIZ } from '../lib/arquivos.mjs';
import { atualizarEnv } from '../lib/env.mjs';

export const id = 'mercadolivre';
export const nome = 'Mercado Livre';

const API = 'https://api.mercadolibre.com';
let token = null;
let modoBusca = 'items'; // 'items' (/sites/MLB/search) ou 'catalogo' (/products/search)

export function configurado() {
  return Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET);
}

/** Obtém access_token. Usa refresh_token se houver (e guarda o novo, que é de uso único). */
async function autenticar() {
  if (token) return token;
  const corpo = new URLSearchParams({
    client_id: process.env.ML_CLIENT_ID,
    client_secret: process.env.ML_CLIENT_SECRET,
  });
  if (process.env.ML_REFRESH_TOKEN) {
    corpo.set('grant_type', 'refresh_token');
    corpo.set('refresh_token', process.env.ML_REFRESH_TOKEN);
  } else {
    corpo.set('grant_type', 'client_credentials');
  }
  const resp = await buscar(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: corpo,
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || !json.access_token) {
    throw new Bloqueado(nome, `falha ao autenticar (${resp.status} ${json.error ?? ''} ${json.message ?? ''})`.trim());
  }
  token = json.access_token;
  if (json.refresh_token && json.refresh_token !== process.env.ML_REFRESH_TOKEN) {
    // O ML troca o refresh_token a cada uso. O workflow lê este arquivo e atualiza o segredo.
    process.env.ML_REFRESH_TOKEN = json.refresh_token;
    atualizarEnv('ML_REFRESH_TOKEN', json.refresh_token);
    await fs.writeFile(path.join(RAIZ, '.ml-refresh-token'), json.refresh_token, 'utf8').catch(() => {});
  }
  return token;
}

async function api(caminho) {
  const t = await autenticar();
  const resp = await buscar(`${API}${caminho}`, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/json' } });
  if (resp.status === 401) throw new Bloqueado(nome, 'token recusado (401)');
  if (resp.status === 429) throw new Bloqueado(nome, 'limite de requisições (429)');
  return resp;
}

function uf(estado) {
  const id = estado?.id ?? '';
  return id.startsWith('BR-') ? id.slice(3) : null;
}

export function normalizarItem(it) {
  if (!it?.id || !it.price) return null;
  return {
    id: `ml-${it.id}`,
    fonte: id,
    titulo: it.title,
    preco: Number(it.price),
    precoAntigo: it.original_price ? Number(it.original_price) : null,
    condicao: it.condition === 'new' ? 'novo' : it.condition === 'used' ? 'usado' : 'usado',
    estado: it.condition === 'new' ? 'Novo' : 'Usado',
    url: it.permalink ?? `https://produto.mercadolivre.com.br/${it.id.replace(/^MLB/, 'MLB-')}`,
    imagem: (it.thumbnail ?? '').replace(/^http:/, 'https:').replace(/-I\.(jpg|webp)$/, '-O.$1') || null,
    uf: uf(it.address?.state_id ? { id: it.address.state_id } : it.seller_address?.state),
    cidade: it.address?.city_name ?? it.seller_address?.city?.name ?? null,
    categoriaFonte: it.category_id ?? null,
    loja: it.official_store_name ?? (it.official_store_id ? 'Loja oficial' : 'Vendedor ML'),
    entrega: true,
    freteGratis: Boolean(it.shipping?.free_shipping),
  };
}

async function viaItens(termo) {
  const resp = await api(`/sites/MLB/search?q=${encodeURIComponent(termo)}&limit=50`);
  if (resp.status === 403) return null; // busca de itens fechada para este app: tenta catálogo
  if (!resp.ok) throw new Error(`ML HTTP ${resp.status}`);
  const json = await resp.json();
  return (json.results ?? []).map(normalizarItem).filter(Boolean);
}

/** Alternativa: catálogo de produtos + ofertas de cada produto. */
async function viaCatalogo(termo) {
  const resp = await api(`/products/search?status=active&site_id=MLB&q=${encodeURIComponent(termo)}&limit=6`);
  if (resp.status === 403) throw new Bloqueado(nome, 'busca recusada (403) mesmo com token');
  if (!resp.ok) throw new Error(`ML HTTP ${resp.status}`);
  const json = await resp.json();
  const ofertas = [];
  for (const prod of (json.results ?? []).slice(0, 6)) {
    const r = await api(`/products/${prod.id}/items?limit=20`);
    if (!r.ok) continue;
    const itens = (await r.json()).results ?? [];
    for (const it of itens) {
      const o = normalizarItem({
        ...it,
        id: it.item_id,
        title: prod.name,
        thumbnail: prod.pictures?.[0]?.url,
        permalink: `https://www.mercadolivre.com.br/p/${prod.id}?pdp_filters=item_id:${it.item_id}`,
      });
      if (o) ofertas.push(o);
    }
  }
  return ofertas;
}

export async function pesquisar(termo) {
  if (!configurado()) throw new Bloqueado(nome, 'sem chaves da API (ML_CLIENT_ID / ML_CLIENT_SECRET)');
  if (modoBusca === 'items') {
    const r = await viaItens(termo);
    if (r) return r;
    modoBusca = 'catalogo';
  }
  return viaCatalogo(termo);
}
