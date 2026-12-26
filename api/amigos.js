// Amigos do Arrisca Aí (função da Vercel). Toda chamada precisa do login: "Authorization: Bearer <ID token>".
// Cada conta tem um ID público de 8 números; o e-mail nunca aparece para os outros.
//   GET  ?acao=lista[&sala=XXXX]   amigos (com quem está online), pedidos, enviados e convites; também marca "estou online"
//   POST {acao:'quem', id}          nome e foto de um ID (para confirmar antes de mandar o pedido)
//   POST {acao:'pedir', id}         manda pedido de amizade (se a pessoa já tinha pedido, viram amigos na hora)
//   POST {acao:'pedir', sala, dev}  o mesmo para quem está na sala com você (a conta do aparelho fica em srv/contas, gravada ao entrar)
//   POST {acao:'aceitar'|'recusar'|'cancelar'|'remover', id}
//   POST {acao:'convidar', id, sala} chama um amigo para a sala
//   POST {acao:'dispensar', id}     tira o aviso de convite
//   POST {acao:'lembrar', id}       chama um amigo para o Desafio de hoje (uma vez por dia; sequência com amigo, em _dupla.js)
//   POST {acao:'bloquear', id} ou {acao:'bloquear', sala, dev}, e 'desbloquear' do mesmo jeito   quem não pode mais adicionar, convidar nem desafiar
//   GET  ?acao=perfil&id=           perfil de um amigo (estatísticas e conquistas)
//   GET  ?acao=ranking&periodo=semana|mes   ranking só com você e seus amigos
//   GET  ?acao=push                 chave pública das notificações (null se não estiver configurada)
//   POST {acao:'push-liga', inscricao} / {acao:'push-desliga', endpoint}   notificações neste aparelho
//   GET  ?acao=duelos | ?acao=duelo&id=   POST {acao:'duelo-cria', id, temas} | 'duelo-pergunta' | 'duelo-responde' | 'duelo-apaga'
//                                   duelo com um amigo (regras em _duelo.js)
//   POST {acao:'duelo-acha'}        duelo com qualquer pessoa   {acao:'duelo-reporta', duelo}   nome que não pode
// Tudo fica em /usuarios e /ids, que só o servidor lê e grava.
const crypto = require('crypto');
const { limpa: semPalavrao } = require('./_palavrao');
const { quemE } = require('./_auth');
const { ler, gravaVarios } = require('./_store');
const CAMP = require('./_campeoes');
const ST = require('./_stats');
const { freia } = require('./_limite');
const PUSH = require('./_push');
const DUELO = require('./_duelo');
const PES = require('./_pessoas');
const DUPLA = require('./_dupla');

const MAX_AMIGOS = 200, MAX_ENVIADOS = 30, MAX_PEDIDOS = 100;
const ONLINE = 90 * 1000, CONVITE = 15 * 60 * 1000;
const ID_RE = /^\d{8}$/, SALA_RE = /^[A-Z0-9]{4,6}$/, UID_RE = /^[-A-Za-z0-9_]{1,128}$/, DEV_RE = /^[-A-Za-z0-9_]{1,64}$/;
const falha = (status, m) => Object.assign(new Error(m), { status });
const emailOk = u => !!u && (u.verificado || u.provedor === 'google.com');
const fotoMini = f => typeof f === 'string' && f.length <= 12000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(f) ? f : null;
const fotoGrande = f => typeof f === 'string' && f.length <= 60000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(f) ? f : null;
const corOk = c => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null;
const chaves = o => Object.keys(o && typeof o === 'object' ? o : {}).filter(k => UID_RE.test(k));
const limpaId = x => String(x == null ? '' : x).replace(/\D/g, '');

