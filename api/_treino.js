// Treino sozinho (regras e telas em design/TREINO-SOZINHO.md, no repo das perguntas): a pessoa escolhe um tema e responde até errar 3.
// Tudo passa por /api/perguntas, que já tem o banco na memória:
//   POST ?acao=treino  {op:'comeca', t, vistas} | {op:'responde', id, i, o} | {op:'proxima', id, i}
//   GET  ?acao=treinos (o recorde de cada tema e, com login, o melhor da pessoa)
// O treino em andamento fica em srv/treino/<id>: o id é um segredo sorteado, então dá para jogar sem conta. A certa só sai depois da
// resposta e o tempo é contado aqui. O recorde fica em ranking/treino/<tema>/<uid> = {p: certas, q: quando} e é gravado a cada acerto
// que passa do melhor da pessoa: quem sai no meio não perde nada. Não vale ponto no ranking.
const crypto = require('crypto');
const { ler, grava, gravaVarios, lerEtag, gravaSe } = require('./_store');
const { limpa: semPalavrao } = require('./_palavrao');

const TEMPO = 20000, FOLGA = 2500, VIDAS = 3, TOP = 5;
const PAUSA = 1400; // depois de acertar, a próxima pergunta já vai junto e o tempo dela só começa a contar quando a tela troca
const GUARDA = 86400e3, VALE = 60e3;
const TODOS = 'TODOS', TEMAS = ['M', 'H', 'AL', 'MU', 'CS', 'S', 'CT', 'TI', 'ES', 'GG', 'V'];
const ID_RE = /^t[0-9a-f]{24}$/, TEMA_RE = /^[A-Z]{1,3}$/;
const falha = (status, m) => Object.assign(new Error(m), { status });
const nivelDa = n => n <= 4 ? 1 : n <= 10 ? 2 : n <= 18 ? 3 : 4; // número da pergunta → nível
const temaOk = t => t === TODOS || (TEMA_RE.test(String(t)) && t !== 'F');

// ---- recordes
const PESSOAS = new Map(); // uid → { t, p }: nome, cor e foto, guardados por 1 min
async function pessoa(uid) {
  const c = PESSOAS.get(uid);
  if (c && Date.now() - c.t < VALE) return c.p;
  const p = await ler('usuarios/' + uid + '/perfil');
  const o = p ? { n: semPalavrao(String(p.nome || 'Jogador').slice(0, 16)), c: /^#[0-9a-f]{6}$/i.test(p.cor || '') ? p.cor : null,
    f: typeof p.mini === 'string' && p.mini.length <= 12000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p.mini) ? p.mini : null } : null;
  if (PESSOAS.size > 500) PESSOAS.clear();
  PESSOAS.set(uid, { t: Date.now(), p: o });
  return o;
}
// do melhor para o pior; no empate, quem fez primeiro fica na frente
const emOrdem = dados => Object.entries(dados || {}).filter(([, v]) => v && +v.p > 0).map(([uid, v]) => ({ uid, p: Math.floor(+v.p), q: +v.q || 0 })).sort((a, b) => b.p - a.p || a.q - b.q);
async function primeiro(l) { // o dono do recorde (pula conta que não existe mais)
  for (const x of l) { const p = await pessoa(x.uid); if (p) return Object.assign({ uid: x.uid, p: x.p }, p) }
  return null;
}
const semUid = (x, eu) => { if (!x) return null; const { uid, ...r } = x; return Object.assign(r, { eu: !!eu && uid === eu }) };

async function recordes(uid) {
  const todos = (await ler('ranking/treino')) || {}, rec = {}, meu = {};
  await Promise.all(Object.entries(todos).filter(([t]) => temaOk(t)).map(async ([t, dados]) => {
    const r = await primeiro(emOrdem(dados));
    if (r) rec[t] = { n: r.n, p: r.p, eu: !!uid && r.uid === uid };
    if (uid && dados[uid] && +dados[uid].p > 0) meu[t] = Math.floor(+dados[uid].p);
  }));
  return { rec, meu, conta: !!uid };
}
// quem foi mais longe no tema; se a pessoa ficou fora da lista, ela entra no fim com o lugar dela
async function quadro(t, uid) {
  const l = emOrdem(await ler('ranking/treino/' + t)), out = [];
  let pos = 0;
  for (const x of l) {
    const eu = !!uid && x.uid === uid;
    pos++;
    if (out.length >= TOP && !eu) { if (!uid || out.some(y => y.eu)) break; continue }
    const p = await pessoa(x.uid);
    if (!p) { pos--; continue }
    out.push(Object.assign({ pos, p: x.p, eu }, p));
    if (out.length > TOP) break;
  }
  return out;
}
async function recorde(st) {
  if (!st.uid || st.ac <= (+st.mel || 0)) return;
  const cam = 'ranking/treino/' + st.t + '/' + st.uid, ja = await ler(cam);
  if (!ja || (+ja.p || 0) < st.ac) await grava('PUT', cam, { p: st.ac, q: Date.now() });
}

