import test from 'node:test';
import assert from 'node:assert/strict';
import { criarPesquisaGecko, normalizarGecko } from '../fontes/gecko-olx.mjs';

const item = { id: '123', title: 'RTX 4060', price: 1500, url: 'https://sp.olx.com.br/rtx-123',
  condition: 'Usado - Excelente', location: { state: 'SP', city: 'Bauru' },
  images: [{ webpUrl: 'https://img.olx.com.br/123.webp' }], olxDeliveryEnabled: true };

test('Gecko preserva ID OLX e normaliza campos e nulos', () => {
  const o = normalizarGecko(item);
  assert.equal(o.id, 'olx-123');
  assert.equal(o.uf, 'SP');
  assert.equal(o.preco, 1500);
  assert.equal(o.condicao, 'usado');
  assert.equal(o.entrega, true);
  assert.equal(normalizarGecko({ ...item, condition: 'Novo', listedAt: 'inválido' }).publicadoEm, null);
  assert.equal(normalizarGecko({ ...item, condition: 'Novo' }).condicao, 'novo');
  for (const bad of [null, {}, { ...item, price: 0 }, { ...item, url: 'https://olx.com.br.evil.test/a' }]) assert.equal(normalizarGecko(bad), null);
});

test('sem opção explícita ou chave não faz chamadas', async () => {
  let n = 0;
  const requisitar = async () => { n++; };
  await assert.rejects(criarPesquisaGecko({ env: { GECKO_API_KEY: 'teste' }, requisitar })('gpu'), /desligada/);
  await assert.rejects(criarPesquisaGecko({ env: {}, requisitar })('gpu', { gecko: true }), /sem chaves/);
  assert.equal(n, 0);
});

test('chama somente Gecko uma vez, limita orçamento e deduplica', async () => {
  let n = 0;
  const pesquisar = criarPesquisaGecko({ env: { GECKO_API_KEY: 'teste' }, requisitar: async (url, op) => {
    n++;
    assert.equal(url, 'https://api.geckoapi.com.br/v1/extract');
    assert.equal(op.headers.Authorization, 'Bearer teste');
    assert.equal(op.redirect, 'error');
    assert.deepEqual(JSON.parse(op.body), { target: 'olx.com.br', type: 'plp', keyword: 'rtx 4060', state: 'SP', page: 1 });
    return Response.json({ data: { items: [item, item] } });
  } });
  assert.equal((await pesquisar('rtx 4060', { gecko: true })).length, 1);
  await assert.rejects(pesquisar('gpu', { gecko: true }), /limite/);
  assert.equal(n, 1);
});

test('erro interrompe rodada sem repetição nem vazamento de segredo', async () => {
  for (const resposta of [() => new Response('', { status: 402 }), () => new Response('', { status: 500 }),
    () => Response.json({ data: {} }), () => { throw new Error('segredo-teste'); }]) {
    let n = 0;
    const pesquisar = criarPesquisaGecko({ env: { GECKO_API_KEY: 'segredo-teste', GECKO_MAX_CHAMADAS: '5' },
      requisitar: async () => { n++; return resposta(); } });
    await assert.rejects(pesquisar('gpu', { gecko: true }), e => !e.message.includes('segredo-teste'));
    await assert.rejects(pesquisar('gpu', { gecko: true }), /interrompida/);
    assert.equal(n, 1);
  }
});

test('notFound e lista vazia são válidos; orçamento inválido e paginação não chamam API', async () => {
  for (const data of [{ notFound: true, data: null }, { data: { items: [] } }]) {
    const pesquisar = criarPesquisaGecko({ env: { GECKO_API_KEY: 'teste' }, requisitar: async () => Response.json(data) });
    assert.deepEqual(await pesquisar('gpu', { gecko: true }), []);
  }
  for (const limite of ['0', '-1', 'abc', '1.5']) {
    const pesquisar = criarPesquisaGecko({ env: { GECKO_API_KEY: 'teste', GECKO_MAX_CHAMADAS: limite },
      requisitar: async () => assert.fail('não deveria chamar API') });
    await assert.rejects(pesquisar('gpu', { gecko: true }), /inteiro positivo/);
  }
  await assert.rejects(criarPesquisaGecko({ env: { GECKO_API_KEY: 'teste' } })('gpu', { gecko: true, paginas: 2 }), /uma página/);
});
