// Patoloco: lê a página pública de busca (produtos renderizados no HTML).
import { buscar, Bloqueado } from '../lib/http.mjs';
import { lerPreco } from '../lib/texto.mjs';

export const id = 'patoloco';
export const nome = 'Patoloco';

export function urlBusca(termo) {
  const u = new URL('https://patoloco.com.br/busca/');
  u.searchParams.set('buscar-por', termo);
  return u.toString();
}

const decodificar = (s = '') => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

export function extrairProdutos(html) {
  const blocos = html.split(/<article\b/).slice(1).map((b) => '<article' + b.split('</article>')[0]);
  const itens = [];
  for (const b of blocos) {
    const classe = b.match(/class="([^"]*)"/)?.[1] ?? '';
    if (!/\bproduct\b/.test(classe)) continue;
    const indisponivel = /product-unavailable/.test(classe) || /PRODUTO INDISPON/i.test(b);
    const url = b.match(/<a href="(https:\/\/patoloco\.com\.br\/[^"]+)"/)?.[1];
    const titulo = decodificar(b.match(/<h3[^>]*class="tit"[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? b.match(/title="([^"]+)"/)?.[1]);
    const imagem = b.match(/<img[^>]*src="([^"]+)"/)?.[1] ?? null;
    const novo = b.match(/class="price-new"[\s\S]*?<span class="h1[^"]*"[^>]*>([\s\S]*?)<\/span>/)?.[1];
    const antigo = b.match(/class="price-old"[\s\S]*?<del[^>]*>([\s\S]*?)<\/del>/)?.[1];
    const parcela = b.match(/class="price-installment"[\s\S]*?<b[^>]*>(\d+)x<\/b>[\s\S]*?R\$(?:&nbsp;|\s)*([\d.,]+)/);
    itens.push({
      url, titulo, imagem, indisponivel,
      preco: lerPreco(decodificar(novo)),
      precoAntigo: lerPreco(decodificar(antigo)),
      precoPrazo: parcela ? Math.round(Number(parcela[1]) * lerPreco(parcela[2]) * 100) / 100 : null,
    });
  }
  return itens;
}

export function normalizarProduto(p) {
  if (!p.url || !p.titulo || p.indisponivel || !p.preco) return null;
  return {
    id: `patoloco-${p.url.split('/').pop().slice(0, 80)}`,
    fonte: id,
    titulo: p.titulo,
    preco: p.preco,
    precoPrazo: p.precoPrazo && p.precoPrazo > p.preco ? p.precoPrazo : null,
    precoAntigo: p.precoAntigo,
    condicao: /open.?box/i.test(p.titulo) ? 'openbox' : 'novo',
    estado: 'Novo',
    url: p.url,
    imagem: p.imagem,
    uf: 'SP',
    cidade: null,
    categoriaFonte: null,
    loja: 'Patoloco',
    entrega: true,
  };
}

export async function pesquisar(termo) {
  const resp = await buscar(urlBusca(termo), { headers: { Accept: 'text/html' } });
  if ([401, 403, 429].includes(resp.status)) throw new Bloqueado(nome, `HTTP ${resp.status}`);
  if (!resp.ok) throw new Error(`Patoloco HTTP ${resp.status}`);
  const html = await resp.text();
  if (/challenge-platform|cf-chl/i.test(html)) throw new Bloqueado(nome, 'página de verificação');
  return extrairProdutos(html).map(normalizarProduto).filter(Boolean);
}