// ---- a partida
async function abre(st, ini) { // sorteia a próxima pergunta; o tempo dela conta a partir de ini
  const ev = Object.values(st.ev || {}), x = await require('./perguntas.js')._svSorteia(st.t === TODOS ? TEMAS : [st.t], nivelDa(st.n + 1), ev);
  if (!x) return false;
  st.n++;
  st.q = { i: st.n, id: x.qid, t: x.t, q: x.q, o: x.o, c: x.c, nv: x.nv, ini };
  st.ev = ev.concat(String(x.qid)).slice(-400);
  return true;
}
function daVez(st) { // a pergunta que vai para o aparelho, sem a certa
  const q = st.q, agora = Date.now();
  return q ? { i: q.i, id: q.id, t: q.t, q: q.q, o: q.o, nv: q.nv, espera: Math.max(0, q.ini - agora), resta: Math.max(0, Math.min(TEMPO, q.ini + TEMPO - agora)) } : null;
}
async function comeca(body, uid) {
  const t = body.t;
  if (!temaOk(t)) throw falha(400, 'Tema inválido.');
  const vistas = (Array.isArray(body.vistas) ? body.vistas : []).slice(-200).map(String).filter(x => /^[\w-]{1,24}$/.test(x));
  const dados = (await ler('ranking/treino/' + t)) || {}, rec = await primeiro(emOrdem(dados));
  const st = { criado: Date.now(), t, uid: uid || null, mel: uid && dados[uid] ? Math.floor(+dados[uid].p) || 0 : 0, n: 0, ac: 0, er: 0, ev: vistas };
  if (!(await abre(st, Date.now()))) throw falha(400, 'Esse tema ainda não tem perguntas para o treino.');
  const id = 't' + crypto.randomBytes(12).toString('hex');
  await grava('PUT', 'srv/treino/' + id, st);
  return { id, q: daVez(st), mel: st.mel, rec: semUid(rec, uid), conta: !!uid, vidas: VIDAS, tempo: TEMPO };
}
async function carrega(body) {
  if (!ID_RE.test(String(body.id || ''))) throw falha(400, 'Treino inválido.');
  const { v: st, etag } = await lerEtag('srv/treino/' + body.id);
  if (!st || !st.t) throw falha(404, 'Esse treino não existe mais. Comece outro.');
  return { st, etag };
}
async function devolve(st, mi) { // mi: a resposta de agora, para as missões do dia
  const [, mis] = await Promise.all([recorde(st), mi && st.uid ? require('./_missoes').conta(st.uid, mi) : null]);
  const u = st.ult, r = { c: u.c, ok: !!u.ok, tempo: !!u.tempo, ac: st.ac, er: st.er, fim: !!st.fim };
  if (mis) r.mis = mis;
  if (st.fim) r.quadro = await quadro(st.t, st.uid);
  else if (u.ok) r.prox = daVez(st);
  return r;
}
async function responde(body) {
  const { st, etag } = await carrega(body), o = Number.isInteger(body.o) && body.o >= -1 && body.o <= 3 ? body.o : null;
  if (st.ult && st.ult.i === body.i && st.ult.o === o) return devolve(st); // o mesmo pedido de novo (a primeira resposta se perdeu no caminho)
  const q = st.q, agora = Date.now();
  if (st.fim || !q || q.i !== body.i || o === null) throw falha(409, 'Essa pergunta já foi respondida.');
  const noTempo = agora - q.ini <= TEMPO + FOLGA, ok = noTempo && o === q.c;
  st.ult = { i: q.i, o, c: q.c, ok, tempo: !noTempo || o < 0 };
  st.q = null;
  if (ok) st.ac++; else st.er++;
  if (st.er >= VIDAS || (ok && !(await abre(st, agora + PAUSA)))) st.fim = agora;
  // duas respostas ao mesmo tempo (tentar as quatro alternativas juntas): só a primeira vale
  if (!(await gravaSe('srv/treino/' + body.id, st, etag))) throw falha(409, 'Essa pergunta já foi respondida.');
  return devolve(st, { r: [{ ok, t: q.t, nv: q.nv }] });
}
async function proxima(body) { // depois de um erro, quando a pessoa toca em "Próxima pergunta"
  const { st, etag } = await carrega(body);
  if (st.fim) throw falha(409, 'Esse treino já acabou.');
  if (st.q) return { q: daVez(st) };
  if (!(await abre(st, Date.now()))) throw falha(503, 'Não achei outra pergunta agora. Tente de novo.');
  if (!(await gravaSe('srv/treino/' + body.id, st, etag))) return { q: daVez((await carrega(body)).st) };
  return { q: daVez(st) };
}

async function quemE(req) { // sem login, ou com o e-mail por confirmar, joga do mesmo jeito, só não entra nos recordes (como no ranking)
  const m = /^Bearer\s+(.+)$/i.exec((req.headers && req.headers.authorization) || '');
  if (!m) return null;
  try { const u = await require('./_auth').verifica(m[1].trim()); return (u.verificado || u.provedor === 'google.com') && !(await require('./_pessoas').contaFora(u.uid)) ? u.uid : null } catch (e) { return null }
}
async function rota(acao, body, req) {
  if (acao === 'treinos') return recordes(await quemE(req));
  if (body.op === 'comeca') { require('./_limite').freia(req, 'treino-comeca', 60, 600e3); return comeca(body, await quemE(req)) }
  if (body.op === 'responde') return responde(body);
  if (body.op === 'proxima') return proxima(body);
  throw falha(400, 'Ação inválida');
}

async function apagaDe(uid) { // conta apagada sai dos recordes
  const mapa = {};
  Object.entries(await ler('ranking/treino') || {}).forEach(([t, d]) => { if (d && d[uid]) mapa['ranking/treino/' + t + '/' + uid] = null });
  return mapa;
}
async function limpa() { // limpeza diária (junto da revisão): treinos começados há mais de um dia
  const todos = (await ler('srv/treino')) || {}, agora = Date.now(), mapa = {};
  for (const [id, x] of Object.entries(todos)) if (!x || agora - (+x.criado || 0) > GUARDA) mapa['srv/treino/' + id] = null;
  await gravaVarios(mapa);
  return { apagados: Object.keys(mapa).length };
}

module.exports = { rota, quemE, apagaDe, limpa, nivelDa, TEMPO, FOLGA, PAUSA, VIDAS, TOP };
