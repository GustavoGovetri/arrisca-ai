// Missões do dia: três por dia, as mesmas para todo mundo, até a meia-noite de Brasília. A primeira é sempre o Desafio; as outras mudam.
// Contam os acertos no Desafio, nos duelos, no Treino e nas partidas online, sempre depois que o servidor conferiu a resposta.
// Todas dão para fazer sozinho e nenhuma pode ficar impossível no meio do dia (por isso não existe "acerte 7 no Desafio").
//   usuarios/<uid>/missoes = {dia, ac (acertos), sq (seguidas agora), mx (maior sequência), df (difíceis), t {tema: acertos}, jg (duelo ou online), ds (terminou o Desafio), dl (respostas do Desafio já contadas), tudo}
//   usuarios/<uid>/misfeitas/<dia> = true: os dias em que fechou as três. Valem 2 moedas no modo solo do app (_solo.js) e a conquista "missoes" (_stats.js)
const { ler, gravaVarios, lerEtag, gravaSe } = require('./_store');
const ST = require('./_stats');

const TEMAS = ['MU', 'M', 'CS', 'H', 'GG', 'CT', 'ES', 'AL', 'TI', 'S', 'V'], ACERTOS_TEMA = 5;
const TERCEIRA = [['ac', 15], ['jogo', 1], ['seq', 5], ['temas', 6], ['dif', 3]];
const hoje = () => ST.periodo().dia, int = x => Math.max(0, Math.floor(+x) || 0);

function doDia(dia) {
  const n = Math.round(Date.parse(dia + 'T00:00:00Z') / 864e5), [id, alvo] = TERCEIRA[n % TERCEIRA.length];
  return [{ id: 'desafio', alvo: 1 }, { id: 'tema', t: TEMAS[n % TEMAS.length], alvo: ACERTOS_TEMA }, { id, alvo }];
}
const limpo = (x, dia) => {
  x = x && typeof x === 'object' && x.dia === dia ? x : {};
  const t = {}; Object.keys(ST.TEMAS).concat('N').forEach(k => { const v = int(x.t && x.t[k]); if (v) t[k] = v });
  return { dia, ac: int(x.ac), sq: int(x.sq), mx: int(x.mx), df: int(x.df), t, jg: int(x.jg), ds: int(x.ds), dl: int(x.dl), tudo: !!x.tudo };
};
const quanto = (m, s) => m.id === 'desafio' ? s.ds : m.id === 'tema' ? s.t[m.t] || 0 : m.id === 'ac' ? s.ac : m.id === 'jogo' ? s.jg : m.id === 'seq' ? s.mx : m.id === 'temas' ? Object.keys(s.t).length : s.df;
const lista = (dia, s) => doDia(dia).map(m => Object.assign(m, { n: Math.min(m.alvo, quanto(m, s)) }));

const pares_ = x => String(x || '').match(/[0-4][0-3]/g) || []; // escolhida e certa, como em usuarios/<uid>/desafio/dias
const doDesafio = (itens, pares, fim) => ({ desafio: { r: pares.map((x, i) => ({ ok: x[0] === x[1], t: (itens[i] || {}).t, nv: (itens[i] || {}).nv })), fim: !!fim } });
// ev: {r: [{ok, t, nv}], jogo: fez um duelo ou jogou online, desafio: {r: as respostas de hoje desde a primeira, fim}}
// Devolve {dia, l: as três com o progresso, novas: as que fecharam agora, tudo: fechou as três agora}. Nunca derruba quem chamou.
async function conta(uid, ev) {
  try {
    const cam = 'usuarios/' + uid + '/missoes';
    for (let i = 0; i < 6; i++) {
      const dia = hoje(), { v, etag } = await lerEtag(cam), s = limpo(v, dia), antes = JSON.stringify(s), la = lista(dia, s), d = ev.desafio;
      // o aparelho manda o Desafio inteiro a cada resposta: só conta o que ainda não tinha contado
      const r = d ? d.r.slice(s.dl) : ev.r || [];
      if (d) { s.dl = Math.max(s.dl, d.r.length); if (d.fim) s.ds = 1 }
      r.forEach(x => { if (!x.ok) { s.sq = 0; return } s.ac++; s.sq++; s.mx = Math.max(s.mx, s.sq); if (x.nv >= 3) s.df++; if (x.t) s.t[x.t] = (s.t[x.t] || 0) + 1 });
      if (ev.jogo) s.jg = 1;
      const l = lista(dia, s), novas = l.filter((m, k) => m.n >= m.alvo && la[k].n < m.alvo).map(m => m.id), tudo = !s.tudo && l.every(m => m.n >= m.alvo);
      if (tudo) s.tudo = true;
      if (JSON.stringify(s) === antes) return { dia, l, novas, tudo: false };
      if (await gravaSe(cam, s, etag)) { if (!tudo) return { dia, l, novas, tudo }; await fechou(uid, dia); return Object.assign(await ver(uid), { novas, tudo }) }
      await new Promise(ok => setTimeout(ok, 60 + Math.random() * 150)); // outra resposta gravou no meio
    }
  } catch (e) { console.warn('missões:', e.message) }
  return null;
}
// o dia fechado vale moeda no app e conta para a conquista
async function fechou(uid, dia) {
  await gravaVarios({ ['usuarios/' + uid + '/misfeitas/' + dia]: true });
  await require('./conta.js').umDeCadaVez(uid, async () => {
    const base = 'usuarios/' + uid, [st, conq, dias] = await Promise.all([ler(base + '/stats'), ler(base + '/conquistas'), ler(base + '/misfeitas')]);
    const s = ST.normaliza(st); s.mi = Object.keys(dias || {}).length;
    const mapa = { [base + '/stats/mi']: s.mi };
    ST.novas(s, conq || {}).forEach(c => { mapa[base + '/conquistas/' + c.id] = new Date().toISOString() });
    await gravaVarios(mapa);
  });
}
// a lista de hoje; com login, com o progresso e quantos dias a pessoa já fechou
async function ver(uid) {
  const dia = hoje();
  if (!uid) return { dia, l: lista(dia, limpo(null, dia)), conta: false, dias: 0, prox: [1, ST.NIVEIS_CONQ[0]] };
  const base = 'usuarios/' + uid, [v, dias, dsf] = await Promise.all([ler(base + '/missoes'), ler(base + '/misfeitas'), ler(base + '/desafio/dias/' + dia)]);
  let s = limpo(v, dia);
  const pares = pares_(dsf && dsf.r);
  if (pares.length > s.dl || (dsf && dsf.fim && !s.ds)) { // respostas do Desafio que ainda não entraram na conta
    const p = await ler('desafio2/' + dia);
    if (p && Array.isArray(p.itens) && await conta(uid, doDesafio(p.itens, pares, dsf.fim))) s = limpo(await ler(base + '/missoes'), dia);
  }
  if (s.tudo && !(dias || {})[dia]) await fechou(uid, dia).catch(() => {}); // caiu no meio: guarda agora
  const n = Object.keys(Object.assign({}, dias, s.tudo ? { [dia]: true } : {})).length, { alvos } = ST.CONQ.find(c => c.id === 'missoes'), k = alvos.findIndex(a => n < a);
  return { dia, l: lista(dia, s), conta: true, dias: n, prox: k < 0 ? null : [alvos[k], ST.NIVEIS_CONQ[k]] }; // prox: em quantos dias vem a próxima medalha
}
module.exports = { conta, ver, doDia, doDesafio };
