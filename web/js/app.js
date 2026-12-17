// Radar4Gamers — aplicação principal (sem build, ES modules).
import { REPO, LOJAS, LOJAS_BUSCA, ICONES, infoLoja } from './config.js';
import { tocar, instalarSonsGlobais, alternarSom, somLigado } from './sons.js';
import { sparkline, desenharHistorico } from './grafico.js';
import { moeda, precoHtml, dataCurta, haQuanto, casaBusca, esc, debounce, variacaoHtml, condicaoHtml, normalizar, $, $$ } from './util.js';

const DADOS = new URL('../data/', import.meta.url);
const POR_PAGINA = 60;

const estado = {
  catalogo: null,
  indice: null,
  meta: null,
  produtos: [],          // do índice
  porId: new Map(),
  categorias: new Map(),
  ofertas: null,         // todas-ofertas (carrega junto)
  ofertasPorProduto: new Map(),
  rota: {},
  pagina: 1,
  chaveShell: '',
  detalhe: null,         // produto aberto
  instalar: null,        // evento beforeinstallprompt
};

/* ============================ dados ============================ */

async function json(caminho) {
  const r = await fetch(new URL(caminho, DADOS), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${caminho}: HTTP ${r.status}`);
  return r.json();
}

async function carregarDados() {
  const [catalogo, indice] = await Promise.all([json('catalogo.json'), json('indice.json').catch(() => ({ meta: {}, produtos: [] }))]);
  estado.catalogo = catalogo;
  estado.indice = indice;
  estado.meta = indice.meta ?? {};
  estado.categorias = new Map(catalogo.categorias.map((c) => [c.id, c]));
  const doIndice = new Map(indice.produtos.map((p) => [p.id, p]));
  // produtos do catálogo que ainda não têm dados aparecem também (sem preço)
  estado.produtos = catalogo.produtos.filter((p) => p.ativo !== false).map((p) => doIndice.get(p.id) ?? {
    id: p.id, nome: p.nome, categoria: p.categoria, marca: p.marca, tags: p.tags ?? [], ofertas: 0, fontes: [], serie: [],
  });
  estado.produtos.forEach((p) => { p.busca = catalogo.produtos.find((c) => c.id === p.id)?.busca ?? p.nome; });
  estado.porId = new Map(estado.produtos.map((p) => [p.id, p]));
}

async function carregarOfertas() {
  if (estado.ofertas) return;
  try {
    const d = await json('todas-ofertas.json');
    estado.ofertas = d.ofertas ?? [];
  } catch {
    estado.ofertas = [];
  }
  estado.ofertasPorProduto = new Map();
  for (const o of estado.ofertas) {
    if (!estado.ofertasPorProduto.has(o.p)) estado.ofertasPorProduto.set(o.p, []);
    estado.ofertasPorProduto.get(o.p).push(o);
  }
}

/* ============================ favoritos e alertas ============================ */

const favs = {
  ler() { try { return JSON.parse(localStorage.getItem('radar:favs') ?? '{}'); } catch { return {}; } },
  salvar(f) { localStorage.setItem('radar:favs', JSON.stringify(f)); atualizarContadorFavs(); },
  tem(id) { return Boolean(this.ler()[id]); },
  alternar(id) {
    const f = this.ler();
    if (f[id]) delete f[id]; else f[id] = { desde: new Date().toISOString().slice(0, 10), alvo: null };
    this.salvar(f);
    return Boolean(f[id]);
  },
  alvo(id, valor) {
    const f = this.ler();
    f[id] = { ...(f[id] ?? { desde: new Date().toISOString().slice(0, 10) }), alvo: valor };
    this.salvar(f);
  },
};

function atualizarContadorFavs() {
  const n = Object.keys(favs.ler()).length;
  $('#contador-favs').textContent = n ? String(n) : '';
}

function verificarAlertas() {
  const f = favs.ler();
  const avisados = JSON.parse(localStorage.getItem('radar:avisados') ?? '{}');
  const dia = estado.meta.dia ?? '';
  const disparados = [];
  for (const [id, cfg] of Object.entries(f)) {
    const p = estado.porId.get(id);
    if (!cfg.alvo || !p?.menor) continue;
    if (p.menor.v <= cfg.alvo && avisados[id] !== dia) {
      disparados.push(p);
      avisados[id] = dia;
    }
  }
  localStorage.setItem('radar:avisados', JSON.stringify(avisados));
  if (!disparados.length) return;
  setTimeout(() => tocar('alerta'), 400);
  for (const p of disparados) {
    toast(`<b>${esc(p.nome)}</b> chegou a ${moeda(p.menor.v)} (${esc(infoLoja(p.menor.f).nome)}) — abaixo do seu alvo.`, 'bom', 9000);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Radar4Gamers: preço no alvo!', { body: `${p.nome}: ${moeda(p.menor.v)}`, icon: 'icones/icone-pwa-padrao-192x192.png' }); } catch { /* sem suporte */ }
    }
  }
}

/* ============================ rota (hash) ============================ */

const PADRAO = { vista: 'produtos', ordem: 'preco-asc', cond: 'todos' };

function lerRota() {
  const h = location.hash.replace(/^#\/?/, '');
  const [caminho, qs] = h.split('?');
  const p = new URLSearchParams(qs ?? '');
  return {
    vista: ['produtos', 'ofertas', 'oportunidades', 'favoritos'].includes(caminho) ? caminho : 'produtos',
    cat: p.get('cat') ?? '',
    q: p.get('q') ?? '',
    ordem: p.get('ordem') ?? PADRAO.ordem,
    cond: p.get('cond') ?? PADRAO.cond,
    lojas: (p.get('lojas') ?? '').split(',').filter(Boolean),
    uf: p.get('uf') ?? '',
    min: p.get('min') ? Number(p.get('min')) : null,
    max: p.get('max') ? Number(p.get('max')) : null,
    abaixo: p.get('abaixo') === '1',
    p: p.get('p') ?? '',
  };
}

function montarHash(r) {
  const p = new URLSearchParams();
  if (r.cat) p.set('cat', r.cat);
  if (r.q) p.set('q', r.q);
  if (r.ordem && r.ordem !== PADRAO.ordem) p.set('ordem', r.ordem);
  if (r.cond && r.cond !== PADRAO.cond) p.set('cond', r.cond);
  if (r.lojas?.length) p.set('lojas', r.lojas.join(','));
  if (r.uf) p.set('uf', r.uf);
  if (r.min) p.set('min', r.min);
  if (r.max) p.set('max', r.max);
  if (r.abaixo) p.set('abaixo', '1');
  if (r.p) p.set('p', r.p);
  const qs = p.toString();
  return `#/${r.vista}${qs ? '?' + qs : ''}`;
}

/** Atualiza a rota. `historico: true` cria entrada no histórico (voltar fecha o painel etc.). */
function ir(parcial, { historico = false } = {}) {
  const nova = { ...estado.rota, ...parcial };
  const hash = montarHash(nova);
  if (hash === location.hash) return;
  if (historico) history.pushState(null, '', hash);
  else history.replaceState(null, '', hash);
  aoMudarRota();
}

/* ============================ cálculo de preços ============================ */

function ofertasFiltradas(lista, r = estado.rota) {
  return lista.filter((o) => {
    if (r.cond === 'novo' && o.c === 'usado') return false;
    if (r.cond === 'usado' && o.c !== 'usado') return false;
    if (r.lojas.length && !r.lojas.includes(o.f)) return false;
    if (r.uf && o.uf !== r.uf) return false;
    return true;
  });
}

/** Preço mostrado no card conforme os filtros (condição, lojas, UF). */
function precoDoProduto(p) {
  const r = estado.rota;
  const lista = estado.ofertasPorProduto.get(p.id);
  if (lista) {
    const ok = ofertasFiltradas(lista);
    if (!ok.length) return null;
    const m = ok.reduce((a, b) => (b.v < a.v ? b : a));
    return { v: m.v, f: m.f, c: m.c, u: m.u, n: ok.length };
  }
  if (r.cond === 'novo') return p.menorNovo ? { ...p.menorNovo, c: 'novo', n: p.ofertas } : null;
  if (r.cond === 'usado') return p.menorUsado ? { ...p.menorUsado, c: 'usado', n: p.ofertas } : null;
  return p.menor ? { ...p.menor, n: p.ofertas } : null;
}

function mediaReferencia(p) {
  const c = estado.rota.cond;
  return c === 'novo' ? (p.media30Novo ?? p.media30) : c === 'usado' ? (p.media30Usado ?? p.media30) : p.media30;
}

/** Referência do "está barato?": média dos menores preços dos dias anteriores (null sem histórico). */
function refMinimo(p) {
  const c = estado.rota.cond;
  return c === 'novo' ? p.refMinNovo : c === 'usado' ? p.refMinUsado : p.refMin;
}

/* ============================ renderização ============================ */

function iconeCategoria(id) {
  const c = estado.categorias.get(id);
  return ICONES[c?.icone] ?? ICONES.todos;
}

function renderLateral() {
  const r = estado.rota;
  const cont = new Map();
  estado.produtos.forEach((p) => cont.set(p.categoria, (cont.get(p.categoria) ?? 0) + 1));
  const itens = [{ id: '', nome: 'Todas as peças', icone: 'todos', n: estado.produtos.length },
    ...estado.catalogo.categorias.map((c) => ({ ...c, n: cont.get(c.id) ?? 0 }))];
  $('#cats').innerHTML = itens.map((c) => `
    <a class="cat" href="${montarHash({ ...r, vista: r.vista === 'favoritos' ? 'produtos' : r.vista, cat: c.id, p: '' })}" aria-current="${r.cat === c.id}">
      ${ICONES[c.icone] ?? ICONES.todos}<span class="cat__nome">${esc(c.nome)}</span><span class="cat__n">${c.n}</span>
    </a>`).join('');

  const fontes = estado.meta.fontes ?? {};
  const porFonte = new Map();
  (estado.ofertas ?? []).forEach((o) => porFonte.set(o.f, (porFonte.get(o.f) ?? 0) + 1));
  for (const f of porFonte.keys()) if (!fontes[f]) fontes[f] = { estado: 'ok', nome: infoLoja(f).nome }; // feeds e registro manual
  const linhas = Object.entries(fontes).map(([id, s]) => `
    <div class="fonte-status" title="${esc(s.detalhe ?? '')}">
      <span class="ponto ${esc(s.estado)}"></span><span style="flex:1">${esc(infoLoja(id).nome ?? s.nome)}</span>
      <span style="color:var(--texto-3)">${s.estado === 'ok' ? (porFonte.get(id) ?? 0) : s.estado === 'desligado' ? 'desligado' : 'bloqueado'}</span>
    </div>`).join('');
  $('#status').innerHTML = `<strong>Coleta automática</strong>
    <div style="margin-bottom:8px">Atualizado ${haQuanto(estado.meta.geradoEm)}</div>${linhas || '<div>Aguardando a primeira coleta.</div>'}`;
}

const ROTULOS_VISTA = {
  produtos: ['Radar de preços', 'Onde está <em>mais barato</em> hoje.'],
  ofertas: ['Todas as ofertas', 'Todos os anúncios, <em>lado a lado</em>.'],
  oportunidades: ['Achados', 'Abaixo da <em>média</em> do mercado.'],
  favoritos: ['Seus favoritos', 'Peças que você está <em>de olho</em>.'],
};

function renderShell() {
  const r = estado.rota;
  const cat = estado.categorias.get(r.cat);
  const [rotulo, titulo] = ROTULOS_VISTA[r.vista];
  const ufs = [...new Set((estado.ofertas ?? []).map((o) => o.uf).filter(Boolean))].sort();
  const lojasComDados = [...new Set((estado.ofertas ?? []).map((o) => o.f))];
  const ordens = r.vista === 'produtos' || r.vista === 'favoritos'
    ? [['preco-asc', 'Menor preço'], ['preco-desc', 'Maior preço'], ['queda', 'Maior queda vs. média'], ['economia', 'Maior economia (R$)'], ['ofertas', 'Mais ofertas'], ['nome', 'Nome (A–Z)']]
    : [['preco-asc', 'Menor preço'], ['preco-desc', 'Maior preço'], ['desconto', 'Maior desconto vs. mediana'], ['recentes', 'Mais recentes'], ['nome', 'Nome (A–Z)']];

  $('#principal').innerHTML = `
    <section class="cabecalho">
      <div>
        <p class="rotulo">${cat ? esc(cat.nome) : rotulo}</p>
        <h1>${titulo}</h1>
        <p class="sub" id="subtitulo"></p>
      </div>
      <div class="resumo-num" id="resumo-num"></div>
    </section>
    <nav class="abas" aria-label="Visões">
      ${[['produtos', 'Produtos'], ['ofertas', 'Todas as ofertas'], ['oportunidades', 'Achados'], ['favoritos', 'Favoritos']].map(([v, n]) =>
        `<a class="aba" href="${montarHash({ ...r, vista: v, p: '' })}" aria-current="${r.vista === v}">${n}</a>`).join('')}
    </nav>
    <section class="filtros" aria-label="Filtros">
      <div class="filtros__grupo">
        <label for="f-ordem">Ordenar</label>
        <select id="f-ordem" class="seletor">${ordens.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>
      </div>
      <div class="segmentado" role="group" aria-label="Condição" id="f-cond">
        ${[['todos', 'Todos'], ['novo', 'Novo'], ['usado', 'Usado']].map(([v, n]) => `<button type="button" data-v="${v}" data-som="alternar">${n}</button>`).join('')}
      </div>
      <div class="filtros__grupo">
        <input id="f-min" class="campo" type="number" inputmode="numeric" min="0" placeholder="R$ mín." aria-label="Preço mínimo">
        <input id="f-max" class="campo" type="number" inputmode="numeric" min="0" placeholder="R$ máx." aria-label="Preço máximo">
      </div>
      ${ufs.length ? `<select id="f-uf" class="seletor" aria-label="Estado"><option value="">Todo o Brasil</option>${ufs.map((u) => `<option>${u}</option>`).join('')}</select>` : ''}
      <div class="filtros__lojas" id="f-lojas">
        ${lojasComDados.map((id) => `<button type="button" class="chip" data-loja="${esc(id)}" data-som="alternar"><span class="ponto" style="background:${infoLoja(id).cor}"></span>${esc(infoLoja(id).nome)}</button>`).join('')}
      </div>
      <div class="filtros__fim">
        ${r.vista === 'produtos' ? '<button type="button" class="chip" id="f-abaixo" data-som="alternar">▼ Só abaixo do normal</button>' : ''}
        <button type="button" class="botao-texto" id="f-limpar">Limpar filtros</button>
      </div>
    </section>
    <p class="contagem" id="contagem"></p>
    <section id="resultados" aria-live="polite"></section>
    <footer class="rodape">
      <span>Radar4Gamers · ferramenta interna da <a href="https://www.4gamers.com.br" target="_blank" rel="noopener">4Gamers</a> · preços coletados ${estado.meta.dia ? 'em ' + dataCurta(estado.meta.dia) : ''}</span>
      <span><a href="https://github.com/${REPO}" target="_blank" rel="noopener">Código e dados no GitHub</a> · <a href="${urlIssue('novo-produto.yml', { nome: r.q })}" target="_blank" rel="noopener">Sugerir produto</a></span>
    </footer>`;

  $('#f-ordem').addEventListener('change', (e) => ir({ ordem: e.target.value }));
  $('#f-cond').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) ir({ cond: b.dataset.v }); });
  const aplicarPreco = debounce(() => ir({ min: Number($('#f-min').value) || null, max: Number($('#f-max').value) || null }), 450);
  $('#f-min').addEventListener('input', aplicarPreco);
  $('#f-max').addEventListener('input', aplicarPreco);
  $('#f-uf')?.addEventListener('change', (e) => ir({ uf: e.target.value }));
  $('#f-lojas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-loja]');
    if (!b) return;
    const set = new Set(estado.rota.lojas);
    set.has(b.dataset.loja) ? set.delete(b.dataset.loja) : set.add(b.dataset.loja);
    ir({ lojas: [...set] });
  });
  $('#f-abaixo')?.addEventListener('click', () => ir({ abaixo: !estado.rota.abaixo }));
  $('#f-limpar').addEventListener('click', () => {
    $('#busca').value = '';
    $('#busca-form').classList.remove('tem-texto');
    ir({ ordem: PADRAO.ordem, cond: 'todos', lojas: [], uf: '', min: null, max: null, abaixo: false, q: '' });
  });
}

