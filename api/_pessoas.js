// Reportar, bloquear e punir jogador (as perguntas e os bugs têm o caminho deles, em bugs.js).
//   denuncias/<id>                       reporte de uma pessoa: motivo, quem é, as últimas mensagens dela na sala. Some em 90 dias
//   usuarios/<uid>/bloqueados/<uid>      quem esta conta bloqueou (quem joga sem conta guarda só no aparelho)
//   usuarios/<uid>/reportou/<id>         o que aconteceu com o que esta conta reportou: {m: motivo, q: quando, st: aberto|acao|nada, novo}. Some em 90 dias
//   srv/numeros/<ano-mês>                quantos reportes vieram no mês e o que foi decidido, sem nome de ninguém (página /denuncias/)
//   srv/castigos/c/<uid>, .../d/<aparelho>   {chat: sem chat até quando, fora: quando foi bloqueado}, posto pelo dono no Painel
//   srv/semchat/<sala>/<aparelho>        sem chat até quando: as regras do banco leem daqui (o chat vai direto do aparelho para o banco)
const crypto = require('crypto');
const { DEV, ler, grava, gravaVarios } = require('./_store');

const MOTIVOS = { ofensa: 'Xingamento ou ofensa', ameaca: 'Ameaça ou perseguição', sexual: 'Conteúdo sexual', nome: 'Nome ou foto que não pode', outra: 'Outra coisa' };
const DIAS = 90, SEM_CHAT = 7 * 864e5, SEMPRE = 3650 * 864e5, SEMANA = 7 * 864e5, MSGS = 12, MAX_BLOQ = 300, LIMITE = 300;
const UID_RE = /^[-A-Za-z0-9_]{1,128}$/, DEV_RE = /^[-A-Za-z0-9_]{1,60}$/, DEN_RE = /^d\d{8}[0-9a-f]{16}$/, MSG_RE = /^[-A-Za-z0-9_]{1,40}$/, TIME_RE = /^⟦(eq[0-3])⟧([A-Za-z0-9+/=]{20,200})$/;
const falha = (status, m) => Object.assign(new Error(m), { status });
const txt = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const fotoMini = f => typeof f === 'string' && f.length <= 12000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(f) ? f : null;
const CONTATO = 'contato.arriscaai@gmail.com';

// ---------------------------------------------------------------- castigos (lista pequena, guardada 1 minuto)
let CAST = null, CAST_T = 0;
async function castigos() {
  if (!DEV && CAST && Date.now() - CAST_T < 60e3) return CAST;
  try { CAST = (await ler('srv/castigos')) || {}; CAST_T = Date.now() } catch (e) { CAST = CAST || {} } // banco fora do ar: ninguém é barrado por engano
  return CAST;
}
const de = (c, tipo, id) => (id && c[tipo] && c[tipo][id]) || {};
async function contaFora(uid) { return !!de(await castigos(), 'c', uid).fora }
async function aparelhoEntra(dev) { // recusa quem o dono bloqueou
  if (de(await castigos(), 'd', dev).fora) throw falha(403, 'Este aparelho foi bloqueado das salas online por desrespeitar os termos de uso. Acha que foi engano? Peça para rever: ' + CONTATO);
}
async function semChat(dev, uid) { // até quando está sem chat (0: pode falar)
  const c = await castigos(), ate = Math.max(+de(c, 'd', dev).chat || 0, +de(c, 'c', uid).chat || 0);
  return ate > Date.now() ? ate : 0;
}

// o castigo lido na hora, sem a cópia de 1 minuto: é o que decide se alguém volta a falar na sala (bloqueado: não volta)
async function semChatAgora(dev, uid) {
  const [d, c] = await Promise.all([ler('srv/castigos/d/' + dev), uid ? ler('srv/castigos/c/' + uid) : null]), agora = Date.now();
  if ((d && d.fora) || (c && c.fora)) return agora + SEMPRE;
  const ate = Math.max(+(d && d.chat) || 0, +(c && c.chat) || 0);
  return ate > agora ? ate : 0;
}

