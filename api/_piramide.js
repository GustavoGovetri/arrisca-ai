// Modo Pirâmide (sala online): cada um sobe uma pirâmide de níveis respondendo perguntas de múltipla escolha.
// Regras e telas: design/PIRAMIDE.md (repo das perguntas).
// - Todos começam no nível 1. Cada rodada, todos respondem ao mesmo tempo: uma pergunta para cada nível ocupado
//   (mesmo nível, mesma pergunta; níveis diferentes, perguntas diferentes).
// - Acertou, sobe 1; errou ou não respondeu, desce 1, nunca abaixo do último checkpoint alcançado (nem abaixo de 1).
// - Dificuldade em 4 faixas iguais da altura: faixa = floor((n-1)*4/N)+1 (fácil, médio, difícil, impossível).
// - Campeão: quem acerta a pergunta do último nível. Mais de um na mesma rodada: vence quem respondeu mais rápido
//   (hora do servidor); os outros ficam em 2º, 3º… Se ninguém chegar até o limite de rodadas: o mais alto, depois quem
//   acertou mais, depois quem somou menos tempo de resposta.
// - Quem cria a sala escolhe: níveis (6 a 25), checkpoints (a cada 3, a cada 5 ou nenhum), tempo (15, 20 ou 30 s)
//   e limite de rodadas (20, 40 ou 60). Quem entra no meio (aceito por quem criou) começa no nível 1 na rodada seguinte.
// - Dicas (ligadas por padrão; quem cria pode desligar): cada jogador usa uma de cada por partida, antes de responder.
//   50/50 tira duas erradas; Universitários: 5 palpites (acertam mais nas fáceis); Pular troca a pergunta por outra da
//   mesma dificuldade, só para quem pulou, com o tempo que sobrou. Na pergunta do topo (nível N) não vale dica.
// Quem conduz é o servidor (api/salas.js, ação "sv" numa sala com g.pi), com as mesmas fases e a mesma contagem da
// Sobrevivência (svq, svr, svfim; api/_sobrev.js). A certa e as respostas ficam em srv/ até a rodada fechar.
// Arquivo com "_" no começo: a Vercel não publica como rota.

const SV = require('./_sobrev');
const NIVEIS = [6, 25], CPS = [3, 5, 0], TEMPOS = [15, 20, 30], LIMITES = [20, 40, 60];
const PADRAO = { N: 15, K: 3, T: 20, L: 40 };

// opções da sala (o que vier fora do permitido vira o padrão)
function config(g) {
  g = g || {};
  const n = +g.piN, k = g.piCp === undefined || g.piCp === null || g.piCp === '' ? NaN : +g.piCp;
  return {
    N: Number.isInteger(n) && n >= NIVEIS[0] && n <= NIVEIS[1] ? n : PADRAO.N,
    K: CPS.includes(k) ? k : PADRAO.K,
    T: TEMPOS.includes(+g.piT) ? +g.piT : PADRAO.T,
    L: LIMITES.includes(+g.piLim) ? +g.piLim : PADRAO.L,
    D: g.piDi === 0 || g.piDi === false || g.piDi === '0' ? 0 : 1
  };
}
const opcoes = g => { const c = config(g); return { piN: c.N, piCp: c.K, piT: c.T, piLim: c.L, piDi: c.D } };
// checkpoints: os múltiplos de K abaixo do topo (com 15 e K = 3: 3, 6, 9 e 12)
function checkpoints(N, K) { const o = []; if (K) for (let c = K; c < N; c += K) o.push(c); return o }
// nível da pirâmide → nível da pergunta (1 fácil … 4 impossível). Com 15: 1–4, 5–8, 9–12, 13–15.
const faixa = (n, N) => Math.min(4, Math.floor((n - 1) * 4 / N) + 1);
// o chão de quem está em L: o checkpoint mais alto que já alcançou
function piso(L, cps, antes) { return Math.max(+antes || 1, ...cps.filter(c => c <= L)) }
const joga = (p, n) => !(+p.desde > n); // quem entrou no meio só joga a partir da rodada seguinte