// ID de 8 números da conta (criado na primeira vez e fixo para sempre)
async function garanteId(uid, perfil) {
  if (perfil && ID_RE.test(perfil.id || '')) return perfil.id;
  for (let i = 0; i < 12; i++) {
    const id = String(crypto.randomInt(10000000, 100000000));
    if (await ler('ids/' + id)) continue;
    await gravaVarios({ ['ids/' + id]: uid, ['usuarios/' + uid + '/perfil/id']: id });
    return id;
  }
  throw falha(503, 'Não consegui criar seu ID agora. Tente de novo.');
}
async function uidDoId(id) {
  id = limpaId(id);
  if (!ID_RE.test(id)) throw falha(400, 'O ID tem 8 números. Confira e tente de novo.');
  const uid = await ler('ids/' + id);
  if (!uid || typeof uid !== 'string') throw falha(404, 'Não achei ninguém com esse ID. Confira os números.');
  return uid;
}
// conta de quem está na sala (pelo aparelho); só vale para quem também está nela com a conta
async function uidDaSala(u, body, dentro) { // dentro: só vale para quem ainda está na sala (quem foi tirado dela perde a chave)
  const sala = String(body.sala || '').toUpperCase(), dev = String(body.dev || '');
  if (!SALA_RE.test(sala) || !DEV_RE.test(dev)) throw falha(400, 'Jogador inválido.');
  const [contas, antes, vivos] = await Promise.all([ler('srv/contas/' + sala), dentro ? null : ler('srv/contasant/' + sala), dentro ? ler('srv/chaves/' + sala) : null]);
  if (!contas || !Object.entries(contas).some(([d, x]) => x === u.uid && (!dentro || (vivos || {})[d]))) throw falha(403, 'Entre na sala com a sua conta para adicionar quem está nela.');
  const alvo = contas[dev] || (antes || {})[dev];
  if (typeof alvo !== 'string' || !UID_RE.test(alvo)) throw falha(404, 'Essa pessoa está jogando sem conta.');
  return alvo;
}
// o que os amigos veem de uma conta (nunca o e-mail). naMinha: a sala em que quem pergunta também está com a conta
// A pessoa pode esconder o "online" e o "visto por último" (perfil/esconde, aba Privacidade da conta). Quem esconde aparece "Offline".
// o que aparece da pessoa em toda lista, sem ler a foto grande que mora no mesmo lugar (são até 58 mil letras por amigo, a cada
// 30 segundos). Fica 3 minutos na memória; o que a pessoa escondeu é lido sempre na hora.
const LEVE = new Map(), LEVE_T = process.env.ARRISCA_DEV_SALAS ? 0 : 180e3;
async function perfilLeve(uid) {
  const c = LEVE.get(uid);
  if (c && Date.now() - c.t < LEVE_T) return c.p;
  const base = 'usuarios/' + uid + '/perfil/', [id, nome, cor, mini, titulo] = await Promise.all(['id', 'nome', 'cor', 'mini', 'titulo'].map(k => ler(base + k)));
  if (id == null && nome == null) return null;
  const p = { id, nome, cor, mini, t: titulo ? ST.titulo(titulo, await ler('usuarios/' + uid + '/stats'), uid) : null };
  if (LEVE.size > 2000) LEVE.clear();
  LEVE.set(uid, { t: Date.now(), p });
  return p;
}
const diaBR = ts => Math.floor((ts - 3 * 3600e3) / 864e5);
async function publico(uid, comVisto, naMinha, dupla) {
  const [p, esconde, visto, coroas] = await Promise.all([perfilLeve(uid), comVisto ? ler('usuarios/' + uid + '/perfil/esconde') : null, comVisto ? ler('usuarios/' + uid + '/visto') : null, CAMP.coroas()]);
  if (!p) return null;
  const t = p.t;
  const o = { id: ID_RE.test(p.id || '') ? p.id : null, nome: semPalavrao(String(p.nome || 'Jogador').slice(0, 16)), cor: corOk(p.cor), f: fotoMini(p.mini), t: t ? { x: t.x, n: t.n } : null, k: coroas.has(uid) };
  if (comVisto) {
    const agora = Date.now(), ts = visto && +visto.ts || 0, on = agora - ts < ONLINE, sala = on && visto && SALA_RE.test(visto.sala || '') ? visto.sala : null;
    const e = esconde || {}, junto = !!sala && sala === naMinha; // na mesma sala não há o que esconder: a pessoa está ali na lista
    o.on = on && (!e.on || junto); o.sala = e.on && !junto ? null : sala;
    o.visto = ts && !e.visto && !e.on ? ts : null;
    if (ts && e.on && !e.visto) o.dia = Math.max(0, diaBR(agora) - diaBR(ts)); // com o online escondido, os minutos entregariam: vai só o dia
    if (dupla !== undefined) o.dup = DUPLA.mostra(dupla, !!e.visto);
  }
  return o;
}

