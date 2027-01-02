// Idade e chat de menores de 18: o chat vem fechado e só abre quando o responsável libera, pela conta dele (ECA Digital, Lei 15.211/2025, art. 21).
//   usuarios/<uid>/idade           {f, quando}: a faixa que a pessoa disse. 'c' menos de 13, 'j' 13 a 17, 'a' 18 ou mais. Dita uma vez, só o dono corrige
//   usuarios/<menor>/resp          {uid, chat, quando}: quem é o responsável e se ele deixou o chat aberto
//   usuarios/<resp>/cuida/<menor>  quando começou a cuidar
//   srv/respcod/<código>           {uid, ate}: o link que o menor manda para o responsável; usuarios/<menor>/respcod guarda o último
// Quem joga sem conta diz a faixa em cada aparelho; menor sem conta fica sem chat, porque não há conta para o responsável liberar.
// No app da Play Store (1.20 em diante), a loja informa a faixa da conta Google do celular. Ela só fecha o chat, nunca abre: um celular de adulto pode estar com uma criança.
// Vale para aquele celular, enquanto a pessoa está na sala. Não fica guardada.
// Quem barra a mensagem é a regra do banco, por srv/semchat/<sala>/<aparelho> (salas.js, ação titulo).
const crypto = require('crypto');
const { ler, grava, gravaVarios } = require('./_store');

const FAIXAS = { c: 'menos de 13 anos', j: 'de 13 a 17 anos', a: '18 anos ou mais' }, VALE = 3 * 864e5, SEMPRE = 3650 * 864e5, MAX_CUIDA = 20;
const UID_RE = /^[-A-Za-z0-9_]{1,128}$/, COD_RE = /^[0-9a-f]{24}$/, SALA_RE = /^[A-Z0-9]{4,6}$/;
const falha = (status, m) => Object.assign(new Error(m), { status });
const faixa = x => typeof x === 'string' && Object.prototype.hasOwnProperty.call(FAIXAS, x) ? x : null;
const nomeDe = p => (p && p.nome) || 'Jogador';

// f: a faixa (null: ainda não disse); chat: pode usar o chat. Sem conta vale o que o aparelho disse. loja: a faixa que a Play Store informou
async function pode(uid, dita, loja) {
  const menor = loja === 'c' || loja === 'j';
  if (!uid) { const f = faixa(dita); return { f, chat: f === 'a' && !menor } }
  const [i, r] = await Promise.all([ler('usuarios/' + uid + '/idade'), ler('usuarios/' + uid + '/resp')]), f = faixa(i && i.f);
  return { f, chat: (f === 'a' && !menor) || !!(f && r && r.chat === true) };
}
// o que a tela da conta mostra: a faixa, o responsável e de quem esta conta cuida
async function estado(uid) {
  const base = 'usuarios/' + uid, [eu, r, cuida] = await Promise.all([pode(uid), ler(base + '/resp'), ler(base + '/cuida')]);
  const lista = await Promise.all(Object.keys(cuida || {}).filter(x => UID_RE.test(x)).map(async x => {
    const [p, rr] = await Promise.all([ler('usuarios/' + x + '/perfil'), ler('usuarios/' + x + '/resp')]);
    return p && rr && rr.uid === uid ? { id: p.id || null, nome: nomeDe(p), cor: p.cor || null, f: p.mini || null, chat: rr.chat === true } : null;
  }));
  return Object.assign(eu, { resp: r && r.uid && eu.f !== 'a' ? { nome: nomeDe(await ler('usuarios/' + r.uid + '/perfil')) } : null, cuida: lista.filter(Boolean).sort((a, b) => a.nome.localeCompare(b.nome)) });
}
// menor: a conta dizia 18 ou mais e a pessoa corrigiu para menos. O contrário só o dono faz (corrige)
async function diz(uid, f, menor) {
  if (!faixa(f)) throw falha(400, 'Escolha a sua idade.');
  const atual = faixa(((await ler('usuarios/' + uid + '/idade')) || {}).f), desce = menor === true && atual === 'a' && f !== 'a';
  if (desce && Object.keys((await ler('usuarios/' + uid + '/cuida')) || {}).length) throw falha(409, 'Esta conta cuida do chat de outra pessoa, então tem que ser de um adulto.');
  if (!atual || desce) await grava('PUT', 'usuarios/' + uid + '/idade', { f, quando: Date.now() });
  if (desce) await naSala(uid);
  return estado(uid);
}

