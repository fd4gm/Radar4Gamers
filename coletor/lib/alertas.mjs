import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { RAIZ, DADOS, lerJson, hojeSP } from './arquivos.mjs';
import { destinatariosAtivos, pararAssinante } from './assinantes.mjs';

export function referenciaHistorica(dias, condicao, hoje = hojeSP()) {
  const precos = dias.filter(d => d.d < hoje).slice(-30).map(d => d[condicao]?.min).filter(v => Number.isFinite(v) && v > 0);
  return precos.length >= 3 ? precos.reduce((a, b) => a + b, 0) / precos.length : null;
}

export function regraValida(regra) {
  if (regra?.modo === 'desconto-reais') return Number.isFinite(regra.descontoMinimoReais) && regra.descontoMinimoReais > 0;
  if (regra?.modo && regra.modo !== 'teto-percentual') return false;
  return Object.values(regra?.maximo ?? {}).some(v => Number.isFinite(v) && v > 0)
    && Number.isFinite(regra?.descontoMinimoPct) && regra.descontoMinimoPct > 0 && regra.descontoMinimoPct < 100;
}

export function avaliarAlerta(oferta, regra, referencia, agora = Date.now()) {
  if (!regra?.ativo || !['novo', 'usado'].includes(oferta.condicao) || oferta.ativo === false) return null;
  if (!regraValida(regra)) return null;
  if (!oferta.estado || !/novo|usado|new|used/i.test(oferta.estado)) return null;
  const idade = agora - Date.parse(oferta.verificadoEm);
  if (!Number.isFinite(idade) || idade < -60000 || idade > 15 * 60000) return null;
  const teto = regra.maximo?.[oferta.condicao];
  const base = regra.referencia?.[oferta.condicao] ?? referencia;
  const percentual = regra.descontoMinimoPct;
  if (!(Number.isFinite(base) && base > 0 && Number.isFinite(oferta.preco) && oferta.preco > 0)) return null;
  const desconto = (1 - oferta.preco / base) * 100;
  const economia = base - oferta.preco;
  if (regra.modo === 'desconto-reais') {
    if (economia + 1e-9 < regra.descontoMinimoReais) return null;
  } else {
    if (!(Number.isFinite(teto) && teto > 0 && oferta.preco <= teto)) return null;
    if (desconto + 1e-9 < percentual) return null;
  }
  if (regra.somenteFreteGratis && oferta.freteGratis !== true) return null;
  return { teto: regra.modo === 'desconto-reais' ? null : teto, referencia: base, desconto, economia };
}

const moeda = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function deveNotificar(anterior, preco) {
  return anterior?.status !== 'pendente' && (!anterior || preco < anterior.preco * 0.98);
}
export function mensagemAlerta(produto, oferta, sinal) {
  return [
    `Radar4Gamers — ${produto.nome}`,
    `${moeda(oferta.preco)} · ${oferta.condicao.toUpperCase()} · ${oferta.loja || oferta.fonte}`,
    `${moeda(sinal.economia ?? sinal.referencia - oferta.preco)} abaixo da referência (${moeda(sinal.referencia)}; ${sinal.desconto.toFixed(1)}%)${sinal.teto ? `; teto ${moeda(sinal.teto)}` : ''}`,
    `${oferta.cidade || 'Cidade não informada'} / ${oferta.uf || 'UF não informada'}${oferta.uf === 'SP' ? ' · Prioridade SP' : ''}`,
    oferta.freteGratis === true ? 'Frete grátis anunciado — confirme para seu CEP' : oferta.entrega ? 'Entrega disponível; frete grátis não confirmado' : 'Entrega não confirmada; verificar com vendedor',
    `Estado informado: ${oferta.estado || 'não detalhado (condição precisa de confirmação)'}`,
    oferta.titulo.slice(0, 350), oferta.url,
  ].join('\n');
}

