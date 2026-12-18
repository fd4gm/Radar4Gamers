import { promises as fs } from 'node:fs';
import path from 'node:path';
import { carregarEnv } from '../coletor/lib/env.mjs';
import { RAIZ, lerJson } from '../coletor/lib/arquivos.mjs';
import { ARQUIVO_ASSINANTES, COMANDOS_BOT, aplicarUpdate, alterarAssinantes, pararAssinante } from '../coletor/lib/assinantes.mjs';
import { chamarTelegram } from '../coletor/lib/telegram.mjs';
carregarEnv();
const umaVez = process.argv.includes('--uma-vez');
const configurar = process.argv.includes('--configurar');
const lockPath = path.join(RAIZ, '.telegram-bot.lock');
const statusPath = path.join(RAIZ, '.telegram-bot.status.json');
const ctrl = new AbortController();
process.on('SIGINT', () => ctrl.abort());
process.on('SIGTERM', () => ctrl.abort());
let lock;
try {
  try { lock = await fs.open(lockPath, 'wx'); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number(await fs.readFile(lockPath, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('Lock do bot inválido; verificar manualmente');
    let existe = true;
    try { process.kill(pid, 0); } catch (erro) { if (erro.code === 'ESRCH') existe = false; }
    if (existe) throw new Error('Já existe um bot ativo; não iniciar dois consumidores');
    await fs.unlink(lockPath);
    lock = await fs.open(lockPath, 'wx');
  }
  await lock.writeFile(String(process.pid));
  const bot = await chamarTelegram('getMe');
  const webhook = await chamarTelegram('getWebhookInfo');
  if (webhook.url) throw new Error('Bot possui webhook ativo; não removido. Rever integração antes de usar polling');
  if (configurar) {
    const canal = process.env.TELEGRAM_PRIVADOS_ATIVOS === '0';
    await chamarTelegram('setMyCommands', { commands: canal ? [
      { command: 'start', description: 'Abrir o canal de ofertas Radar4Gamers' },
      { command: 'ajuda', description: 'Como acompanhar e controlar as notificações do canal' },
    ] : COMANDOS_BOT, scope: { type: 'all_private_chats' } });
    await chamarTelegram('setMyDescription', { description: canal
      ? 'As oportunidades estão no canal @Radar4Gamers. Envie /start para acessar o canal e acompanhar os anúncios.'
      : 'Receba oportunidades de placas de vídeo no privado. Envie /start para começar; /pausar, /parar e /voltar controlam os alertas.' });
  }
  console.log(`Bot @${bot.username} pronto para mensagens privadas. Não executa coletas pagas.`);
  let falhas = 0;
  while (!ctrl.signal.aborted) {
    try {
      const estado = await lerJson(ARQUIVO_ASSINANTES, { offset: 0 });
      const updates = await chamarTelegram('getUpdates', { offset: estado.offset, timeout: umaVez ? 0 : 25, limit: 50, allowed_updates: ['message', 'my_chat_member'] }, { signal: ctrl.signal });
      let respondidas = 0;
      for (const update of updates) {
        const resposta = await alterarAssinantes(s => aplicarUpdate(s, update));
        if (!resposta) continue;
        try {
          await chamarTelegram('sendMessage', { chat_id: resposta.chat, text: resposta.text,
            ...(resposta.reply_markup ? { reply_markup: resposta.reply_markup } : {}),
            link_preview_options: { is_disabled: true }, allow_paid_broadcast: false });
          respondidas++;
        } catch (e) {
          if (e.codigo === 403) await pararAssinante(resposta.chat);
          console.error('Resposta não confirmada; estado do comando preservado. A pessoa pode repetir /status.');
        }
      }
      await fs.writeFile(statusPath, JSON.stringify({ pid: process.pid, bot: bot.username, estado: 'ativo', verificadoEm: new Date().toISOString(), updates: updates.length, respondidas }));
      falhas = 0;
      if (umaVez) break;
    } catch (e) {
      if (ctrl.signal.aborted) break;
      if ([401, 409].includes(e.codigo) || ++falhas >= 5) throw e;
      console.error('Telegram temporariamente indisponível; nova leitura em 10 segundos.');
      await new Promise(r => setTimeout(r, 10000));
    }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally {
  if (lock) {
    await fs.writeFile(statusPath, JSON.stringify({ pid: process.pid, estado: 'parado', verificadoEm: new Date().toISOString() }));
    await lock.close(); await fs.unlink(lockPath);
  }
}
