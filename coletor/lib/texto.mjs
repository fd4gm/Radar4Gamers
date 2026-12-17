// Funções de texto, preço e filtro usadas pelas fontes e pelo coletor.

/** Minúsculas, sem acento, só letras/números/espaço. */
export function normalizar(txt = '') {
  return String(txt)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim();
}

/** "R$ 2.499,90" -> 2499.9 ; aceita número também. */
export function lerPreco(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (!valor) return null;
  const limpo = String(valor).replace(/[^\d,.-]/g, '');
  if (!limpo) return null;
  // formato brasileiro: ponto = milhar, vírgula = decimal
  const n = Number(limpo.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Separa letras de números: "rtx4060ti 8gb" -> "rtx 4060 ti 8 gb". */
function separar(n) {
  return n.replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').replace(/\s+/g, ' ');
}

/**
 * Um termo é uma frase que precisa aparecer inteira (palavras completas) no título.
 * "4060" casa com "RTX4060" e "4060 Ti", mas não com "40600".
 * "8gb" casa com "8 GB". Use "|" para alternativas: "rx 7600|rx7600".
 */
export function contemTermo(titulo, termo) {
  const n = normalizar(titulo);
  const alvo = ` ${n} | ${separar(n)} `;
  return String(termo).split('|').some((alt) => {
    const f = normalizar(alt);
    if (!f) return false;
    return alvo.includes(` ${f} `) || alvo.includes(` ${separar(f)} `);
  });
}

/** Termos que quase sempre indicam que o anúncio NÃO é a peça avulsa em bom estado. */
export const EXCLUIR_PADRAO = [
  'pc completo', 'pc gamer completo', 'computador completo', 'desktop completo', 'cpu completa', 'notebook',
  'defeito', 'defeituosa', 'com problema', 'nao liga', 'queimada', 'queimado', 'para retirada de pecas',
  'caixa vazia', 'somente caixa', 'so a caixa', 'apenas caixa', 'backplate', 'cooler da placa', 'ventoinha da placa',
  'troco', 'procuro', 'compro', 'aluguel', 'conserto', 'manutencao', 'bloqueado',
  'kit upgrade', 'combo', 'setup completo',
];

/**
 * Verifica se o anúncio pertence ao produto do catálogo.
 * produto.incluir: termos obrigatórios; produto.excluir: termos proibidos.
 */
export function anuncioCasa(titulo, produto) {
  const incluir = produto.incluir ?? [];
  const excluir = [...(produto.usarExcluirPadrao === false ? [] : EXCLUIR_PADRAO), ...(produto.excluir ?? [])];
  if (!incluir.every((t) => contemTermo(titulo, t))) return false;
  if (excluir.some((t) => contemTermo(titulo, t))) return false;
  return true;
}

export function slug(txt) {
  return normalizar(txt).replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60);
}