export async function enviarTelegram(texto, { env = process.env, chatId, requisitar = (...a) => fetch(...a) } = {}) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chat = String(chatId ?? '').trim();
  if (!token || !/^[1-9]\d*$/.test(chat)) throw new Error('Configure o bot e um destinatário privado inscrito');
  let r;
  try { r = await requisitar(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: texto, disable_notification: false,
      link_preview_options: { is_disabled: true }, allow_paid_broadcast: false }),
  }); } catch { throw new Error('Telegram: resultado de envio incerto; verificar canal antes de reenviar'); }
  let d; try { d = await r.json(); } catch { throw new Error('Telegram: resposta incerta; verificar canal'); }
  if (!r.ok || d.ok !== true) {
    const e = new Error(`Telegram recusou o envio (HTTP ${r.status})`);
    e.recusado = true;
    e.codigo = d.error_code ?? r.status;
    throw e;
  }
  return d.result?.message_id;
}

async function gravarEstado(arquivo, estado) {
  await fs.writeFile(arquivo + '.tmp', JSON.stringify(estado, null, 2));
  await fs.rename(arquivo + '.tmp', arquivo);
}

export async function processarAlertas(produto, ofertas, { simular = true, env = process.env } = {}) {
  const config = await lerJson(path.join(RAIZ, 'alertas.local.json'), { regras: {} });
  const regra = config.regras?.[produto.id];
  if (!regra?.ativo) return { candidatos: 0, enviados: 0 };
  const hist = await lerJson(path.join(DADOS, 'historico', `${produto.id}.json`), { dias: [] });
  const candidatos = ofertas.map(o => ({ oferta: o, sinal: avaliarAlerta(o, regra, referenciaHistorica(hist.dias, o.condicao)) }))
    .filter(x => x.sinal).sort((a, b) => Number(b.oferta.uf === 'SP') - Number(a.oferta.uf === 'SP') || a.oferta.preco - b.oferta.preco);
  if (simular) {
    for (const c of candidatos) console.log('\n[SIMULAÇÃO — não enviado]\n' + mensagemAlerta(produto, c.oferta, c.sinal));
    return { candidatos: candidatos.length, enviados: 0 };
  }
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('Telegram não configurado; nenhum alerta enviado');
  const arquivo = path.join(RAIZ, '.radar-alertas.json');
  const lock = await fs.open(path.join(RAIZ, '.radar-alertas.lock'), 'wx');
  let enviados = 0;
  try {
    const estado = await lerJson(arquivo, {});
    enviados = await distribuirAlertas(produto, candidatos, { estado, salvar: () => gravarEstado(arquivo, estado), env });
  } finally { await lock.close(); await fs.unlink(path.join(RAIZ, '.radar-alertas.lock')); }
  return { candidatos: candidatos.length, enviados };
}

export async function distribuirAlertas(produto, candidatos, { estado, salvar, env = process.env,
  listar = destinatariosAtivos, parar = pararAssinante, enviar = enviarTelegram,
  esperar = () => new Promise(r => setTimeout(r, 1100)) }) {
  let enviados = 0;
  for (const chatId of await listar()) {
    let enviadosPessoa = 0;
    const destino = createHash('sha256').update(chatId).digest('hex').slice(0, 16);
    for (const { oferta, sinal } of candidatos) {
      if (enviadosPessoa >= 5 || !(await listar()).includes(chatId)) break;
      const chave = `${destino}:${produto.id}:${oferta.id}`;
      const anterior = estado[chave];
      if (!deveNotificar(anterior, oferta.preco)) continue;
      // Reserva antes do POST: timeout não provoca spam em nova rodada.
      estado[chave] = { status: 'pendente', preco: oferta.preco, em: new Date().toISOString() };
      await salvar();
      try {
        const messageId = await enviar(mensagemAlerta(produto, oferta, sinal), { env, chatId });
        estado[chave] = { ...estado[chave], status: 'enviado', messageId };
        await salvar();
        enviados++;
        enviadosPessoa++;
        await esperar();
      } catch (e) {
        if (e.recusado) {
          if (anterior) estado[chave] = anterior; else delete estado[chave];
          await salvar();
        }
        if (e.codigo === 403) { await parar(chatId); break; }
        throw e;
      }
    }
  }
  return enviados;
}
