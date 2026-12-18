import { destinatariosAtivos } from './assinantes.mjs';

export function canalTelegram(env = process.env) {
  if (env.TELEGRAM_CANAL_ATIVO !== '1') return null;
  const id = env.TELEGRAM_CANAL_ID?.trim();
  if (!/^-100\d+$/.test(id ?? '')) throw new Error('Configure TELEGRAM_CANAL_ID com o ID numérico do canal');
  return id;
}

export async function destinosTelegram(env = process.env, listarPrivados = destinatariosAtivos) {
  const canal = canalTelegram(env);
  const privados = env.TELEGRAM_PRIVADOS_ATIVOS === '0' ? [] : await listarPrivados();
  return [...new Set([...privados, ...(canal ? [canal] : [])])];
}