function novo(dev, name, color, desde) { const p = { dev, name, color, lv: 1, piso: 1, ac: 0, tm: 0 }; if (desde) p.desde = desde; return p }
// quem está na sala e conectado (as mesmas regras da Sobrevivência), todos no nível 1
function jogadores(lobby, ordem, limpaNome) { return SV.jogadores(lobby, ordem, limpaNome).map(p => novo(p.dev, p.name, p.color)) }
// níveis com alguém jogando na rodada n, de baixo para cima: cada um recebe uma pergunta
function niveis(g, n) { return [...new Set((g.players || []).filter(p => joga(p, n)).map(p => +p.lv || 1))].sort((a, b) => a - b) }
// id da rodada: as respostas e as certas ficam guardadas com ele (o jogo entra no id, para não misturar partidas da mesma sala)
const rodadaId = (g, n) => 'p' + String(g.jogo || '').slice(0, 12) + 'n' + n;
const pergDe = (so, lv) => (so && Array.isArray(so.qs) ? so.qs : []).find(x => x.k === lv) || null;
// a pergunta de um jogador: a que ele ganhou no "pular" (so.tr) ou a do nível dele
const pergDo = (so, p) => (p && so && so.tr && so.tr[p.dev]) || pergDe(so, p && p.lv);

// estado de uma rodada nova. xs: uma pergunta para cada nível ocupado, [{k (nível da pirâmide), qid, t, q, o, nv}];
// a certa fica fora. Só a primeira rodada tem a contagem 3, 2, 1, Valendo!, como na Sobrevivência.
function rodada(g, xs, agora, n) {
  const c = config(g), conta = n === 1 ? SV.CONTA : 0, t0 = agora + conta;
  const qs = xs.map(x => ({ k: x.k, qid: x.qid, t: x.t, nv: x.nv, q: x.q, o: x.o }));
  const so = { pi: 1, N: c.N, cps: checkpoints(c.N, c.K), T: c.T, lim: c.L, di: c.D, n, qid: rodadaId(g, n), qs, t0, ate: t0 + SV.CARGA + c.T * 1000, el: [] };
  if (conta) so.ini = t0;
  const seen = (Array.isArray(g.seen) ? g.seen : []).concat(xs.map(x => [x.t, x.qid])).slice(-600);
  return Object.assign({}, g, { phase: 'svq', round: n, so, seen });
}

// a rodada já pode fechar? (todo mundo conectado que joga esta rodada respondeu, ou o tempo acabou)
function podeFechar(g, resp, on, agora) {
  if (agora >= g.so.ate + SV.FOLGA) return true;
  const P = (g.players || []).filter(p => on(p.dev) && joga(p, g.so.n) && pergDo(g.so, p));
  return P.length > 0 && P.every(p => resp && resp[p.dev]);
}

