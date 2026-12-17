// Shopee: SOMENTE pela API oficial do Programa de Afiliados (Open API, GraphQL).
// Cadastro: https://affiliate.shopee.com.br → depois de aprovado, "Open API" → AppID e Secret.
// Sem SHOPEE_APP_ID / SHOPEE_APP_SECRET a fonte fica desligada. Não acessamos as páginas do site.
import crypto from 'node:crypto';
import { buscar, Bloqueado } from '../lib/http.mjs';

export const id = 'shopee';
export const nome = 'Shopee';

const API = 'https://open-api.affiliate.shopee.com.br/graphql';

const CONSULTA = `query Busca($keyword: String, $page: Int, $limit: Int) {
  productOfferV2(keyword: $keyword, sortType: 1, page: $page, limit: $limit) {
    nodes { itemId productName priceMin priceMax imageUrl productLink offerLink shopName shopId sales ratingStar }
  }
}`;

export function configurado() {
  return Boolean(process.env.SHOPEE_APP_ID && process.env.SHOPEE_APP_SECRET);
}

/** Assinatura da Open API de afiliados: SHA256(AppId + Timestamp + Payload + Secret), hex. */
export function assinar(appId, timestamp, payload, segredo) {
  return crypto.createHash('sha256').update(`${appId}${timestamp}${payload}${segredo}`, 'utf8').digest('hex');
}

function numero(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizarItem(n) {
  const preco = numero(n?.priceMin ?? n?.price);
  if (!n?.itemId || !preco) return null;
  const max = numero(n.priceMax);
  return {
    id: `shopee-${n.shopId ?? 0}-${n.itemId}`,
    fonte: id,
    titulo: n.productName,
    preco,
    precoAntigo: null,
    // A API não informa novo/usado; Shopee é majoritariamente produto novo.
    condicao: 'novo',
    estado: max && max > preco ? `Novo · varia até R$ ${max.toFixed(2).replace('.', ',')}` : 'Novo',
    url: n.offerLink || n.productLink || `https://shopee.com.br/product/${n.shopId}/${n.itemId}`,
    imagem: n.imageUrl || null,
    uf: null,
    cidade: null,
    categoriaFonte: null,
    loja: n.shopName ? `Shopee · ${n.shopName}` : 'Shopee',
    entrega: true,
    freteGratis: false,
  };
}

export function extrairProdutos(json) {
  if (json?.errors?.length) {
    const e = json.errors[0];
    const codigo = e.extensions?.code;
    // 10020 assinatura/credencial inválida, 10031/10032 acesso negado
    if ([10020, 10031, 10032, 10033].includes(Number(codigo))) {
      throw new Bloqueado(nome, `credencial recusada (${codigo} ${e.message ?? ''})`.trim());
    }
    if (Number(codigo) === 10030) throw new Bloqueado(nome, 'limite de requisições (10030)');
    throw new Error(`Shopee GraphQL ${codigo ?? ''} ${e.message ?? ''}`);
  }
  const nos = json?.data?.productOfferV2?.nodes ?? [];
  return nos.map(normalizarItem).filter(Boolean);
}

export async function pesquisar(termo) {
  if (!configurado()) throw new Bloqueado(nome, 'sem chaves da API de afiliados (SHOPEE_APP_ID / SHOPEE_APP_SECRET)');
  const payload = JSON.stringify({ query: CONSULTA, variables: { keyword: termo, page: 1, limit: 50 } });
  const ts = Math.floor(Date.now() / 1000);
  const appId = process.env.SHOPEE_APP_ID;
  const assinatura = assinar(appId, ts, payload, process.env.SHOPEE_APP_SECRET);
  const resp = await buscar(API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${assinatura}`,
    },
    body: payload,
  });
  if (resp.status === 401 || resp.status === 403) throw new Bloqueado(nome, `credencial recusada (${resp.status})`);
  if (resp.status === 429) throw new Bloqueado(nome, 'limite de requisições (429)');
  if (!resp.ok) throw new Error(`Shopee HTTP ${resp.status}`);
  return extrairProdutos(await resp.json());
}
