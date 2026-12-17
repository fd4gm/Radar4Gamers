#!/usr/bin/env node
// Servidor MCP do Radar4Gamers: deixa o Claude (Code/Desktop) consultar preços, histórico e achados,
// registrar preços vistos e disparar coletas. Lê os dados do repositório local (web/data) ou, se
// RADAR_DADOS_URL estiver definido, do site publicado (ex.: https://fd4gm.github.io/Radar4Gamers/data/).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL = path.join(RAIZ, 'web', 'data');
const REMOTO = process.env.RADAR_DADOS_URL;

async function ler(rel) {
  if (REMOTO) {
    const r = await fetch(new URL(rel, REMOTO.endsWith('/') ? REMOTO : REMOTO + '/'));
    if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
    return r.json();
  }
  return JSON.parse(await fs.readFile(path.join(LOCAL, rel), 'utf8'));
}

const brl = (v) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const norm = (t = '') => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sep = (s) => s.replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2');
const casa = (texto, q) => {
  const t = norm(texto);
  const alvo = ` ${t} ${sep(t)} `;
  return sep(norm(q)).split(' ').filter(Boolean).every((p) => alvo.includes(` ${p}`));
};
const texto = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });

function rodar(script, args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(RAIZ, script), ...args], { cwd: RAIZ });
    let saida = '';
    p.stdout.on('data', (d) => { saida += d; });
    p.stderr.on('data', (d) => { saida += d; });
    p.on('close', (code) => ok({ code, saida: saida.slice(-6000) }));
  });
}

const servidor = new McpServer({ name: 'radar4gamers', version: '1.0.0' });

servidor.tool(
  'buscar_precos',
  'Busca peças monitoradas pelo Radar4Gamers e devolve o menor preço atual, onde está, condição (novo/usado) e médias históricas.',
  {
    consulta: z.string().describe('Ex.: "rtx 5060", "b550", "ddr5 32gb". Vazio = todos.').default(''),
    categoria: z.string().optional().describe('id da categoria (placas-de-video, processadores, placas-mae, memorias, armazenamento, fontes, monitores, refrigeracao)'),
    limite: z.number().int().min(1).max(100).default(20),
  },
  async ({ consulta, categoria, limite }) => {
    const { meta, produtos } = await ler('indice.json');
    const lista = produtos
      .filter((p) => (!categoria || p.categoria === categoria) && (!consulta || casa(`${p.nome} ${p.marca ?? ''} ${p.id}`, consulta)))
      .sort((a, b) => (a.menor?.v ?? Infinity) - (b.menor?.v ?? Infinity))
      .slice(0, limite)
      .map((p) => ({
        id: p.id, nome: p.nome, categoria: p.categoria,
        menor_preco: brl(p.menor?.v), onde: p.menor?.f ?? null, condicao: p.menor?.c ?? null, link: p.menor?.u ?? null,
        menor_novo: brl(p.menorNovo?.v), menor_usado: brl(p.menorUsado?.v),
        mediana_hoje: brl(p.med), media_7d: brl(p.media7), media_30d: brl(p.media30), minimo_30d: brl(p.min30),
        ofertas: p.ofertas, dias_de_historico: p.diasHistorico ?? p.serie?.length ?? 0,
      }));
    return texto({ coletado_em: meta.geradoEm, resultados: lista });
  },
);

servidor.tool(
  'historico_produto',
  'Histórico diário de preço de uma peça (mínimo, mediana, média, máximo, por condição e por loja).',
  { produto_id: z.string(), dias: z.number().int().min(1).max(3650).default(30) },
  async ({ produto_id, dias }) => {
    const h = await ler(`historico/${produto_id}.json`);
    return texto(h.dias.slice(-dias).map((d) => ({
      dia: d.d, ofertas: d.todos?.n, minimo: d.todos?.min, mediana: d.todos?.med, media: d.todos?.media, maximo: d.todos?.max,
      novo_min: d.novo?.min ?? null, novo_mediana: d.novo?.med ?? null, usado_min: d.usado?.min ?? null, usado_mediana: d.usado?.med ?? null,
      menor: d.menor, por_loja: Object.fromEntries(Object.entries(d.fontes ?? {}).map(([f, s]) => [f, { n: s.n, min: s.min, med: s.med }])),
    })));
  },
);

