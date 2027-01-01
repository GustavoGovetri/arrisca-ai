// Duelo com amigo: quem desafia escolhe os temas e o servidor sorteia 10 perguntas de múltipla escolha, das fáceis às
// difíceis. Quem desafia joga primeiro; quando termina, o amigo recebe o aviso e joga as mesmas perguntas quando puder.
// Cada pergunta tem 15 s, contados aqui no servidor (desde que a pergunta foi entregue). Vence quem acerta mais; no empate,
// quem gastou menos tempo. Não vale ranking. Prazo: 3 dias para quem desafia terminar e, depois, 3 dias para o amigo.
// Guardado em duelos/<id> (só o servidor lê: a certa de cada pergunta fica lá) e num índice por conta em
// usuarios/<uid>/duelos/<id> = {com, quando, vez?, novo?, qq?} (vez: é a sua vez de jogar; novo: resultado ainda não visto).
// Com qualquer pessoa (qq): quem entra pega um duelo da fila, que alguém já jogou; sem ninguém esperando, joga primeiro e o seu
// vai para a fila: duelofila/<id> = {de, ate, pego?, por?, ja?}. Quem pega tem 1 dia; não terminou, o duelo volta para a fila.
// Quem não se conhece só vê o nome e a cor do outro: nem foto, nem ID, nem perfil, e não há como conversar.
const crypto = require('crypto');
const { ler, gravaVarios, lerEtag, gravaSe } = require('./_store');
const MIS = require('./_missoes');

const N = 10, NIVEIS = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4];
const TEMPO = 15000, FOLGA = 2500, PRAZO = 3 * 86400e3, GUARDA = 10 * 86400e3, MAX_ABERTOS = 20;
const DIA = 86400e3, FILA = 5 * DIA, MAX_FILA = 5, TODOS = ['M', 'H', 'AL', 'MU', 'CS', 'S', 'CT', 'TI', 'ES', 'GG', 'V'];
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

// até quando vale para esta pessoa: quem está com o duelo na fila espera o prazo da fila (ou o de quem acabou de pegar)
const prazo = (d, uid) => d.qq && d.de === uid ? Math.max(+d.fila || 0, +d.ate || 0) : +d.ate || 0;
// quem é o outro. Entre desconhecidos vai só o nome e a cor
async function outroDe(d, uid, aux) {
  const x = d.de === uid ? d.para : d.de, p = x ? await aux.publico(x) : null;
  return !d.qq ? p : { nome: p ? p.nome : x ? 'Jogador' : 'Alguém', cor: p ? p.cor : null };
}

async function carrega(u, id) {
  if (!ID_RE.test(String(id || ''))) throw falha(400, 'Duelo inválido.');
  const d = await ler('duelos/' + id);
  if (!d || (d.de !== u.uid && d.para !== u.uid)) throw falha(404, 'Esse duelo não existe mais.');
  if (d.para === u.uid && !jog(d, d.de).fim) throw falha(404, 'Esse duelo não existe mais.'); // o amigo só vê depois que quem desafiou termina
  return d;
}

// temasDe(i): de que temas pode sair a pergunta i
async function sorteia10(temasDe) {
  const sorteia = require('./perguntas.js')._svSorteia, itens = [], evitar = [];
  for (const [i, nv] of NIVEIS.entries()) {
    const x = await sorteia(temasDe(i), nv, evitar);
    if (!x) break;
    itens.push({ qid: x.qid, t: x.t, q: x.q, o: x.o, c: x.c, nv: x.nv }); evitar.push(x.qid);
  }
  return itens;
}

