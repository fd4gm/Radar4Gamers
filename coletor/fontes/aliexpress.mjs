// AliExpress: SOMENTE pela API oficial de afiliados (AliExpress Open Platform / Portals).
// Cadastro: https://portals.aliexpress.com → conta de afiliado → https://openservice.aliexpress.com → app "Affiliate API".
// Sem ALI_APP_KEY / ALI_APP_SECRET a fonte fica desligada. Não acessamos as páginas do site.
import crypto from 'node:crypto';
import { buscar, Bloqueado } from '../lib/http.mjs';

export const id = 'aliexpress';
export const nome = 'AliExpress';

const API = 'https://api-sg.aliexpress.com/sync';

export function configurado() {
  return Boolean(process.env.ALI_APP_KEY && process.env.ALI_APP_SECRET);
}

/** Assinatura IOP: HMAC-SHA256(segredo, chaves ordenadas + valores), hex maiúsculo. */
export function assinar(params, segredo) {
  const base = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join('');
  return crypto.createHmac('sha256', segredo).update(base, 'utf8').digest('hex').toUpperCase();
}

function numero(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizarItem(p) {
  const preco = numero(p?.target_sale_price ?? p?.sale_price);
  if (!p?.product_id || !preco) return null;
  const antigo = numero(p.target_original_price ?? p.original_price);
  return {
    id: `ali-${p.product_id}`,
    fonte: id,
    titulo: p.product_title,
    preco,
    precoAntigo: antigo && antigo > preco ? antigo : null,
    condicao: 'novo',
    estado: 'Novo (importado)',
    url: p.promotion_link || p.product_detail_url || `https://pt.aliexpress.com/item/${p.product_id}.html`,
    imagem: p.product_main_image_url || null,
    uf: null,
    cidade: null,
    categoriaFonte: p.second_level_category_name || p.first_level_category_name || null,
    loja: p.shop_name ? `AliExpress · ${p.shop_name}` : 'AliExpress',
    entrega: true,
    freteGratis: false,
  };
}

export function extrairProdutos(json) {
  const r = json?.aliexpress_affiliate_product_query_response?.resp_result;
  if (json?.error_response) {
    const e = json.error_response;
    throw new Bloqueado(nome, `API recusou (${e.code ?? ''} ${e.msg ?? e.message ?? ''})`.trim());
  }
  if (r && r.resp_code && Number(r.resp_code) !== 200) {
    // 405 = nenhum resultado; outros = erro
    if (Number(r.resp_code) === 405) return [];
    throw new Error(`AliExpress resp_code ${r.resp_code} ${r.resp_msg ?? ''}`);
  }
  const lista = r?.result?.products?.product ?? r?.result?.products ?? [];
  return (Array.isArray(lista) ? lista : []).map(normalizarItem).filter(Boolean);
}

export async function pesquisar(termo) {
  if (!configurado()) throw new Bloqueado(nome, 'sem chaves da API de afiliados (ALI_APP_KEY / ALI_APP_SECRET)');
  const params = {
    method: 'aliexpress.affiliate.product.query',
    app_key: process.env.ALI_APP_KEY,
    timestamp: String(Date.now()),
    sign_method: 'sha256',
    keywords: termo,
    page_no: '1',
    page_size: '50',
    target_currency: 'BRL',
    target_language: 'PT',
    ship_to_country: 'BR',
    tracking_id: process.env.ALI_TRACKING_ID || undefined,
  };
  params.sign = assinar(params, process.env.ALI_APP_SECRET);
  const corpo = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined));
  const resp = await buscar(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8', Accept: 'application/json' },
    body: corpo,
  });
  if (resp.status === 401 || resp.status === 403) throw new Bloqueado(nome, `chave recusada (${resp.status})`);
  if (resp.status === 429) throw new Bloqueado(nome, 'limite de requisições (429)');
  if (!resp.ok) throw new Error(`AliExpress HTTP ${resp.status}`);
  return extrairProdutos(await resp.json());
}