async function lista(u, q) {
  const base = 'usuarios/' + u.uid;
  const sala = SALA_RE.test(String(q.sala || '')) ? q.sala : null;
  const [meuId, meuNome, idade, vivos, antes, amigos, pedidos, enviados, convites, contas, duelos, bloq] = await Promise.all([
    ler(base + '/perfil/id'), ler(base + '/perfil/nome'), require('./_idade').pode(u.uid), sala ? ler('srv/chaves/' + sala) : null, sala ? ler('srv/contasant/' + sala) : null, ler(base + '/amigos'), ler(base + '/pedidos'), ler(base + '/enviados'), ler(base + '/convites'), sala ? ler('srv/contas/' + sala) : null, ler(base + '/duelos'), ler(base + '/bloqueados')]);
  if (meuId == null && meuNome == null) throw falha(404, 'Conta não encontrada. Entre de novo.');
  const id = await garanteId(u.uid, { id: meuId, nome: meuNome });
  // quem está na sala com conta (por aparelho): amigo, pedido enviado, pedido recebido ou livre. Só para quem está nela com a conta.
  let naSala;
  if (contas && typeof contas === 'object' && Object.entries(contas).some(([d, x]) => x === u.uid && (vivos || {})[d])) {
    naSala = {};
    for (const [dev, x] of Object.entries(antes || {})) if (DEV_RE.test(dev) && (bloq || {})[x]) naSala[dev] = 'bloqueado'; // saiu da conta no meio da sala: continua bloqueado
    for (const [dev, x] of Object.entries(contas)) if (DEV_RE.test(dev) && typeof x === 'string' && UID_RE.test(x) && x !== u.uid)
      naSala[dev] = (bloq || {})[x] ? 'bloqueado' : (amigos || {})[x] ? 'amigo' : (enviados || {})[x] ? 'enviado' : (pedidos || {})[x] ? 'recebido' : 'livre';
  }
  // "estou online" (e em qual sala, para os amigos poderem entrar)
  const agora = Date.now(), mapa = { [base + '/visto']: { ts: agora, sala } };
  const conv = Object.entries(convites || {}).filter(([k, v]) => UID_RE.test(k) && v && agora - (+v.quando || 0) < CONVITE && SALA_RE.test(v.sala || ''));
  Object.keys(convites || {}).forEach(k => { if (!conv.some(([c]) => c === k)) mapa[base + '/convites/' + k] = null }); // convites vencidos
  const [du] = await Promise.all([DUPLA.todas(u.uid, amigos), gravaVarios(mapa)]);
  const [la, lp, le, lc, lb] = await Promise.all([
    Promise.all(chaves(amigos).map(x => publico(x, true, naSala && sala, du[x] || null))),
    Promise.all(chaves(pedidos).map(x => publico(x).then(o => o && Object.assign(o, { quando: (pedidos[x] || {}).quando || null })))),
    Promise.all(chaves(enviados).map(x => publico(x))),
    Promise.all(conv.map(([x, v]) => publico(x).then(o => o && Object.assign(o, { sala: v.sala, quando: +v.quando || 0 }, typeof v.senha === 'string' && /^[A-Za-z0-9]{4,20}$/.test(v.senha) ? { senha: v.senha } : {})))),
    Promise.all(chaves(bloq).map(x => publico(x)))
  ]);
  const ok = a => a.filter(o => o && o.id);
  return {
    id, idade, // idade: se o chat está liberado agora (o responsável pode ter acabado de mudar)
    amigos: ok(la).sort((a, b) => (b.on - a.on) || (!!b.sala - !!a.sala) || a.nome.localeCompare(b.nome)),
    pedidos: ok(lp), enviados: ok(le), convites: ok(lc).sort((a, b) => b.quando - a.quando), naSala, duelos: DUELO.pendentes(duelos),
    bloqueados: ok(lb).map(({ id, nome, cor, f }) => ({ id, nome, cor, f })).sort((a, b) => a.nome.localeCompare(b.nome))
  };
}