const ordem = (a, b) => b.lv - a.lv || (+b.ac || 0) - (+a.ac || 0) || (+a.tm || 0) - (+b.tm || 0);
// fecha a rodada. resp: {dev: {o, q (a pergunta respondida), ts}}; certas: {qid: índice da certa}.
// Devolve o estado novo, quem acertou cada pergunta (para o ranking) e os vencedores, se acabou.
function fecha(g, resp, certas, agora) {
  const so = g.so, N = so.N, cps = Array.isArray(so.cps) ? so.cps : [], dur = (so.T || PADRAO.T) * 1000;
  const P = g.players.map(p => Object.assign({}, p)), esc = {}, ant = {}, reg = {}, topo = [];
  P.forEach(p => {
    const x = joga(p, so.n) ? pergDo(so, p) : null;
    if (!x) return;
    const r = resp && resp[p.dev], vale = !!r && r.q === x.qid && Number.isInteger(r.o), o = vale ? r.o : -1, ok = o >= 0 && o === certas[x.qid];
    const ms = vale ? Math.max(0, Math.min(dur, (+r.ts || 0) - (+so.t0 || 0))) : dur;
    esc[p.dev] = o; ant[p.dev] = p.lv; p.tm = (+p.tm || 0) + ms;
    (reg[x.qid] = reg[x.qid] || {})[p.dev] = ok ? 1 : 0;
    if (ok) {
      p.ac = (+p.ac || 0) + 1;
      if (p.lv >= N) topo.push({ p, ms }); else { p.lv++; p.piso = piso(p.lv, cps, p.piso) }
    } else p.lv = Math.max(+p.piso || 1, p.lv - 1);
  });
  const qs = so.qs.map(x => Object.assign({}, x, { c: certas[x.qid] }));
  const so2 = Object.assign({}, so, { qs, esc, ant });
  if (so.tr) so2.tr = Object.fromEntries(Object.entries(so.tr).map(([d, x]) => [d, Object.assign({}, x, { c: certas[x.qid] })]));
  let fim = null, cls = null;
  if (topo.length) { // acertou a do último nível: o mais rápido é o campeão, os outros vêm logo depois
    topo.sort((a, b) => a.ms - b.ms || (+a.p.tm || 0) - (+b.p.tm || 0));
    fim = [topo[0].p.dev];
    const ja = new Set(topo.map(t => t.p.dev));
    cls = topo.map(t => t.p.dev).concat(P.filter(p => !ja.has(p.dev)).sort(ordem).map(p => p.dev));
    so2.topo = topo.map(t => t.p.dev);
  } else if (so.n >= (so.lim || PADRAO.L)) { // limite de rodadas: o mais alto, depois mais acertos, depois menos tempo
    const S = P.slice().sort(ordem);
    fim = S.filter(p => ordem(p, S[0]) === 0).map(p => p.dev);
    cls = S.map(p => p.dev);
  }
  if (fim) { so2.fim = fim; so2.cls = cls; return { g: Object.assign({}, g, { players: P, phase: 'svfim', so: so2 }), reg, fim } }
  so2.prox = agora + SV.MOSTRA;
  return { g: Object.assign({}, g, { players: P, phase: 'svr', so: so2 }), reg, fim: null };
}

// a resposta de um aparelho vale? (rodada aberta, dentro do prazo, quem responde joga esta rodada, alternativa existe)
function respostaOk(g, dev, id, o, agora) {
  if (!g || g.phase !== 'svq' || !g.so || !g.so.pi || g.so.qid !== id) return 'Essa pergunta já fechou';
  if (agora > g.so.ate + SV.FOLGA) return 'O tempo acabou';
  if (agora < (+g.so.ini || 0) - 300) return 'A pergunta ainda não apareceu';
  const eu = (g.players || []).find(p => p.dev === dev);
  if (!eu) return 'Só quem está na partida responde';
  if (!joga(eu, g.so.n)) return 'Você entra na próxima rodada';
  const x = pergDo(g.so, eu);
  if (!x) return 'Você não tem pergunta nesta rodada';
  if (!Number.isInteger(o) || o < 0 || o >= (x.o || []).length) return 'Resposta inválida';
  return null;
}