servidor.tool(
  'ofertas_produto',
  'Lista os anúncios atuais de uma peça, do mais barato ao mais caro, com link.',
  {
    produto_id: z.string(),
    condicao: z.enum(['todos', 'novo', 'usado']).default('todos'),
    loja: z.string().optional().describe('kabum, patoloco, olx, mercadolivre, manual ou id de feed'),
    limite: z.number().int().min(1).max(200).default(15),
  },
  async ({ produto_id, condicao, loja, limite }) => {
    const { ofertas } = await ler(`ofertas/${produto_id}.json`);
    return texto(ofertas
      .filter((o) => o.ativo !== false)
      .filter((o) => (condicao === 'novo' ? o.condicao !== 'usado' : condicao === 'usado' ? o.condicao === 'usado' : true))
      .filter((o) => !loja || o.fonte === loja)
      .slice(0, limite)
      .map((o) => ({ preco: brl(o.preco), titulo: o.titulo, loja: o.loja ?? o.fonte, fonte: o.fonte, condicao: o.condicao, uf: o.uf, link: o.url, visto_em: o.vistoEm })));
  },
);

servidor.tool(
  'achados',
  'Possíveis oportunidades: placas de vídeo/processadores X% abaixo do quartil mais barato (p25) do dia (mesma condição), ou qualquer anúncio cujo preço caiu 5%+ desde a última coleta. Confira sempre o anúncio.',
  { desconto_minimo: z.number().min(1).max(90).default(15), limite: z.number().int().min(1).max(100).default(20) },
  async ({ desconto_minimo, limite }) => {
    const [{ produtos }, { ofertas }] = await Promise.all([ler('indice.json'), ler('todas-ofertas.json')]);
    const por = new Map(produtos.map((p) => [p.id, p]));
    const lista = ofertas.map((o) => {
      const p = por.get(o.p);
      const p25 = !p?.especifico ? null : o.c === 'usado' ? (p.p25Usado ?? p.p25) : (p.p25Novo ?? p.p25);
      const med = o.c === 'usado' ? (p?.medUsado ?? p?.med) : (p?.medNovo ?? p?.med);
      return { o, p, p25, med, desc: p25 ? (1 - o.v / p25) * 100 : 0, caiu: o.va && o.va > o.v ? o.va - o.v : 0 };
    }).filter((x) => x.desc >= desconto_minimo || (x.caiu && x.caiu / x.o.va >= 0.05))
      .sort((a, b) => b.desc - a.desc).slice(0, limite);
    return texto(lista.map(({ o, p, p25, med, desc, caiu }) => ({
      peca: p?.nome, preco: brl(o.v), quartil_barato_do_dia: brl(p25), mediana_do_dia: brl(med),
      abaixo_do_quartil: `${desc.toFixed(1)}%`, caiu: caiu ? brl(caiu) : null, loja: o.l ?? o.f, condicao: o.c, titulo: o.t, link: o.u,
    })));
  },
);

servidor.tool('listar_categorias_e_produtos', 'Lista categorias e ids de produtos monitorados.', {}, async () => {
  const c = await ler('catalogo.json');
  return texto(c.categorias.map((cat) => ({ categoria: cat.id, nome: cat.nome, produtos: c.produtos.filter((p) => p.categoria === cat.id).map((p) => `${p.id} — ${p.nome}`) })));
});

servidor.tool(
  'registrar_preco',
  'Registra um preço visto manualmente (ex.: Terabyte, Pichau, Gigantec, loja física) no histórico do dia. Grava no repositório local; faça commit/push depois.',
  {
    produto_id: z.string(), preco: z.string().describe('Ex.: "2.199,90"'), loja: z.string(),
    url: z.string().url().optional(), condicao: z.enum(['novo', 'usado', 'openbox']).default('novo'),
  },
  async ({ produto_id, preco, loja, url, condicao }) => {
    if (REMOTO) return texto('Modo remoto (RADAR_DADOS_URL): registre pelo botão "Registrar preço visto" no site.');
    const args = ['--produto', produto_id, '--preco', preco, '--loja', loja, '--condicao', condicao, '--autor', 'mcp'];
    if (url) args.push('--url', url);
    const r = await rodar('coletor/registrar-preco.mjs', args);
    return texto(r.saida.trim() || `código ${r.code}`);
  },
);

servidor.tool(
  'coletar_agora',
  'Roda o coletor agora (todas as peças ou só algumas). Pode levar alguns minutos. Grava no repositório local.',
  { produtos: z.array(z.string()).optional().describe('ids; vazio = todos'), lojas: z.array(z.string()).optional() },
  async ({ produtos, lojas }) => {
    if (REMOTO) return texto('Modo remoto: a coleta roda no GitHub Actions (aba Actions → "Coletar preços" → Run workflow).');
    const args = [];
    if (produtos?.length) args.push('--produto', produtos.join(','));
    if (lojas?.length) args.push('--fonte', lojas.join(','));
    const r = await rodar('coletor/coletar.mjs', args);
    return texto(r.saida);
  },
);

await servidor.connect(new StdioServerTransport());
