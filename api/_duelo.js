// Duelo com amigo: quem desafia escolhe os temas e o servidor sorteia 10 perguntas de múltipla escolha, das fáceis às
// difíceis. Quem desafia joga primeiro; quando termina, o amigo recebe o aviso e joga as mesmas perguntas quando puder.
// Cada pergunta tem 15 s, contados aqui no servidor (desde que a pergunta foi entregue). Vence quem acerta mais; no empate,
// quem gastou menos tempo. Não vale ranking. Prazo: 3 dias para quem desafia terminar e, depois, 3 dias para o amigo.
// Guardado em duelos/<id> (só o servidor lê: a certa de cada pergunta fica lá) e num índice por conta em
// usuarios/<uid>/duelos/<id> = {com, quando, vez?, novo?} (vez: é a sua vez de jogar; novo: resultado ainda não visto).
const crypto = require('crypto');
const { ler, gravaVarios } = require('./_store');

const N = 10, NIVEIS = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4];
const TEMPO = 15000, FOLGA = 2500, PRAZO = 3 * 86400e3, GUARDA = 10 * 86400e3, MAX_ABERTOS = 20;
const ID_RE = /^d[0-9a-f]{12}$/, TEMA_RE = /^[A-Z]{1,3}$/;
const falha = (status, m) => Object.assign(new Error(m), { status });
const arr = v => Array.isArray(v) ? v : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]) : [];
const jog = (d, uid) => { const j = (d.j || {})[uid] || {}; return { r: arr(j.r), ini: +j.ini || 0, fim: +j.fim || 0 } };
const placar = j => ({ ac: j.r.filter(x => x && x.ok).length, ms: j.r.reduce((s, x) => s + (x ? +x.ms || 0 : 0), 0) });
// do ponto de vista de "a": venceu, perdeu ou empate
function compara(a, b) {
  const pa = placar(a), pb = placar(b);
  if (pa.ac !== pb.ac) return pa.ac > pb.ac ? 'venceu' : 'perdeu';
  if (Math.abs(pa.ms - pb.ms) >= 100) return pa.ms < pb.ms ? 'venceu' : 'perdeu';
  return 'empate';
}

async function carrega(u, id) {
  if (!ID_RE.test(String(id || ''))) throw falha(400, 'Duelo inválido.');
  const d = await ler('duelos/' + id);
  if (!d || (d.de !== u.uid && d.para !== u.uid)) throw falha(404, 'Esse duelo não existe mais.');
  if (d.para === u.uid && !jog(d, d.de).fim) throw falha(404, 'Esse duelo não existe mais.'); // o amigo só vê depois que quem desafiou termina
  return d;
}

async function cria(u, body, aux) {
  const alvo = await aux.uidDoId(body.id);
  if (alvo === u.uid) throw falha(400, 'Escolha um amigo para o duelo.');
  if (!(await ler('usuarios/' + u.uid + '/amigos/' + alvo))) throw falha(403, 'Só dá para desafiar quem é seu amigo.');
  const temas = [...new Set((Array.isArray(body.temas) ? body.temas : []).map(String).filter(t => TEMA_RE.test(t) && t !== 'F'))].slice(0, 20);
  if (!temas.length) throw falha(400, 'Escolha pelo menos um tema.');
  const agora = Date.now(), meus = (await ler('usuarios/' + u.uid + '/duelos')) || {};
  if (Object.values(meus).filter(x => x && agora - (+x.quando || 0) < 2 * PRAZO).length >= MAX_ABERTOS) throw falha(429, 'Você já tem muitos duelos abertos. Termine alguns antes.');
  const sorteia = require('./perguntas.js')._svSorteia, itens = [], evitar = [];
  for (const nv of NIVEIS) {
    const x = await sorteia(temas, nv, evitar);
    if (!x) break;
    itens.push({ qid: x.qid, t: x.t, q: x.q, o: x.o, c: x.c, nv: x.nv }); evitar.push(x.qid);
  }
  if (itens.length < N) throw falha(503, 'Não achei perguntas suficientes nesses temas. Escolha mais temas.');
  const id = 'd' + crypto.randomBytes(6).toString('hex');
  await gravaVarios({
    ['duelos/' + id]: { de: u.uid, para: alvo, temas, criado: agora, ate: agora + PRAZO, itens },
    ['usuarios/' + u.uid + '/duelos/' + id]: { com: alvo, quando: agora }
  });
  return { duelo: id };
}

