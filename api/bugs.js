// Recebe os avisos de problema ("Reportar bug") do Arrisca Aí (função da Vercel).
//   POST /api/bugs   {tipo, texto, nome, info}
//   POST /api/bugs?acao=reporte   {t, id, q, a, motivo, nota, quando, nivelAtual, nivelCerto, aparelho, sala, quem}
//   GET  /api/bugs?acao=numeros   quantos reportes de jogador vieram por mês e o que foi decidido, sem nomes (página /denuncias/)
//   POST /api/bugs?acao=erro      {msg, onde, modo, fase, nav, tela, v}   erro que aconteceu sozinho na tela (vai agrupado para /erros)
// Guarda em /bugs (e os reportes de pergunta em /reportes) no Firebase, que só esta função escreve e ninguém de fora lê.
// Para ler: console do Firebase → Realtime Database → Dados → bugs.
const { dbReq } = require('./_fb');
const { ip } = require('./_limite');

const TIPOS = ['travou', 'visual', 'online', 'som', 'outro'];
const DEV = !!process.env.ARRISCA_DEV_SALAS; // testes locais: guarda em memória
const MEM = [];
const JANELA = 10 * 60 * 1000, LIMITE = 6;   // até 6 avisos por aparelho a cada 10 minutos (melhor esforço)
const LIMITE_REP = 20;                        // reportes de pergunta: até 20 por rede a cada 10 minutos
const LIMITE_ERRO = 10;                       // erros automáticos da tela: até 10 por rede a cada 10 minutos
const VISTOS = new Map();
function conta(k, max) {
  const agora = Date.now(), lista = (VISTOS.get(k) || []).filter(t => agora - t < JANELA);
  if (lista.length >= max) throw Object.assign(new Error('Muitos avisos seguidos. Tente de novo daqui a pouco.'), { status: 429 });
  lista.push(agora); VISTOS.set(k, lista);
  if (VISTOS.size > 20000) for (const [kk, v] of VISTOS) if (!v.length || agora - v[v.length - 1] > JANELA) VISTOS.delete(kk);
}

const txt = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n);
function limpaInfo(info) {
  if (!info || typeof info !== 'object') return null;
  const s = JSON.stringify(info);
  if (s.length > 6000) return { cortado: true, inicio: s.slice(0, 6000) };
  return info;
}

async function handle(body, quem) {
  const texto = txt(body.texto, 1500);
  if (texto.length < 5) throw Object.assign(new Error('Conte um pouco mais do que aconteceu.'), { status: 400 });
  const agora = Date.now();
  conta(quem, LIMITE);
  const bug = {
    tipo: TIPOS.includes(body.tipo) ? body.tipo : 'outro',
    texto,
    nome: txt(body.nome, 16),
    info: limpaInfo(body.info),
    versao: (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7),
    quando: new Date(agora).toISOString()
  };
  if (DEV) MEM.push(bug);
  else await dbReq('POST', 'bugs', bug);
  return { ok: true };
}

// reporte de pergunta (bandeirinha na pergunta). Antes o aparelho gravava direto no Firebase, sem limite de quantidade.
const CAMPOS = { t: 4, id: 40, q: 800, a: 400, motivo: 80, nota: 400, nivelAtual: 20, nivelCerto: 20, aparelho: 60, sala: 6, quem: 40 };
async function reporte(body, quem) {
  const r = {};
  for (const [k, n] of Object.entries(CAMPOS)) { const v = txt(body[k], n); if (v) r[k] = v }
  if (!r.q) throw Object.assign(new Error('Faltou a pergunta.'), { status: 400 });
  conta('r|' + quem, LIMITE_REP);
  r.quando = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(String(body.quando)) ? String(body.quando) : new Date().toISOString();
  if (DEV) await require('./_store').grava('PUT', 'reportes/r' + Date.now() + Math.random().toString(36).slice(2, 6), r);
  else await dbReq('POST', 'reportes', r); // chave do Firebase em ordem de chegada (a cópia diária pega os últimos)
  return { ok: true };
}

async function erroTela(body, quem) {
  if (!txt(body.msg, 300)) throw Object.assign(new Error('Faltou a mensagem do erro.'), { status: 400 });
  conta('e|' + quem, LIMITE_ERRO);
  await require('./_erros').registra(Object.assign({}, body, { origem: 'tela', acao: '' }));
  return { ok: true };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    if (DEV && req.query && req.query.acao === 'lista') return res.status(200).json({ bugs: MEM });
    if (req.method === 'GET' && req.query && req.query.acao === 'numeros') {
      try { const meses = await require('./_pessoas').numeros(); res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600'); return res.status(200).json({ meses }) }
      catch (e) { return res.status(e.status || 500).json({ erro: 'Não consegui ler agora.' }) }
    }
    return res.status(405).json({ erro: 'Use POST' });
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch (e) { body = {} } }
  const quem = DEV ? String((body && body.dev) || 'x').slice(0, 64) : ip(req);
  const acao = req.query && req.query.acao;
  try { res.status(200).json(await (acao === 'reporte' ? reporte : acao === 'erro' ? erroTela : handle)(body || {}, quem)) }
  catch (e) { res.status(e.status || 500).json({ erro: e.message || 'Erro' }) }
};

module.exports.MEM = MEM; // testes locais: o painel lê daqui
