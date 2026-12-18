#!/usr/bin/env node
// Coletor do Radar4Gamers.
// Uso: node coletor/coletar.mjs [--produto rtx-4060] [--categoria placas-de-video]
//      [--fonte olx] [--limite 5] [--sem-salvar] [--reindexar]
import path from 'node:path';
import { listarFontes } from './fontes/index.mjs';
import { Bloqueado, esperar } from './lib/http.mjs';
import { anuncioCasa, normalizar } from './lib/texto.mjs';
import { removerForaDaCurva } from './lib/estatisticas.mjs';
import { DADOS, lerJson, salvarJson, hojeSP } from './lib/arquivos.mjs';
import { gerarIndice, estatisticasDoDia } from './lib/indice.mjs';
import { carregarEnv } from './lib/env.mjs';
import { processarAlertas } from './lib/alertas.mjs';

carregarEnv();

const args = process.argv.slice(2);
const opt = (nome) => {
  const i = args.indexOf(`--${nome}`);
  return i === -1 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true);
};

const PAUSA_MS = Number(process.env.RADAR_PAUSA_MS ?? 2500);
const SALVAR = !opt('sem-salvar');
const hoje = hojeSP();
let FONTES = [];

/** Títulos que começam assim não são peça avulsa. */
const PREFIXOS_FORA = ['pc gamer', 'computador', 'kit upgrade', 'notebook', 'cpu gamer', 'pc completo', 'kit gamer', 'combo'];

export function ofertaCasa(oferta, produto, categoria) {
  const t = normalizar(oferta.titulo);
  const modelo = produto.id?.match(/^(rtx|gtx|rx)-(\d{3,4})(?:-|$)/);
  const anunciado = t.match(/\b(rtx|gtx|rx)\s*(\d{3,4})\b/);
  if (modelo && anunciado && (modelo[1] !== anunciado[1] || modelo[2] !== anunciado[2])) return false;
  if (PREFIXOS_FORA.some((p) => t.startsWith(p))) return false;
  const regras = { ...produto, excluir: [...(categoria?.excluir ?? []), ...(produto.excluir ?? [])] };
  if (!anuncioCasa(oferta.titulo, regras)) return false;
  const catFonte = oferta.categoriaFonte ? normalizar(oferta.categoriaFonte) : null;
  const aceitas = categoria?.categoriasFonte?.[oferta.fonte];
  const hardwareOlx = oferta.fonte === 'olx' && catFonte === 'pecas de hardware' && modelo && anunciado;
  if (catFonte && aceitas?.length && !hardwareOlx && !aceitas.some((c) => catFonte.includes(normalizar(c)))) return false;
  if (produto.precoMin && oferta.preco < produto.precoMin) return false;
  if (produto.precoMax && oferta.preco > produto.precoMax) return false;
  return true;
}

async function coletarProduto(produto, categoria, status) {
  const termo = (f) => produto.buscaFonte?.[f.id]
    ?? [categoria?.prefixoBusca?.[f.id], produto.busca].filter(Boolean).join(' ');
  const ativas = FONTES.filter((f) => status[f.id].estado !== 'bloqueado' && status[f.id].estado !== 'desligado');

  const porFonte = await Promise.all(ativas.map(async (f) => {
    try {
      const brutos = await f.pesquisar(termo(f), { gecko: Boolean(opt('gecko')), apify: Boolean(opt('apify')), categoria: categoria?.id });
      const ok = brutos.filter((o) => ofertaCasa(o, produto, categoria));
      status[f.id].estado = 'ok';
      status[f.id].consultas++;
      status[f.id].anuncios += ok.length;
      return { fonte: f.id, ok: true, ofertas: ok, brutos: brutos.length,
        parcial: Boolean(opt('apify')) && f.id === 'terabyte' && process.env.APIFY_LOJAS_HTML !== '1' };
    } catch (e) {
      if (e instanceof Bloqueado) {
        const desligado = /sem chaves|sem token|GeckoAPI desligada|Apify desligado/.test(e.message);
        status[f.id].estado = desligado ? 'desligado' : 'bloqueado';
        status[f.id].detalhe = desligado ? `${f.nome}: ${e.detalhe}` : e.message;
      } else {
        status[f.id].erros++;
        status[f.id].detalhe = e.message;
      }
      return { fonte: f.id, ok: false, ofertas: [], erro: e.message };
    }
  }));

  // limpa fora da curva separando novo/usado (preços muito diferentes entre si)
  const todas = porFonte.flatMap((r) => r.ofertas);
  const unicas = [...new Map(todas.map((o) => [o.id, o])).values()];
  const novos = removerForaDaCurva(unicas.filter((o) => o.condicao !== 'usado'));
  const usados = removerForaDaCurva(unicas.filter((o) => o.condicao === 'usado'));
  const coletadas = [...novos, ...usados];

  const resumoTxt = porFonte.map((r) => `${r.fonte}:${r.ok ? `${r.ofertas.length}/${r.brutos}` : 'x'}`).join(' ');
  console.log(`  ${produto.id.padEnd(22)} ${String(coletadas.length).padStart(3)} ofertas  (${resumoTxt})`);

  if (!SALVAR) return;

  // mescla com o que já existia
  const arqOfertas = path.join(DADOS, 'ofertas', `${produto.id}.json`);
  const anterior = await lerJson(arqOfertas, { ofertas: [] });
  const antPorId = new Map(anterior.ofertas.map((o) => [o.id, o]));
  // fontes que falharam nesta rodada + preços registrados à mão: mantidos por até 7 dias
  const okAgora = new Set(porFonte.filter((r) => r.ok).map((r) => r.fonte));
  const falharam = { has: (f) => !okAgora.has(f) }; // inclui fontes puladas/bloqueadas e 'manual'
  const idsAgora = new Set(coletadas.map((o) => o.id));
  const parciais = new Set(porFonte.filter(r => r.parcial).map(r => r.fonte));

  const atuais = coletadas.map((o) => {
    const ant = antPorId.get(o.id);
    return {
      ...o,
      primeiroVisto: ant?.primeiroVisto ?? hoje,
      vistoEm: hoje,
      verificadoEm: new Date().toISOString(),
      precoVisto: ant && ant.preco !== o.preco ? ant.preco : (ant?.precoVisto ?? null),
      ativo: true,
    };
  });
  const limite7 = hojeSP(new Date(Date.now() - 7 * 864e5));
  for (const o of anterior.ofertas) {
    if (idsAgora.has(o.id)) continue;
    // Amostra de categoria não comprova que produtos fora dos 20 itens saíram do estoque.
    if (parciais.has(o.fonte) && o.vistoEm >= limite7) { atuais.push(o); continue; }
    if (o.vistoEm === hoje) atuais.push({ ...o, ativo: falharam.has(o.fonte) }); // conta no dia
    else if (falharam.has(o.fonte) && o.vistoEm >= limite7) atuais.push({ ...o, ativo: true }); // fonte falhou: mantém
  }
  atuais.sort((a, b) => a.preco - b.preco);
  await salvarJson(arqOfertas, { produto: produto.id, atualizadoEm: new Date().toISOString(), ofertas: atuais });

  // histórico do dia = união de tudo visto hoje
  const doDia = atuais.filter((o) => o.vistoEm === hoje);
  const arqHist = path.join(DADOS, 'historico', `${produto.id}.json`);
  const hist = await lerJson(arqHist, { produto: produto.id, dias: [] });
  const registro = estatisticasDoDia(hoje, doDia);
  hist.dias = hist.dias.filter((d) => d.d !== hoje);
  if (registro) hist.dias.push(registro);
  hist.dias.sort((a, b) => a.d.localeCompare(b.d));
  await salvarJson(arqHist, hist, { compacto: true });
  if (opt('notificar') || opt('simular-alertas')) {
    try {
      const resultado = await processarAlertas(produto, atuais.filter(o => idsAgora.has(o.id)), { simular: !opt('notificar') });
      console.log(`  Alertas: ${resultado.candidatos} candidatos, ${resultado.enviados} enviados`);
    } catch (e) { console.error(`  Alertas não concluídos: ${e.message}`); process.exitCode = 1; }
  }
}

