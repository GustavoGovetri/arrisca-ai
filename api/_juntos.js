// Modo Todos juntos (sala online): todo mundo responde a mesma pergunta de múltipla escolha e ninguém é eliminado.
// Regras e telas: design/TODOS-JUNTOS.md (repo das perguntas).
// - Acertou: 100 pontos, mais até 100 pela rapidez (o tempo que sobrou, de 5 em 5). Errou ou não respondeu: 0.
// - São 10, 15 ou 20 perguntas, das fáceis às difíceis (um terço de cada); a última vale o dobro.
// - Quem cria a sala escolhe as perguntas, o tempo (10, 15, 20 ou 30 s) e se a rapidez vale ponto. Sem ela, toda certa vale 100.
// - Vence quem tem mais pontos; empate: mais acertos, depois menos tempo somado.
// - Quem entra no meio (aceito por quem criou) começa com 0 na pergunta seguinte.
// Quem conduz é o servidor (api/salas.js, ação "sv" numa sala com g.tj), com as mesmas fases e a mesma contagem da
// Sobrevivência (svq, svr, svfim; api/_sobrev.js). A hora de cada resposta é a do servidor, nunca a do aparelho.
// Arquivo com "_" no começo: a Vercel não publica como rota.

const SV = require('./_sobrev');
const QTDS = [10, 15, 20], TEMPOS = [10, 15, 20, 30], PADRAO = { N: 15, T: 20 };
const CERTA = 100;
const MOSTRA = 8000;        // resultado da pergunta e depois o placar (a tela troca sozinha nos últimos 4,5 s)
const MOSTRA_FIM = 4500;    // depois da última pergunta vem o pódio, sem o placar no meio

// opções da sala (o que vier fora do permitido vira o padrão)
function config(g) {
  g = g || {};
  return { N: QTDS.includes(+g.tjN) ? +g.tjN : PADRAO.N, T: TEMPOS.includes(+g.tjT) ? +g.tjT : PADRAO.T, R: g.tjR === 0 || g.tjR === false || g.tjR === '0' ? 0 : 1 };
}
const opcoes = g => { const c = config(g); return { tjN: c.N, tjT: c.T, tjR: c.R } };
const nivelDa = (n, N) => Math.min(3, Math.floor((n - 1) * 3 / N) + 1); // com 15: 1–5 fácil, 6–10 médio, 11–15 difícil
const joga = (p, n) => !(+p.desde > n); // quem entrou no meio só joga a partir da pergunta seguinte

// pt pontos, ac acertos, tm tempo somado, sq certas seguidas agora, msq maior sequência, rap acerto mais rápido (ms), pior pior lugar
function novo(dev, name, color, desde) { const p = { dev, name, color, pt: 0, ac: 0, tm: 0, sq: 0, msq: 0 }; if (desde) p.desde = desde; return p }
function jogadores(lobby, ordem, limpaNome) { return SV.jogadores(lobby, ordem, limpaNome).map(p => novo(p.dev, p.name, p.color)) }
// o lugar de cada um só pelos pontos: quem empata fica no mesmo lugar
function lugares(P) { return Object.fromEntries(P.map(p => [p.dev, 1 + P.filter(x => (+x.pt || 0) > (+p.pt || 0)).length])) }
// pontos de uma certa; resta: a parte do tempo que sobrou, de 0 a 1
const pontos = (resta, rapidez, dobra) => (CERTA + (rapidez ? Math.round(20 * Math.max(0, Math.min(1, resta))) * 5 : 0)) * (dobra ? 2 : 1);

// estado de uma pergunta nova, sem a certa. Só a primeira tem a contagem 3, 2, 1, Valendo!, como na Sobrevivência.
function rodada(g, x, agora, n) {
  const c = config(g), conta = n === 1 ? SV.CONTA : 0, t0 = agora + conta;
  const so = { tj: 1, N: c.N, T: c.T, R: c.R, n, nv: x.nv, t: x.t, qid: x.qid, q: x.q, o: x.o, t0, ate: t0 + SV.CARGA + c.T * 1000, el: [] };
  if (n >= c.N) so.d = 1;
  if (conta) so.ini = t0;
  return Object.assign({}, g, { phase: 'svq', round: n, so, seen: (Array.isArray(g.seen) ? g.seen : []).concat([[x.t, x.qid]]).slice(-200) });
}