async function cria(u, body, aux) {
  const alvo = await aux.uidDoId(body.id);
  if (alvo === u.uid) throw falha(400, 'Escolha um amigo para o duelo.');
  if (!(await ler('usuarios/' + u.uid + '/amigos/' + alvo))) throw falha(403, 'Só dá para desafiar quem é seu amigo.');
  const temas = [...new Set((Array.isArray(body.temas) ? body.temas : []).map(String).filter(t => TEMA_RE.test(t) && t !== 'F'))].slice(0, 20);
  if (!temas.length) throw falha(400, 'Escolha pelo menos um tema.');
  const agora = Date.now(), meus = (await ler('usuarios/' + u.uid + '/duelos')) || {};
  if (Object.values(meus).filter(x => x && !x.qq && agora - (+x.quando || 0) < 2 * PRAZO).length >= MAX_ABERTOS) throw falha(429, 'Você já tem muitos duelos abertos. Termine alguns antes.');
  const itens = await sorteia10(() => temas);
  if (itens.length < N) throw falha(503, 'Não achei perguntas suficientes nesses temas. Escolha mais temas.');
  const id = 'd' + crypto.randomBytes(6).toString('hex');
  await gravaVarios({
    ['duelos/' + id]: { de: u.uid, para: alvo, temas, criado: agora, ate: agora + PRAZO, itens },
    ['usuarios/' + u.uid + '/duelos/' + id]: { com: alvo, quando: agora }
  });
  return { duelo: id };
}

// ---------------------------------------------------------------- com qualquer pessoa
const livre = (x, uid, agora) => !!x && x.de !== uid && x.por !== uid && !(x.ja || {})[uid] && agora < (+x.ate || 0) && (!x.pego || agora - x.pego > DIA);
async function acha(u, aux) {
  const agora = Date.now(), base = 'usuarios/' + u.uid + '/duelos', bloqueou = require('./_pessoas').bloqueou;
  const [meus, fila] = await Promise.all([ler(base), ler('duelofila', 'orderBy=' + encodeURIComponent('"$key"') + '&limitToLast=300')]);
  // parou um no meio: continua nele
  let esperando = 0;
  for (const [id, x] of Object.entries(meus || {})) {
    if (!x || !x.qq || x.fim || !ID_RE.test(id)) continue;
    const d = await ler('duelos/' + id);
    if (!d || agora > prazo(d, u.uid) || (d.de !== u.uid && d.para !== u.uid)) continue;
    if (!jog(d, u.uid).fim) return { duelo: id };
    if (d.de === u.uid && !(d.para && jog(d, d.para).fim)) esperando++;
  }
  // o mais antigo da fila primeiro
  for (const [id] of Object.entries(fila || {}).filter(([id, x]) => ID_RE.test(id) && livre(x, u.uid, agora)).sort((a, b) => a[1].ate - b[1].ate).slice(0, 20)) {
    const { v, etag } = await lerEtag('duelofila/' + id);
    if (!livre(v, u.uid, agora) || (await bloqueou(u.uid, v.de)) || (await bloqueou(v.de, u.uid))) continue;
    const [d, dono] = await Promise.all([ler('duelos/' + id), aux.publico(v.de)]);
    if (!d || !dono || !jog(d, d.de).fim) { await gravaVarios({ ['duelofila/' + id]: null }); continue } // conta apagada, ou duelo que já saiu na limpeza
    const nova = { de: v.de, ate: v.ate, pego: agora, por: u.uid };
    if (v.ja || v.por) nova.ja = Object.assign({}, v.ja, v.por ? { [v.por]: true } : {});
    if (!(await gravaSe('duelofila/' + id, nova, etag))) continue; // outra pessoa pegou no mesmo instante
    await gravaVarios(Object.assign({
      ['duelos/' + id + '/para']: u.uid, ['duelos/' + id + '/ate']: agora + DIA,
      [base + '/' + id]: { com: v.de, quando: agora, vez: true, qq: true }, ['usuarios/' + v.de + '/duelos/' + id + '/com']: u.uid
    }, v.por ? { ['usuarios/' + v.por + '/duelos/' + id]: null, ['duelos/' + id + '/j/' + v.por]: null } : {}));
    return { duelo: id };
  }
  // ninguém esperando: joga primeiro, uma pergunta de cada tema
  if (esperando >= MAX_FILA) throw falha(429, 'Você já tem ' + MAX_FILA + ' duelos esperando alguém. Quando responderem, o resultado chega aqui.');
  const temas = [...TODOS];
  for (let i = temas.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1);[temas[i], temas[j]] = [temas[j], temas[i]] }
  const itens = await sorteia10(i => [temas[i]]);
  if (itens.length < N) throw falha(503, 'Não consegui montar o duelo agora. Tente de novo.');
  const id = 'd' + crypto.randomBytes(6).toString('hex');
  await gravaVarios({
    ['duelos/' + id]: { de: u.uid, qq: true, temas: [...new Set(itens.map(x => x.t))], criado: agora, ate: agora + PRAZO, itens },
    [base + '/' + id]: { quando: agora, qq: true }
  });
  return { duelo: id };
}
// nome que não pode, visto num duelo com desconhecido: vai para o Painel e os dois não se encontram mais
async function reporta(u, body) {
  const id = String(body.duelo || ''), d = await carrega(u, id), alvo = d.de === u.uid ? d.para : d.de;
  if (!d.qq || !alvo) throw falha(400, 'Não há quem reportar neste duelo.');
  const PES = require('./_pessoas');
  await PES.reportaNome(u.uid, alvo);
  await PES.bloqueia(u.uid, alvo);
  return { ok: true };
}

