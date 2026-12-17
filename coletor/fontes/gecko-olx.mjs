// Contrato: https://geckoapi.com.br/docs/olx-com-br-plp/
import { Bloqueado } from '../lib/http.mjs';
import { lerPreco } from '../lib/texto.mjs';

export function normalizarGecko(a) {
  if (!a || !a.id || typeof a.title !== 'string' || !a.title.trim()) return null;
  const preco = lerPreco(a.price ?? a.priceDisplay);
  let url;
  try { url = new URL(a.url); } catch { return null; }
  if (url.protocol !== 'https:' || !(url.hostname === 'olx.com.br' || url.hostname.endsWith('.olx.com.br'))) return null;
  if (!Number.isFinite(preco) || preco <= 0) return null;
  const estado = a.condition ?? a.properties?.find(p => /condition/i.test(p.name))?.value ?? null;
  const data = a.listedAt ? new Date(a.listedAt) : null;
  return {
    id: `olx-${a.id}`, fonte: 'olx', titulo: a.title, preco,
    precoAntigo: lerPreco(a.oldPrice ?? a.oldPriceDisplay),
    condicao: /^(novo|new)\b/i.test(estado ?? '') ? 'novo' : 'usado', estado,
    url: url.href, imagem: a.images?.[0]?.webpUrl ?? a.images?.[0]?.url ?? null,
    uf: a.location?.state ?? null, cidade: a.location?.city ?? null,
    categoriaFonte: a.category ?? null, loja: a.professionalAd ? 'Profissional' : 'Particular',
    entrega: a.olxDeliveryEnabled === true,
    publicadoEm: data && Number.isFinite(data.getTime()) ? data.toISOString() : null,
  };
}

export function criarPesquisaGecko({ env = process.env, requisitar = (...args) => fetch(...args) } = {}) {
  let chamadas = 0;
  let interrompida = false;
  return async function pesquisar(termo, { gecko = false, paginas = 1 } = {}) {
    const parar = detalhe => new Bloqueado('OLX', detalhe);
    if (!gecko) throw parar('GeckoAPI desligada; use --gecko para autorizar créditos nesta execução');
    const chave = env.GECKO_API_KEY?.trim();
    if (!chave) throw parar('sem chaves: preencha GECKO_API_KEY no .env');
    const limite = Number(env.GECKO_MAX_CHAMADAS ?? 1);
    const state = (env.GECKO_OLX_UF ?? 'SP').trim().toUpperCase();
    if (!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(state)) {
      throw parar('GECKO_OLX_UF deve ser uma UF brasileira válida');
    }
    if (!Number.isSafeInteger(limite) || limite < 1) throw parar('GECKO_MAX_CHAMADAS deve ser inteiro positivo');
    if (paginas !== 1) throw parar('esta integração permite somente uma página por busca');
    if (interrompida || chamadas >= limite) throw parar('GeckoAPI interrompida ou limite de chamadas atingido');
    chamadas++;
    try {
      const resp = await requisitar('https://api.geckoapi.com.br/v1/extract', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
        headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'olx.com.br', type: 'plp', keyword: termo, state, page: 1 }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      if (payload?.notFound === true && payload.data === null) return [];
      if (!Array.isArray(payload?.data?.items)) throw new Error('resposta sem data.items');
      const ofertas = payload.data.items.map(normalizarGecko).filter(Boolean);
      if (payload.data.items.length && !ofertas.length) throw new Error('nenhum anúncio com formato válido');
      return [...new Map(ofertas.map(o => [o.id, o])).values()];
    } catch (erro) {
      interrompida = true;
      // Não imprime corpo de resposta, headers ou erro de transporte que possam conter a chave.
      const detalhe = /^HTTP \d{3}$|^resposta sem data.items$|^nenhum anúncio com formato válido$/.test(erro.message)
        ? erro.message : 'falha de rede, timeout ou resposta inválida';
      throw parar(`GeckoAPI: ${detalhe}; sem repetição automática`);
    }
  };
}

export const pesquisar = criarPesquisaGecko();
