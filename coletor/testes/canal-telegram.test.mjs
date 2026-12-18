import test from 'node:test';
import assert from 'node:assert/strict';
import { destinosTelegram } from '../lib/destinos-telegram.mjs';
import { enviarTelegram, distribuirAlertas } from '../lib/alertas.mjs';
import { aplicarUpdate } from '../lib/assinantes.mjs';
const env = { TELEGRAM_BOT_TOKEN: 'teste', TELEGRAM_CANAL_ATIVO: '1', TELEGRAM_CANAL_ID: '-100123456' };

test('canal opt-in coexiste com privados e funciona sem assinantes', async () => {
  assert.deepEqual(await destinosTelegram({}, async () => ['123']), ['123']);
  assert.deepEqual(await destinosTelegram(env, async () => ['123']), ['123', '-100123456']);
  assert.deepEqual(await destinosTelegram(env, async () => []), ['-100123456']);
  assert.deepEqual(await destinosTelegram({ ...env, TELEGRAM_PRIVADOS_ATIVOS: '0' }, async () => ['123']), ['-100123456']);
  await assert.rejects(destinosTelegram({ ...env, TELEGRAM_CANAL_ID: '@qualquer' }), /numérico/);
});

test('modo canal redireciona comandos e mensagens sem inscrever nem reativar privados', () => {
  const estado = { assinantes: { '123': { status: 'ativo' } } };
  for (const [i, text] of ['/start', '/voltar', 'oi', '/pausar 2h', '/parar'].entries()) {
    const resposta = aplicarUpdate(estado, { update_id: i, message: { chat: { type: 'private', id: 123 }, from: { id: 123 }, text } }, 1000,
      { TELEGRAM_PRIVADOS_ATIVOS: '0' });
    assert.equal(estado.assinantes['123'].status, 'parado');
    assert.match(resposta.text, /Não enviamos mais ofertas no privado/);
    assert.equal(resposta.reply_markup.inline_keyboard[0][0].url, 'https://t.me/Radar4Gamers');
  }
});
test('envio aceita somente o canal configurado e não usa broadcast pago', async () => {
  let chamadas = 0;
  const requisitar = async (_, op) => {
    chamadas++; const body = JSON.parse(op.body);
    assert.equal(body.chat_id, env.TELEGRAM_CANAL_ID);
    assert.equal(body.allow_paid_broadcast, false);
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  assert.equal(await enviarTelegram('teste', { env, chatId: env.TELEGRAM_CANAL_ID, requisitar }), 1);
  await assert.rejects(enviarTelegram('teste', { env, chatId: '-100999', requisitar }), /autorizado/);
  assert.equal(chamadas, 1);
});
test('dedup do canal independente; falha de permissão não cadastra canal como pessoa', async () => {
  const estado = {}; const entregues = []; let paradas = 0;
  const produto = { id: 'rtx-5060', nome: 'RTX 5060' };
  const itens = [{ oferta: { id: '1', preco: 3000, condicao: 'usado', titulo: 'RTX 5060', url: 'https://example.com' }, sinal: { referencia: 3400, desconto: 11.76, economia: 400 } }];
  const op = { estado, salvar: async () => {}, env, listar: async () => ['123', env.TELEGRAM_CANAL_ID],
    parar: async () => paradas++, esperar: async () => {}, enviar: async (_, { chatId }) => { entregues.push(chatId); return 1; } };
  assert.equal(await distribuirAlertas(produto, itens, op), 2);
  assert.equal(await distribuirAlertas(produto, itens, op), 0);
  assert.deepEqual(entregues, ['123', env.TELEGRAM_CANAL_ID]);
  await assert.rejects(distribuirAlertas(produto, itens, { ...op, estado: {}, listar: async () => [env.TELEGRAM_CANAL_ID],
    enviar: async () => { throw Object.assign(new Error('sem permissão'), { codigo: 403, recusado: true }); } }), /sem permissão/);
  assert.equal(paradas, 0);
});
