import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { avaliarAlerta, referenciaHistorica, enviarTelegram, mensagemAlerta, deveNotificar } from '../lib/alertas.mjs';
import { reservarOrcamento, criarExecutorApify } from '../lib/apify.mjs';
import { entradaApify, normalizarApify } from '../fontes/apify.mjs';
import { ofertaCasa } from '../coletar.mjs';

const agora = Date.parse('2026-12-18T19:00:00Z');
const oferta = { id: 'olx-1', fonte: 'olx', titulo: 'RTX 5060', preco: 3285, condicao: 'usado', estado: 'Usado - Excelente',
  verificadoEm: new Date(agora).toISOString(), url: 'https://sp.olx.com.br/5060-1', entrega: true, uf: 'SP' };
const regra = { ativo: true, maximo: { usado: 3300, novo: 3400 }, descontoMinimoPct: 8 };

test('alerta exige teto E desconto; ignora dados antigos e frete não confirmado', () => {
  assert.ok(avaliarAlerta(oferta, regra, 3600, agora));
  assert.equal(avaliarAlerta(oferta, regra, 3400, agora), null);
  assert.equal(avaliarAlerta({ ...oferta, preco: 3350 }, regra, 4000, agora), null);
  assert.equal(avaliarAlerta(oferta, regra, null, agora), null);
  assert.equal(avaliarAlerta(oferta, regra, 3600, agora + 16 * 60000), null);
  assert.equal(avaliarAlerta({ ...oferta, verificadoEm: null }, regra, 3600, agora), null);
  assert.equal(avaliarAlerta(oferta, { ...regra, somenteFreteGratis: true }, 3600, agora), null);
  assert.match(mensagemAlerta({ nome: 'RTX 5060' }, oferta, { desconto: 8.75, referencia: 3600, teto: 3300 }), /frete grátis não confirmado/);
});

test('referência histórica separa condição e exclui hoje; mínimo três dias', () => {
  const dias = [15, 16, 17, 18].map(n => ({ d: `2026-12-${n}`, usado: { min: n === 18 ? 100 : 3000 }, novo: { min: 3600 } }));
  assert.equal(referenciaHistorica(dias, 'usado', '2026-12-18'), 3000);
  assert.equal(referenciaHistorica(dias, 'novo', '2026-12-18'), 3600);
  assert.equal(referenciaHistorica(dias.slice(2), 'usado', '2026-12-18'), null);
});

test('desconto em reais aceita exatamente R$ 300 e não inventa referência', () => {
  const r = { ativo: true, modo: 'desconto-reais', descontoMinimoReais: 300 };
  const o = { ...oferta, preco: 3300 };
  const sinal = avaliarAlerta(o, r, 3600, agora);
  assert.equal(sinal.economia, 300);
  assert.equal(sinal.teto, null);
  assert.equal(avaliarAlerta({ ...o, preco: 3300.01 }, r, 3600, agora), null);
  assert.equal(avaliarAlerta(o, r, null, agora), null);
  assert.equal(avaliarAlerta(o, r, 3600, agora + 16 * 60000), null);
  assert.equal(avaliarAlerta(o, { ...r, descontoMinimoReais: -300 }, 3600, agora), null);
  assert.equal(avaliarAlerta(o, { ...r, referencia: { novo: 4000 } }, null, agora), null);
  const mensagem = mensagemAlerta({ nome: 'RTX 5060' }, o, sinal);
  assert.match(mensagem, /300,00 abaixo/);
  assert.doesNotMatch(mensagem, /teto/);
});

test('deduplicação bloqueia mesmo preço, aumento, pequena queda e envio incerto', () => {
  assert.equal(deveNotificar(null, 3285), true);
  for (const preco of [3300, 3285, 3250]) assert.equal(deveNotificar({ preco: 3285, status: 'enviado' }, preco), false);
  assert.equal(deveNotificar({ preco: 3285, status: 'enviado' }, 3000), true);
  assert.equal(deveNotificar({ preco: 3285, status: 'pendente' }, 3000), false);
  assert.equal(avaliarAlerta({ ...oferta, estado: null }, regra, 3600, agora), null);
});

