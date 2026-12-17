// HTTP educado: identificação honesta, pausa entre requisições, poucas tentativas.

export const USER_AGENT = 'Radar4Gamers/1.0 (ferramenta interna 4Gamers; coleta diaria de precos)';

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export class Bloqueado extends Error {
  constructor(fonte, detalhe) {
    super(`${fonte} bloqueou o acesso: ${detalhe}`);
    this.name = 'Bloqueado';
    this.fonte = fonte;
    this.detalhe = detalhe;
  }
}

/**
 * fetch com timeout e até 2 tentativas em erro de rede/5xx.
 * Não tenta "driblar" 401/403/429 nem páginas de verificação: devolve a resposta para quem chamou decidir.
 */
export async function buscar(url, opcoes = {}, { tentativas = 2, timeout = 25000 } = {}) {
  let ultimoErro;
  for (let i = 0; i < tentativas; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const resp = await fetch(url, {
        ...opcoes,
        signal: ctrl.signal,
        headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-BR,pt;q=0.9', ...(opcoes.headers ?? {}) },
      });
      clearTimeout(t);
      if (resp.status >= 500 && i < tentativas - 1) {
        await esperar(3000 * (i + 1));
        continue;
      }
      return resp;
    } catch (e) {
      clearTimeout(t);
      ultimoErro = e;
      if (i < tentativas - 1) await esperar(3000 * (i + 1));
    }
  }
  throw ultimoErro;
}