// quem terminou: avisa o outro e acerta os índices
async function termina(u, id, d, eu, aux) {
  const agora = Date.now(), mapa = {}, ac = placar(eu).ac;
  // deixaram de ser amigos (ou um bloqueou o outro) no meio: o duelo não chega a ninguém e não há aviso
  if (!(await ler('usuarios/' + d.de + '/amigos/' + d.para))) {
    await gravaVarios(u.uid === d.de ? { ['duelos/' + id + '/ate']: 0 } : { ['usuarios/' + d.para + '/duelos/' + id + '/vez']: null });
    return;
  }
  if (u.uid === d.de) {
    mapa['duelos/' + id + '/ate'] = agora + PRAZO;
    mapa['usuarios/' + d.para + '/duelos/' + id] = { com: d.de, quando: agora, vez: true };
    await gravaVarios(mapa);
    await aux.notifica(u.uid, d.para, 'd', nome => ({ titulo: '⚔️ Duelo!', corpo: nome + ' te desafiou e acertou ' + ac + ' de ' + N + '. Consegue superar?', url: '/?duelo=' + id, tag: 'duelo-' + id }), PRAZO / 1000);
  } else {
    mapa['usuarios/' + d.para + '/duelos/' + id + '/vez'] = null;
    mapa['usuarios/' + d.de + '/duelos/' + id + '/novo'] = true;
    await gravaVarios(mapa);
    const res = compara(jog(d, d.de), eu), outro = placar(jog(d, d.de)).ac;
    const frase = res === 'venceu' ? 'Você venceu, ' + outro + ' × ' + ac + '!' : res === 'perdeu' ? 'Você perdeu, ' + outro + ' × ' + ac + '.' : 'Empate, ' + outro + ' × ' + ac + '.';
    await aux.notifica(u.uid, d.de, 'r', nome => ({ titulo: '⚔️ Resultado do duelo', corpo: nome + ' terminou o duelo. ' + frase, url: '/?duelo=' + id, tag: 'duelo-' + id }), 7 * 86400);
  }
}

// a pergunta da vez (a mesma, se já foi entregue e ainda está no tempo)
async function pergunta(u, body, aux) {
  const id = String(body.duelo || ''), d = await carrega(u, id), eu = jog(d, u.uid), agora = Date.now();
  if (eu.fim) return { fim: true };
  if (agora > (+d.ate || 0)) throw falha(410, 'Esse duelo expirou.');
  if (eu.ini && agora - eu.ini > TEMPO + FOLGA) { eu.r.push({ o: -1, ok: false, ms: TEMPO }); eu.ini = 0 } // saiu no meio: a pergunta perdida conta como erro
  const i = eu.r.length;
  if (i >= N) { eu.fim = agora; await gravaVarios({ ['duelos/' + id + '/j/' + u.uid]: { r: eu.r, fim: eu.fim } }); await termina(u, id, d, eu, aux); return { fim: true } }
  if (!eu.ini) eu.ini = agora;
  await gravaVarios({ ['duelos/' + id + '/j/' + u.uid]: { r: eu.r, ini: eu.ini } });
  const x = d.itens[i];
  return { i, n: N, t: x.t, q: x.q, o: x.o, nv: x.nv, resta: Math.max(0, TEMPO - (agora - eu.ini)) };
}

async function responde(u, body, aux) {
  const id = String(body.duelo || ''), d = await carrega(u, id), eu = jog(d, u.uid), agora = Date.now();
  const i = eu.r.length, o = Number.isInteger(body.o) && body.o >= -1 && body.o <= 3 ? body.o : null;
  if (eu.fim || !eu.ini || body.i !== i || o === null) throw falha(409, 'Essa pergunta já foi respondida.');
  const x = d.itens[i], ms = agora - eu.ini, noTempo = ms <= TEMPO + FOLGA;
  const ok = noTempo && o === x.c;
  eu.r.push({ o: noTempo ? o : -1, ok, ms: Math.min(ms, TEMPO) }); eu.ini = 0;
  if (eu.r.length >= N) eu.fim = agora;
  await gravaVarios({ ['duelos/' + id + '/j/' + u.uid]: Object.assign({ r: eu.r }, eu.fim ? { fim: eu.fim } : {}) });
  if (eu.fim) await termina(u, id, d, eu, aux);
  return { c: x.c, ok, tempo: !noTempo, ms: Math.min(ms, TEMPO), fim: !!eu.fim };
}

