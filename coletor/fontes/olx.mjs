// OLX: lê a página pública de busca. Os anúncios vêm como JSON dentro do HTML (payload do Next.js).
import { buscar, Bloqueado } from '../lib/http.mjs';
import { lerPreco } from '../lib/texto.mjs';

export const id = 'olx';
export const nome = 'OLX';

export function urlBusca(termo, { pagina = 1 } = {}) {
  const u = new URL('https://www.olx.com.br/brasil');
  u.searchParams.set('q', termo);
  if (pagina > 1) u.searchParams.set('o', String(pagina));
  return u.toString();
}

/** Extrai objetos JSON que começam em `{"subject":` do texto (já sem escape). */
export function extrairAnuncios(html) {
  // O payload vem escapado dentro de strings JS: \" -> "
  const texto = html.includes('\\"subject\\"') ? html.replace(/\\\\/g, '\u0000').replace(/\\"/g, '"').replace(/\u0000/g, '\\') : html;
  const anuncios = [];
  const vistos = new Set();
  let i = texto.indexOf('{"subject":"');
  while (i !== -1) {
    const fim = fecharObjeto(texto, i);
    if (fim > i) {
      try {
        const obj = JSON.parse(texto.slice(i, fim + 1));
        if (obj.listId && !vistos.has(obj.listId)) {
          vistos.add(obj.listId);
          anuncios.push(obj);
        }
      } catch { /* objeto truncado ou malformado: ignora */ }
    }
    i = texto.indexOf('{"subject":"', i + 12);
  }
  return anuncios;
}

/** Acha o "}" que fecha o objeto aberto em `inicio`, respeitando strings. */
function fecharObjeto(t, inicio) {
  let prof = 0;
  let emString = false;
  for (let k = inicio; k < t.length && k < inicio + 200000; k++) {
    const c = t[k];
    if (emString) {
      if (c === '\\') k++;
      else if (c === '"') emString = false;
      continue;
    }
    if (c === '"') emString = true;
    else if (c === '{') prof++;
    else if (c === '}') {
      prof--;
      if (prof === 0) return k;
    }
  }
  return -1;
}

function condicaoDe(anuncio) {
  const prop = (anuncio.properties ?? []).find((p) => /condition/i.test(p.name));
  const v = (prop?.value ?? '').toLowerCase();
  if (v.startsWith('novo')) return { condicao: 'novo', estado: prop.value };
  if (v.startsWith('usado')) return { condicao: 'usado', estado: prop.value };
  return { condicao: 'usado', estado: prop?.value ?? null }; // OLX é majoritariamente usado
}

export function normalizarAnuncio(a) {
  const preco = lerPreco(a.priceValue ?? a.price);
  if (!preco || !a.url) return null;
  const { condicao, estado } = condicaoDe(a);
  const loc = a.locationDetails ?? {};
  return {
    id: `olx-${a.listId}`,
    fonte: id,
    titulo: a.subject,
    preco,
    precoAntigo: lerPreco(a.oldPrice),
    condicao,
    estado,
    url: a.url,
    imagem: a.images?.[0]?.originalWebp ?? a.images?.[0]?.original ?? null,
    uf: loc.uf ?? null,
    cidade: loc.municipality ?? null,
    categoriaFonte: a.categoryName ?? a.category ?? null,
    loja: a.professionalAd ? (a.olxPay?.transactionalSellerName ?? 'Profissional') : 'Particular',
    entrega: Boolean(a.olxDelivery?.enabled),
    publicadoEm: a.date ? new Date(a.date * 1000).toISOString() : null,
  };
}

/** Busca ofertas de um termo. Lança Bloqueado se a OLX recusar. */
export async function pesquisar(termo, { paginas = 1 } = {}) {
  const resultado = [];
  for (let p = 1; p <= paginas; p++) {
    const resp = await buscar(urlBusca(termo, { pagina: p }), { headers: { Accept: 'text/html' } });
    if ([401, 403, 429].includes(resp.status)) throw new Bloqueado(nome, `HTTP ${resp.status}`);
    if (!resp.ok) throw new Error(`OLX HTTP ${resp.status}`);
    const html = await resp.text();
    if (/challenge-platform|cf-chl|Just a moment/i.test(html) && !html.includes('subject')) {
      throw new Bloqueado(nome, 'página de verificação');
    }
    const brutos = extrairAnuncios(html);
    resultado.push(...brutos.map(normalizarAnuncio).filter(Boolean));
    if (brutos.length < 40) break; // última página
  }
  return resultado;
}