// ---- dicas: m = 50/50, u = universitários, p = pular (troca a pergunta). Uma de cada por partida (p.di[tipo] = rodada em que usou).
const DICAS = ['m', 'u', 'p'];
// a dica pode ser usada agora? (a rodada está aberta, dentro do tempo, e quem pede tem pergunta). "usada": já gastou essa.
function dicaOk(g, dev, tipo, id, agora) {
  if (!DICAS.includes(tipo)) return { erro: 'Dica inválida' };
  if (!g || g.phase !== 'svq' || !g.so || !g.so.pi || g.so.qid !== id) return { erro: 'Essa pergunta já fechou' };
  if (!g.so.di) return { erro: 'As dicas estão desligadas nesta partida' };
  if (agora > g.so.ate) return { erro: 'O tempo acabou' };
  if (agora < (+g.so.ini || 0)) return { erro: 'A pergunta ainda não apareceu' };
  const eu = (g.players || []).find(p => p.dev === dev);
  if (!eu) return { erro: 'Só quem está na partida usa dica' };
  if (!joga(eu, g.so.n)) return { erro: 'Você entra na próxima rodada' };
  if (eu.lv >= g.so.N) return { erro: 'Na pergunta do topo não vale dica' };
  const x = pergDo(g.so, eu);
  if (!x) return { erro: 'Você não tem pergunta nesta rodada' };
  return { eu, x, usada: !!(eu.di && eu.di[tipo]) };
}
// marca a dica como usada; no "pular", a pergunta nova (sem a certa) vale só para quem pulou e entra nas já vistas
function usaDica(g, dev, tipo, nova) {
  const P = g.players.map(p => p.dev === dev ? Object.assign({}, p, { di: Object.assign({}, p.di, { [tipo]: g.so.n }) }) : p);
  if (!nova) return Object.assign({}, g, { players: P });
  const eu = P.find(p => p.dev === dev), y = { k: eu.lv, qid: nova.qid, t: nova.t, nv: nova.nv, q: nova.q, o: nova.o };
  const so = Object.assign({}, g.so, { tr: Object.assign({}, g.so.tr, { [dev]: y }) });
  return Object.assign({}, g, { players: P, so, seen: (Array.isArray(g.seen) ? g.seen : []).concat([[nova.t, nova.qid]]).slice(-600) });
}
// 50/50: tira as erradas menos uma (sobram a certa e uma errada). Devolve os índices que saem.
function meio(n, c, rnd = Math.random) {
  const e = []; for (let i = 0; i < n; i++) if (i !== c) e.push(i);
  const fica = e[Math.floor(rnd() * e.length)];
  return e.filter(i => i !== fica);
}
// universitários: 5 palpites. Cada um acerta com uma chance que cai com a dificuldade; quem erra chuta uma das erradas
// que ainda estão na tela (sem as que o 50/50 tirou).
const UNIV = 5, UNIV_ACERTA = [0, 0.82, 0.68, 0.55, 0.42];
function univ(n, c, nv, fora, rnd = Math.random) {
  const e = []; for (let i = 0; i < n; i++) if (i !== c && !(fora || []).includes(i)) e.push(i);
  const p = UNIV_ACERTA[nv] || UNIV_ACERTA[3];
  return Array.from({ length: UNIV }, () => !e.length || rnd() < p ? c : e[Math.floor(rnd() * e.length)]);
}

// quem criou a sala aceita alguém que pediu para entrar no meio: entra no nível 1 e joga a partir da próxima rodada
function admite(g, lobby, dev, limpaNome, max) {
  if (!g || !g.so || !g.so.pi || (g.phase !== 'svq' && g.phase !== 'svr')) return { erro: 'A partida não está em andamento' };
  const P = Array.isArray(g.players) ? g.players : [];
  if (P.some(p => p.dev === dev)) return { erro: 'Essa pessoa já está na partida' };
  if (P.length >= (max || 10)) return { erro: 'No máximo ' + (max || 10) + ' jogadores' };
  const l = lobby && lobby[dev];
  if (!l || l.on === false || !(+l.ts > 0)) return { erro: 'Essa pessoa não está conectada' };
  const usadas = new Set(P.map(p => String(p.color).toLowerCase()));
  // a cor e o nome saem das mesmas regras do começo da partida
  const base = SV.jogadores({ [dev]: l }, [dev], limpaNome)[0];
  const cor = !usadas.has(base.color) ? base.color : (['#ff4d6d', '#3da5ff', '#2fd07f', '#ffc93c', '#b06bff', '#ff8a3d', '#2ee6d6', '#ff6bd6', '#9be15d', '#f2f2f2'].find(c => !usadas.has(c)) || '#ffffff');
  const nome = String(l.nome || '').trim() ? base.name : 'Jogador ' + (P.length + 1);
  return { g: Object.assign({}, g, { players: P.concat([novo(dev, nome, cor, g.so.n + 1)]) }) };
}

module.exports = { NIVEIS, CPS, TEMPOS, LIMITES, PADRAO, config, opcoes, checkpoints, faixa, piso, joga, jogadores, niveis, rodadaId, pergDe, pergDo, rodada, podeFechar, fecha, respostaOk, admite, DICAS, dicaOk, usaDica, meio, univ, UNIV, UNIV_ACERTA };
