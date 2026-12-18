import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RAIZ, lerJson } from './arquivos.mjs';

export const ARQUIVO_ASSINANTES = path.join(RAIZ, '.telegram-assinantes.json');
export const COMANDOS_BOT = [
  { command: 'start', description: 'Começar a receber oportunidades no privado' },
  { command: 'pausar', description: 'Pausar: /pausar 2h, 30m ou 7d (padrão 24h)' },
  { command: 'parar', description: 'Cancelar alertas por tempo indeterminado' },
  { command: 'voltar', description: 'Retomar os alertas' },
  { command: 'status', description: 'Consultar sua assinatura' },
  { command: 'ajuda', description: 'Ver como usar o bot' },
];
const AJUDA = 'Radar4Gamers — oportunidades no privado\n\n/start — receber alertas\n/pausar 2h — pausar por 2 horas\n/pausar 30m ou /pausar 7d — outros períodos\n/pausar — pausar por 24 horas\n/parar — cancelar sem prazo para voltar\n/voltar — retomar\n/status — consultar assinatura\n\nOs alertas trazem preço, condição, localização, entrega e link. Não realizamos compras automaticamente.';

export function assinanteAtivo(a, agora = Date.now()) {
  return a?.status === 'ativo' || (a?.status === 'pausado' && Number.isFinite(a.pausadoAte) && a.pausadoAte <= agora);
}

export function duracaoPausa(texto) {
  const m = String(texto || '24h').trim().toLowerCase().match(/^(\d+)\s*(m|min|h|hora|horas|d|dia|dias)$/);
  if (!m) return null;
  const ms = Number(m[1]) * (m[2].startsWith('m') ? 60000 : m[2].startsWith('h') ? 3600000 : 86400000);
  return Number.isSafeInteger(ms) && ms >= 60000 && ms <= 90 * 86400000 ? ms : null;
}

// Recebe somente updates autenticados pelo Telegram. Nunca aceita IDs escritos no texto.
export function aplicarUpdate(estado, update, agora = Date.now(), env = process.env) {
  if (!Number.isSafeInteger(update.update_id) || update.update_id < (estado.offset ?? 0)) return null;
  estado.offset = update.update_id + 1;
  estado.assinantes ??= {};
  const bloqueio = update.my_chat_member;
  if (bloqueio?.chat?.type === 'private' && bloqueio.new_chat_member?.status === 'kicked') {
    const id = String(bloqueio.chat.id);
    if (estado.assinantes[id]) estado.assinantes[id] = { status: 'parado', atualizadoEm: agora };
    return null;
  }
  const m = update.message;
  if (!m || m.chat?.type !== 'private' || m.from?.is_bot || !Number.isSafeInteger(m.chat.id) || m.chat.id <= 0 || m.from?.id !== m.chat.id || typeof m.text !== 'string') return null;
  const chat = String(m.chat.id);
  const texto = m.text.trim();
  const [token, ...args] = texto.split(/\s+/);
  const comando = token.toLowerCase().split('@')[0];
  let a = estado.assinantes[chat];
  const responder = text => ({ chat, text });
  if (env.TELEGRAM_PRIVADOS_ATIVOS === '0') {
    // Encerra a assinatura antiga do próprio remetente, sem criar novos destinatários.
    if (a) estado.assinantes[chat] = { status: 'parado', atualizadoEm: agora };
    return { chat, text: 'Os anúncios do Radar4Gamers agora chegam pelo canal:\nhttps://t.me/Radar4Gamers\n\nEntre no canal e ative as notificações para acompanhar. Não enviamos mais ofertas no privado.\n\nPara dar uma pausa, silencie as notificações do canal. Para parar, saia do canal; para voltar, entre novamente.',
      reply_markup: { inline_keyboard: [[{ text: 'Abrir canal Radar4Gamers', url: 'https://t.me/Radar4Gamers' }]] } };
  }
  if (comando === '/ajuda' || comando === '/help') return responder(AJUDA);
  if (comando === '/parar' || comando === '/stop') {
    estado.assinantes[chat] = { status: 'parado', atualizadoEm: agora };
    return responder('Alertas cancelados. Você não receberá novas ofertas. Só /voltar ou /start reativa sua assinatura.');
  }
  if (comando === '/start' || comando === '/voltar' || comando === '/resume' || (!a && texto && !texto.startsWith('/'))) {
    estado.assinantes[chat] = { status: 'ativo', atualizadoEm: agora };
    return responder('Você está inscrito no Radar4Gamers! As oportunidades serão enviadas aqui quando forem encontradas.\n\n/pausar 2h — dar uma pausa\n/parar — cancelar\n/voltar — retomar\n/status — consultar\n/ajuda — todos os comandos');
  }
  if (comando === '/pausar' || comando === '/pause') {
    if (!a || a.status === 'parado') return responder('Você não está recebendo alertas. Use /voltar para ativar.');
    const duracao = duracaoPausa(args.join(' '));
    if (!duracao) return responder('Use /pausar 30m, /pausar 2h ou /pausar 7d. Limite: 1 minuto a 90 dias.');
    const ate = agora + duracao;
    estado.assinantes[chat] = { status: 'pausado', pausadoAte: ate, atualizadoEm: agora };
    const data = new Date(ate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    return responder(`Alertas pausados até ${data} (Brasília). Depois voltam automaticamente. Para antecipar, use /voltar.`);
  }
  if (comando === '/status') {
    if (assinanteAtivo(a, agora)) return responder('Sua assinatura está ativa. Você receberá as próximas oportunidades encontradas.');
    if (a?.status === 'pausado') return responder(`Pausado até ${new Date(a.pausadoAte).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (Brasília). Use /voltar para retomar agora.`);
    return responder('Você não está recebendo alertas. Use /start ou /voltar para ativar.');
  }
  return responder(a?.status === 'parado' ? 'Sua assinatura continua cancelada. Para voltar, envie /voltar.' : 'Use /ajuda para ver os comandos. Sua assinatura não foi alterada.');
}

export async function alterarAssinantes(alterar, arquivo = ARQUIVO_ASSINANTES) {
  let lock;
  for (let i = 0; i < 30 && !lock; i++) {
    try { lock = await fs.open(arquivo + '.lock', 'wx'); }
    catch (e) { if (e.code !== 'EEXIST') throw e; await new Promise(r => setTimeout(r, 50)); }
  }
  if (!lock) throw new Error('Cadastro de assinantes ocupado; tente novamente');
  try {
    const estado = await lerJson(arquivo, { offset: 0, assinantes: {} });
    const resultado = alterar(estado);
    await fs.writeFile(arquivo + '.tmp', JSON.stringify(estado, null, 2));
    await fs.rename(arquivo + '.tmp', arquivo);
    return resultado;
  } finally { await lock.close(); await fs.unlink(arquivo + '.lock'); }
}

export async function destinatariosAtivos(arquivo = ARQUIVO_ASSINANTES, agora = Date.now()) {
  const estado = await lerJson(arquivo, { assinantes: {} });
  return Object.entries(estado.assinantes ?? {}).filter(([id, a]) => /^\d+$/.test(id) && assinanteAtivo(a, agora)).map(([id]) => id);
}

export async function pararAssinante(chat) {
  await alterarAssinantes(estado => { estado.assinantes ??= {}; estado.assinantes[String(chat)] = { status: 'parado', atualizadoEm: Date.now() }; });
}
