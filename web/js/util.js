const fmtMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2, minimumFractionDigits: 2 });
const fmtMoedaCurta = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const moeda = (v) => (v == null ? '—' : fmtMoeda.format(v));
export const moedaCurta = (v) => (v == null ? '—' : fmtMoedaCurta.format(v));

/** "R$ 2.499,90" com o "R$" menor, para títulos de preço. */
export function precoHtml(v) {
  if (v == null) return '<span class="preco">—</span>';
  const [inteiro, dec] = fmtMoeda.format(v).replace(/^R\$\s?/, '').split(',');
  return `<span class="preco"><small>R$</small>${inteiro}<small>,${dec}</small></span>`;
}

export function dataCurta(iso) {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}${a !== String(new Date().getFullYear()) ? '/' + a.slice(2) : ''}`;
}

export function haQuanto(iso) {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} dia${d > 1 ? 's' : ''}`;
}

export function normalizar(t = '') {
  return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Busca "fuzzy" simples: todas as palavras da consulta aparecem no texto (com ou sem espaço entre letras e números). */
export function casaBusca(texto, consulta) {
  const sep = (s) => s.replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2');
  const q = sep(normalizar(consulta));
  if (!q) return true;
  const t = normalizar(texto);
  const alvo = ` ${t} ${sep(t)} `;
  // cada palavra da busca precisa começar uma palavra do texto ("50" acha "5060", mas "5060" não acha "550600")
  return q.split(' ').every((p) => alvo.includes(` ${p}`));
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function variacaoHtml(pct, { curto = false, dica: dicaCustom = null } = {}) {
  if (pct == null || !Number.isFinite(pct)) return '';
  const abs = Math.abs(pct).toFixed(Math.abs(pct) < 10 ? 1 : 0).replace('.', ',');
  const dica = dicaCustom ?? 'Menor preço de hoje comparado à média dos menores preços dos últimos 30 dias';
  if (Math.abs(pct) < 1) return `<span class="selo neutro" title="${dica}">≈ preço normal</span>`;
  return pct < 0
    ? `<span class="selo bom" title="${dica}">▼ ${abs}%${curto ? '' : ' abaixo do normal'}</span>`
    : `<span class="selo ruim" title="${dica}">▲ ${abs}%${curto ? '' : ' acima do normal'}</span>`;
}

export function condicaoHtml(c) {
  const nomes = { novo: 'Novo', usado: 'Usado', openbox: 'Open box' };
  return `<span class="cond ${esc(c)}">${nomes[c] ?? esc(c)}</span>`;
}

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