// ---------------------------------------------------------------- reportar
// mensagem do time: só abre a do time de quem reportou (é o que essa pessoa já lê na tela)
function abreTime(sala, t, chave) {
  const m = TIME_RE.exec(t);
  if (!m) return { t };
  if (!chave || chave.eq !== m[1]) return null;
  try {
    const b = Buffer.from(m[2], 'base64'), d = crypto.createDecipheriv('aes-256-gcm', chave.k, b.subarray(0, 12));
    d.setAAD(Buffer.from(sala + '|' + m[1])); d.setAuthTag(b.subarray(b.length - 16));
    return { t: Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8'), time: true };
  } catch (e) { return null }
}
// quem: aparelho de quem reporta (já conferido); chave: do time dele, se estiver num
async function reporta(sala, quem, body, chave) {
  const alvo = String(body.alvo || '');
  if (!DEV_RE.test(alvo) || alvo === quem) throw falha(400, 'Jogador inválido.');
  const motivo = Object.prototype.hasOwnProperty.call(MOTIVOS, body.motivo) ? body.motivo : null;
  if (!motivo) throw falha(400, 'Escolha o motivo.');
  const cam = 'salas/' + sala + '/chat', por = c => ler(cam, 'orderBy=' + encodeURIComponent('"' + c + '"') + '&limitToLast=300'), escolhida = MSG_RE.test(String(body.msg || '')) ? body.msg : null;
  const [entrou, jog, contas, antes, ultimas, uma] = await Promise.all([ler('srv/chaves/' + sala + '/' + alvo), ler('salas/' + sala + '/jogadores/' + alvo), ler('srv/contas/' + sala), ler('srv/contasant/' + sala), // antes: quem era, se saiu da conta no meio
    por('ts').catch(() => por('$key')), // pela hora do servidor (precisa do índice nas regras do banco; sem ele, pelo nome da mensagem)
    escolhida ? ler(cam + '/' + escolhida) : null]); // a mensagem que a pessoa apontou vai sempre, por mais antiga que seja
  const chat = Object.assign({}, ultimas, uma ? { [escolhida]: uma } : {});
  const conta = d => [contas && contas[d], antes && antes[d]].find(u => typeof u === 'string' && UID_RE.test(u)) || null;
  const uid = conta(alvo), perfil = uid ? await ler('usuarios/' + uid + '/perfil') : null;
  // no simulador o chat fica no navegador: vem no pedido
  const todas = Object.entries(DEV && Array.isArray(body.chat) ? body.chat : chat).map(([id, m]) => Object.assign({ id }, m)).filter(m => m.dev === alvo && typeof m.t === 'string');
  if (!entrou && !todas.length && !conta(alvo)) throw falha(404, 'Essa pessoa não está nesta sala.'); // quem foi tirado ainda pode ser reportado
  const msgs = todas.sort((a, b) => (+a.ts || 0) - (+b.ts || 0)).map(m => {
    const x = abreTime(sala, m.t, chave);
    return x && Object.assign({ t: txt(x.t, 200), ts: +m.ts || 0 }, x.time ? { time: true } : {}, m.id === body.msg ? { esta: true } : {});
  }).filter(Boolean);
  const esta = msgs.findIndex(m => m.esta), ult = msgs.slice(-MSGS);
  if (esta >= 0 && !ult.some(m => m.esta)) ult[0] = msgs[esta]; // a mensagem escolhida vai sempre, mesmo antiga
  const agora = Date.now(), quando = new Date(agora).toISOString(), eu = conta(quem);
  // o mesmo reporte no mesmo dia troca o anterior (não enche a lista)
  const id = 'd' + quando.slice(0, 10).replace(/-/g, '') + crypto.createHash('sha256').update([sala, eu || quem, uid || alvo].join('|')).digest('hex').slice(0, 16);
  const nome = txt((jog && jog.nome) || (perfil && perfil.nome) || (todas.length && todas[todas.length - 1].n) || 'Jogador', 16);
  await grava('PUT', 'denuncias/' + id, {
    motivo, nota: txt(body.nota, 300) || null, quando, sala, msgs: ult,
    alvo: { dev: alvo, uid, nome, id: (perfil && perfil.id) || null, foto: motivo === 'nome' ? fotoMini(perfil && perfil.mini) : null },
    de: { dev: quem, uid: eu }
  });
  if (eu) await grava('PUT', 'usuarios/' + eu + '/reportou/' + id, { m: motivo, q: quando, st: 'aberto' });
  await avisaDono('srv/avisodenuncia', reportado(MOTIVOS[motivo], 'na sala ' + sala), agora).catch(e => console.warn('aviso do reporte:', e.message));
  return { ok: true };
}
// num duelo com desconhecido só aparece o nome: é a única coisa que dá para reportar
async function reportaNome(eu, alvo) {
  const agora = Date.now(), quando = new Date(agora).toISOString(), perfil = await ler('usuarios/' + alvo + '/perfil');
  if (!perfil) return;
  const id = 'd' + quando.slice(0, 10).replace(/-/g, '') + crypto.createHash('sha256').update(['duelo', eu, alvo].join('|')).digest('hex').slice(0, 16);
  await grava('PUT', 'denuncias/' + id, { motivo: 'nome', quando, sala: 'duelo', alvo: { uid: alvo, nome: txt(perfil.nome || 'Jogador', 16), id: perfil.id || null }, de: { uid: eu } });
  await grava('PUT', 'usuarios/' + eu + '/reportou/' + id, { m: 'nome', q: quando, st: 'aberto' });
  await avisaDono('srv/avisodenuncia', reportado(MOTIVOS.nome, 'num duelo'), agora).catch(e => console.warn('aviso do reporte:', e.message));
}
const reportado = (motivo, onde) => ({ titulo: 'Alguém foi reportado', corpo: motivo + ', ' + onde + '. Toque para ver no Painel.', url: '/?painel=pessoas', tag: 'reporte' });
// aviso no aparelho do dono: no máximo um de cada tipo a cada 10 minutos (no: onde fica anotado o último)
async function avisaDono(no, aviso, agora) {
  const PUSH = require('./_push');
  if (!PUSH.ligado() || agora - (+(await ler(no)) || 0) < 600e3) return;
  await grava('PUT', no, agora);
  await Promise.all(require('./_auth').DONOS.map(uid => PUSH.avisa(uid, aviso, 86400)));
}

// ---------------------------------------------------------------- Painel do dono
async function painel() {
  const [todas, cast] = await Promise.all([ler('denuncias', 'orderBy=' + encodeURIComponent('"$key"') + '&limitToLast=' + LIMITE), ler('srv/castigos')]);
  const l = Object.entries(todas || {}).filter(([id, x]) => DEN_RE.test(id) && x && x.alvo), c = cast || {}, agora = Date.now();
  const chave = p => p.uid || p.dev;
  return l.map(([id, x]) => {
    const a = x.alvo, semana = new Set(l.filter(([, y]) => chave(y.alvo) === chave(a) && agora - Date.parse(y.quando) < SEMANA).map(([, y]) => chave(y.de || {}))).size;
    const chat = Math.max(+de(c, 'd', a.dev).chat || 0, +de(c, 'c', a.uid).chat || 0);
    return { _id: id, motivo: MOTIVOS[x.motivo] || 'Outra coisa', nota: x.nota || '', quando: x.quando, sala: x.sala, msgs: Object.values(x.msgs || {}), nome: a.nome, id: a.id || null, foto: a.foto || null, conta: !!a.uid,
      semana, semChat: chat > agora ? chat : 0, fora: !!(de(c, 'd', a.dev).fora || de(c, 'c', a.uid).fora), limpo: !!x.limpo, resolvido: !!x.resolvido };
  }).sort((a, b) => b.quando.localeCompare(a.quando));
}
async function pega(id) {
  const d = DEN_RE.test(String(id || '')) ? await ler('denuncias/' + id) : null;
  if (!d || !d.alvo) throw falha(404, 'Esse reporte não existe mais.');
  return d;
}
async function resolve(id, sim) { await pega(id); await grava('PATCH', 'denuncias/' + id, { resolvido: !!sim }); await conta(id) }

// ---------------------------------------------------------------- resposta para quem reportou
// diz só se algo foi feito, nunca o quê. Quem reportou sem conta não tem onde ver
const agiu = d => !!(d.limpo || Object.values(d.feito || {}).some(Boolean)), como = d => !d.resolvido ? 'aberto' : agiu(d) ? 'acao' : 'nada';
async function conta(id) {
  const d = await pega(id), uid = d.de && d.de.uid;
  if (!UID_RE.test(uid || '')) return;
  const cam = 'usuarios/' + uid + '/reportou/' + id, [perfil, antes] = await Promise.all([ler('usuarios/' + uid + '/perfil'), ler(cam)]), st = como(d);
  if (!perfil || ((antes && antes.st) || 'aberto') === st) return; // conta apagada não volta a existir por causa disto
  await grava('PUT', cam, Object.assign({ m: d.motivo, q: d.quando, st }, st === 'aberto' ? {} : { novo: true }));
}
// ao entrar na conta: a lista para a aba Privacidade e o que ela ainda não viu. Tira os que passaram de 90 dias
async function retorno(uid, agora = Date.now()) {
  const base = 'usuarios/' + uid + '/reportou/', mapa = {}, l = [];
  for (const [id, x] of Object.entries((await ler(base.slice(0, -1))) || {})) {
    if (!DEN_RE.test(id) || !x || !(agora - Date.parse(x.q) < DIAS * 864e5)) { mapa[base + id] = null; continue }
    if (x.novo) mapa[base + id + '/novo'] = null;
    l.push(Object.assign({ m: MOTIVOS[x.m] || MOTIVOS.outra, q: x.q, st: x.st }, x.novo ? { novo: true } : {}));
  }
  if (Object.keys(mapa).length) await gravaVarios(mapa);
  return l.sort((a, b) => b.q.localeCompare(a.q)).slice(0, 20);
}

// ---------------------------------------------------------------- números para todo mundo ver (sem nomes)
// refaz este mês e o anterior; os mais velhos ficam como estavam, porque os reportes deles já começaram a sumir
async function contaNumeros(agora = Date.now()) {
  const d = new Date(agora), mes = n => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1)).toISOString().slice(0, 7), mapa = {};
  const todas = Object.values((await ler('denuncias', 'orderBy=' + encodeURIComponent('"$key"') + '&startAt=' + encodeURIComponent('"d' + mes(1).replace('-', '') + '"'))) || {});
  for (const m of [mes(0), mes(1)]) {
    const l = todas.filter(x => x && x.alvo && String(x.quando).slice(0, 7) === m), q = st => l.filter(x => como(x) === st).length;
    mapa['srv/numeros/' + m] = { r: l.length, a: q('acao'), n: q('nada') };
  }
  await gravaVarios(mapa);
  return mapa;
}
async function numeros() {
  return Object.entries((await ler('srv/numeros')) || {}).filter(([m, x]) => /^\d{4}-\d\d$/.test(m) && x).map(([m, x]) => ({ m, r: +x.r || 0, a: +x.a || 0, n: +x.n || 0 })).sort((a, b) => b.m.localeCompare(a.m)).slice(0, 24);
}
// o castigo acabou, mas a conta de menor sem liberação continua sem chat (sem conta, a tela confere de novo ao abrir)
const semIdade = async uid => uid && !(await require('./_idade').pode(uid)).chat ? Date.now() + SEMPRE : null;
// tipo: 'chat' (7 dias sem chat), 'fora' (não entra mais na conta nem nas salas por esse aparelho) ou 'nome' (apaga nome e foto; não tem volta)
async function castiga(body) {
  const d = await pega(body.id), a = d.alvo, volta = !!body.desfaz, agora = Date.now(), mapa = {};
  if (a.uid && require('./_auth').DONOS.includes(a.uid)) throw falha(400, 'Essa é a sua própria conta.');
  const temSala = !!(await ler('salas/' + d.sala + '/meta')); // sala que já acabou: não deixa marca solta no banco
  const alvos = (a.dev ? ['srv/castigos/d/' + a.dev] : []).concat(a.uid ? ['srv/castigos/c/' + a.uid] : []);
  if (body.tipo === 'chat') {
    const ate = volta ? null : agora + SEM_CHAT;
    alvos.forEach(k => { mapa[k + '/chat'] = ate });
    if (temSala) mapa['srv/semchat/' + d.sala + '/' + a.dev] = volta ? await semIdade(a.uid) : ate;
  } else if (body.tipo === 'fora') {
    alvos.forEach(k => { mapa[k + '/fora'] = volta ? null : agora });
    if (temSala) mapa['srv/semchat/' + d.sala + '/' + a.dev] = volta ? (await semChat(a.dev, a.uid)) || (await semIdade(a.uid)) : agora + SEMPRE; // na sala em que está, para de falar já
  } else if (body.tipo === 'nome') {
    if (a.uid) Object.assign(mapa, await require('./conta').semNomeFoto(a.uid));
    const jog = await ler('salas/' + d.sala + '/jogadores/' + a.dev);
    if (jog) { mapa['salas/' + d.sala + '/jogadores/' + a.dev + '/nome'] = 'Jogador'; mapa['salas/' + d.sala + '/titulos/' + a.dev + '/f'] = null }
    mapa['denuncias/' + body.id + '/limpo'] = true;
  } else throw falha(400, 'Ação desconhecida.');
  mapa['denuncias/' + body.id + '/feito/' + body.tipo] = volta ? null : true;
  await gravaVarios(mapa);
  CAST = null;
  await conta(body.id); // reporte já resolvido: quem reportou vê a decisão nova
  if (a.uid && body.tipo !== 'nome') await require('./_idade').naSala(a.uid); // vale também na sala em que a pessoa está agora
}