async function main() {
  if (opt('apify') && opt('gecko')) throw new Error('Escolha somente --apify ou --gecko por execução');
  FONTES = await listarFontes();
  const catalogo = await lerJson(path.join(DADOS, 'catalogo.json'));
  if (!catalogo) throw new Error('web/data/catalogo.json não encontrado');

  if (opt('reindexar')) {
    await gerarIndice(catalogo, null);
    console.log('Índice regenerado.');
    return;
  }

  const categorias = new Map(catalogo.categorias.map((c) => [c.id, c]));
  let produtos = catalogo.produtos.filter((p) => p.ativo !== false);
  if (opt('produto')) produtos = produtos.filter((p) => String(opt('produto')).split(',').includes(p.id));
  if (opt('categoria')) produtos = produtos.filter((p) => p.categoria === opt('categoria'));
  if (opt('limite')) produtos = produtos.slice(0, Number(opt('limite')));

  const fonteFiltro = opt('fonte') ? String(opt('fonte')).split(',') : null;
  const anterior = (await lerJson(path.join(DADOS, 'indice.json'), {}))?.meta?.fontes ?? {};
  const status = Object.fromEntries(FONTES.map((f) => [f.id, {
    nome: f.nome,
    estado: fonteFiltro && !fonteFiltro.includes(f.id) ? 'desligado' : 'pendente',
    detalhe: fonteFiltro && !fonteFiltro.includes(f.id) ? 'fora desta coleta' : null,
    consultas: 0, anuncios: 0, erros: 0,
    ultimaColetaOk: anterior[f.id]?.ultimaColetaOk ?? null,
  }]));

  console.log(`Radar4Gamers — coleta ${hoje} — ${produtos.length} produtos`);
  const inicio = Date.now();
  for (const [i, produto] of produtos.entries()) {
    await coletarProduto(produto, categorias.get(produto.categoria), status);
    if (i < produtos.length - 1) await esperar(PAUSA_MS + Math.random() * 1000);
  }
  for (const s of Object.values(status)) {
    if (s.estado === 'pendente') s.estado = 'erro';
    if (s.estado === 'ok') s.ultimaColetaOk = new Date().toISOString();
  }
  if ((opt('apify') || opt('gecko')) && !Object.values(status).some(s => s.consultas > 0)) process.exitCode = 1;

  console.log('\nFontes:');
  for (const [id, s] of Object.entries(status)) {
    console.log(`  ${id.padEnd(13)} ${s.estado.padEnd(10)} ${s.anuncios} anúncios, ${s.erros} erros ${s.detalhe ? '— ' + s.detalhe : ''}`);
  }
  if (SALVAR) {
    // coleta parcial: fontes fora desta rodada mantêm o status anterior
    for (const [id, s] of Object.entries(status)) {
      if (s.detalhe === 'fora desta coleta' && anterior[id]) status[id] = anterior[id];
    }
    await gerarIndice(catalogo, status);
    console.log(`\nÍndice atualizado em ${((Date.now() - inicio) / 1000).toFixed(0)} s.`);
  }
}

if (process.argv[1]?.endsWith('coletar.mjs')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
