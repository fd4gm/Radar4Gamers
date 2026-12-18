export async function chamarTelegram(metodo, dados = {}, { env = process.env, requisitar = (...a) => fetch(...a), signal } = {}) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error('Configure TELEGRAM_BOT_TOKEN');
  let resp;
  try {
    resp = await requisitar(`https://api.telegram.org/bot${token}/${metodo}`, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(40000)]) : AbortSignal.timeout(40000),
    });
  } catch { throw new Error('Telegram: falha de conexão; resultado não confirmado'); }
  let d; try { d = await resp.json(); } catch { throw new Error('Telegram: resposta inválida'); }
  if (!resp.ok || d.ok !== true) {
    const e = new Error(`Telegram ${metodo}: HTTP ${resp.status}`);
    e.codigo = d.error_code ?? resp.status;
    e.retryAfter = d.parameters?.retry_after;
    throw e;
  }
  return d.result;
}