function sincronizarControles() {
  const r = estado.rota;
  const ordem = $('#f-ordem');
  if (ordem) ordem.value = [...ordem.options].some((o) => o.value === r.ordem) ? r.ordem : 'preco-asc';
  $$('#f-cond button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === r.cond)));
  $$('#f-lojas [data-loja]').forEach((b) => b.setAttribute('aria-pressed', String(r.lojas.includes(b.dataset.loja))));
  $('#f-abaixo')?.setAttribute('aria-pressed', String(r.abaixo));
  if ($('#f-uf')) $('#f-uf').value = r.uf;
  if (document.activeElement !== $('#f-min')) $('#f-min').value = r.min ?? '';
  if (document.activeElement !== $('#f-max')) $('#f-max').value = r.max ?? '';
  const busca = $('#busca');
  if (document.activeElement !== busca) busca.value = r.q;
  $('#busca-form').classList.toggle('tem-texto', Boolean(busca.value));
}

/* ---------- produtos ---------- */

function listaProdutos() {
  const r = estado.rota;
  const f = favs.ler();
  let lista = estado.produtos.filter((p) => {
    if (r.vista === 'favoritos' && !f[p.id]) return false;
    if (r.cat && p.categoria !== r.cat) return false;
    if (r.q && !casaBusca(`${p.nome} ${p.marca ?? ''} ${(p.tags ?? []).join(' ')} ${estado.categorias.get(p.categoria)?.nome ?? ''} ${p.busca}`, r.q)) return false;
    return true;
  }).map((p) => ({ p, preco: precoDoProduto(p), ref: mediaReferencia(p), refMin: refMinimo(p) }));

  const filtrando = r.cond !== 'todos' || r.lojas.length || r.uf || r.min || r.max || r.abaixo;
  if (filtrando) lista = lista.filter((x) => x.preco);
  if (r.min) lista = lista.filter((x) => x.preco.v >= r.min);
  if (r.max) lista = lista.filter((x) => x.preco.v <= r.max);
  if (r.abaixo) lista = lista.filter((x) => x.refMin && x.preco.v < x.refMin);

  const semPreco = (a, b, fn) => (!a.preco && !b.preco ? 0 : !a.preco ? 1 : !b.preco ? -1 : fn());
  const ord = {
    'preco-asc': (a, b) => semPreco(a, b, () => a.preco.v - b.preco.v),
    'preco-desc': (a, b) => semPreco(a, b, () => b.preco.v - a.preco.v),
    queda: (a, b) => semPreco(a, b, () => ((a.preco.v - (a.refMin ?? a.preco.v)) / (a.refMin ?? 1)) - ((b.preco.v - (b.refMin ?? b.preco.v)) / (b.refMin ?? 1))),
    economia: (a, b) => semPreco(a, b, () => ((b.refMin ?? b.preco.v) - b.preco.v) - ((a.refMin ?? a.preco.v) - a.preco.v)),
    ofertas: (a, b) => (b.p.ofertas ?? 0) - (a.p.ofertas ?? 0),
    nome: (a, b) => a.p.nome.localeCompare(b.p.nome, 'pt-BR', { numeric: true }),
  }[r.ordem] ?? ((a, b) => semPreco(a, b, () => a.preco.v - b.preco.v));
  return lista.sort(ord);
}

function cardProduto({ p, preco, ref, refMin }, i) {
  const cat = estado.categorias.get(p.categoria);
  const fav = favs.tem(p.id);
  const pct = preco && refMin ? ((preco.v - refMin) / refMin) * 100 : null;
  const quente = pct != null && pct <= -8;
  const loja = preco ? infoLoja(preco.f) : null;
  return `
  <article class="card" data-produto="${esc(p.id)}" style="animation-delay:${Math.min(i, 16) * 25}ms" tabindex="0" role="button" aria-label="Abrir ${esc(p.nome)}">
    ${quente ? '<span class="card__selo selo quente">🔥 Oportunidade</span>' : ''}
    <button class="card__fav" type="button" data-fav="${esc(p.id)}" aria-pressed="${fav}" aria-label="Favoritar" data-som="${fav ? 'fechar' : 'sucesso'}">${fav ? ICONES.favoritoCheio : ICONES.favorito}</button>
    <div class="card__img">${p.imagem ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'sem-img',innerHTML:this.dataset.ic}))" data-ic='${iconeCategoria(p.categoria).replace(/'/g, '&#39;')}'>` : `<div class="sem-img">${iconeCategoria(p.categoria)}</div>`}</div>
    <div class="card__corpo">
      <span class="card__cat">${esc(cat?.nome ?? '')}${p.marca ? ' · ' + esc(p.marca) : ''}</span>
      <h3 class="card__nome">${esc(p.nome)}</h3>
      ${preco ? `
        <div class="card__preco">${precoHtml(preco.v)} ${variacaoHtml(pct, { curto: true })}</div>
        <div class="card__onde"><span class="loja"><i style="background:${loja.cor}"></i>${esc(loja.nome)}</span>${condicaoHtml(preco.c)}</div>`
        : `<div class="card__preco"><span class="selo neutro">Sem ofertas ${estado.rota.cond !== 'todos' || estado.rota.lojas.length ? 'com esses filtros' : 'ainda'}</span></div>`}
      <div class="card__rodape">
        <span>${ref ? `Média 30d <b>${moeda(ref)}</b>` : `<b>${p.ofertas ?? 0}</b> ofertas`}</span>
        ${sparkline((p.serie ?? []).map((s) => s[estado.rota.cond === 'novo' ? 3 : estado.rota.cond === 'usado' ? 4 : 1]), { cor: pct != null && pct < 0 ? '#2ee6a6' : '#00D7FF' })}
      </div>
    </div>
  </article>`;
}

function renderProdutos() {
  const r = estado.rota;
  const lista = listaProdutos();
  const comPreco = lista.filter((x) => x.preco);
  $('#contagem').textContent = `${lista.length} produto${lista.length !== 1 ? 's' : ''}${comPreco.length !== lista.length ? ` · ${comPreco.length} com ofertas` : ''}${r.q ? ` para “${r.q}”` : ''}`;
  if (!lista.length) return renderVazio();
  const visiveis = lista.slice(0, estado.pagina * POR_PAGINA);
  $('#resultados').innerHTML = `<div class="grade">${visiveis.map(cardProduto).join('')}</div>
    ${lista.length > visiveis.length ? `<div class="mais"><button class="botao sec" id="mais">Mostrar mais (${lista.length - visiveis.length})</button></div>` : ''}
    ${r.q ? blocoBuscaLojas(r.q, 'Não achou o que queria? Busque direto nas lojas:') : ''}`;
}

/* ---------- ofertas ---------- */

function listaOfertas() {
  const r = estado.rota;
  let lista = ofertasFiltradas(estado.ofertas ?? []);
  if (r.cat) lista = lista.filter((o) => estado.porId.get(o.p)?.categoria === r.cat);
  if (r.q) lista = lista.filter((o) => casaBusca(`${o.t} ${estado.porId.get(o.p)?.nome ?? ''}`, r.q));
  if (r.min) lista = lista.filter((o) => o.v >= r.min);
  if (r.max) lista = lista.filter((o) => o.v <= r.max);
  const medDe = (o) => { const p = estado.porId.get(o.p); return o.c === 'usado' ? (p?.medUsado ?? p?.med) : (p?.medNovo ?? p?.med); };
  lista = lista.map((o) => ({ ...o, ref: medDe(o) }));
  if (r.vista === 'oportunidades') {
    // achado = bem abaixo das ofertas baratas do dia (p25) ou preço que acabou de cair
    // peças genéricas (fonte 850W, SSD 2TB…) variam por marca: lá só conta queda de preço do próprio anúncio
    const p25De = (o) => { const p = estado.porId.get(o.p); if (!p?.especifico) return null; return o.c === 'usado' ? (p.p25Usado ?? p.p25) : (p.p25Novo ?? p.p25); };
    lista = lista.filter((o) => {
      const p25 = p25De(o);
      return (p25 && o.v <= p25 * 0.85) || (o.va && o.v <= o.va * 0.95);
    });
  }
  const desc = (o) => (o.ref ? (o.v - o.ref) / o.ref : 0);
  const ord = {
    'preco-asc': (a, b) => a.v - b.v,
    'preco-desc': (a, b) => b.v - a.v,
    desconto: (a, b) => desc(a) - desc(b),
    recentes: (a, b) => (b.pv ?? '').localeCompare(a.pv ?? ''),
    nome: (a, b) => a.t.localeCompare(b.t, 'pt-BR', { numeric: true }),
  }[r.vista === 'oportunidades' && r.ordem === 'preco-asc' ? 'desconto' : r.ordem] ?? ((a, b) => a.v - b.v);
  return lista.sort(ord);
}

function linhaOferta(o, i, { mostrarProduto = true, melhor = false } = {}) {
  const loja = infoLoja(o.f);
  const prod = estado.porId.get(o.p);
  const pct = o.ref ? ((o.v - o.ref) / o.ref) * 100 : null;
  const caiu = o.va && o.va > o.v;
  return `
  <a class="oferta ${melhor ? 'melhor' : ''}" href="${esc(o.u)}" target="_blank" rel="noopener noreferrer nofollow" style="animation-delay:${Math.min(i, 20) * 18}ms" data-som="abrir">
    ${o.i ? `<img class="oferta__img" src="${esc(o.i)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="oferta__img"></span>'}
    <div style="min-width:0">
      <div class="oferta__titulo">${esc(o.t)}</div>
      <div class="oferta__meta">
        <span class="loja"><i style="background:${loja.cor}"></i>${esc(o.l && o.l !== loja.nome ? `${loja.nome} · ${o.l}` : loja.nome)}</span>
        ${condicaoHtml(o.c)}
        ${o.uf ? `<span>📍 ${esc(o.uf)}</span>` : ''}
        ${o.fg ? '<span style="color:var(--bom)">Frete grátis</span>' : ''}
        ${o.ve && o.ve !== estado.meta.dia ? `<span title="Última vez visto">visto ${dataCurta(o.ve)}</span>` : ''}
        ${mostrarProduto && prod ? `<span class="oferta__produto" data-abrir="${esc(prod.id)}" role="link">${esc(prod.nome)} →</span>` : ''}
      </div>
    </div>
    <div class="oferta__valor">
      ${precoHtml(o.v)}
      <div class="dif">${caiu ? `<span class="selo bom" title="Preço anterior ${moeda(o.va)}">caiu ${moeda(o.va - o.v)}</span> ` : ''}${pct != null ? variacaoHtml(pct, { curto: true, dica: 'Comparado à mediana de hoje desta peça (mesma condição)' }) : ''}</div>
    </div>
    <span class="oferta__ir" aria-hidden="true">${ICONES.externo}</span>
  </a>`;
}

function renderOfertas() {
  const r = estado.rota;
  const lista = listaOfertas();
  $('#contagem').textContent = `${lista.length} oferta${lista.length !== 1 ? 's' : ''}${r.vista === 'oportunidades' ? ' bem abaixo das ofertas mais baratas do dia ou com preço em queda' : ''}${r.q ? ` para “${r.q}”` : ''}`;
  if (!lista.length) return renderVazio();
  const visiveis = lista.slice(0, estado.pagina * POR_PAGINA);
  $('#resultados').innerHTML = `<div class="ofertas">${visiveis.map((o, i) => linhaOferta(o, i)).join('')}</div>
    ${lista.length > visiveis.length ? `<div class="mais"><button class="botao sec" id="mais">Mostrar mais (${lista.length - visiveis.length})</button></div>` : ''}
    ${r.q ? blocoBuscaLojas(r.q, 'Busque também direto nas lojas:') : ''}`;
}

function blocoBuscaLojas(q, titulo) {
  return `<div class="bloco" style="margin-top:22px"><div class="bloco__topo"><h4>${esc(titulo)}</h4></div>${linksLojas(q)}</div>`;
}

function linksLojas(q) {
  return `<div class="lojas-links">${LOJAS_BUSCA.map((id) => {
    const l = LOJAS[id];
    return `<a class="loja-link" href="${esc(l.busca(q))}" target="_blank" rel="noopener noreferrer" data-som="abrir"><i style="background:${l.cor}"></i>${esc(l.nome)} ${ICONES.externo.replace('<svg', '<svg width="13" height="13"')}</a>`;
  }).join('')}</div>`;
}

function renderVazio() {
  const r = estado.rota;
  let msg;
  if (r.vista === 'favoritos' && !Object.keys(favs.ler()).length) {
    msg = `<h3>Nenhum favorito ainda</h3><p>Toque no ♡ de uma peça para acompanhar e criar alerta de preço.</p>`;
  } else if (r.q) {
    msg = `<h3>Nada no radar para “${esc(r.q)}”</h3><p>Essa peça ainda não é monitorada. Busque direto nas lojas ou peça para incluir no radar.</p>
      ${linksLojas(r.q)}
      <p style="margin-top:18px"><a class="botao" href="${urlIssue('novo-produto.yml', { nome: r.q, busca: r.q })}" target="_blank" rel="noopener">${ICONES.mais.replace('<svg', '<svg width="16" height="16"')} Monitorar “${esc(r.q)}”</a></p>`;
  } else if (r.vista === 'oportunidades') {
    msg = '<h3>Nenhum achado agora</h3><p>Aparecem aqui placas de vídeo e processadores 15% abaixo do quartil mais barato do dia, e qualquer anúncio que baixou 5% ou mais desde a última coleta.</p>';
  } else {
    msg = '<h3>Nada com esses filtros</h3><p>Tente liberar algum filtro.</p>';
  }
  $('#resultados').innerHTML = `<div class="vazio">${msg}</div>`;
}

function renderResumo() {
  const m = estado.meta;
  const lojas = Object.values(m.fontes ?? {}).filter((s) => s.estado === 'ok').length;
  $('#resumo-num').innerHTML = `
    <span class="pilula"><b>${(m.ofertas ?? 0).toLocaleString('pt-BR')}</b> ofertas</span>
    <span class="pilula"><b>${estado.produtos.length}</b> peças</span>
    <span class="pilula"><b>${lojas}</b> lojas ativas</span>`;
  $('#subtitulo').textContent = m.geradoEm
    ? `Última coleta ${haQuanto(m.geradoEm)} · médias calculadas com o histórico diário`
    : 'A primeira coleta ainda não rodou.';
}

function renderResultados() {
  const v = estado.rota.vista;
  if (v === 'ofertas' || v === 'oportunidades') renderOfertas();
  else renderProdutos();
}

/* ============================ painel do produto ============================ */

const det = { cond: 'todos', periodo: 30, ordem: 'preco-asc', lojas: [] };

async function abrirProduto(id) {
  const p = estado.porId.get(id);
  const gaveta = $('#gaveta');
  if (!p) { fecharGaveta(); return; }
  if (estado.detalhe?.id !== id) {
    det.cond = estado.rota.cond; det.lojas = [];
    estado.detalhe = { id, hist: null, ofertas: null };
    gaveta.innerHTML = `<div class="gaveta__topo"><h2>${esc(p.nome)}</h2><button class="btn-icone" data-fechar aria-label="Fechar" data-som="fechar">${ICONES.fechar}</button></div>
      <div class="gaveta__corpo"><div class="esqueleto" style="height:220px"></div><div class="esqueleto" style="height:300px"></div></div>`;
  }
  if (!gaveta.classList.contains('aberta')) {
    gaveta.classList.add('aberta');
    $('#veu').classList.add('aberto');
    document.body.style.overflow = 'hidden';
    tocar('abrir');
  }
  if (!estado.detalhe.hist) {
    const [hist, of] = await Promise.all([
      json(`historico/${id}.json`).catch(() => ({ dias: [] })),
      json(`ofertas/${id}.json`).catch(() => ({ ofertas: [] })),
    ]);
    if (estado.detalhe?.id !== id) return;
    estado.detalhe.hist = hist;
    estado.detalhe.ofertas = (of.ofertas ?? []).filter((o) => o.ativo !== false).map((o) => ({
      p: id, id: o.id, f: o.fonte, t: o.titulo, v: o.preco, va: o.precoVisto, c: o.condicao, u: o.url, i: o.imagem, uf: o.uf, l: o.loja, fg: o.freteGratis ? 1 : 0, pv: o.primeiroVisto, ve: o.vistoEm,
    }));
  }
  renderDetalhe();
}

function fecharGaveta() {
  const g = $('#gaveta');
  if (!g.classList.contains('aberta')) return;
  g.classList.remove('aberta');
  $('#veu').classList.remove('aberto');
  document.body.style.overflow = '';
  estado.detalhe = null;
  tocar('fechar');
}

function renderDetalhe() {
  const d = estado.detalhe;
  const p = estado.porId.get(d.id);
  const cat = estado.categorias.get(p.categoria);
  const dias = d.hist.dias ?? [];
  const ult = dias.at(-1);
  const fav = favs.ler()[p.id];
  const ofertas = d.ofertas;
  const menor = ofertas.length ? ofertas.reduce((a, b) => (b.v < a.v ? b : a)) : null;
  const pct = menor && p.refMin ? ((menor.v - p.refMin) / p.refMin) * 100 : null;
  const media = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const media7 = media(dias.slice(-7).map((x) => x.todos?.med).filter(Boolean));
  const fontesHoje = ult?.fontes ?? {};

  $('#gaveta').innerHTML = `
  <div class="gaveta__topo">
    <h2>${esc(p.nome)}</h2>
    <button class="btn-icone" id="d-compartilhar" title="Copiar link" data-som="sucesso">${ICONES.externo}<span class="txt">Link</span></button>
    <button class="btn-icone" data-fechar aria-label="Fechar (Esc)" data-som="nenhum">${ICONES.fechar}</button>
  </div>
  <div class="gaveta__corpo">
    <section class="det-cabeca">
      <div class="det-cabeca__img">${p.imagem ? `<img src="${esc(p.imagem)}" alt="" referrerpolicy="no-referrer">` : `<div class="sem-img" style="width:72px;color:var(--borda-forte)">${iconeCategoria(p.categoria)}</div>`}</div>
      <div>
        <span class="rotulo">${esc(cat?.nome ?? '')}${p.marca ? ' · ' + esc(p.marca) : ''}</span>
        <h3>${esc(p.nome)}</h3>
        ${menor ? `<div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap">${precoHtml(menor.v)} ${variacaoHtml(pct)}</div>
          <div class="card__onde" style="margin-top:8px">Menor preço agora em <span class="loja"><i style="background:${infoLoja(menor.f).cor}"></i>${esc(infoLoja(menor.f).nome)}</span>${condicaoHtml(menor.c)}</div>`
          : '<p class="sub">Sem ofertas no momento.</p>'}
        <div class="det-acoes">
          ${menor ? `<a class="botao" href="${esc(menor.u)}" target="_blank" rel="noopener noreferrer nofollow" data-som="abrir">Ver oferta mais barata ${ICONES.seta.replace('<svg', '<svg width="16" height="16"')}</a>` : ''}
          <button class="botao sec" id="d-fav" data-som="${fav ? 'fechar' : 'sucesso'}">${fav ? ICONES.favoritoCheio.replace('<svg', '<svg width="16" height="16" style="color:var(--4g-rosa)"') : ICONES.favorito.replace('<svg', '<svg width="16" height="16"')} ${fav ? 'Favoritado' : 'Favoritar'}</button>
          <a class="botao sec" href="${urlIssue('registrar-preco.yml', { produto: p.id, title: `[preço] ${p.nome}` })}" target="_blank" rel="noopener" title="Viu um preço na Terabyte, Pichau, Gigantec ou loja física? Registre aqui." data-som="abrir">${ICONES.lapis.replace('<svg', '<svg width="16" height="16"')} Registrar preço visto</a>
        </div>
        <div class="alerta-preco" style="margin-top:12px">
          ${ICONES.sino.replace('<svg', '<svg width="18" height="18" style="color:var(--texto-3)"')}
          <label for="d-alvo" style="font-size:13px;color:var(--texto-2)">Avisar quando chegar a</label>
          <input id="d-alvo" class="campo" type="number" inputmode="numeric" placeholder="R$" value="${fav?.alvo ?? ''}">
          <button class="botao sec peq" id="d-alvo-ok">Salvar alerta</button>
        </div>
      </div>
    </section>

    <section class="tiles">
      ${tile('Menor agora', menor ? moeda(menor.v) : '—', menor ? infoLoja(menor.f).nome : '')}
      ${tile('Mediana hoje', moeda(ult?.todos?.med), ult ? `${ult.todos.n} ofertas em ${dataCurta(ult.d)}` : '')}
      ${tile('Média 7 dias', moeda(media7), 'das medianas diárias')}
      ${tile('Média 30 dias', moeda(p.media30), `${Math.min(dias.length, 30)} dia(s) de histórico`)}
      ${tile('Mínimo 30 dias', moeda(p.min30), 'menor anúncio visto')}
      ${tile('Novo', moeda(ult?.novo?.min), ult?.novo ? `mediana ${moeda(ult.novo.med)}` : 'sem ofertas')}
      ${tile('Usado', moeda(ult?.usado?.min), ult?.usado ? `mediana ${moeda(ult.usado.med)}` : 'sem ofertas')}
    </section>

    <section class="bloco">
      <div class="bloco__topo">
        <h4>Histórico de preço</h4>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <div class="segmentado" id="d-cond">${[['todos', 'Todos'], ['novo', 'Novo'], ['usado', 'Usado']].map(([v, n]) => `<button data-v="${v}" aria-pressed="${det.cond === v}" data-som="alternar">${n}</button>`).join('')}</div>
          <div class="segmentado" id="d-periodo">${[[7, '7d'], [30, '30d'], [90, '90d'], [3650, 'Tudo']].map(([v, n]) => `<button data-v="${v}" aria-pressed="${det.periodo === v}" data-som="alternar">${n}</button>`).join('')}</div>
        </div>
      </div>
      <div class="grafico" id="d-grafico"></div>
      <div class="legenda" style="margin-top:10px">
        <span><i style="background:#00D7FF"></i>Mediana do dia</span>
        <span><i style="background:#FF0649"></i>Menor preço do dia</span>
        <span><i style="background:#c38bff"></i>Média do dia</span>
        <span><i style="background:rgba(155,35,253,.35);height:8px"></i>Faixa típica (25%–75%)</span>
      </div>
    </section>

    ${Object.keys(fontesHoje).length ? `<section class="bloco">
      <div class="bloco__topo"><h4>Por loja hoje</h4></div>
      <table class="tabela"><thead><tr><th>Loja</th><th class="num">Ofertas</th><th class="num">Menor</th><th class="num">Mediana</th><th class="num">Média</th></tr></thead><tbody>
      ${Object.entries(fontesHoje).sort((a, b) => a[1].min - b[1].min).map(([f, s]) => `<tr><td><span class="loja"><i style="background:${infoLoja(f).cor}"></i>${esc(infoLoja(f).nome)}</span></td><td class="num">${s.n}</td><td class="num">${moeda(s.min)}</td><td class="num">${moeda(s.med)}</td><td class="num">${moeda(s.media)}</td></tr>`).join('')}
      </tbody></table></section>` : ''}

    <section class="bloco">
      <div class="bloco__topo">
        <h4>Ofertas agora <span style="color:var(--texto-3);font-weight:500" id="d-n"></span></h4>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <div class="filtros__lojas" id="d-lojas">${[...new Set(ofertas.map((o) => o.f))].map((f) => `<button class="chip" data-loja="${esc(f)}" aria-pressed="${det.lojas.includes(f)}" data-som="alternar"><span class="ponto" style="background:${infoLoja(f).cor}"></span>${esc(infoLoja(f).nome)}</button>`).join('')}</div>
          <select class="seletor" id="d-ordem"><option value="preco-asc">Menor preço</option><option value="preco-desc">Maior preço</option><option value="recentes">Mais recentes</option></select>
        </div>
      </div>
      <div class="ofertas" id="d-ofertas"></div>
    </section>

    <section class="bloco">
      <div class="bloco__topo"><h4>Buscar “${esc(p.busca)}” em outras lojas</h4><span style="font-size:12px;color:var(--texto-3)">Terabyte, Pichau e Gigantec não permitem coleta automática: confira lá e registre o preço.</span></div>
      ${linksLojas(p.busca)}
    </section>
  </div>`;

  $('#d-ordem').value = det.ordem;
  renderGraficoDetalhe();
  renderOfertasDetalhe();
  ligarDetalhe(p);
}

const tile = (rot, val, extra) => `<div class="tile"><div class="tile__rot">${rot}</div><div class="tile__val">${val}</div><div class="tile__extra">${esc(extra ?? '')}</div></div>`;

function renderGraficoDetalhe() {
  const d = estado.detalhe;
  const dias = (d.hist.dias ?? []).slice(-det.periodo);
  const g = det.cond;
  const pega = (x) => x[g === 'todos' ? 'todos' : g];
  const detalhes = Object.fromEntries(dias.map((x) => [x.d, { n: pega(x)?.n ?? 0, fonte: x.menor?.fonte }]));
  desenharHistorico($('#d-grafico'), {
    series: [
      { nome: 'Mediana', cor: '#00D7FF', area: true, pontos: dias.map((x) => ({ d: x.d, v: pega(x)?.med ?? null })) },
      { nome: 'Média', cor: '#c38bff', tracejado: true, pontos: dias.map((x) => ({ d: x.d, v: pega(x)?.media ?? null })) },
      { nome: 'Menor', cor: '#FF0649', pontos: dias.map((x) => ({ d: x.d, v: pega(x)?.min ?? null })) },
    ],
    faixa: dias.map((x) => ({ d: x.d, min: pega(x)?.p25 ?? null, max: pega(x)?.p75 ?? null })),
    detalhes,
  });
}

function renderOfertasDetalhe() {
  const d = estado.detalhe;
  const p = estado.porId.get(d.id);
  let lista = d.ofertas.filter((o) => (det.cond === 'novo' ? o.c !== 'usado' : det.cond === 'usado' ? o.c === 'usado' : true));
  if (det.lojas.length) lista = lista.filter((o) => det.lojas.includes(o.f));
  lista = lista.map((o) => ({ ...o, ref: o.c === 'usado' ? (p.medUsado ?? p.med) : (p.medNovo ?? p.med) }));
  lista.sort(det.ordem === 'preco-desc' ? (a, b) => b.v - a.v : det.ordem === 'recentes' ? (a, b) => (b.pv ?? '').localeCompare(a.pv ?? '') : (a, b) => a.v - b.v);
  $('#d-n').textContent = `(${lista.length})`;
  const min = Math.min(...lista.map((o) => o.v));
  $('#d-ofertas').innerHTML = lista.length
    ? lista.slice(0, 120).map((o, i) => linhaOferta(o, i, { mostrarProduto: false, melhor: o.v === min })).join('')
    : '<div class="vazio" style="padding:30px">Nenhuma oferta com esse filtro.</div>';
}

function ligarDetalhe(p) {
  $('#d-cond').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    det.cond = b.dataset.v;
    $$('#d-cond button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderGraficoDetalhe(); renderOfertasDetalhe();
  });
  $('#d-periodo').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    det.periodo = Number(b.dataset.v);
    $$('#d-periodo button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderGraficoDetalhe();
  });
  $('#d-lojas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-loja]'); if (!b) return;
    const s = new Set(det.lojas); s.has(b.dataset.loja) ? s.delete(b.dataset.loja) : s.add(b.dataset.loja);
    det.lojas = [...s];
    b.setAttribute('aria-pressed', String(s.has(b.dataset.loja)));
    renderOfertasDetalhe();
  });
  $('#d-ordem').addEventListener('change', (e) => { det.ordem = e.target.value; renderOfertasDetalhe(); });
  $('#d-fav').addEventListener('click', () => {
    const ligado = favs.alternar(p.id);
    toast(ligado ? `<b>${esc(p.nome)}</b> nos favoritos.` : 'Removido dos favoritos.', ligado ? 'bom' : '');
    renderDetalhe();
    if (estado.rota.vista === 'favoritos' || ligado !== undefined) renderResultados();
  });
  $('#d-alvo-ok').addEventListener('click', async () => {
    const v = Number($('#d-alvo').value);
    if (!v) { favs.alvo(p.id, null); toast('Alerta removido.'); return; }
    favs.alvo(p.id, v);
    tocar('sucesso');
    toast(`Alerta criado: aviso quando <b>${esc(p.nome)}</b> chegar a ${moeda(v)}. O aviso aparece ao abrir o Radar.`, 'bom', 6000);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    renderDetalhe();
    renderResultados();
  });
  $('#d-compartilhar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); toast('Link copiado.', 'bom'); } catch { toast(location.href); }
  });
  new ResizeObserver(debounce(() => estado.detalhe && renderGraficoDetalhe(), 120)).observe($('#d-grafico'));
}