// a pergunta já pode fechar? (todo mundo conectado que joga esta pergunta respondeu, ou o tempo acabou)
function podeFechar(g, resp, on, agora) {
  if (agora >= g.so.ate + SV.FOLGA) return true;
  const P = (g.players || []).filter(p => on(p.dev) && joga(p, g.so.n));
  return P.length > 0 && P.every(p => resp && resp[p.dev]);
}

// fecha a pergunta. resp: {dev: {o, ts}}. Devolve o estado novo e quem acertou (para o ranking).
function fecha(g, resp, certa, agora) {
  const so = g.so, dur = so.T * 1000, P = g.players.map(p => Object.assign({}, p)), antes = lugares(P), esc = {}, gan = {}, ant = {}, reg = {};
  P.forEach(p => {
    if (!joga(p, so.n)) return;
    const r = resp && resp[p.dev], o = r && Number.isInteger(r.o) ? r.o : -1, ok = o >= 0 && o === certa;
    const resta = o >= 0 ? Math.max(0, Math.min(dur, so.ate - (+r.ts || so.ate))) : 0;
    esc[p.dev] = o; ant[p.dev] = antes[p.dev]; reg[p.dev] = ok ? 1 : 0;
    gan[p.dev] = ok ? pontos(resta / dur, so.R, so.d) : 0;
    p.pt = (+p.pt || 0) + gan[p.dev]; p.tm = (+p.tm || 0) + dur - resta;
    if (!ok) { p.sq = 0; return }
    p.ac = (+p.ac || 0) + 1; p.sq = (+p.sq || 0) + 1; p.msq = Math.max(+p.msq || 0, p.sq);
    const ms = Math.max(0, Math.round((+r.ts || 0) - so.t0)); if (!(p.rap <= ms)) p.rap = ms;
  });
  const agr = lugares(P); // o pior lugar de cada um conta a partir da 3ª pergunta (antes disso o placar ainda não diz nada)
  if (so.n >= 3) P.forEach(p => { if (joga(p, so.n)) p.pior = Math.max(+p.pior || 0, agr[p.dev]) });
  const so2 = Object.assign({}, so, { c: certa, esc, gan, ant, prox: agora + (so.n >= so.N ? MOSTRA_FIM : MOSTRA) });
  return { g: Object.assign({}, g, { players: P, phase: 'svr', so: so2 }), reg };
}

const ordem = (a, b) => (+b.pt || 0) - (+a.pt || 0) || (+b.ac || 0) - (+a.ac || 0) || (+a.tm || 0) - (+b.tm || 0);
const acabou = g => !!g.so && g.so.n >= g.so.N;
// depois do resultado da última pergunta: a colocação e quem venceu (ninguém, se ninguém fez ponto)
function termina(g) {
  const S = g.players.slice().sort(ordem), fim = +S[0].pt > 0 ? S.filter(p => ordem(p, S[0]) === 0).map(p => p.dev) : [];
  const so = Object.assign({}, g.so, { fim, cls: S.map(p => p.dev) }); delete so.prox;
  return { g: Object.assign({}, g, { phase: 'svfim', so }), fim };
}

// a resposta de um aparelho vale? (pergunta aberta, dentro do prazo, quem responde joga esta pergunta, alternativa existe)
function respostaOk(g, dev, qid, o, agora) {
  if (!g || g.phase !== 'svq' || !g.so || !g.so.tj || g.so.qid !== qid) return 'Essa pergunta já fechou';
  if (agora > g.so.ate + SV.FOLGA) return 'O tempo acabou';
  if (agora < (+g.so.ini || 0) - 300) return 'A pergunta ainda não apareceu';
  const eu = (g.players || []).find(p => p.dev === dev);
  if (!eu) return 'Só quem está na partida responde';
  if (!joga(eu, g.so.n)) return 'Você entra na próxima pergunta';
  if (!Number.isInteger(o) || o < 0 || o >= (g.so.o || []).length) return 'Resposta inválida';
  return null;
}

// quem criou a sala aceita alguém no meio: entra com 0 e joga a partir da próxima pergunta
function admite(g, lobby, dev, limpaNome, max) {
  if (!g || !g.so || !g.so.tj) return { erro: 'A partida não está em andamento' };
  if (acabou(g)) return { erro: 'A partida já está na última pergunta' };
  return SV.admite(g, lobby, dev, limpaNome, max, novo);
}

module.exports = { QTDS, TEMPOS, PADRAO, MOSTRA, MOSTRA_FIM, config, opcoes, nivelDa, joga, jogadores, lugares, ordem, pontos, rodada, podeFechar, fecha, acabou, termina, respostaOk, admite };
