// Modo Quem sou eu? (sala online): alguém está atrás da cortina e dá 5 pistas, da mais difícil para a mais fácil.
// Regras e telas: design/QUEM-SOU-EU.md (repo das perguntas, que também guarda as respostas e as pistas: quem/*.txt).
// - Quem descobre na 1ª pista ganha 100 pontos; depois 80, 60, 40 e 20. Não descobriu: 0.
// - Um palpite por pista, escolhido numa lista de nomes; na 5ª aparecem 4 alternativas. Dá para passar a pista com "Não sei" (não conta como erro).
// - A pista seguinte vem quando o tempo acaba ou quando todo mundo já deu o palpite; a rodada fecha quando todos acertam ou na 5ª.
// - Quem cria a sala escolhe as rodadas (5, 8 ou 12), o tempo de cada pista (10, 15 ou 20 s) e quem aparece.
// - Vence quem tem mais pontos; empate: quem descobriu mais, depois quem demorou menos.
// - Quem entra no meio (aceito por quem criou) começa com 0 na rodada seguinte.
// Quem conduz é o servidor (api/salas.js, ação "sv" numa sala com g.qe), com as fases da Sobrevivência (svq, svr, svfim).
// A resposta e as pistas que faltam ficam em srv/sv/<sala>/<qid>; cada palpite em srv/svresp/<sala>/<qid>/<aparelho>/p<pista>.
// Arquivo com "_" no começo: a Vercel não publica como rota.

const SV = require('./_sobrev'), JT = require('./_juntos');
const QTDS = [5, 8, 12], TEMPOS = [10, 15, 20], PADRAO = { N: 8, T: 15 };
const VALE = [100, 80, 60, 40, 20], PISTAS = 5;
const NIVEL = [4, 3, 2, 2, 1];  // para o ranking: descobrir na 1ª pista vale como uma impossível; na 5ª, como uma fácil
const MOSTRA = 11500;           // a cortina aberta e depois o placar (a tela troca sozinha nos últimos 4,5 s)
const MOSTRA_FIM = 7000;        // depois da última rodada vem o pódio, sem o placar no meio
// quem pode estar atrás da cortina: P pessoa, E personagem, L lugar, F filme, S programa de TV, A evento. Na sala, F e S são uma escolha só (F).
const GRUPOS = { P: ['P'], E: ['E'], L: ['L'], F: ['F', 'S'], A: ['A'] };
const TEMA = { P: 'V', E: 'CS', L: 'M', F: 'CS', S: 'CS', A: 'H' }; // tema do acerto nas estatísticas da conta, quando a resposta não diz o seu
const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// opções da sala (o que vier fora do permitido vira o padrão)
function config(g) {
  g = g || {};
  const c = Object.keys(GRUPOS).filter(k => String(g.qeC || '').includes(k)).join('');
  return { N: QTDS.includes(+g.qeN) ? +g.qeN : PADRAO.N, T: TEMPOS.includes(+g.qeT) ? +g.qeT : PADRAO.T, C: c || Object.keys(GRUPOS).join('') };
}
const opcoes = g => { const c = config(g); return { qeN: c.N, qeT: c.T, qeC: c.C } };
const joga = JT.joga, lugares = JT.lugares, ordem = JT.ordem;

// pt pontos, ac rodadas em que descobriu, tm tempo somado, er palpites errados, mk com quantas pistas descobriu no melhor acerto (mn: quem era)
function novo(dev, name, color, desde) { const p = { dev, name, color, pt: 0, ac: 0, tm: 0, er: 0 }; if (desde) p.desde = desde; return p }
function jogadores(lobby, ordemSala, limpaNome) { return SV.jogadores(lobby, ordemSala, limpaNome).map(p => novo(p.dev, p.name, p.color)) }