test('Telegram não usa broadcast pago, não imprime token e não repete POST', async () => {
  let n = 0;
  await assert.rejects(enviarTelegram('teste', { env: { TELEGRAM_BOT_TOKEN: 'segredo' }, chatId: '123',
    requisitar: async (url, opts) => {
      n++; const body = JSON.parse(opts.body);
      assert.equal(body.allow_paid_broadcast, false);
      assert.equal(body.disable_notification, false);
      assert.equal(body.chat_id, '123');
      throw new Error(url);
    } }), e => !e.message.includes('segredo') && /incerto/.test(e.message));
  assert.equal(n, 1);
});

test('orçamento persiste reserva e resiste a concorrência', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'radar-budget-'));
  const arquivo = path.join(dir, 'budget.json');
  try {
    const resultados = await Promise.allSettled(Array.from({ length: 3 }, () => reservarOrcamento({ arquivo, teto: .15, mensal: .3 })));
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 2);
    assert.equal(JSON.parse(await readFile(arquivo, 'utf8')).reservadoUsd, .3);
  } finally { await rm(dir, { recursive: true }); }
});

test('Actor usa teto remoto e não repete run em falha', async () => {
  let n = 0, reservas = 0;
  const executar = criarExecutorApify({ env: { APIFY_TOKEN: 'teste' }, reservar: async () => reservas++,
    requisitar: async url => { n++; assert.match(url, /maxTotalChargeUsd=0.15/); assert.match(url, /restartOnError=false/); return new Response('', { status: 400 }); } });
  await assert.rejects(executar('autor~actor', {}), /HTTP 400/);
  assert.equal(n, 1); assert.equal(reservas, 1);
});

test('OLX nacional não restringe estado; filtros eliminam modelos citados em troca', () => {
  assert.equal(entradaApify('olx', 'rtx 5060').state, '');
  assert.match(entradaApify('olx', 'rtx 5060').urls[0], /informatica\/pecas-de-hardware\/placas-de-video\?q=rtx%205060$/);
  assert.equal(entradaApify('olx', 'rtx 5060').timeoutSecs, 90);
  assert.equal(entradaApify('olx', 'rtx 5060', 'SP').state, 'sp');
  assert.equal(ofertaCasa({ titulo: 'MSI RTX 4070 12GB ACEITO RTX 5060 E VOLTA', preco: 4800 }, { id: 'rtx-5060', incluir: ['5060'] }, {}), false);
});

test('OLX aceita categoria genérica de hardware somente com modelo GPU identificado', () => {
  const categoria = { categoriasFonte: { olx: ['Placas de Vídeo'] } };
  const produto = { id: 'rtx-5060', incluir: ['5060'], excluir: ['ti'] };
  const o = { fonte: 'olx', categoriaFonte: 'Peças de Hardware', titulo: 'RTX 5060 8GB', preco: 3200 };
  assert.equal(ofertaCasa(o, produto, categoria), true);
  assert.equal(ofertaCasa({ ...o, titulo: 'RTX 5060 Ti 8GB' }, produto, categoria), false);
  assert.equal(ofertaCasa({ ...o, titulo: 'RTX 4070 aceito RTX 5060' }, produto, categoria), false);
  assert.equal(ofertaCasa({ ...o, titulo: 'Suporte 5060' }, produto, categoria), false);
});

test('Terabyte usa categoria validada, nunca busca textual vazia', () => {
  const entrada = entradaApify('terabyte', 'rtx 5060');
  assert.equal(entrada.input_url, 'https://www.terabyteshop.com.br/hardware/placas-de-video');
  assert.equal(entrada.max_results, 20);
  assert.equal(entrada.query, undefined);
  assert.throws(() => entradaApify('terabyte', 'ssd 1tb', 'BR', 'armazenamento'), /somente categoria/);
});

test('preço inválido Pichau e disponibilidade desconhecida nunca entram como oferta', () => {
  const a = { product_id: '1', title: 'RTX 5060', source_url: 'https://www.pichau.com.br/gpu', price: 3.5, installment_price: 343.14, available: true };
  assert.equal(normalizarApify('pichau', a), null);
  assert.equal(normalizarApify('pichau', { ...a, price: 3500, available: false }), null);
  assert.equal(normalizarApify('pichau', { ...a, price: 3500 }).preco, 3500);
  assert.equal(normalizarApify('terabyte', { id: '1', title: 'RTX 5060', price: 3500, url: 'https://www.terabyteshop.com.br/produto/1' }), null);
});
