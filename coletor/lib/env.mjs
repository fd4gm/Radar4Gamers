// Lê variáveis de um arquivo .env na raiz (para rodar no PC da loja). Não sobrescreve o que já existe.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './arquivos.mjs';

export function carregarEnv() {
  // No GitHub Actions, todos os segredos chegam juntos em RADAR_SECRETS_JSON (toJSON(secrets)).
  if (process.env.RADAR_SECRETS_JSON) {
    try {
      for (const [k, v] of Object.entries(JSON.parse(process.env.RADAR_SECRETS_JSON))) {
        if (v && !process.env[k] && k !== 'github_token') process.env[k] = v;
      }
    } catch { /* ignora */ }
    delete process.env.RADAR_SECRETS_JSON;
  }
  let txt;
  try { txt = readFileSync(path.join(RAIZ, '.env'), 'utf8'); } catch { return; }
  for (const linha of txt.split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

/** Atualiza (ou acrescenta) uma variável no .env local, se ele existir. */
export function atualizarEnv(nome, valor) {
  const arq = path.join(RAIZ, '.env');
  let txt;
  try { txt = readFileSync(arq, 'utf8'); } catch { return false; }
  const re = new RegExp(`^${nome}=.*$`, 'm');
  txt = re.test(txt) ? txt.replace(re, `${nome}=${valor}`) : `${txt.trimEnd()}\n${nome}=${valor}\n`;
  writeFileSync(arq, txt, 'utf8');
  return true;
}