// quem terminou: avisa o outro e acerta os índices
async function termina(u, id, d, eu, aux) {
  const agora = Date.now(), mapa = {}, ac = placar(eu).ac;
  // deixaram de ser amigos (ou um bloqueou o outro) no meio: o duelo não chega a ninguém e não há aviso
  if (d.qq && u.uid === d.de) { // vai para a fila esperar alguém
    await gravaVarios({ ['duelos/' + id + '/ate']: agora + FILA, ['duelos/' + id + '/fila']: agora + FILA, ['duelofila/' + id]: { de: u.uid, ate: agora + FILA } });
    return;
  }
  if (!d.qq && !(await ler('usuarios/' + d.de + '/amigos/' + d.para))) {
    await gravaVarios(u.uid === d.de ? { ['duelos/' + id + '/ate']: 0 } : { ['usuarios/' + d.para + '/duelos/' + id + '/vez']: null });
    return;
  }
  if (u.uid === d.de) {
    mapa['duelos/' + id + '/ate'] = agora + PRAZO;
    mapa['usuarios/' + d.para + '/duelos/' + id] = { com: d.de, quando: agora, vez: true };
    await gravaVarios(mapa);
    await aux.notifica(u.uid, d.para, 'd', nome => ({ titulo: '⚔️ Duelo!', corpo: nome + ' te desafiou e já jogou. Agora é a sua vez!', url: '/?duelo=' + id, tag: 'duelo-' + id }), PRAZO / 1000);
  } else {
    mapa['usuarios/' + d.para + '/duelos/' + id + '/vez'] = null;
    mapa['usuarios/' + d.de + '/duelos/' + id + '/novo'] = true;
    if (d.qq) { mapa['duelofila/' + id] = null; mapa['usuarios/' + d.de + '/duelos/' + id + '/fim'] = mapa['usuarios/' + d.para + '/duelos/' + id + '/fim'] = true }
    await gravaVarios(mapa);
    const res = compara(jog(d, d.de), eu), outro = placar(jog(d, d.de)).ac;
    const frase = res === 'venceu' ? 'Você venceu, ' + outro + ' × ' + ac + '!' : res === 'perdeu' ? 'Você perdeu, ' + outro + ' × ' + ac + '.' : 'Empate, ' + outro + ' × ' + ac + '.';
    await aux.notifica(u.uid, d.de, 'r', nome => ({ titulo: '⚔️ Resultado do duelo', corpo: nome + ' terminou o duelo. ' + frase, url: '/?duelo=' + id, tag: 'duelo-' + id }), 7 * 86400);
  }
}