// ---------------------------------------------------------------- pedido do menor
async function pede(uid) {
  const base = 'usuarios/' + uid, [eu, r, velho] = await Promise.all([pode(uid), ler(base + '/resp'), ler(base + '/respcod')]);
  if (!eu.f || eu.f === 'a') throw falha(400, 'Só quem tem menos de 18 anos precisa pedir.');
  if (r && r.uid) throw falha(409, 'Sua conta já tem um responsável.');
  const cod = crypto.randomBytes(12).toString('hex'), mapa = { ['srv/respcod/' + cod]: { uid, ate: Date.now() + VALE }, [base + '/respcod']: cod };
  if (COD_RE.test(velho || '')) mapa['srv/respcod/' + velho] = null; // só o último link vale
  await gravaVarios(mapa);
  return { codigo: cod };
}
async function pedido(uid, cod) { // quem abriu o link e quem pediu
  const x = COD_RE.test(String(cod || '')) ? await ler('srv/respcod/' + cod) : null;
  if (!x || !UID_RE.test(x.uid || '') || !(+x.ate > Date.now())) throw falha(404, 'Esse pedido não vale mais. Peça para mandarem o link de novo.');
  if (x.uid === uid) throw falha(400, 'Esse link é para o seu responsável abrir na conta dele.');
  const base = 'usuarios/' + x.uid, [p, eu, menor, r] = await Promise.all([ler(base + '/perfil'), pode(uid), pode(x.uid), ler(base + '/resp')]);
  if (!p || !menor.f || menor.f === 'a') throw falha(404, 'Esse pedido não vale mais.');
  if (r && r.uid) throw falha(409, r.uid === uid ? 'Você já cuida dessa conta. Veja na sua conta, na aba Privacidade.' : 'Essa conta já tem um responsável.');
  if (eu.f && eu.f !== 'a') throw falha(403, 'Só a conta de um adulto pode liberar o chat.');
  return { menor: x.uid, p, f: menor.f, idade: eu.f };
}
async function ve(uid, cod) { const x = await pedido(uid, cod); return { nome: nomeDe(x.p), cor: x.p.cor || null, f: x.p.mini || null, idade: FAIXAS[x.f] } }
async function libera(uid, cod, sou) {
  const x = await pedido(uid, cod), agora = Date.now();
  if (sou !== true) throw falha(400, 'Confirme que você é o responsável.');
  if (Object.keys((await ler('usuarios/' + uid + '/cuida')) || {}).length >= MAX_CUIDA) throw falha(400, 'Você já cuida de ' + MAX_CUIDA + ' contas.');
  await gravaVarios(Object.assign({
    ['usuarios/' + x.menor + '/resp']: { uid, chat: true, quando: agora }, ['usuarios/' + uid + '/cuida/' + x.menor]: agora,
    ['srv/respcod/' + cod]: null, ['usuarios/' + x.menor + '/respcod']: null
  }, x.idade ? {} : { ['usuarios/' + uid + '/idade']: { f: 'a', quando: agora } })); // confirmou que é adulto no mesmo botão
  await naSala(x.menor);
  return estado(uid);
}

// ---------------------------------------------------------------- o responsável muda de ideia
async function cuida(uid, id, body) {
  const menor = await require('./amigos')._aux.uidDoId(id), r = await ler('usuarios/' + menor + '/resp');
  if (!r || r.uid !== uid) throw falha(404, 'Você não cuida dessa conta.');
  if (body.sai === true) await gravaVarios({ ['usuarios/' + menor + '/resp']: null, ['usuarios/' + uid + '/cuida/' + menor]: null }); // sem responsável, o chat fecha
  else if (typeof body.chat === 'boolean') await grava('PUT', 'usuarios/' + menor + '/resp/chat', body.chat);
  else throw falha(400, 'Nada para mudar.');
  await naSala(menor);
  return estado(uid);
}
// a pessoa está numa sala agora: abre ou fecha já, sem esperar ela entrar de novo
// (em todas as salas em que a conta aparece: ela pode estar aberta em mais de um aparelho)
async function naSala(uid) {
  const mapa = {};
  for (const [sala, l] of Object.entries((await ler('srv/contas')) || {})) {
    const devs = SALA_RE.test(sala) ? Object.entries(l || {}).filter(([, u]) => u === uid).map(([d]) => d) : [];
    if (!devs.length || !(await ler('salas/' + sala + '/meta'))) continue;
    for (const d of devs) mapa['srv/semchat/' + sala + '/' + d] = await marca(d, uid);
  }
  await gravaVarios(mapa);
}
// até quando o aparelho fica sem falar na sala, somando a idade e o castigo do dono (null: pode falar)
async function marca(dev, uid, dita) {
  const [i, castigo] = await Promise.all([pode(uid, dita), require('./_pessoas').semChatAgora(dev, uid)]);
  return i.chat ? castigo || null : Date.now() + SEMPRE;
}

// a pessoa marcou a idade errada e escreveu para o contato: o dono corrige no Painel
async function corrige(id) {
  const uid = await require('./amigos')._aux.uidDoId(id), r = await ler('usuarios/' + uid + '/resp'), mapa = { ['usuarios/' + uid + '/idade']: { f: 'a', quando: Date.now() }, ['usuarios/' + uid + '/resp']: null };
  if (r && UID_RE.test(r.uid || '')) mapa['usuarios/' + r.uid + '/cuida/' + uid] = null;
  await gravaVarios(mapa);
  await naSala(uid);
  return { ok: true, nome: nomeDe(await ler('usuarios/' + uid + '/perfil')) };
}
// a conta foi apagada: sai da lista do responsável, e quem ela cuidava volta a ficar sem chat
async function apagaDe(uid) {
  const base = 'usuarios/' + uid, [r, c, cod] = await Promise.all([ler(base + '/resp'), ler(base + '/cuida'), ler(base + '/respcod')]), mapa = {};
  if (r && UID_RE.test(r.uid || '')) mapa['usuarios/' + r.uid + '/cuida/' + uid] = null;
  Object.keys(c || {}).filter(x => UID_RE.test(x)).forEach(x => { mapa['usuarios/' + x + '/resp'] = null });
  if (COD_RE.test(cod || '')) mapa['srv/respcod/' + cod] = null;
  return mapa;
}
async function limpa(agora = Date.now()) { // limpeza diária: links vencidos
  const mapa = {};
  Object.entries((await ler('srv/respcod')) || {}).forEach(([k, x]) => { if (!(x && +x.ate > agora)) { mapa['srv/respcod/' + k] = null; if (x && UID_RE.test(x.uid || '')) mapa['usuarios/' + x.uid + '/respcod'] = null } });
  await gravaVarios(mapa);
  return { links: Object.keys(mapa).length };
}

module.exports = { pode, estado, diz, pede, ve, libera, cuida, marca, corrige, apagaDe, limpa, naSala };