/* ============================ utilidades de UI ============================ */

function urlIssue(template, campos = {}) {
  const u = new URL(`https://github.com/${REPO}/issues/new`);
  u.searchParams.set('template', template);
  for (const [k, v] of Object.entries(campos)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

function toast(html, tipo = '', ms = 3800) {
  const t = document.createElement('div');
  t.className = `toast ${tipo}`;
  t.innerHTML = html;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('sai'); setTimeout(() => t.remove(), 260); }, ms);
}

/* ============================ ciclo ============================ */

function aoMudarRota() {
  const antes = estado.rota;
  estado.rota = lerRota();
  const r = estado.rota;
  const chave = `${r.vista}|${r.cat}`;
  if (chave !== estado.chaveShell) {
    estado.chaveShell = chave;
    estado.pagina = 1;
    renderShell();
    renderResumo();
    if (antes.vista) window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (['q', 'cond', 'lojas', 'uf', 'min', 'max', 'abaixo', 'ordem'].some((k) => String(antes[k]) !== String(r[k]))) {
    estado.pagina = 1;
  }
  renderLateral();
  sincronizarControles();
  renderResultados();
  if (r.p) abrirProduto(r.p); else fecharGaveta();
  document.title = r.p && estado.porId.get(r.p) ? `${estado.porId.get(r.p).nome} · Radar4Gamers` : 'Radar4Gamers · Radar de preços de hardware';
}

function ligarEventosGlobais() {
  // busca
  const busca = $('#busca');
  const aplicar = debounce(() => {
    const q = busca.value.trim();
    // buscar a partir de "favoritos" leva para produtos
    ir({ q, vista: estado.rota.vista === 'favoritos' ? 'produtos' : estado.rota.vista });
  }, 220);
  busca.addEventListener('input', () => { $('#busca-form').classList.toggle('tem-texto', Boolean(busca.value)); aplicar(); });
  $('#busca-form').addEventListener('submit', (e) => { e.preventDefault(); busca.blur(); });
  $('#busca-limpar').addEventListener('click', () => { busca.value = ''; $('#busca-form').classList.remove('tem-texto'); ir({ q: '' }); busca.focus(); });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); busca.focus(); busca.select(); }
    if (e.key === 'Escape' && estado.rota.p) ir({ p: '' }, { historico: false });
  });

  // cliques em cards, favoritos, "mostrar mais", fechar
  document.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.preventDefault(); e.stopPropagation();
      const ligado = favs.alternar(fav.dataset.fav);
      fav.setAttribute('aria-pressed', String(ligado));
      fav.innerHTML = ligado ? ICONES.favoritoCheio : ICONES.favorito;
      fav.dataset.som = ligado ? 'fechar' : 'sucesso';
      if (estado.rota.vista === 'favoritos') renderResultados();
      return;
    }
    const abrir = e.target.closest('[data-abrir]');
    if (abrir) { e.preventDefault(); e.stopPropagation(); ir({ p: abrir.dataset.abrir }, { historico: true }); return; }
    const card = e.target.closest('[data-produto]');
    if (card) { ir({ p: card.dataset.produto }, { historico: true }); return; }
    if (e.target.closest('#mais')) { estado.pagina++; renderResultados(); return; }
    if (e.target.closest('[data-fechar]') || e.target.id === 'veu') { ir({ p: '' }); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('[data-produto]')) ir({ p: e.target.dataset.produto }, { historico: true });
  });

  // som
  const bSom = $('#btn-som');
  const pintarSom = () => { bSom.innerHTML = somLigado() ? ICONES.somOn : ICONES.somOff; bSom.setAttribute('aria-pressed', String(somLigado())); bSom.title = somLigado() ? 'Sons ligados' : 'Sons desligados'; };
  pintarSom();
  bSom.addEventListener('click', () => { alternarSom(); pintarSom(); });

  $('#btn-favs').addEventListener('click', () => ir({ vista: 'favoritos', p: '', cat: '' }, { historico: true }));

  // instalar PWA
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    estado.instalar = e;
    $('#btn-instalar').hidden = false;
  });
  $('#btn-instalar').addEventListener('click', async () => {
    if (!estado.instalar) return;
    estado.instalar.prompt();
    const { outcome } = await estado.instalar.userChoice;
    if (outcome === 'accepted') { $('#btn-instalar').hidden = true; tocar('sucesso'); }
    estado.instalar = null;
  });

  // conexão
  const rede = () => document.body.classList.toggle('sem-rede', !navigator.onLine);
  window.addEventListener('online', rede);
  window.addEventListener('offline', rede);
  rede();

  window.addEventListener('hashchange', aoMudarRota);
  window.addEventListener('popstate', aoMudarRota);
}

async function iniciar() {
  instalarSonsGlobais();
  ligarEventosGlobais();
  atualizarContadorFavs();
  $('#principal').innerHTML = `<div class="grade">${'<div class="esqueleto"></div>'.repeat(8)}</div>`;
  try {
    await Promise.all([carregarDados(), carregarOfertas()]);
  } catch (e) {
    console.error(e);
    $('#principal').innerHTML = `<div class="vazio"><h3>Não consegui carregar os dados</h3><p>${esc(e.message)}</p><p><button class="botao" onclick="location.reload()">Tentar de novo</button></p></div>`;
    tocar('erro');
    return;
  }
  aoMudarRota();
  verificarAlertas();
  // primeira visita da sessão: som de abertura (só toca se o navegador já permitiu áudio)
  if (!sessionStorage.getItem('radar:iniciou')) { sessionStorage.setItem('radar:iniciou', '1'); tocar('inicio'); }

  const dev = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('sw=1');
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !dev) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            toast('Nova versão do Radar disponível. <button class="botao-texto" onclick="location.reload()">Atualizar</button>', '', 10000);
          }
        });
      });
    }).catch(() => {});
  }
}

iniciar();

// exposto para depuração no console
window.radar = { estado, ir };
