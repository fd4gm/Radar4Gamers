// Registro das fontes de preço. Para adicionar uma loja com página pública acessível:
// crie fontes/<loja>.mjs exportando { id, nome, pesquisar(termo) } e inclua em FONTES_FIXAS.
// Lojas que bloqueiam robôs entram por feed (feeds.json) ou pelo registro manual de preço.
import * as olx from './olx.mjs';
import * as mercadolivre from './mercadolivre.mjs';
import * as kabum from './kabum.mjs';
import * as patoloco from './patoloco.mjs';
import { carregarFeeds } from './feeds.mjs';

export const FONTES_FIXAS = [olx, mercadolivre, kabum, patoloco];

export async function listarFontes() {
  return [...FONTES_FIXAS, ...(await carregarFeeds())];
}
