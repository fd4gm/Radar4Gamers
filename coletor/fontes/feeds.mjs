// Fontes por FEED de produtos (programas de afiliados, feed enviado pela própria loja etc.).
// Configure em feeds.json na raiz (veja feeds.exemplo.json). Formatos: "xml" (Google Merchant / RSS),
// "csv" e "json". Use ${VARIAVEL} na URL para tokens guardados em segredo (.env ou GitHub Secrets).
import path from 'node:path';
import { buscar, Bloqueado } from '../lib/http.mjs';
import { lerPreco, slug } from '../lib/texto.mjs';
import { RAIZ, lerJson } from '../lib/arquivos.mjs';

const expandir = (txt) => String(txt).replace(/\$\{([A-Z0-9_]+)\}/g, (_, v) => process.env[v] ?? '');

const decod = (s = '') => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&')
  .trim();

function tag(bloco, nomes) {
  for (const n of nomes) {
    const m = bloco.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i'));
    if (m) return decod(m[1]);
    const auto = bloco.match(new RegExp(`<${n}[^>]*\\bhref="([^"]+)"`, 'i'));
    if (auto) return decod(auto[1]);
  }
  return null;
}

/** XML Google Merchant / RSS / Atom. */
export function lerXml(xml) {
  const blocos = xml.match(/<(item|entry|product)\b[\s\S]*?<\/\1>/gi) ?? [];
  return blocos.map((b) => ({
    titulo: tag(b, ['g:title', 'title', 'name']),
    preco: tag(b, ['g:sale_price', 'sale_price', 'g:price', 'price']),
    precoAntigo: tag(b, ['g:sale_price', 'sale_price']) ? tag(b, ['g:price', 'price']) : null,
    url: tag(b, ['g:link', 'link', 'url', 'deeplink']),
    imagem: tag(b, ['g:image_link', 'image_link', 'image', 'imageurl']),
    disponibilidade: tag(b, ['g:availability', 'availability']),
    condicao: tag(b, ['g:condition', 'condition']),
    marca: tag(b, ['g:brand', 'brand']),
  }));
}

/** CSV com cabeçalho (separador , ou ;). */
export function lerCsv(txt, mapa = {}) {
  const linhas = txt.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const sep = (linhas[0].match(/;/g)?.length ?? 0) > (linhas[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const partir = (l) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === sep && !q) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const cab = partir(linhas[0]).map((c) => c.toLowerCase());
  const col = (opcoes) => cab.findIndex((c) => opcoes.includes(c));
  const idx = {
    titulo: col([mapa.titulo, 'title', 'titulo', 'nome', 'name', 'product_name'].filter(Boolean)),
    preco: col([mapa.preco, 'sale_price', 'price', 'preco', 'preço', 'valor'].filter(Boolean)),
    url: col([mapa.url, 'link', 'url', 'deeplink', 'aw_deep_link', 'product_url'].filter(Boolean)),
    imagem: col([mapa.imagem, 'image_link', 'image', 'imagem', 'image_url', 'merchant_image_url'].filter(Boolean)),
    disponibilidade: col(['availability', 'disponibilidade', 'in_stock', 'stock_status']),
    condicao: col(['condition', 'condicao', 'condição']),
  };
  return linhas.slice(1).map(partir).map((v) => Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, i >= 0 ? v[i] : null])));
}

export function lerJsonFeed(dados, mapa = {}) {
  const lista = Array.isArray(dados) ? dados : (dados.products ?? dados.produtos ?? dados.items ?? dados.data ?? []);
  const pega = (o, ks) => ks.map((k) => k && o[k]).find((v) => v != null) ?? null;
  return lista.map((o) => ({
    titulo: pega(o, [mapa.titulo, 'title', 'titulo', 'nome', 'name']),
    preco: pega(o, [mapa.preco, 'sale_price', 'price', 'preco', 'valor']),
    url: pega(o, [mapa.url, 'link', 'url', 'deeplink']),
    imagem: pega(o, [mapa.imagem, 'image_link', 'image', 'imagem']),
    disponibilidade: pega(o, ['availability', 'disponibilidade', 'in_stock']),
    condicao: pega(o, ['condition', 'condicao']),
  }));
}

function criarFonte(cfg) {
  let cache = null;
  const carregar = async () => {
    if (cache) return cache;
    const url = expandir(cfg.url);
    if (!url || url.includes('${')) throw new Bloqueado(cfg.nome, 'URL do feed sem token configurado');
    const resp = await buscar(url, {}, { timeout: 120000 });
    if ([401, 403].includes(resp.status)) throw new Bloqueado(cfg.nome, `feed recusou (${resp.status})`);
    if (!resp.ok) throw new Error(`${cfg.nome} feed HTTP ${resp.status}`);
    const txt = await resp.text();
    const fmt = cfg.formato ?? (txt.trimStart().startsWith('<') ? 'xml' : txt.trimStart().startsWith('[') || txt.trimStart().startsWith('{') ? 'json' : 'csv');
    const brutos = fmt === 'xml' ? lerXml(txt) : fmt === 'json' ? lerJsonFeed(JSON.parse(txt), cfg.campos) : lerCsv(txt, cfg.campos);
    cache = brutos
      .filter((b) => b.titulo && b.url && !/out.?of.?stock|indispon|false|^0$/i.test(String(b.disponibilidade ?? '')))
      .map((b) => {
        const preco = lerPreco(String(b.preco ?? '').replace(/\s*BRL$/i, '').replace(/^(\d+)\.(\d{2})$/, '$1,$2'));
        const usado = /used|usado|refurb|recondicionado/i.test(String(b.condicao ?? ''));
        return preco ? {
          id: `${cfg.id}-${slug(b.url).slice(-50)}`,
          fonte: cfg.id,
          titulo: b.titulo,
          preco,
          precoAntigo: lerPreco(b.precoAntigo) ?? null,
          condicao: usado ? 'usado' : 'novo',
          estado: usado ? 'Usado' : 'Novo',
          url: b.url,
          imagem: b.imagem ?? null,
          uf: cfg.uf ?? null,
          categoriaFonte: null,
          loja: cfg.nome,
          entrega: true,
        } : null;
      })
      .filter(Boolean);
    return cache;
  };
  return {
    id: cfg.id,
    nome: cfg.nome,
    feed: true,
    // o feed é baixado uma vez por coleta; o filtro por produto é feito pelo coletor
    pesquisar: async () => carregar(),
  };
}

/** Lê feeds.json (raiz). Ausente = nenhuma fonte extra. */
export async function carregarFeeds() {
  const cfg = await lerJson(path.join(RAIZ, 'feeds.json'), { feeds: [] });
  return (cfg.feeds ?? []).filter((f) => f.ativo !== false && f.id && f.url).map(criarFonte);
}
