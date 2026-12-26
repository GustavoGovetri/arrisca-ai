// Sequência com amigo: dias seguidos em que os dois terminaram o Desafio do dia. Vale com todos os amigos, sem precisar convidar.
// Se um dos dois faltar um dia, ela recomeça do 1 na próxima vez em que os dois jogarem.
// A verdade é o histórico do Desafio de cada um (usuarios/<uid>/desafio/hist). Aqui fica a conta pronta, para a lista de amigos não ler o histórico de todo mundo:
//   usuarios/<uid>/dupla/<amigo> = {h: último dia em que o amigo terminou o Desafio, n: dias juntos, d: o último deles, r: recorde dos dois, l: dia em que o amigo chamou você para jogar}
const { ler, gravaVarios } = require('./_store');
const ST = require('./_stats');

const INICIO = '2026-11-21'; // primeiro Desafio do dia
const UID_RE = /^[-A-Za-z0-9_]{1,128}$/;
const hoje = () => ST.periodo().dia, vespera = d => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
const cam = (de, amigo) => 'usuarios/' + de + '/dupla/' + amigo + '/';
const ultimo = h => Object.keys(h || {}).sort().pop() || null;

// dos dois históricos, contando só os dias desde que são amigos
function conta(ha, hb, desde) {
  let n = 0, r = 0, d = null;
  Object.keys(ha || {}).filter(k => k >= desde && k in (hb || {})).sort().forEach(k => { n = d && vespera(k) === d ? n + 1 : 1; d = k; r = Math.max(r, n) });
  return { n, d, r };
}
const amigosDesde = (am, x) => { const t = Date.parse((am[x] || {}).desde); return t ? ST.periodo(t).dia : INICIO };
const doisLados = (uid, x, t) => Object.fromEntries([[uid, x], [x, uid]].flatMap(([a, b]) => ['n', 'd', 'r'].map(k => [cam(a, b) + k, t[k]])));

// refaz a conta com estes amigos, direto dos históricos (amizade nova, dia que não entrou, histórico trazido de outro aparelho)
async function refaz(uid, xs, am, meu) {
  const mapa = {}, t = {};
  await Promise.all(xs.map(async x => {
    const dele = await ler('usuarios/' + x + '/desafio/hist');
    t[x] = conta(meu, dele, amigosDesde(am, x));
    Object.assign(mapa, doisLados(uid, x, t[x]), { [cam(uid, x) + 'h']: ultimo(dele), [cam(x, uid) + 'h']: ultimo(meu) });
  }));
  await gravaVarios(mapa);
  return t;
}
// medalha: a maior sequência que a pessoa já fez com algum amigo
async function medalha(uid, r) {
  if (r > (+(await ler('usuarios/' + uid + '/stats/du')) || 0)) await require('./conta.js').poeStat(uid, 'du', s => Math.max(s.du, r));
}
async function medalhas(uid, t) {
  await Promise.all(Object.entries(t).map(([x, y]) => medalha(x, y.r)));
  await medalha(uid, Math.max(0, ...Object.values(t).map(y => y.r)));
}

// terminou o Desafio do dia d. hist: o histórico já com ele; tudo: entraram outros dias junto. Nunca derruba quem chamou.
async function fez(uid, d, hist, tudo) {
  try {
    const am = (await ler('usuarios/' + uid + '/amigos')) || {}, l = Object.keys(am).filter(k => UID_RE.test(k));
    if (!l.length) return;
    // primeiro avisa, depois lê: se os dois terminarem juntos, pelo menos um vê o outro
    await gravaVarios(Object.fromEntries(l.map(x => [cam(x, uid) + 'h', d])));
    const du = (await ler('usuarios/' + uid + '/dupla')) || {}, t = {}, mapa = {}, refazer = [];
    l.forEach(x => {
      const j = du[x] || {};
      if (tudo || j.n === undefined || j.h > d) return refazer.push(x);
      if (j.h !== d || j.d === d) return; // o amigo ainda não jogou, ou este dia já entrou
      if (j.d !== vespera(d)) return refazer.push(x); // parece que parou: confere nos históricos antes de recomeçar
      t[x] = { n: j.n + 1, d, r: Math.max(+j.r || 0, j.n + 1) }; Object.assign(mapa, doisLados(uid, x, t[x]));
    });
    await gravaVarios(mapa);
    if (refazer.length) Object.assign(t, await refaz(uid, refazer, am, hist));
    await medalhas(uid, t);
  } catch (e) { console.warn('sequência com amigo:', e.message) }
}

// para a lista de amigos: completa o que falta contar e devolve {amigo: conta}
async function todas(uid, am) {
  const base = 'usuarios/' + uid, du = (await ler(base + '/dupla')) || {}, h = hoje(), l = Object.keys(am || {}).filter(k => UID_RE.test(k));
  try {
    let falta = l.filter(x => (du[x] || {}).n === undefined);
    const abertas = l.filter(x => !falta.includes(x) && du[x].h === h && du[x].d !== h); // o amigo já jogou hoje: se eu também joguei, o dia tinha que ter entrado
    if (abertas.length && await ler(base + '/desafio/hist/' + h) != null) falta = falta.concat(abertas);
    if (falta.length) { await medalhas(uid, await refaz(uid, falta, am, await ler(base + '/desafio/hist'))); return (await ler(base + '/dupla')) || {} }
  } catch (e) { console.warn('sequência com amigo:', e.message) }
  return du;
}
// o que aparece para a pessoa. Quem esconde quando foi visto não mostra se já jogou hoje (ele: null).
function mostra(j, escondido) {
  j = j || {}; const h = hoje(), viva = j.d === h || j.d === vespera(h);
  return { n: viva ? +j.n || 0 : 0, r: +j.r || 0, hoje: j.d === h, ele: escondido ? null : j.h === h, chamou: j.l === h };
}
const apaga = (a, b) => ({ ['usuarios/' + a + '/dupla/' + b]: null, ['usuarios/' + b + '/dupla/' + a]: null }); // a amizade acabou
module.exports = { fez, todas, mostra, apaga, conta, hoje, cam };