// ---------------------------------------------------------------- respostas (nó banco/quem: r = respostas, l = outros nomes da lista)
// r: [tipo, tema, nome, busca, pista1…pista5, errada1, errada2, errada3]; l: {tipo: ['Nome', 'Nome|outro jeito de procurar']}
const lista = x => Array.isArray(x) ? x : x && typeof x === 'object' ? Object.keys(x).sort((a, b) => a - b).map(k => x[k]) : [];
function monta(raw, id) {
  const r = lista(raw && raw.r).map(lista).filter(x => TEMA[x[0]] && x.length >= 12).map(x => ({
    id: 'q' + id(x[0] + '|' + x[8]),
    v: 'q' + id(x[0] + '|' + x[2] + '|' + x[8]), // o id de antes de 26/12/2026, que ainda está na lista de já vistas dos aparelhos
    c: x[0], t: x[1] || TEMA[x[0]], n: String(x[2]), ps: x.slice(4, 9).map(String), al: x.slice(9, 12).map(String), b: x[3] || ''
  }));
  const l = {};
  Object.keys(TEMA).forEach(c => {
    const m = new Map(), poe = s => { const [n, b] = String(s).split('|'), k = norm(n); if (k && (!m.has(k) || (b && !m.get(k).includes('|')))) m.set(k, b ? n + '|' + b : m.has(k) ? m.get(k) : n) };
    r.filter(x => x.c === c).forEach(x => { poe(x.b ? x.n + '|' + x.b : x.n); x.al.forEach(poe) });
    lista(raw && raw.l && raw.l[c]).forEach(poe);
    l[c] = [...m.values()].sort((a, b) => a.localeCompare(b, 'pt'));
  });
  return { r, l, ok: Object.fromEntries(Object.keys(l).map(c => [c, new Map(l[c].map(s => { const n = s.split('|')[0]; return [norm(n), n] }))])) };
}
// sorteia uma resposta ainda não vista dos tipos ligados, sem repetir o tipo da rodada anterior se der. Todas têm a mesma chance:
// o tipo com mais respostas sai mais, e assim nenhum acaba (e começa a repetir) bem antes dos outros
function sorteia(Q, cats, evitar, ultima, rnd) {
  const ev = new Set(evitar || []);
  let cs = config({ qeC: cats }).C.split('').map(k => [k, Q.r.filter(x => GRUPOS[k].includes(x.c) && !ev.has(x.id) && !ev.has(x.v))]).filter(x => x[1].length);
  if (cs.length > 1 && ultima) cs = cs.filter(x => !GRUPOS[x[0]].includes(ultima));
  if (!cs.length) return null;
  const l = [].concat(...cs.map(x => x[1]));
  return l[rnd(l.length)];
}

