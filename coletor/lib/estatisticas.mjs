// Estatísticas de preço e limpeza de valores fora da curva.

export function quantil(ordenado, q) {
  if (!ordenado.length) return null;
  const pos = (ordenado.length - 1) * q;
  const base = Math.floor(pos);
  const resto = pos - base;
  const prox = ordenado[base + 1] ?? ordenado[base];
  return ordenado[base] + resto * (prox - ordenado[base]);
}

const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);

/** Resumo de uma lista de preços. */
export function resumo(precos) {
  const v = precos.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const soma = v.reduce((a, b) => a + b, 0);
  return {
    n: v.length,
    min: r2(v[0]),
    p25: r2(quantil(v, 0.25)),
    med: r2(quantil(v, 0.5)),
    media: r2(soma / v.length),
    p75: r2(quantil(v, 0.75)),
    max: r2(v[v.length - 1]),
  };
}

/**
 * Remove anúncios com preço absurdo em relação à mediana do grupo
 * (golpes de R$ 100, kits, "troco por" etc.).
 */
export function removerForaDaCurva(ofertas, { baixo = 0.35, alto = 2.5 } = {}) {
  if (ofertas.length < 4) return ofertas;
  const med = quantil(ofertas.map((o) => o.preco).sort((a, b) => a - b), 0.5);
  return ofertas.filter((o) => o.preco >= med * baixo && o.preco <= med * alto);
}
