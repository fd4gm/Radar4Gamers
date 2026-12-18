// Registro das fontes de preço. Para adicionar uma loja com página pública acessível:
// crie fontes/<loja>.mjs exportando { id, nome, pesquisar(termo) } e inclua em FONTES_FIXAS.
// Lojas que bloqueiam robôs entram por API oficial (Mercado Livre, AliExpress, Shopee), feed (feeds.json)
// ou pelo registro manual de preço. OLX usa GeckoAPI com ativação explícita e orçamento limitado.
import * as olx from './olx.mjs';
import * as mercadolivre from './mercadolivre.mjs';
import * as kabum from './kabum.mjs';
import * as patoloco from './patoloco.mjs';
import * as aliexpress from './aliexpress.mjs';
import * as shopee from './shopee.mjs';
import { carregarFeeds } from './feeds.mjs';
import { pichau, terabyte } from './apify.mjs';

export const FONTES_FIXAS = [olx, mercadolivre, kabum, patoloco, aliexpress, shopee, pichau, terabyte];

export async function listarFontes() {
  return [...FONTES_FIXAS, ...(await carregarFeeds())];
}