// ---------------------------------------------------------------- rodada
// estado de uma rodada nova, só com a 1ª pista. A primeira da partida tem a contagem 3, 2, 1, Valendo!
function rodada(g, x, agora, n) {
  const c = config(g), conta = n === 1 ? SV.CONTA : 0, t0 = agora + conta;
  const so = { qe: 1, N: c.N, T: c.T, n, k: 1, cat: x.c, t: x.t, nv: NIVEL[0], qid: x.id, ps: x.ps.slice(0, 1), t0, ate: t0 + SV.CARGA + c.T * 1000, ok: {}, el: [] };
  if (conta) so.ini = t0;
  return Object.assign({}, g, { phase: 'svq', round: n, so, seen: (Array.isArray(g.seen) ? g.seen : []).concat([['QE', x.id]]).slice(-200) });
}
// em qual pista cada um acertou, pelos palpites guardados
function acertos(resp) {
  const ok = {};
  Object.keys(resp || {}).forEach(d => { for (let k = 1; k <= PISTAS; k++) { const r = resp[d] && resp[d]['p' + k]; if (r && r.ok) { ok[d] = k; break } } });
  return ok;
}
// a pista já pode passar? (o tempo acabou, ou todo mundo conectado que joga já acertou ou já palpitou nesta)
function podePassar(g, resp, on, agora) {
  if (agora >= g.so.ate + SV.FOLGA) return true;
  const ok = acertos(resp), P = (g.players || []).filter(p => on(p.dev) && joga(p, g.so.n));
  return P.length > 0 && P.every(p => ok[p.dev] || (resp && resp[p.dev] && resp[p.dev]['p' + g.so.k]));
}
// a rodada acaba aqui? (era a última pista, ou ninguém mais tem o que descobrir)
function terminou(g, resp, on) {
  if (g.so.k >= PISTAS) return true;
  const ok = acertos(resp), P = (g.players || []).filter(p => joga(p, g.so.n)), falta = P.filter(p => !ok[p.dev]);
  return !falta.length || (falta.length < P.length && !falta.some(p => on(p.dev))); // quem falta caiu: não segura quem já acertou
}
// mostra a pista seguinte; na 5ª, as 4 alternativas. seg: o que o servidor guardou da rodada
function proxima(g, resp, seg, agora, embaralha) {
  const so = g.so, k = so.k + 1;
  const s2 = Object.assign({}, so, { k, nv: NIVEL[k - 1], ps: seg.ps.slice(0, k), ate: agora + SV.CARGA + so.T * 1000, ok: acertos(resp) });
  delete s2.ini;
  if (k >= PISTAS) s2.o = embaralha([seg.n].concat(seg.al));
  return Object.assign({}, g, { so: s2 });
}
// abre a cortina: os pontos de cada um, em que pista acertou e os palpites errados. reg e niv vão para o ranking
function fecha(g, resp, seg, agora) {
  const so = g.so, ok = acertos(resp), P = g.players.map(p => Object.assign({}, p)), antes = lugares(P), esc = {}, gan = {}, ant = {}, reg = {}, niv = {}, ch = [];
  P.forEach(p => {
    if (!joga(p, so.n)) return;
    const k = ok[p.dev], rs = (resp && resp[p.dev]) || {};
    esc[p.dev] = k ? 0 : -1; ant[p.dev] = antes[p.dev]; reg[p.dev] = k ? 1 : 0; niv[p.dev] = k ? NIVEL[k - 1] : 1;
    gan[p.dev] = k ? VALE[k - 1] : 0;
    for (let i = 1; i <= PISTAS; i++) { const r = rs['p' + i]; if (r && !r.ok && !r.ns) { p.er = (+p.er || 0) + 1; ch.push([p.dev, String(r.p || '')]) } }
    p.pt = (+p.pt || 0) + gan[p.dev];
    p.tm = (+p.tm || 0) + Math.max(0, Math.round((k ? +rs['p' + k].ts || agora : agora) - so.t0));
    if (!k) return;
    p.ac = (+p.ac || 0) + 1; if (!(p.mk <= k)) { p.mk = k; p.mn = seg.n }
  });
  const agr = lugares(P);
  if (so.n >= 3) P.forEach(p => { if (joga(p, so.n)) p.pior = Math.max(+p.pior || 0, agr[p.dev]) });
  const s2 = Object.assign({}, so, { nome: seg.n, ps: seg.ps.slice(), c: 0, esc, ok, gan, ant, ch: ch.slice(0, 20), prox: agora + (so.n >= so.N ? MOSTRA_FIM : MOSTRA) });
  delete s2.o; delete s2.ini;
  return { g: Object.assign({}, g, { players: P, phase: 'svr', so: s2 }), reg, niv };
}
const acabou = g => !!g.so && g.so.n >= g.so.N, termina = JT.termina;

// o palpite de um aparelho vale? (rodada e pista abertas, dentro do prazo, de quem joga esta rodada)
function palpiteOk(g, dev, qid, k, agora) {
  if (!g || g.phase !== 'svq' || !g.so || !g.so.qe || g.so.qid !== qid) return 'Essa rodada já fechou';
  if (g.so.k !== k) return 'Essa pista já passou';
  if (agora > g.so.ate + SV.FOLGA) return 'O tempo dessa pista acabou';
  if (agora < (+g.so.ini || 0) - 300) return 'A pista ainda não apareceu';
  const eu = (g.players || []).find(p => p.dev === dev);
  if (!eu) return 'Só quem está na partida responde';
  if (!joga(eu, g.so.n)) return 'Você entra na próxima rodada';
  return null;
}
// quem criou a sala aceita alguém no meio: entra com 0 e joga a partir da próxima rodada
function admite(g, lobby, dev, limpaNome, max) {
  if (!g || !g.so || !g.so.qe) return { erro: 'A partida não está em andamento' };
  if (acabou(g)) return { erro: 'A partida já está na última rodada' };
  return SV.admite(g, lobby, dev, limpaNome, max, novo);
}

module.exports = { QTDS, TEMPOS, PADRAO, VALE, PISTAS, NIVEL, GRUPOS, TEMA, MOSTRA, MOSTRA_FIM, norm, config, opcoes, joga, jogadores, monta, sorteia, rodada, acertos, podePassar, terminou, proxima, fecha, acabou, termina, palpiteOk, admite };
