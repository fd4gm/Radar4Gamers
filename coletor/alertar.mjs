import path from 'node:path';
import { carregarEnv } from './lib/env.mjs';
import { DADOS, lerJson } from './lib/arquivos.mjs';
import { processarAlertas } from './lib/alertas.mjs';
carregarEnv();
const catalogo = await lerJson(path.join(DADOS, 'catalogo.json'));
const enviar = process.argv.includes('--enviar');
try {
  for (const produto of catalogo.produtos) {
    const dados = await lerJson(path.join(DADOS, 'ofertas', `${produto.id}.json`), { ofertas: [] });
    const r = await processarAlertas(produto, dados.ofertas, { simular: !enviar });
    if (r.candidatos) console.log(`${produto.id}: ${r.candidatos} candidatos, ${r.enviados} enviados`);
  }
  console.log(enviar ? 'Avaliação de alertas concluída.' : 'Simulação concluída; nenhum envio. Só considera ofertas verificadas nos últimos 15 minutos.');
} catch (e) { console.error(e.message); process.exitCode = 1; }