// a pergunta da vez (a mesma, se já foi entregue e ainda está no tempo)
// a parte de quem está jogando, com etiqueta: dois pedidos ao mesmo tempo não gravam um por cima do outro
async function minhaVez(u, body) {
  const id = String(body.duelo || '');
  if (!ID_RE.test(id)) throw falha(400, 'Duelo inválido.');
  const no = 'duelos/' + id + '/j/' + u.uid, [d, t] = await Promise.all([carrega(u, id), lerEtag(no)]);
  d.j = Object.assign({}, d.j, { [u.uid]: t.v });
  return { id, d, eu: jog(d, u.uid), guarda: v => gravaSe(no, v, t.etag) };
}
async function pergunta(u, body, aux, vez = 0) {
  const { id, d, eu, guarda } = await minhaVez(u, body), agora = Date.now(), denovo = () => { if (vez < 3) return pergunta(u, body, aux, vez + 1); throw falha(409, 'Esse duelo está aberto em outro lugar. Tente de novo.') };
  if (eu.fim) return { fim: true };
  if (agora > (+d.ate || 0)) throw falha(410, 'Esse duelo expirou.');
  if (eu.ini && agora - eu.ini > TEMPO + FOLGA) { eu.r.push({ o: -1, ok: false, ms: TEMPO }); eu.ini = 0 } // saiu no meio: a pergunta perdida conta como erro
  const i = eu.r.length;
  if (i >= N) { eu.fim = agora; if (!(await guarda({ r: eu.r, fim: eu.fim }))) return denovo(); await termina(u, id, d, eu, aux); return { fim: true, mis: await MIS.conta(u.uid, { jogo: true }) } }
  if (!eu.ini) eu.ini = agora;
  if (!(await guarda({ r: eu.r, ini: eu.ini }))) return denovo();
  const x = d.itens[i];
  return { i, n: N, t: x.t, q: x.q, o: x.o, nv: x.nv, resta: Math.max(0, TEMPO - (agora - eu.ini)) };
}

async function responde(u, body, aux) {
  const { id, d, eu, guarda } = await minhaVez(u, body), agora = Date.now();
  const i = eu.r.length, o = Number.isInteger(body.o) && body.o >= -1 && body.o <= 3 ? body.o : null;
  if (eu.fim || !eu.ini || body.i !== i || o === null) throw falha(409, 'Essa pergunta já foi respondida.');
  const x = d.itens[i], ms = agora - eu.ini, noTempo = ms <= TEMPO + FOLGA;
  const ok = noTempo && o === x.c;
  eu.r.push({ o: noTempo ? o : -1, ok, ms: Math.min(ms, TEMPO) }); eu.ini = 0;
  if (eu.r.length >= N) eu.fim = agora;
  if (!(await guarda(Object.assign({ r: eu.r }, eu.fim ? { fim: eu.fim } : {})))) throw falha(409, 'Essa pergunta já foi respondida.'); // só a primeira vale
  const mis = await MIS.conta(u.uid, { r: [{ ok, t: x.t, nv: x.nv }], jogo: !!eu.fim });
  if (eu.fim) await termina(u, id, d, eu, aux);
  return { c: x.c, ok, tempo: !noTempo, ms: Math.min(ms, TEMPO), fim: !!eu.fim, mis };
}