// tudo o que a pessoa pode ver do duelo agora
async function ver(u, q, aux) {
  const id = String(q.id || ''), d = await carrega(u, id), outro = d.de === u.uid ? d.para : d.de;
  const eu = jog(d, u.uid), ele = jog(d, outro), agora = Date.now();
  const out = {
    id, papel: d.de === u.uid ? 'de' : 'para', com: await aux.publico(outro), temas: arr(d.temas), n: N, ate: +d.ate || 0, criado: +d.criado || 0,
    expirou: agora > (+d.ate || 0) && !(eu.fim && ele.fim), recusado: !!d.recusado,
    meu: Object.assign({ i: eu.r.length, fim: !!eu.fim }, placar(eu)), dele: { fim: !!ele.fim }
  };
  if (ele.fim) Object.assign(out.dele, placar(ele)); // a marca a bater aparece antes de jogar
  if (eu.fim) out.itens = d.itens.map((x, k) => ({ t: x.t, q: x.q, o: x.o, nv: x.nv, c: x.c, eu: eu.r[k] || null, ele: ele.fim ? ele.r[k] || null : null }));
  if (eu.fim && ele.fim) {
    out.resultado = compara(eu, ele);
    if (d.de === u.uid) await gravaVarios({ ['usuarios/' + u.uid + '/duelos/' + id + '/novo']: null });
  }
  return out;
}

// a lista de duelos da conta (do mais urgente ao mais antigo); tira do índice o que passou de 10 dias ou sumiu
async function lista(u, aux) {
  const base = 'usuarios/' + u.uid + '/duelos/', idx = (await ler('usuarios/' + u.uid + '/duelos')) || {}, agora = Date.now(), tira = {};
  const itens = await Promise.all(Object.entries(idx).map(async ([id, x]) => {
    if (!ID_RE.test(id) || !x || agora - (+x.quando || 0) > GUARDA) { tira[base + id] = null; return null }
    const d = await ler('duelos/' + id);
    if (!d || (d.de !== u.uid && d.para !== u.uid)) { tira[base + id] = null; return null }
    const outro = d.de === u.uid ? d.para : d.de, eu = jog(d, u.uid), ele = jog(d, outro), expirou = agora > (+d.ate || 0);
    let estado;
    if (eu.fim && ele.fim) estado = 'fim';
    else if (d.recusado) estado = 'recusou';
    else if (expirou) estado = 'expirou';
    else if (!eu.fim) estado = eu.r.length || eu.ini ? 'continuar' : 'jogar';
    else estado = 'esperando';
    const o = { id, estado, quando: +x.quando || 0, ate: +d.ate || 0, papel: d.de === u.uid ? 'de' : 'para', novo: !!x.novo, com: await aux.publico(outro), meu: placar(eu), dele: ele.fim ? placar(ele) : null };
    if (estado === 'fim') o.resultado = compara(eu, ele);
    return o;
  }));
  if (Object.keys(tira).length) await gravaVarios(tira);
  const ordem = { jogar: 0, continuar: 0, esperando: 1, fim: 2, recusou: 3, expirou: 3 };
  return { lista: itens.filter(x => x && x.com).sort((a, b) => ordem[a.estado] - ordem[b.estado] || b.quando - a.quando) };
}

// tirar da lista (quem foi desafiado e não jogou, recusa: some para os dois)
async function apaga(u, body) {
  const id = String(body.duelo || '');
  if (!ID_RE.test(id)) throw falha(400, 'Duelo inválido.');
  const d = await ler('duelos/' + id), mapa = { ['usuarios/' + u.uid + '/duelos/' + id]: null };
  if (d && d.para === u.uid && !jog(d, u.uid).fim) { mapa['duelos/' + id + '/ate'] = 0; mapa['duelos/' + id + '/recusado'] = true; mapa['usuarios/' + d.de + '/duelos/' + id + '/novo'] = true }
  await gravaVarios(mapa);
  return { ok: true };
}

// quantos pedem atenção (para o número no botão de Amigos): é a sua vez, ou tem resultado novo
function pendentes(idx) {
  const agora = Date.now();
  return Object.values(idx || {}).filter(x => x && ((x.vez && agora - (+x.quando || 0) < PRAZO) || x.novo)).length;
}

// limpeza diária (junto da revisão): duelos criados há mais de 10 dias
async function limpa() {
  const todos = (await ler('duelos')) || {}, agora = Date.now(), mapa = {};
  for (const [id, d] of Object.entries(todos)) if (!d || agora - (+d.criado || 0) > GUARDA) mapa['duelos/' + id] = null;
  if (Object.keys(mapa).length) await gravaVarios(mapa);
  return { apagados: Object.keys(mapa).length };
}

module.exports = { cria, pergunta, responde, ver, lista, apaga, pendentes, limpa, compara, N, TEMPO, FOLGA, PRAZO };
