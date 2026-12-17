// Configurações do Radar4Gamers (front-end).

/** Repositório do GitHub (usado para "registrar preço" e "sugerir produto" via issue). */
export const REPO = 'fd4gm/Radar4Gamers';

/**
 * Lojas: cor da marca no app + link de busca direta.
 * `coleta: true` = os preços entram automaticamente pelo coletor.
 */
export const LOJAS = {
  kabum: { nome: 'KaBuM!', cor: '#ff6500', coleta: true, busca: (q) => `https://www.kabum.com.br/busca/${encodeURIComponent(q.trim().replace(/\s+/g, '-'))}` },
  patoloco: { nome: 'Patoloco', cor: '#ffcb05', coleta: true, busca: (q) => `https://patoloco.com.br/busca/?buscar-por=${encodeURIComponent(q)}` },
  olx: { nome: 'OLX', cor: '#8a3dff', coleta: true, busca: (q) => `https://www.olx.com.br/brasil?q=${encodeURIComponent(q)}` },
  mercadolivre: { nome: 'Mercado Livre', cor: '#ffe600', coleta: true, busca: (q) => `https://lista.mercadolivre.com.br/${encodeURIComponent(q.trim().replace(/\s+/g, '-'))}` },
  terabyte: { nome: 'Terabyte', cor: '#1e88ff', busca: (q) => `https://www.terabyteshop.com.br/busca?str=${encodeURIComponent(q)}` },
  pichau: { nome: 'Pichau', cor: '#e3262f', busca: (q) => `https://www.pichau.com.br/search?q=${encodeURIComponent(q)}` },
  gigantec: { nome: 'Gigantec', cor: '#00b36b', busca: (q) => `https://www.gigantec.com.br/catalogsearch/result/?q=${encodeURIComponent(q)}` },
  aliexpress: { nome: 'AliExpress', cor: '#ff4747', coleta: true, busca: (q) => `https://pt.aliexpress.com/w/wholesale-${encodeURIComponent(q.trim().replace(/\s+/g, '-'))}.html` },
  shopee: { nome: 'Shopee', cor: '#ee4d2d', coleta: true, busca: (q) => `https://shopee.com.br/search?keyword=${encodeURIComponent(q)}` },
  shein: { nome: 'Shein', cor: '#c9c9d6', busca: (q) => `https://br.shein.com/pdsearch/${encodeURIComponent(q)}/` },
  amazon: { nome: 'Amazon', cor: '#ff9900', busca: (q) => `https://www.amazon.com.br/s?k=${encodeURIComponent(q)}` },
  google: { nome: 'Google Shopping', cor: '#4285f4', busca: (q) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}` },
  manual: { nome: 'Registro manual', cor: '#bdbdd0' },
};

export function infoLoja(id) {
  return LOJAS[id] ?? { nome: id, cor: '#8a8aa3' };
}

/** Ordem dos botões "buscar nas lojas". */
export const LOJAS_BUSCA = ['kabum', 'terabyte', 'pichau', 'gigantec', 'patoloco', 'mercadolivre', 'olx', 'amazon', 'aliexpress', 'shopee', 'shein', 'google'];

/** Ícones (traço) por categoria. */
const tr = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONES = {
  todos: tr('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  gpu: tr('<rect x="2" y="6" width="20" height="11" rx="2"/><circle cx="8" cy="11.5" r="3"/><circle cx="16" cy="11.5" r="3"/><path d="M4 17v3M8 17v2M12 17v2"/>'),
  cpu: tr('<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
  mobo: tr('<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="6" height="6" rx="1"/><path d="M16 7v10M7 16.5h6"/>'),
  ram: tr('<path d="M3 7h18v9H3z"/><path d="M6 10v3M9.5 10v3M13 10v3M16.5 10v3M5 16v3M19 16v3"/>'),
  ssd: tr('<rect x="2" y="8" width="20" height="8" rx="1.5"/><path d="M6 12h6M17 11v2"/>'),
  psu: tr('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="10" cy="12" r="4"/><path d="M17 9v6M10 8v1M10 15v1"/>'),
  monitor: tr('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'),
  fan: tr('<circle cx="12" cy="12" r="9"/><path d="M12 12c0-4 2-6 4-5s0 4-4 5c4 0 6 2 5 4s-4 0-5-4c0 4-2 6-4 5s0-4 4-5c-4 0-6-2-5-4s4 0 5 4"/>'),
  favorito: tr('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  favoritoCheio: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  externo: tr('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  seta: tr('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  fechar: tr('<path d="M6 6l12 12M18 6L6 18"/>'),
  somOn: tr('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  somOff: tr('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  busca: tr('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  instalar: tr('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'),
  sino: tr('<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  raio: tr('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  lapis: tr('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>'),
  mais: tr('<path d="M12 5v14M5 12h14"/>'),
};
