#!/usr/bin/env node
// Autoriza o app do Mercado Livre uma vez e grava ML_REFRESH_TOKEN no .env.
// Pré-requisito: .env com ML_CLIENT_ID, ML_CLIENT_SECRET e ML_REDIRECT_URI (a mesma URL cadastrada no app).
import readline from 'node:readline/promises';
import { carregarEnv, atualizarEnv } from './lib/env.mjs';

carregarEnv();
const { ML_CLIENT_ID: id, ML_CLIENT_SECRET: segredo, ML_REDIRECT_URI: redirect } = process.env;
if (!id || !segredo || !redirect) {
  console.error('Preencha ML_CLIENT_ID, ML_CLIENT_SECRET e ML_REDIRECT_URI no arquivo .env (veja .env.exemplo).');
  process.exit(1);
}

const url = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${id}&redirect_uri=${encodeURIComponent(redirect)}`;
console.log('\n1) Abra este link logado na conta do Mercado Livre da loja e autorize:\n');
console.log('   ' + url + '\n');
console.log('2) Você vai cair no endereço de retorno com ?code=TG-... na barra. Copie esse código.\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const entrada = (await rl.question('Cole o código (ou a URL inteira): ')).trim();
rl.close();
const code = entrada.includes('code=') ? new URL(entrada).searchParams.get('code') : entrada;

const resp = await fetch('https://api.mercadolibre.com/oauth/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
  body: new URLSearchParams({ grant_type: 'authorization_code', client_id: id, client_secret: segredo, code, redirect_uri: redirect }),
});
const json = await resp.json();
if (!resp.ok || !json.refresh_token) {
  console.error('Falhou:', resp.status, json);
  process.exit(1);
}
atualizarEnv('ML_REFRESH_TOKEN', json.refresh_token);
console.log('\nPronto! ML_REFRESH_TOKEN gravado no .env.');
console.log('Para o GitHub Actions, crie o segredo ML_REFRESH_TOKEN com este valor:\n');
console.log('   ' + json.refresh_token + '\n');
console.log('Ele muda a cada uso; o workflow de coleta atualiza o segredo sozinho se GH_PAT estiver configurado.');
