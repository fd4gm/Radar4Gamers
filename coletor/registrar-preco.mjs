#!/usr/bin/env node
// Registra um preço visto manualmente (Terabyte, Pichau, Gigantec, loja física...) no histórico do dia.
// Uso: node coletor/registrar-preco.mjs --produto rtx-5060 --preco "2.199,90" --loja Terabyte --url https://... [--condicao novo]
//  ou: node coletor/registrar-preco.mjs --issue arquivo-com-corpo-da-issue.md
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { DADOS, lerJson, salvarJson, hojeSP } from './lib/arquivos.mjs';
import { estatisticasDoDia, gerarIndice } from './lib/indice.mjs';
import { lerFormularioIssue, campo, lerArgs } from './lib/issue.mjs';
import { lerPreco } from './lib/texto.mjs';

const a = lerArgs();
let d = { produto: a.produto, preco: a.preco, loja: a.loja, url: a.url, condicao: a.condicao, autor: a.autor, obs: a.obs };

if (a.issue) {
  const f = lerFormularioIssue(await fs.readFile(a.issue, 'utf8'));
  d = {
    produto: campo(f, 'produto'),
    preco: campo(f, 'preço', 'preco'),
    loja: campo(f, 'loja'),
    url: campo(f, 'link', 'url'),
    condicao: campo(f, 'condição', 'condicao'),
    autor: a.autor ?? '',
    obs: campo(f, 'observa'),
  };
}

const catalogo = await lerJson(path.join(DADOS, 'catalogo.json'));
const idProduto = String(d.produto ?? '').trim().split(/\s|—|-\s/)[0];
const produto = catalogo.produtos.find((p) => p.id === idProduto || p.id === d.produto?.trim());
const preco = lerPreco(d.preco);
const erros = [];
if (!produto) erros.push(`produto "${d.produto}" não está no catálogo`);
if (!preco) erros.push(`preço "${d.preco}" inválido`);
if (!d.loja) erros.push('loja não informada');
if (d.url && !/^https?:\/\//.test(d.url)) erros.push('link precisa começar com http(s)://');
if (erros.length) {
  console.error('Não registrado: ' + erros.join('; '));
  process.exit(2);
}

const hoje = hojeSP();
const cond = /usad/i.test(d.condicao ?? '') ? 'usado' : /open/i.test(d.condicao ?? '') ? 'openbox' : 'novo';
const oferta = {
  id: `manual-${Date.now()}`,
  fonte: 'manual',
  titulo: `${produto.nome} — ${d.loja}${d.obs ? ` (${d.obs.slice(0, 80)})` : ''}`,
  preco,
  condicao: cond,
  estado: cond === 'usado' ? 'Usado' : cond === 'openbox' ? 'Open box' : 'Novo',
  url: d.url || null,
  imagem: null,
  uf: null,
  loja: d.loja.trim().slice(0, 40),
  registradoPor: d.autor || null,
  primeiroVisto: hoje,
  vistoEm: hoje,
  ativo: true,
};

const arqOf = path.join(DADOS, 'ofertas', `${produto.id}.json`);
const of = await lerJson(arqOf, { produto: produto.id, ofertas: [] });
of.ofertas.push(oferta);
of.ofertas.sort((x, y) => x.preco - y.preco);
of.atualizadoEm = new Date().toISOString();
await salvarJson(arqOf, of);

const arqHist = path.join(DADOS, 'historico', `${produto.id}.json`);
const hist = await lerJson(arqHist, { produto: produto.id, dias: [] });
const reg = estatisticasDoDia(hoje, of.ofertas.filter((o) => o.vistoEm === hoje));
hist.dias = hist.dias.filter((x) => x.d !== hoje);
if (reg) hist.dias.push(reg);
hist.dias.sort((x, y) => x.d.localeCompare(y.d));
await salvarJson(arqHist, hist, { compacto: true });

await gerarIndice(catalogo, null);
console.log(`Registrado: ${produto.nome} — R$ ${preco.toFixed(2)} em ${oferta.loja} (${cond}).`);
