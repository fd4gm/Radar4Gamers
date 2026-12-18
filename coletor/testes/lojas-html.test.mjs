import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extrairLojasHtml, entradaLojasHtml } from '../fontes/lojas-html.mjs';
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/lojas-html.json', import.meta.url), 'utf8'));

test('Pichau preserva centavos do PIX, não parcela nem preço riscado', () => {
  const [o] = extrairLojasHtml('pichau', fixture.pichau);
  assert.equal(o.price, 3599.99);
  assert.match(o.title, /PNY.*5060/);
  assert.equal(o.free_shipping, null);
  assert.match(o.shipping_note, /Sul e Sudeste/);
  assert.deepEqual(extrairLojasHtml('pichau', fixture.pichau.replace('À vista', 'Indisponível')), []);
  assert.deepEqual(extrairLojasHtml('pichau', fixture.pichau.replace('3.599,99', '')), []);
});
test('Terabyte lê o layout novo de busca e exige estoque explícito', () => {
  const [o] = extrairLojasHtml('terabyte', fixture.terabyte);
  assert.equal(o.price, 3862.99);
  assert.equal(o.id, '36248');
  assert.deepEqual(extrairLojasHtml('terabyte', fixture.terabyte.replace('data-tss-estoque="1"', 'data-tss-estoque="0"')), []);
});
test('página bloqueada não significa catálogo vazio; limites não seguem links', () => {
  assert.throws(() => extrairLojasHtml('pichau', '<title>Site em Manutenção</title>'), /sem cards/);
  const input = entradaLojasHtml('pichau', 'rtx 5060');
  assert.equal(input.maxPagesPerCrawl, 1);
  assert.equal(input.linkSelector, '');
  assert.equal(input.maxRequestRetries, 0);
});
