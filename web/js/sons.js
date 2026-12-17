// SFX da UI com variações sorteadas (nunca repete a mesma variação seguida)
// e leve variação de tom/volume a cada toque. Sons da Biblioteca 4Gamers (UI_UX).
const BASE = new URL('../sfx/', import.meta.url);

const BANCO = {
  hover: { arquivos: ['hover-1', 'hover-2', 'hover-3', 'hover-4', 'hover-5'], volume: 0.22, intervalo: 70 },
  click: { arquivos: ['click-1', 'click-2', 'click-3', 'click-4'], volume: 0.45, intervalo: 40 },
  abrir: { arquivos: ['abrir-1', 'abrir-2'], volume: 0.45, intervalo: 120 },
  fechar: { arquivos: ['fechar-1', 'fechar-2'], volume: 0.4, intervalo: 120 },
  alternar: { arquivos: ['alternar-1', 'alternar-2'], volume: 0.35, intervalo: 60 },
  sucesso: { arquivos: ['sucesso-1', 'sucesso-2'], volume: 0.5, intervalo: 300 },
  erro: { arquivos: ['erro-1', 'erro-2'], volume: 0.45, intervalo: 300 },
  alerta: { arquivos: ['alerta-1', 'alerta-2'], volume: 0.5, intervalo: 800 },
  inicio: { arquivos: ['inicio-1'], volume: 0.35, intervalo: 2000 },
};

let ctx = null;
let mestre = null;
const buffers = new Map();
const ultimaVariacao = {};
const ultimoToque = {};
let ligado = localStorage.getItem('radar:som') !== 'off';
let desbloqueado = false;

function contexto() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    mestre = ctx.createGain();
    mestre.gain.value = 0.9;
    mestre.connect(ctx.destination);
  }
  return ctx;
}

async function carregar(nome) {
  if (buffers.has(nome)) return buffers.get(nome);
  const p = fetch(new URL(`${nome}.mp3`, BASE))
    .then((r) => r.arrayBuffer())
    .then((b) => new Promise((ok, falha) => contexto().decodeAudioData(b, ok, falha)))
    .catch(() => null);
  buffers.set(nome, p);
  return p;
}

/** Pré-carrega tudo depois do primeiro gesto do usuário (política de autoplay). */
function desbloquear() {
  if (desbloqueado) return;
  desbloqueado = true;
  const c = contexto();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  Object.values(BANCO).forEach((g) => g.arquivos.forEach(carregar));
}
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, desbloquear, { once: false, passive: true, capture: true }));

function sortear(tipo) {
  const lista = BANCO[tipo].arquivos;
  if (lista.length === 1) return lista[0];
  let i;
  do { i = Math.floor(Math.random() * lista.length); } while (i === ultimaVariacao[tipo]);
  ultimaVariacao[tipo] = i;
  return lista[i];
}

export async function tocar(tipo) {
  if (!ligado || !desbloqueado || !BANCO[tipo]) return;
  const agora = performance.now();
  if (agora - (ultimoToque[tipo] ?? 0) < BANCO[tipo].intervalo) return;
  ultimoToque[tipo] = agora;
  const c = contexto();
  if (!c) return;
  const buf = await carregar(sortear(tipo));
  if (!buf) return;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 1 + (Math.random() * 0.08 - 0.04); // ±4% de tom
  const g = c.createGain();
  g.gain.value = BANCO[tipo].volume * (0.85 + Math.random() * 0.15);
  src.connect(g).connect(mestre);
  src.start();
}

export function somLigado() { return ligado; }
export function alternarSom() {
  ligado = !ligado;
  localStorage.setItem('radar:som', ligado ? 'on' : 'off');
  if (ligado) { desbloquear(); tocar('alternar'); }
  return ligado;
}

/**
 * Liga sons automaticamente por atributo:
 *  data-som="click|abrir|..." no clique; hover em elementos com data-hover ou classes interativas.
 */
export function instalarSonsGlobais() {
  const SELETOR_HOVER = '.card, .botao, .btn-icone, .cat, .chip, .aba, .oferta, .loja-link, [data-hover]';
  let ultimoAlvo = null;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const alvo = e.target.closest(SELETOR_HOVER);
    if (alvo && alvo !== ultimoAlvo) tocar('hover');
    ultimoAlvo = alvo;
  });
  document.addEventListener('click', (e) => {
    const alvo = e.target.closest('[data-som], button, a, .card, .oferta, select');
    if (!alvo || alvo.dataset.som === 'nenhum') return;
    tocar(alvo.dataset.som || 'click');
  }, true);
  document.addEventListener('change', (e) => {
    if (e.target.matches('select, input[type=checkbox]')) tocar('alternar');
  }, true);
}
