// Gráficos em SVG puro: sparkline dos cards e gráfico de histórico com dica ao passar o mouse.
import { moeda, moedaCurta, dataCurta, esc } from './util.js';
import { infoLoja } from './config.js';

let gid = 0;

/** Mini-gráfico (mediana diária). */
export function sparkline(valores, { cor = '#00D7FF' } = {}) {
  const v = valores.filter((x) => x != null);
  if (v.length < 2) return '';
  const w = 92, h = 28, p = 2;
  const min = Math.min(...v), max = Math.max(...v);
  const amp = max - min || 1;
  const pts = v.map((y, i) => [p + (i * (w - 2 * p)) / (v.length - 1), h - p - ((y - min) / amp) * (h - 2 * p)]);
  const d = pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('');
  const id = `sg${++gid}`;
  const ult = pts.at(-1);
  return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".35"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${ult[0].toFixed(1)},${h}L${p},${h}Z" fill="url(#${id})"/>
    <path d="${d}" fill="none" stroke="${cor}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${ult[0].toFixed(1)}" cy="${ult[1].toFixed(1)}" r="2.4" fill="${cor}"/></svg>`;
}

function escalaBonita(min, max, n = 4) {
  const amp = max - min || max || 1;
  const passoBruto = amp / n;
  const mag = 10 ** Math.floor(Math.log10(passoBruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= passoBruto) ?? passoBruto;
  const ini = Math.floor(min / passo) * passo;
  const fim = Math.ceil(max / passo) * passo;
  const marcas = [];
  for (let x = ini; x <= fim + passo / 2; x += passo) marcas.push(x);
  return { ini, fim, marcas };
}

/**
 * Gráfico do histórico.
 * series: [{ nome, cor, pontos: [{d, v}], tracejado?, area? }]
 * faixa: [{d, min, max}] (opcional) — sombreado entre mínimo e máximo.
 */
export function desenharHistorico(alvo, { series, faixa = null, detalhes = {} }) {
  const todas = series.flatMap((s) => s.pontos.filter((p) => p.v != null));
  if (!todas.length) {
    alvo.innerHTML = '<div class="sem-historico">Ainda não há histórico para este filtro.<br>O primeiro ponto aparece depois da próxima coleta.</div>';
    return;
  }
  const dias = [...new Set(series.flatMap((s) => s.pontos.map((p) => p.d)))].sort();
  const rect = alvo.getBoundingClientRect();
  const W = Math.max(300, rect.width || 700), H = Math.max(200, rect.height || 280);
  const m = { t: 14, r: 16, b: 28, l: 64 };
  const vals = [...todas.map((p) => p.v), ...(faixa ?? []).flatMap((f) => [f.min, f.max]).filter((x) => x != null)];
  const { ini, fim, marcas } = escalaBonita(Math.min(...vals) * 0.97, Math.max(...vals) * 1.02);
  const x = (d) => m.l + (dias.length === 1 ? (W - m.l - m.r) / 2 : (dias.indexOf(d) * (W - m.l - m.r)) / (dias.length - 1));
  const y = (v) => m.t + (1 - (v - ini) / (fim - ini || 1)) * (H - m.t - m.b);

  const linha = (pts) => pts.filter((p) => p.v != null).map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const id = `gh${++gid}`;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Histórico de preços"><defs>`;
  series.forEach((s, i) => { svg += `<linearGradient id="${id}a${i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.cor}" stop-opacity=".28"/><stop offset="1" stop-color="${s.cor}" stop-opacity="0"/></linearGradient>`; });
  svg += '</defs><g class="eixo">';
  for (const t of marcas) svg += `<line class="grade-linha" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 10}" y="${y(t) + 4}" text-anchor="end">${moedaCurta(t)}</text>`;
  const passoRot = Math.max(1, Math.ceil(dias.length / Math.floor((W - m.l) / 70)));
  dias.forEach((d, i) => { if (i % passoRot === 0 || i === dias.length - 1) svg += `<text x="${x(d)}" y="${H - 8}" text-anchor="middle">${dataCurta(d)}</text>`; });
  svg += '</g>';

  if (faixa?.length > 1) {
    const f = faixa.filter((p) => p.min != null && p.max != null);
    const topo = f.map((p, i) => `${i ? 'L' : 'M'}${x(p.d)},${y(p.max)}`).join('');
    const base = [...f].reverse().map((p) => `L${x(p.d)},${y(p.min)}`).join('');
    svg += `<path d="${topo}${base}Z" fill="rgba(155,35,253,.10)"/>`;
  }
  series.forEach((s, i) => {
    const pts = s.pontos.filter((p) => p.v != null);
    if (!pts.length) return;
    if (s.area && pts.length > 1) svg += `<path d="${linha(pts)}L${x(pts.at(-1).d)},${H - m.b}L${x(pts[0].d)},${H - m.b}Z" fill="url(#${id}a${i})"/>`;
    svg += `<path d="${linha(pts)}" fill="none" stroke="${s.cor}" stroke-width="${s.tracejado ? 1.6 : 2.4}" ${s.tracejado ? 'stroke-dasharray="5 5"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    if (pts.length <= 40) pts.forEach((p) => { svg += `<circle cx="${x(p.d)}" cy="${y(p.v)}" r="${pts.length === 1 ? 5 : 2.6}" fill="${s.cor}"/>`; });
  });
  svg += `<line class="cursor" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="rgba(255,255,255,.25)" stroke-width="1" opacity="0"/>`;
  svg += `<rect class="captura" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/></svg>`;

  alvo.innerHTML = svg + '<div class="grafico__dica"></div>';
  const dica = alvo.querySelector('.grafico__dica');
  const cursor = alvo.querySelector('.cursor');
  const svgEl = alvo.querySelector('svg');

  const mostrar = (cx) => {
    const b = svgEl.getBoundingClientRect();
    const px = ((cx - b.left) / b.width) * W;
    let melhor = dias[0], dist = Infinity;
    for (const d of dias) { const dd = Math.abs(x(d) - px); if (dd < dist) { dist = dd; melhor = d; } }
    const linhas = series.map((s) => {
      const p = s.pontos.find((q) => q.d === melhor);
      return p?.v != null ? `<div class="l"><span style="color:${s.cor}">${esc(s.nome)}</span><b>${moeda(p.v)}</b></div>` : '';
    }).join('');
    const det = detalhes[melhor];
    const extra = det ? `<div class="l" style="color:var(--texto-3)"><span>${det.n} ofertas</span><span>menor: ${esc(infoLoja(det.fonte).nome)}</span></div>` : '';
    dica.innerHTML = `<div style="margin-bottom:6px;color:var(--texto-2)">${dataCurta(melhor)}</div>${linhas}${extra}`;
    const xp = (x(melhor) / W) * b.width;
    dica.style.left = `${Math.min(Math.max(xp, 90), b.width - 90)}px`;
    dica.style.top = `${(m.t / H) * b.height + 40}px`;
    dica.classList.add('visivel');
    cursor.setAttribute('x1', x(melhor)); cursor.setAttribute('x2', x(melhor)); cursor.setAttribute('opacity', 1);
  };
  const esconder = () => { dica.classList.remove('visivel'); cursor.setAttribute('opacity', 0); };
  svgEl.addEventListener('pointermove', (e) => mostrar(e.clientX));
  svgEl.addEventListener('pointerleave', esconder);
}
