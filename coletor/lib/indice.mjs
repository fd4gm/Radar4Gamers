// Estatísticas diárias e geração do índice (resumo que o site carrega primeiro).
import path from 'node:path';
import { resumo } from './estatisticas.mjs';
import { DADOS, lerJson, salvarJson, hojeSP } from './arquivos.mjs';

/** Um registro de histórico: estatísticas do dia por grupo. */
export function estatisticasDoDia(dia, ofertas) {
  if (!ofertas.length) return null;
  const precos = (fn) => ofertas.filter(fn).map((o) => o.preco);
  const fontes = {};
  for (const f of new Set(ofertas.map((o) => o.fonte))) fontes[f] = resumo(precos((o) => o.fonte === f));
  const menor = ofertas.reduce((a, b) => (b.preco < a.preco ? b : a));
  const reg = {
    d: dia,
    todos: resumo(precos(() => true)),
    novo: resumo(precos((o) => o.condicao === 'novo' || o.condicao === 'openbox')),
    usado: resumo(precos((o) => o.condicao === 'usado')),
    fontes,
    menor: { preco: menor.preco, fonte: menor.fonte, titulo: menor.titulo, url: menor.url, condicao: menor.condicao },
  };
  for (const k of ['novo', 'usado']) if (!reg[k]) delete reg[k];
  return reg;
}

const media = (v) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null);

/** Média das medianas diárias de um grupo nos últimos N dias. */
function mediaPeriodo(dias, grupo, n) {
  return media(dias.slice(-n).map((d) => d[grupo]?.med).filter(Boolean));
}

function compactarOferta(o, produto) {
  return {
    p: produto.id, id: o.id, f: o.fonte, t: o.titulo, v: o.preco, va: o.precoVisto ?? null,
    c: o.condicao, u: o.url, i: o.imagem ?? null, uf: o.uf ?? null, l: o.loja ?? null,
    fg: o.freteGratis ? 1 : 0, pv: o.primeiroVisto ?? null, ve: o.vistoEm ?? null,
  };
}

/** Lê todos os arquivos de ofertas/histórico e gera indice.json e todas-ofertas.json. */
export async function gerarIndice(catalogo, statusFontes) {
  const anterior = await lerJson(path.join(DADOS, 'indice.json'), {});
  const produtos = [];
  const todas = [];
  let total = 0;

  const especificas = new Set(catalogo.categorias.filter((c) => c.especifico).map((c) => c.id));
  for (const p of catalogo.produtos) {
    const hist = await lerJson(path.join(DADOS, 'historico', `${p.id}.json`), { dias: [] });
    const of = await lerJson(path.join(DADOS, 'ofertas', `${p.id}.json`), { ofertas: [] });
    const ativas = of.ofertas.filter((o) => o.ativo !== false);
    const dias = hist.dias ?? [];
    const ult = dias.at(-1) ?? null;
    total += ativas.length;

    const menorDe = (fn) => ativas.filter(fn).reduce((a, b) => (!a || b.preco < a.preco ? b : a), null);
    const menor = menorDe(() => true);
    const menorNovo = menorDe((o) => o.condicao !== 'usado');
    const menorUsado = menorDe((o) => o.condicao === 'usado');
    const imagem = (menorNovo?.imagem ? menorNovo : ativas.find((o) => o.imagem))?.imagem ?? p.imagem ?? null;

    const media30 = mediaPeriodo(dias, 'todos', 30);
    // referência para "está barato?": média dos MENORES preços dos dias anteriores (sem hoje)
    const anteriores = dias.filter((d) => d.d !== ult?.d).slice(-30);
    const mediaMin = (g) => media(anteriores.map((d) => d[g]?.min).filter(Boolean));
    const med = ult?.todos?.med ?? null;

    produtos.push({
      id: p.id,
      nome: p.nome,
      categoria: p.categoria,
      marca: p.marca ?? null,
      tags: p.tags ?? [],
      imagem,
      ofertas: ativas.length,
      fontes: [...new Set(ativas.map((o) => o.fonte))],
      dia: ult?.d ?? null,
      menor: menor ? { v: menor.preco, f: menor.fonte, c: menor.condicao, u: menor.url, t: menor.titulo } : null,
      menorNovo: menorNovo ? { v: menorNovo.preco, f: menorNovo.fonte, u: menorNovo.url } : null,
      menorUsado: menorUsado ? { v: menorUsado.preco, f: menorUsado.fonte, u: menorUsado.url } : null,
      med,
      medNovo: ult?.novo?.med ?? null,
      medUsado: ult?.usado?.med ?? null,
      especifico: p.especifico ?? especificas.has(p.categoria),
      p25: ult?.todos?.p25 ?? null,
      p25Novo: ult?.novo?.p25 ?? null,
      p25Usado: ult?.usado?.p25 ?? null,
      media7: mediaPeriodo(dias, 'todos', 7),
      media30,
      media30Novo: mediaPeriodo(dias, 'novo', 30),
      media30Usado: mediaPeriodo(dias, 'usado', 30),
      refMin: mediaMin('todos'),
      refMinNovo: mediaMin('novo'),
      refMinUsado: mediaMin('usado'),
      diasHistorico: dias.length,
      min30: dias.slice(-30).reduce((m, d) => (d.todos?.min && (m == null || d.todos.min < m) ? d.todos.min : m), null),
      variacao: med && media30 ? Math.round(((med - media30) / media30) * 1000) / 10 : null,
      // série curta para o mini-gráfico: [dia, mediana, mínimo, med novo, med usado]
      serie: dias.slice(-30).map((d) => [d.d, d.todos?.med ?? null, d.todos?.min ?? null, d.novo?.med ?? null, d.usado?.med ?? null]),
    });

    for (const o of ativas.slice(0, 60)) todas.push(compactarOferta(o, p));
  }

  const meta = {
    geradoEm: new Date().toISOString(),
    dia: hojeSP(),
    produtos: produtos.length,
    ofertas: total,
    fontes: statusFontes ?? anterior.meta?.fontes ?? {},
  };
  await salvarJson(path.join(DADOS, 'indice.json'), { meta, produtos }, { compacto: true });
  await salvarJson(path.join(DADOS, 'todas-ofertas.json'), { geradoEm: meta.geradoEm, ofertas: todas }, { compacto: true });
  return meta;
}
