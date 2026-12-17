import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DADOS = path.join(RAIZ, 'web', 'data');

export async function lerJson(arquivo, padrao = null) {
  try {
    return JSON.parse(await fs.readFile(arquivo, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return padrao;
    throw new Error(`JSON inválido em ${arquivo}: ${e.message}`);
  }
}

export async function salvarJson(arquivo, dados, { compacto = false } = {}) {
  await fs.mkdir(path.dirname(arquivo), { recursive: true });
  const txt = compacto ? JSON.stringify(dados) : JSON.stringify(dados, null, 1);
  await fs.writeFile(arquivo, txt + '\n', 'utf8');
}

/** Data de hoje no fuso de São Paulo (AAAA-MM-DD). */
export function hojeSP(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
}