// ---------------------------------------------------------------- bloquear (entre contas)
const bloqueou = async (a, b) => !!(await ler('usuarios/' + a + '/bloqueados/' + b));
async function bloqueia(eu, alvo) { // desfaz a amizade, os pedidos, os convites e os duelos entre os dois
  if (alvo === eu) throw falha(400, 'Essa é a sua própria conta.');
  const [ja, perfil, duelos, dele] = await Promise.all([ler('usuarios/' + eu + '/bloqueados'), ler('usuarios/' + alvo + '/perfil'), ler('usuarios/' + eu + '/duelos'), ler('usuarios/' + alvo + '/duelos')]);
  if (!perfil) throw falha(404, 'Essa conta não existe mais.');
  if (Object.keys(ja || {}).length >= MAX_BLOQ && !ja[alvo]) throw falha(400, 'Você chegou ao limite de ' + MAX_BLOQ + ' pessoas bloqueadas.');
  const mapa = { ['usuarios/' + eu + '/bloqueados/' + alvo]: { quando: Date.now() } };
  for (const [a, b] of [[eu, alvo], [alvo, eu]]) for (const k of ['amigos', 'pedidos', 'enviados', 'convites', 'dupla']) mapa['usuarios/' + a + '/' + k + '/' + b] = null;
  // os duelos dos dois lados: o que a outra pessoa ainda não terminou só aparece na lista dela
  Object.entries(duelos || {}).filter(([, x]) => x && x.com === alvo).concat(Object.entries(dele || {}).filter(([, x]) => x && x.com === eu)).forEach(([id]) => { [eu, alvo].forEach(u => { mapa['usuarios/' + u + '/duelos/' + id] = null }), mapa['duelos/' + id] = null, mapa['duelofila/' + id] = null });
  await gravaVarios(mapa);
}
const desbloqueia = (eu, alvo) => grava('PUT', 'usuarios/' + eu + '/bloqueados/' + alvo, null);

// limpeza diária: reportes com mais de 90 dias e castigos de chat vencidos
async function limpa(agora = Date.now()) {
  const corte = new Date(agora - DIAS * 864e5).toISOString().slice(0, 10).replace(/-/g, ''), mapa = {};
  const [ids, c] = await Promise.all([ler('denuncias', 'shallow=true'), ler('srv/castigos')]);
  Object.keys(ids || {}).forEach(id => { if (id.slice(1, 9) < corte) mapa['denuncias/' + id] = null });
  const reportes = Object.keys(mapa).length;
  for (const t of ['c', 'd']) for (const [id, x] of Object.entries((c && c[t]) || {})) if (x && x.chat && x.chat < agora) mapa['srv/castigos/' + t + '/' + id + '/chat'] = null;
  await gravaVarios(mapa);
  return { reportes, castigos: Object.keys(mapa).length - reportes };
}

module.exports = { retorno, contaNumeros, numeros, avisaDono, MOTIVOS, contaFora, aparelhoEntra, semChatAgora, reporta, reportaNome, painel, resolve, castiga, bloqueou, bloqueia, desbloqueia, limpa };
