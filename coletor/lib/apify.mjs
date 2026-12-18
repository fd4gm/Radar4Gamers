import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './arquivos.mjs';

// Reserva conservadora: não libera teto após falha/timeout, evitando gastos duplicados.
export async function reservarOrcamento({ arquivo, teto, mensal, agora = new Date() }) {
  const lock = arquivo.replace(/\.json$/, '.lock');
  let handle;
  for (let i = 0; i < 20 && !handle; i++) {
    try { handle = await fs.open(lock, 'wx'); }
    catch (e) { if (e.code !== 'EEXIST') throw e; await new Promise(r => setTimeout(r, 50)); }
  }
  if (!handle) throw new Error('Orçamento Apify ocupado; outra execução ou lock pendente');
  try {
    let dados;
    try { dados = JSON.parse(await fs.readFile(arquivo, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; dados = {}; }
    const mes = agora.toISOString().slice(0, 7);
    if (dados.mes !== mes) dados = { mes, reservadoUsd: 0, execucoes: [] };
    if (!Number.isFinite(dados.reservadoUsd) || dados.reservadoUsd + teto > mensal + 1e-9) throw new Error('Teto mensal local Apify atingido');
    dados.reservadoUsd = Math.round((dados.reservadoUsd + teto) * 1e6) / 1e6;
    dados.execucoes.push({ em: agora.toISOString(), tetoUsd: teto });
    const tmp = arquivo + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(dados, null, 2));
    await fs.rename(tmp, arquivo);
  } finally { await handle.close(); await fs.unlink(lock); }
}

export function criarExecutorApify({ env = process.env, requisitar = (...a) => fetch(...a),
  reservar = reservarOrcamento, esperar = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let chamadas = 0;
  return async (actor, input) => {
    if (!env.APIFY_TOKEN?.trim()) throw new Error('sem chaves: APIFY_TOKEN');
    const teto = Number(env.APIFY_MAX_USD_EXECUCAO ?? 0.15);
    const mensal = Number(env.APIFY_MAX_USD_MES ?? 4);
    const maxRuns = Number(env.APIFY_MAX_EXECUCOES ?? 3);
    if (!(teto > 0 && teto <= 1 && mensal >= teto && mensal <= 5 && Number.isInteger(maxRuns) && maxRuns > 0 && maxRuns <= 10)) throw new Error('Limites Apify inválidos (teto até US$ 1/run, US$ 5/mês, 10 runs/processo)');
    if (chamadas >= maxRuns) throw new Error('Limite de execuções Apify atingido');
    chamadas++;
    await reservar({ arquivo: path.join(RAIZ, '.apify-orcamento.json'), teto, mensal });
    const api = async (rota, body) => {
      let resp;
      try {
        resp = await requisitar(`https://api.apify.com/v2/${rota}`, {
          method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(45000),
          headers: { Authorization: `Bearer ${env.APIFY_TOKEN.trim()}`, 'Content-Type': 'application/json' },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch { throw new Error('Apify: falha de rede; não reiniciar sem conferir Runs no console'); }
      if (!resp.ok) {
        let erro; try { erro = await resp.json(); } catch {}
        if (erro?.error?.type === 'full-permission-actor-not-approved') throw new Error('Apify: Actor exige aprovação de permissões no console; nenhuma execução iniciada');
        throw new Error(`Apify HTTP ${resp.status}`);
      }
      try { return await resp.json(); } catch { throw new Error('Apify: resposta inválida'); }
    };
    let run = (await api(`actors/${encodeURIComponent(actor)}/runs?timeout=120&waitForFinish=30&restartOnError=false&maxItems=20&maxTotalChargeUsd=${teto}`, input)).data;
    if (!run?.id) throw new Error('Apify: execução sem ID; confira o console antes de repetir');
    console.log(`  Apify run ${run.id}: ${run.status}`);
    for (let i = 0; ['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING'].includes(run.status) && i < 10; i++) {
      await esperar(15000);
      run = (await api(`actor-runs/${encodeURIComponent(run.id)}`)).data;
    }
    console.log(`  Apify run ${run.id}: ${run.status}; uso reportado US$ ${run.usageTotalUsd ?? 'indisponível'}`);
    if (run.status !== 'SUCCEEDED') throw new Error(`Apify run ${run.id}: ${run.status}; sem repetição`);
    if (!run.defaultDatasetId) throw new Error('Apify: dataset ausente');
    const items = await api(`datasets/${encodeURIComponent(run.defaultDatasetId)}/items?clean=true&limit=20`);
    if (!Array.isArray(items)) throw new Error('Apify: dataset inválido');
    return items;
  };
}

export const executarActor = criarExecutorApify();