async function quem(u, body) {
  const alvo = await uidDoId(body.id);
  const o = await publico(alvo);
  if (!o) throw falha(404, 'Não achei ninguém com esse ID. Confira os números.');
  const base = 'usuarios/' + u.uid;
  const [am, env, rec, bloqueado] = await Promise.all([ler(base + '/amigos/' + alvo), ler(base + '/enviados/' + alvo), ler(base + '/pedidos/' + alvo), PES.bloqueou(u.uid, alvo)]);
  return Object.assign(o, { eu: alvo === u.uid, amigo: !!am, bloqueado, pedido: env ? 'enviado' : rec ? 'recebido' : null });
}

async function viramAmigos(a, b) {
  const quando = new Date().toISOString();
  await gravaVarios({ ...DUPLA.apaga(a, b), // a sequência começa a contar de novo a partir de hoje
    ['usuarios/' + a + '/amigos/' + b]: { desde: quando }, ['usuarios/' + b + '/amigos/' + a]: { desde: quando },
    ['usuarios/' + a + '/pedidos/' + b]: null, ['usuarios/' + b + '/pedidos/' + a]: null,
    ['usuarios/' + a + '/enviados/' + b]: null, ['usuarios/' + b + '/enviados/' + a]: null
  });
}

async function pedir(u, body) {
  const alvo = body.dev != null ? await uidDaSala(u, body, true) : await uidDoId(body.id);
  if (alvo === u.uid) throw falha(400, body.dev != null ? 'Esse aparelho está com a sua própria conta.' : 'Esse é o seu próprio ID. Peça o ID do seu amigo.');
  const eu = 'usuarios/' + u.uid, ele = 'usuarios/' + alvo;
  const [perfilAlvo, ja, recebi, meus, enviados, pedidosDele, bloqueei, bloqueado] = await Promise.all([
    ler(ele + '/perfil'), ler(eu + '/amigos/' + alvo), ler(eu + '/pedidos/' + alvo), ler(eu + '/amigos'), ler(eu + '/enviados'), ler(ele + '/pedidos'), PES.bloqueou(u.uid, alvo), PES.bloqueou(alvo, u.uid)]);
  if (!perfilAlvo) throw falha(404, 'Não achei ninguém com esse ID. Confira os números.');
  if (bloqueei) throw falha(400, 'Você bloqueou essa pessoa. Desbloqueie em Amigos para adicionar.');
  if (bloqueado) throw falha(403, 'Não dá para adicionar essa pessoa.');
  if (ja) return { estado: 'amigos' };
  if (chaves(meus).length >= MAX_AMIGOS) throw falha(400, 'Você chegou ao limite de ' + MAX_AMIGOS + ' amigos.');
  if (recebi) { await viramAmigos(u.uid, alvo); return { estado: 'amigos' } } // a pessoa já tinha pedido: viram amigos
  if (chaves(enviados).length >= MAX_ENVIADOS && !(enviados || {})[alvo]) throw falha(400, 'Você tem muitos pedidos esperando resposta. Cancele alguns antes.');
  if (chaves(pedidosDele).length >= MAX_PEDIDOS) throw falha(400, 'Essa pessoa tem pedidos demais esperando. Tente mais tarde.');
  const quando = new Date().toISOString();
  await gravaVarios({ [ele + '/pedidos/' + u.uid]: { quando }, [eu + '/enviados/' + alvo]: { quando } });
  await notifica(u.uid, alvo, 'p', nome => ({ titulo: '📨 Pedido de amizade', corpo: nome + ' quer ser seu amigo no Arrisca Aí.', url: '/?amigos=1', tag: 'pedido-' + u.uid }), 7 * 86400);
  return { estado: 'enviado' };
}
async function aceitar(u, body) {
  const alvo = await uidDoId(body.id);
  if (!(await ler('usuarios/' + u.uid + '/pedidos/' + alvo))) throw falha(404, 'Esse pedido não existe mais.');
  if (chaves(await ler('usuarios/' + u.uid + '/amigos')).length >= MAX_AMIGOS) throw falha(400, 'Você chegou ao limite de ' + MAX_AMIGOS + ' amigos.');
  await viramAmigos(u.uid, alvo);
  return { estado: 'amigos' };
}
async function desfaz(u, body, tipo) { // recusar, cancelar ou remover
  const alvo = await uidDoId(body.id), eu = 'usuarios/' + u.uid + '/', ele = 'usuarios/' + alvo + '/';
  const mapa = tipo === 'recusar' ? { [eu + 'pedidos/' + alvo]: null, [ele + 'enviados/' + u.uid]: null }
    : tipo === 'cancelar' ? { [eu + 'enviados/' + alvo]: null, [ele + 'pedidos/' + u.uid]: null }
    : { ...DUPLA.apaga(u.uid, alvo), [eu + 'amigos/' + alvo]: null, [ele + 'amigos/' + u.uid]: null, [eu + 'convites/' + alvo]: null, [ele + 'convites/' + u.uid]: null };
  await gravaVarios(mapa);
  return { ok: true };
}
async function convidar(u, body) {
  const alvo = await uidDoId(body.id), sala = String(body.sala || '').toUpperCase();
  if (!SALA_RE.test(sala)) throw falha(400, 'Sala inválida.');
  const [amigo, meta] = await Promise.all([ler('usuarios/' + u.uid + '/amigos/' + alvo), ler('salas/' + sala + '/meta')]);
  if (!amigo) throw falha(403, 'Só dá para chamar quem é seu amigo.');
  if (!meta && !process.env.ARRISCA_DEV_SALAS) throw falha(404, 'Essa sala não existe mais.');
  // sala privada: o convite leva a senha (só o amigo chamado lê), para ele entrar direto
  const senha = typeof body.senha === 'string' && /^[A-Za-z0-9]{4,20}$/.test(body.senha) ? body.senha : null;
  await gravaVarios({ ['usuarios/' + alvo + '/convites/' + u.uid]: Object.assign({ sala, quando: Date.now() }, senha ? { senha } : {}) });
  await notifica(u.uid, alvo, 'c', nome => ({ titulo: '🎮 Bora jogar?', corpo: nome + ' te chamou para a sala ' + sala + '. Toque para entrar.', url: '/?sala=' + sala + (senha ? '&s=' + senha : ''), tag: 'convite-' + u.uid }), CONVITE / 1000);
  return { ok: true };
}
// notificação no aparelho do amigo (se ele ligou). Freio: no máximo uma a cada 2 minutos da mesma pessoa, por tipo; pedido de amizade, uma por dia.
async function notifica(de, para, tipo, monta, ttl) {
  if (!PUSH.ligado()) return;
  try {
    const k = 'usuarios/' + para + '/pushvez/' + de + tipo, [vez, aparelhos] = await Promise.all([ler(k), ler('usuarios/' + para + '/push')]);
    if (!aparelhos || Date.now() - (+vez || 0) < (tipo === 'p' ? 864e5 : 120e3)) return;
    await gravaVarios({ [k]: Date.now() });
    const p = await publico(de, false);
    await PUSH.avisa(para, monta(p ? p.nome : 'Um amigo'), Math.round(ttl));
  } catch (e) { }
}
async function dispensar(u, body) {
  const alvo = await uidDoId(body.id);
  await gravaVarios({ ['usuarios/' + u.uid + '/convites/' + alvo]: null });
  return { ok: true };
}

