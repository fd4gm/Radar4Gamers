import test from 'node:test';
import assert from 'node:assert/strict';
import { enviarTelegram } from '../lib/alertas.mjs';
const op = { env: { TELEGRAM_BOT_TOKEN: 'teste' }, chatId: '123', imagem: 'https://img.olx.com.br/images/foto.jpg' };
const sucesso = () => new Response(JSON.stringify({ ok: true, result: { message_id: 5 } }));

test('foto da coleta vai com legenda, sem broadcast pago ou coleta extra', async () => {
  assert.equal(await enviarTelegram('Oferta e link', { ...op, requisitar: async (url, req) => {
    assert.ok(url.endsWith('/sendPhoto'));
    const body = JSON.parse(req.body);
    assert.equal(body.photo, op.imagem);
    assert.equal(body.caption, 'Oferta e link');
    assert.equal(body.allow_paid_broadcast, false);
    return sucesso();
  } }), 5);
});
test('falha explícita na imagem cai para texto; timeout não duplica', async () => {
  let chamadas = 0;
  await enviarTelegram('Oferta', { ...op, requisitarImagem: async () => { throw new Error('CDN indisponível'); }, requisitar: async (url) => {
    chamadas++;
    if (chamadas === 1) return new Response(JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request: failed to get HTTP URL content' }), { status: 400 });
    assert.ok(url.endsWith('/sendMessage')); return sucesso();
  } });
  assert.equal(chamadas, 2);
  chamadas = 0;
  await assert.rejects(enviarTelegram('Oferta', { ...op, requisitar: async () => { chamadas++; throw new Error('timeout'); } }), /incerto/);
  assert.equal(chamadas, 1);
});
test('OLX bloqueada para Telegram usa upload gratuito após recusa explícita', async () => {
  let chamadas = 0; let downloads = 0;
  await enviarTelegram('Oferta', { ...op, requisitarImagem: async () => {
    downloads++; return new Response('foto', { headers: { 'content-type': 'image/jpeg' } });
  }, requisitar: async (_, req) => {
    chamadas++;
    if (chamadas === 1) return new Response(JSON.stringify({ ok: false, error_code: 400, description: 'failed to get HTTP URL content' }), { status: 400 });
    assert.ok(req.body instanceof FormData);
    assert.equal(req.body.get('caption'), 'Oferta');
    assert.equal(req.body.get('allow_paid_broadcast'), 'false');
    assert.equal(await req.body.get('photo').text(), 'foto');
    return sucesso();
  } });
  assert.equal(chamadas, 2); assert.equal(downloads, 1);
});
test('sem imagem válida ou legenda longa preserva texto completo', async () => {
  for (const caso of [{ imagem: undefined, texto: 'Oferta' }, { imagem: 'file:///secret', texto: 'Oferta' }, { imagem: op.imagem, texto: 'x'.repeat(1025) }]) {
    await enviarTelegram(caso.texto, { ...op, imagem: caso.imagem, requisitar: async (url, req) => {
      assert.ok(url.endsWith('/sendMessage'));
      assert.equal(JSON.parse(req.body).text, caso.texto); return sucesso();
    } });
  }
});
