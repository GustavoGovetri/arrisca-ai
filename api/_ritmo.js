// Ritmo das respostas do Treino (api/_treino.js): quanto cada uma levou, contado no servidor, e em que nível estava.
// Recorde fora do comum não entra no quadro na hora: espera o dono conferir no Painel, com estes números na frente dele.
const ALTO = 30;    // a partir daqui todo recorde passa pela conferência
const MINIMO = 15;  // com menos respostas que isso não dá para falar em ritmo

const le = st => String(st.tp || '').split(' ').filter(Boolean).map(x => { const [nv, ms, ok, s, fim] = x.split(':').map(Number); return { nv, ms, ok: !!ok, s: s || 0, acabou: !!fim } });
// st.tp = "nível:tempo:certa:sinais do aparelho:acabou o tempo", uma por resposta
function anota(st, nv, ms, ok, s, acabou) {
  const x = [nv, Math.max(0, Math.round(ms)), ok ? 1 : 0, Number.isInteger(s) ? s & 3 : 0, acabou ? 1 : 0].join(':');
  st.tp = st.tp ? st.tp + ' ' + x : x;
}
const meio = l => { const o = l.slice().sort((a, b) => a - b), k = o.length >> 1; return o.length ? (o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2) : 0 };
function varia(l) { // quanto o tempo muda de uma resposta para a outra, em relação à média
  const m = l.reduce((a, b) => a + b, 0) / (l.length || 1);
  return m ? Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / l.length) / m : 0;
}
function motivos(st) {
  const l = le(st).filter(x => !x.acabou), t = l.map(x => x.ms), out = [];
  if (st.ac >= ALTO) out.push('alto');
  if ((l.length >= MINIMO && meio(t) < 2000) || l.filter(x => x.ok && x.ms < 900).length >= 5) out.push('rapido');
  if (l.length >= MINIMO && varia(t) < 0.2) out.push('igual');
  if (l.filter(x => x.s & 1).length >= 3) out.push('programa');
  return out;
}
function resumo(st) { // o que o dono vê no Painel
  const l = le(st), r = l.filter(x => !x.acabou), t = r.map(x => x.ms), dif = l.filter(x => x.nv === 4);
  return { t: st.t, uid: st.uid, ac: st.ac, er: st.er, q: Date.now(), de: st.criado, mot: motivos(st), med: Math.round(meio(t)), min: t.length ? Math.min(...t) : 0, max: t.length ? Math.max(...t) : 0,
    d4: dif.filter(x => x.ok).length, n4: dif.length, fora: l.filter(x => x.s & 2).length, prog: l.filter(x => x.s & 1).length, tot: l.length };
}
module.exports = { ALTO, anota, motivos, resumo };
