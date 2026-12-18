// Executor local. Não instala tarefa nem inicia serviço automaticamente.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { RAIZ, lerJson } from '../coletor/lib/arquivos.mjs';
import { carregarEnv } from '../coletor/lib/env.mjs';
import { destinatariosAtivos } from '../coletor/lib/assinantes.mjs';
carregarEnv();
const args = process.argv.slice(2);
const continuar = args.includes('--continuo');
const pos = args.indexOf('--intervalo-min');
const intervalo = pos < 0 ? 30 : Number(args[pos + 1]);
if (!Number.isFinite(intervalo) || intervalo < 5) throw new Error('Intervalo mínimo: 5 minutos');
const lockPath = path.join(RAIZ, '.radar-monitor.lock');
let lock;
try {
  lock = await fs.open(lockPath, 'wx');
  do {
    const cfg = await lerJson(path.join(RAIZ, 'alertas.local.json'), { regras: {} });
    const produtos = Object.entries(cfg.regras ?? {}).filter(([, r]) => r.ativo).map(([id]) => id);
    if (!produtos.length) throw new Error('Nenhuma regra ativa. Configure alertas.local.json antes de consumir créditos');
    for (const id of produtos) {
      const r = cfg.regras[id];
      if (!Object.values(r.maximo ?? {}).some(v => Number.isFinite(v) && v > 0) || !(r.descontoMinimoPct > 0 && r.descontoMinimoPct < 100)) throw new Error(`Regra inválida: ${id}; configure teto e percentual`);
    }
    if (!process.env.TELEGRAM_BOT_TOKEN) throw new Error('Configure o token Telegram antes de monitorar');
    if (!(await destinatariosAtivos()).length) {
      if (!continuar) throw new Error('Nenhum assinante ativo; nenhuma coleta paga executada');
      console.log('Sem assinantes ativos; aguardando sem consumir créditos.');
      await new Promise(r => setTimeout(r, intervalo * 60000));
      continue;
    }
    if (!process.env.APIFY_TOKEN) throw new Error('Configure APIFY_TOKEN');
    const limite = Number(process.env.APIFY_MAX_EXECUCOES ?? 3);
    if (produtos.length > limite) throw new Error('Quantidade de produtos supera APIFY_MAX_EXECUCOES; reduza regras ativas');
    const orcamento = await lerJson(path.join(RAIZ, '.apify-orcamento.json'), {});
    const reservado = orcamento.mes === new Date().toISOString().slice(0, 7) ? orcamento.reservadoUsd : 0;
    if ((reservado ?? 0) + produtos.length * Number(process.env.APIFY_MAX_USD_EXECUCAO ?? .15) > Number(process.env.APIFY_MAX_USD_MES ?? 4) + 1e-9) throw new Error('Orçamento reservado esgotado; monitor parado');
    const code = await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, ['coletor/coletar.mjs', '--fonte', 'olx', '--produto', produtos.join(','), '--apify', '--notificar'], { cwd: RAIZ, stdio: 'inherit', windowsHide: true });
      p.once('error', reject); p.once('exit', code => resolve(code));
    });
    if (code !== 0) throw new Error('Coleta/alerta falhou; monitor parado para revisão');
    if (!continuar) break;
    console.log(`Próxima rodada em ${intervalo} minutos. Ctrl+C encerra.`);
    await new Promise(r => setTimeout(r, intervalo * 60000));
  } while (continuar);
} catch (e) { console.error(e.code === 'EEXIST' ? 'Monitor já ativo ou lock pendente; confira antes de reiniciar' : e.message); process.exitCode = 1; }
finally { if (lock) { await lock.close(); await fs.unlink(lockPath); } }