// tudo o que a pessoa pode ver do duelo agora
async function ver(u, q, aux) {
  const id = String(q.id || ''), d = await carrega(u, id), outro = d.de === u.uid ? d.para : d.de;
  const eu = jog(d, u.uid), ele = jog(d, outro), agora = Date.now();
  const out = {
    id, papel: d.de === u.uid ? 'de' : 'para', qq: !!d.qq, com: await outroDe(d, u.uid, aux), temas: arr(d.temas), n: N, ate: prazo(d, u.uid), criado: +d.criado || 0,
    expirou: agora > prazo(d, u.uid) && !(eu.fim && ele.fim), recusado: !!d.recusado,
    meu: Object.assign({ i: eu.r.length, fim: !!eu.fim }, placar(eu)), dele: { fim: !!ele.fim }
  };
  if (eu.fim && ele.fim) Object.assign(out.dele, placar(ele)); // quanto o outro acertou só aparece depois de jogar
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
  const vale = Object.entries(idx).filter(([id, x]) => ID_RE.test(id) && x && agora - (+x.quando || 0) <= GUARDA || (tira[base + id] = null));
  const velho = x => !!x.fim && !x.novo; // terminado e já visto
  const itens = await Promise.all(vale.sort(([, a], [, b]) => velho(a) - velho(b) || b.quando - a.quando).slice(0, 40).map(async ([id, x]) => {
    const d = await ler('duelos/' + id);
    if (!d || (d.de !== u.uid && d.para !== u.uid)) { tira[base + id] = null; return null }
    const outro = d.de === u.uid ? d.para : d.de, eu = jog(d, u.uid), ele = jog(d, outro), expirou = agora > prazo(d, u.uid);
    let estado;
    if (eu.fim && ele.fim) estado = 'fim';
    else if (d.recusado) estado = 'recusou';
    else if (expirou) estado = 'expirou';
    else if (!eu.fim) estado = eu.r.length || eu.ini ? 'continuar' : 'jogar';
    else estado = 'esperando';
    const o = { id, estado, quando: +x.quando || 0, ate: prazo(d, u.uid), papel: d.de === u.uid ? 'de' : 'para', novo: !!x.novo, qq: !!d.qq, com: await outroDe(d, u.uid, aux), meu: placar(eu), dele: ele.fim && eu.fim ? placar(ele) : null };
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
  if (d && d.qq) { // com desconhecido ninguém recusa: quem pegou e desistiu devolve para a fila; quem criou tira da fila
    const x = await ler('duelofila/' + id);
    if (d.para === u.uid && !jog(d, u.uid).fim) Object.assign(mapa, { ['duelos/' + id + '/para']: null, ['duelos/' + id + '/j/' + u.uid]: null, ['duelos/' + id + '/ate']: prazo(d, d.de), ['usuarios/' + d.de + '/duelos/' + id + '/com']: null },
      x ? { ['duelofila/' + id]: { de: x.de, ate: x.ate, ja: Object.assign({}, x.ja, { [u.uid]: true }) } } : {});
    else if (d.de === u.uid && !d.para) Object.assign(mapa, { ['duelofila/' + id]: null, ['duelos/' + id]: null });
  } else if (d && d.para === u.uid && !jog(d, u.uid).fim) { mapa['duelos/' + id + '/ate'] = 0; mapa['duelos/' + id + '/recusado'] = true; mapa['usuarios/' + d.de + '/duelos/' + id + '/novo'] = true }
  await gravaVarios(mapa);
  return { ok: true };
}

// quantos pedem atenção (para o número no botão de Amigos): é a sua vez, ou tem resultado novo
function pendentes(idx) {
  const agora = Date.now();
  return Object.values(idx || {}).filter(x => x && ((x.vez && agora - (+x.quando || 0) < (x.qq ? DIA : PRAZO)) || x.novo)).length;
}

// limpeza diária (junto da revisão): duelos criados há mais de 10 dias
async function limpa() {
  const [todos, fila] = [(await ler('duelos')) || {}, (await ler('duelofila')) || {}], agora = Date.now(), mapa = {};
  for (const [id, d] of Object.entries(todos)) if (!d || agora - (+d.criado || 0) > GUARDA) mapa['duelos/' + id] = null;
  const apagados = Object.keys(mapa).length;
  for (const [id, x] of Object.entries(fila)) if (!todos[id] || !x || agora > (+x.ate || 0) + DIA) mapa['duelofila/' + id] = null;
  if (Object.keys(mapa).length) await gravaVarios(mapa);
  return { apagados };
}

module.exports = { cria, acha, reporta, pergunta, responde, ver, lista, apaga, pendentes, limpa, compara, N, TEMPO, FOLGA, PRAZO };
