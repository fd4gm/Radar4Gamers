#!/usr/bin/env node
// Adiciona um produto ao catálogo.
// Uso: npm run adicionar -- --nome "GeForce RTX 5050" --categoria placas-de-video --busca "rtx 5050" --incluir "5050" --excluir "ti"
//  ou: node coletor/adicionar-produto.mjs --issue corpo-da-issue.md
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { DADOS, lerJson, salvarJson } from './lib/arquivos.mjs';
import { lerFormularioIssue, campo, lerArgs } from './lib/issue.mjs';
import { slug, normalizar } from './lib/texto.mjs';

const a = lerArgs();
let d = { ...a };
if (a.issue) {
  const f = lerFormularioIssue(await fs.readFile(a.issue, 'utf8'));
  d = {
    nome: campo(f, 'nome'),
    categoria: campo(f, 'categoria'),
    busca: campo(f, 'termo', 'busca'),
    incluir: campo(f, 'palavras obrigat', 'incluir'),
    excluir: campo(f, 'palavras proib', 'excluir'),
    marca: campo(f, 'marca'),
  };
}

const lista = (txt) => String(txt ?? '').split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
const catalogo = await lerJson(path.join(DADOS, 'catalogo.json'));
const cat = catalogo.categorias.find((c) => c.id === d.categoria || normalizar(c.nome) === normalizar(d.categoria));
const erros = [];
if (!d.nome) erros.push('nome vazio');
if (!cat) erros.push(`categoria "${d.categoria}" não existe (use: ${catalogo.categorias.map((c) => c.id).join(', ')})`);
const id = d.id || slug(d.nome || '');
if (catalogo.produtos.some((p) => p.id === id)) erros.push(`já existe produto com id "${id}"`);
if (erros.length) {
  console.error('Não adicionado: ' + erros.join('; '));
  process.exit(2);
}

const busca = d.busca || d.nome;
const incluir = lista(d.incluir);
const novo = {
  id,
  nome: d.nome.trim(),
  categoria: cat.id,
  marca: d.marca || null,
  busca: busca.toLowerCase(),
  // sem palavras obrigatórias: usa as palavras com número do termo (ex.: "5050"), senão o termo inteiro
  incluir: incluir.length ? incluir : (busca.match(/\b\w*\d\w*\b/g) ?? [busca]).map((s) => s.toLowerCase()),
};
const exc = lista(d.excluir);
if (exc.length) novo.excluir = exc;
catalogo.produtos.push(novo);
catalogo.atualizadoEm = new Date().toISOString().slice(0, 10);
await salvarJson(path.join(DADOS, 'catalogo.json'), catalogo);
console.log(`Adicionado: ${novo.id} (${novo.nome}) em ${cat.nome}. Será coletado na próxima rodada.`);
console.log(`ID=${novo.id}`);
