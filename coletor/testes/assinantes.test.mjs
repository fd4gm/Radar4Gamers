import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { aplicarUpdate, assinanteAtivo, duracaoPausa, alterarAssinantes, destinatariosAtivos } from '../lib/assinantes.mjs';
import { distribuirAlertas } from '../lib/alertas.mjs';
const update = (id, text, chat = 123) => ({ update_id: id, message: { chat: { id: chat, type: 'private' }, from: { id: chat, is_bot: false }, text } });

test('adesão privada, pausa, expiração, cancelamento e volta somente pelo titular', () => {
  const s = {};
  aplicarUpdate(s, update(1, 'oi'), 1000);
  assert.equal(assinanteAtivo(s.assinantes['123'], 1000), true);
  aplicarUpdate(s, update(2, '/pausar 2h'), 1000);
  assert.equal(assinanteAtivo(s.assinantes['123'], 2000), false);
  assert.equal(assinanteAtivo(s.assinantes['123'], 7201000), true);
  const pausa = { ...s.assinantes['123'] };
  aplicarUpdate(s, update(3, '/pausar banana'), 2000);
  assert.deepEqual(s.assinantes['123'], pausa);
  aplicarUpdate(s, update(4, '/parar'), 3000);
  aplicarUpdate(s, update(5, 'oi'), 4000);
  aplicarUpdate(s, update(6, '/status'), 4000);
  assert.equal(assinanteAtivo(s.assinantes['123'], 999999999), false);
  aplicarUpdate(s, update(7, '/voltar 456'), 5000);
  assert.equal(assinanteAtivo(s.assinantes['123']), true);
  assert.equal(s.assinantes['456'], undefined);
  assert.equal(aplicarUpdate(s, update(7, '/parar')), null);
  assert.equal(assinanteAtivo(s.assinantes['123']), true);
  assert.equal(duracaoPausa(''), 86400000);
  for (const v of ['0h', '91d', '-2h', '9999999999999d']) assert.equal(duracaoPausa(v), null);
});

test('grupos, bots e remetente divergente não se inscrevem; bloquear cancela', () => {
  const s = {};
  const grupo = update(1, '/start'); grupo.message.chat.type = 'group';
  const bot = update(2, '/start'); bot.message.from.is_bot = true;
  const outro = update(3, '/start'); outro.message.from.id = 456;
  for (const u of [grupo, bot, outro]) assert.equal(aplicarUpdate(s, u), null);
  assert.deepEqual(s.assinantes, {});
  aplicarUpdate(s, update(4, '/start'));
  aplicarUpdate(s, { update_id: 5, my_chat_member: { chat: { id: 123, type: 'private' }, new_chat_member: { status: 'kicked' } } });
  aplicarUpdate(s, { update_id: 6, my_chat_member: { chat: { id: 123, type: 'private' }, new_chat_member: { status: 'member' } } });
  assert.equal(assinanteAtivo(s.assinantes['123']), false);
});

test('cadastro persiste e atualizações concorrentes não perdem assinantes', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'radar-bot-'));
  const arquivo = path.join(dir, 'assinantes.json');
  try {
    await Promise.all(['123', '456'].map(id => alterarAssinantes(s => { s.assinantes[id] = { status: 'ativo' }; }, arquivo)));
    assert.deepEqual((await destinatariosAtivos(arquivo)).sort(), ['123', '456']);
    await alterarAssinantes(s => { s.assinantes['123'].status = 'parado'; }, arquivo);
    assert.deepEqual(await destinatariosAtivos(arquivo), ['456']);
  } finally { await fs.rm(dir, { recursive: true }); }
});

const produto = { id: 'rtx-5060', nome: 'RTX 5060' };
const candidatos = [1, 2].map(id => ({ oferta: { id, preco: 2800, condicao: 'usado', titulo: 'RTX 5060', url: 'https://example.com/' }, sinal: { desconto: 20, referencia: 3500, teto: 2900 } }));
test('dedup individual; cancelamento durante envio impede próximas ofertas', async () => {
  const estado = {}; let ativos = ['123', '456']; const entregas = [];
  const op = { estado, salvar: async () => {}, listar: async () => ativos, esperar: async () => {},
    enviar: async (_, { chatId }) => { entregas.push(chatId); if (chatId === '123') ativos = ['456']; return 1; } };
  assert.equal(await distribuirAlertas(produto, candidatos, op), 3);
  assert.deepEqual(entregas, ['123', '456', '456']);
  assert.equal(await distribuirAlertas(produto, candidatos, op), 0);
});
test('403 cancela apenas usuário bloqueado, demais recebem; timeout não duplica', async () => {
  const estado = {}; const parados = [];
  const op = { estado, salvar: async () => {}, listar: async () => ['123', '456'], esperar: async () => {},
    parar: async id => parados.push(id), enviar: async (_, { chatId }) => {
      if (chatId === '123') throw Object.assign(new Error('recusado'), { recusado: true, codigo: 403 }); return 1;
    } };
  assert.equal(await distribuirAlertas(produto, candidatos, op), 2);
  assert.deepEqual(parados, ['123']);
  const incerto = { ...op, estado: {}, listar: async () => ['789'], enviar: async () => { throw new Error('incerto'); } };
  await assert.rejects(distribuirAlertas(produto, candidatos.slice(0, 1), incerto), /incerto/);
  assert.equal(await distribuirAlertas(produto, candidatos.slice(0, 1), incerto), 0);
});