// sequência com amigo: chama para o Desafio de hoje. Aparece no aparelho (se ele ligou os avisos) e na tela quando ele abrir o jogo.
async function lembrar(u, body) {
  const alvo = await uidDoId(body.id), hoje = DUPLA.hoje(), meu = DUPLA.cam(alvo, u.uid);
  const [amigo, j, dele] = await Promise.all([ler('usuarios/' + u.uid + '/amigos/' + alvo), ler('usuarios/' + alvo + '/dupla/' + u.uid), ler('usuarios/' + alvo + '/desafio/hist/' + hoje)]);
  if (!amigo) throw falha(403, 'Só dá para chamar quem é seu amigo.');
  if (dele != null || (j && j.l === hoje)) return { ok: true }; // já jogou ou já foi chamado hoje
  await gravaVarios({ [meu + 'l']: hoje });
  const n = DUPLA.mostra(j).n, meiaNoite = (diaBR(Date.now()) + 1) * 864e5 + 3 * 3600e3;
  await notifica(u.uid, alvo, 's', nome => ({ titulo: '🔥 Desafio do dia', corpo: nome + ' te chamou para o Desafio de hoje. ' + (n ? 'Se os dois terminarem, são ' + (n + 1) + ' dias seguidos juntos.' : 'Se os dois terminarem, começa a sequência de vocês.'), url: '/?desafio=1', tag: 'desafio-' + u.uid }), (meiaNoite - Date.now()) / 1000);
  return { ok: true };
}

async function perfilAmigo(u, q) {
  const alvo = await uidDoId(q.id);
  if (alvo !== u.uid && !(await ler('usuarios/' + u.uid + '/amigos/' + alvo))) throw falha(403, 'Só dá para ver o perfil dos seus amigos.');
  const base = 'usuarios/' + alvo;
  const [p, st, desde, du] = await Promise.all([ler(base + '/perfil'), ler(base + '/stats'), ler('usuarios/' + u.uid + '/amigos/' + alvo), ler('usuarios/' + u.uid + '/dupla/' + alvo)]);
  if (!p) throw falha(404, 'Essa conta não existe mais.');
  const s = ST.normaliza(st), per = ST.periodo(), pub = await publico(alvo, true, null, alvo === u.uid ? undefined : du);
  return Object.assign(pub, {
    foto: fotoGrande(p.foto), desde: desde && desde.desde || null,
    stats: { p: s.p, a: s.a, e: s.e, v: s.v, np: s.np, maxSeq: s.maxSeq, tema: s.tema, semana: s.sem.id === per.semana ? s.sem.p : 0, mes: s.mes.id === per.mes ? s.mes.p : 0 },
    conquistas: ST.conquistasLista(s) // sem a hora em que ganhou cada uma
  });
}

async function ranking(u, q) {
  const periodo = q.periodo === 'mes' ? 'mes' : 'semana', per = ST.periodo();
  const amigos = chaves(await ler('usuarios/' + u.uid + '/amigos')), coroas = await CAMP.coroas();
  const linhas = await Promise.all([u.uid].concat(amigos).map(async uid => {
    const [p, st] = await Promise.all([perfilLeve(uid), ler('usuarios/' + uid + '/stats')]);
    if (!p) return null;
    const s = ST.normaliza(st), pts = periodo === 'semana' ? (s.sem.id === per.semana ? s.sem.p : 0) : (s.mes.id === per.mes ? s.mes.p : 0);
    const t = p.t;
    return { id: ID_RE.test(p.id || '') ? p.id : null, n: semPalavrao(String(p.nome || 'Jogador').slice(0, 16)), c: corOk(p.cor), f: fotoMini(p.mini), t: t ? { x: t.x, n: t.n } : null, k: coroas.has(uid), p: Math.floor(pts), eu: uid === u.uid };
  }));
  const l = linhas.filter(Boolean).sort((a, b) => b.p - a.p || a.n.localeCompare(b.n));
  let pos = 0;
  l.forEach((x, i) => { if (i > 0 && x.p < l[i - 1].p) pos = i; x.pos = pos + 1 });
  return { periodo, lista: l, amigos: amigos.length };
}

// ao apagar a conta: some das listas dos amigos e libera o ID
async function apagaDe(uid) {
  const base = 'usuarios/' + uid;
  const [p, am, pe, en, du] = await Promise.all([ler(base + '/perfil'), ler(base + '/amigos'), ler(base + '/pedidos'), ler(base + '/enviados'), ler(base + '/duelos')]);
  const mapa = {};
  Object.entries(du || {}).forEach(([id, x]) => { if (x && x.qq && !x.vez && /^d[0-9a-f]{12}$/.test(id)) mapa['duelofila/' + id] = null }); // ninguém mais pega um duelo desta conta
  chaves(am).forEach(x => { mapa['usuarios/' + x + '/amigos/' + uid] = null; mapa['usuarios/' + x + '/convites/' + uid] = null; mapa['usuarios/' + x + '/dupla/' + uid] = null });
  chaves(pe).forEach(x => { mapa['usuarios/' + x + '/enviados/' + uid] = null });
  chaves(en).forEach(x => { mapa['usuarios/' + x + '/pedidos/' + uid] = null });
  if (p && ID_RE.test(p.id || '')) mapa['ids/' + p.id] = null;
  return mapa;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body) } catch (e) { body = {} } }
    body = body && typeof body === 'object' ? body : {};
    const get = req.method === 'GET', q = req.query || {}, acao = get ? q.acao : body.acao;
    freia(req, acao === 'quem' ? 'amigos-quem' : 'amigos', acao === 'quem' ? 80 : 800, 600e3);
    const u = await quemE(req);
    if (!UID_RE.test(u.uid)) throw falha(400, 'Conta inválida.');
    if (!emailOk(u)) throw falha(403, 'Confirme seu e-mail para usar os amigos.');
    let r;
    if (get && acao === 'lista') r = await lista(u, q);
    else if (get && acao === 'perfil') r = await perfilAmigo(u, q);
    else if (get && acao === 'ranking') r = await ranking(u, q);
    else if (!get && acao === 'quem') r = await quem(u, body);
    else if (!get && acao === 'pedir') r = await pedir(u, body);
    else if (!get && acao === 'aceitar') r = await aceitar(u, body);
    else if (!get && ['recusar', 'cancelar', 'remover'].includes(acao)) r = await desfaz(u, body, acao);
    else if (!get && acao === 'convidar') r = await convidar(u, body);
    else if (!get && acao === 'dispensar') r = await dispensar(u, body);
    else if (!get && acao === 'lembrar') r = await lembrar(u, body);
    else if (!get && acao === 'bloquear') { await PES.bloqueia(u.uid, body.dev != null ? await uidDaSala(u, body) : await uidDoId(body.id)); r = { ok: true } }
    else if (!get && acao === 'desbloquear') { await PES.desbloqueia(u.uid, body.dev != null ? await uidDaSala(u, body) : await uidDoId(body.id)); r = { ok: true } }
    else if (get && acao === 'push') r = { chave: PUSH.chavePublica() };
    else if (!get && acao === 'push-liga') { if (body.novo) { freia(req, 'aviso', 20, 3600e3); await PUSH.primeiro(body.inscricao) } r = { ok: true, id: await PUSH.guarda(u.uid, body.inscricao) }; }
    else if (!get && acao === 'push-desliga') { await PUSH.tira(u.uid, body.endpoint); r = { ok: true }; }
    else if (!get && acao === 'push-so-este') r = { ok: true, desligados: await PUSH.soEste(u.uid, body.endpoint) };
    else if (get && acao === 'duelos') r = await DUELO.lista(u, AUX);
    else if (get && acao === 'duelo') r = await DUELO.ver(u, q, AUX);
    else if (!get && acao === 'duelo-cria') { freia(req, 'duelo-cria', 30, 3600e3); r = await DUELO.cria(u, body, AUX) }
    else if (!get && acao === 'duelo-acha') { freia(req, 'duelo-acha', 60, 3600e3); r = await DUELO.acha(u, AUX) }
    else if (!get && acao === 'duelo-reporta') { freia(req, 'duelo-reporta', 10, 3600e3); r = await DUELO.reporta(u, body) }
    else if (!get && acao === 'duelo-pergunta') r = await DUELO.pergunta(u, body, AUX);
    else if (!get && acao === 'duelo-responde') r = await DUELO.responde(u, body, AUX);
    else if (!get && acao === 'duelo-apaga') r = await DUELO.apaga(u, body);
    else throw falha(400, 'Ação desconhecida.');
    res.status(200).json(r);
  } catch (e) {
    await require('./_erros').doServidor(req, e, 'amigos');
    res.status(e.status || 500).json({ erro: e.message || 'Erro' });
  }
};
// o que o duelo usa daqui (ID do amigo, nome e foto, notificação)
const AUX = { uidDoId, publico: uid => publico(uid, false), notifica };
module.exports._aux = AUX;
module.exports.garanteId = garanteId;
module.exports.apagaDe = apagaDe;
