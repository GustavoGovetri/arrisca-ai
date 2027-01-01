// Progresso do modo solo do app guardado na conta (usuarios/<uid>/solo): fases, estrelas, dias da fase do dia, dicas, gastos e visuais.
// Juntar dois aparelhos nunca apaga nada: estrelas, dias e contadores ficam com o maior valor; visuais e histórias somam.
// As moedas não são guardadas: saem das estrelas e dos dias, menos o que foi gasto, então nunca contam duas vezes.
//   est  estrelas de cada fase (10 por capítulo)      dd   {dia: estrelas} da fase do dia
//   cnt  {aparelho: [gasto, meio+, meio-, uni+, uni-, pula+, pula-]}: cada aparelho só aumenta os números dele
//   ent  [dias em que pegou o prêmio de cada dia]: moedas e dicas saem da quantidade
//   (os dias com as três missões feitas não ficam aqui: vêm de usuarios/<uid>/misfeitas e valem 2 moedas cada)
//   (o pódio do mês também não: vem de usuarios/<uid>/stats/camp e vale PODIO moedas)
//   tem  visuais comprados    rosto  o que está em uso    viu/abriu  histórias vistas e capítulos abertos com moedas (um bit por capítulo)
const { lerEtag, gravaSe, ler } = require('./_store');

const INICIO = '2026-12-25', MAX_FASES = 120, MAX_DIAS = 4000, MAX_AP = 60;
const VISUAIS = { raio: 40, nariz: 40, topete: 60, olhos: 80, faisca: 120 }; // os que se compram com moedas; igual a VISUAIS em solo/jogo.js do app
const PODIO = [0, 30, 20, 10]; // moedas do 1º, 2º e 3º do mês; igual a PODIO em solo/jogo.js do app
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const obj = x => x && typeof x === 'object' ? x : {};
const int = (x, max) => Math.min(max, Math.max(0, Math.floor(+x) || 0));
const diaDe = ts => new Date(ts - 3 * 3600e3).toISOString().slice(0, 10); // dia de Brasília, como no Desafio

function limpa(x, agora) {
  const v = obj(x), e = obj(v.est), est = [];
  // dentro do capítulo, uma fase só vale se a de antes foi vencida
  for (let i = 0; i < MAX_FASES; i++) est.push(i % 10 && !est[i - 1] ? 0 : int(e[i], 3));
  while (est.length && !est[est.length - 1]) est.pop();
  const amanha = diaDe(agora + 864e5), dd = {}, cnt = {};
  Object.keys(obj(v.dd)).filter(d => DIA.test(d) && d >= INICIO && d <= amanha).sort().slice(-MAX_DIAS).forEach(d => { const n = int(v.dd[d], 3); if (n) dd[d] = n });
  Object.keys(obj(v.cnt)).filter(k => /^[a-z0-9]{6,12}$/.test(k)).slice(0, MAX_AP).forEach(k => { const c = obj(v.cnt[k]); cnt[k] = Array.from({ length: 7 }, (_, i) => int(c[i], 99999)) });
  const ent = [...new Set(Object.values(obj(v.ent)))].filter(d => typeof d === 'string' && DIA.test(d) && d >= INICIO && d <= amanha).sort().slice(-MAX_DIAS);
  const tem = [...new Set(Object.values(obj(v.tem)))].filter(r => typeof r === 'string' && Object.prototype.hasOwnProperty.call(VISUAIS, r));
  return { est, dd, ent, cnt, tem, rosto: tem.includes(v.rosto) ? v.rosto : '', viu: int(v.viu, 4095), abriu: int(v.abriu, 4095) };
}
function junta(a, b) { // a: o da conta; b: o que chegou (o visual em uso é o de quem mandou)
  const maior = (p, q) => Array.from({ length: Math.max(p.length, q.length) }, (_, i) => Math.max(p[i] || 0, q[i] || 0));
  const r = { est: maior(a.est, b.est), dd: Object.assign({}, a.dd), ent: [...new Set([...a.ent, ...b.ent])].sort(), cnt: Object.assign({}, a.cnt), tem: [...new Set([...a.tem, ...b.tem])], rosto: b.rosto, viu: a.viu | b.viu, abriu: a.abriu | b.abriu };
  Object.keys(b.dd).forEach(d => { r.dd[d] = Math.max(r.dd[d] || 0, b.dd[d]) });
  Object.keys(b.cnt).forEach(k => { if (r.cnt[k]) r.cnt[k] = maior(r.cnt[k], b.cnt[k]); else if (Object.keys(r.cnt).length < MAX_AP) r.cnt[k] = b.cnt[k] });
  return r;
}
// moedas ganhas até hoje, sem descontar o gasto (igual a ganhas() em solo/jogo.js, menos o prêmio dos 7 dias, que aqui só daria folga)
const ganhas = (s, dsf, mis, camp) => s.est.reduce((n, e, i) => n + (e ? (i % 10 === 9 ? 5 : 1) + (e === 3 ? 1 : 0) : 0), 0) + Object.keys(s.dd).length * 2 + dsf.length * 2 + mis.length * 2 + Object.values(camp).reduce((n, p) => n + (PODIO[p] || 0), 0) + s.ent.length * 2; // o prêmio de cada dia dá 11 moedas a cada 7, nunca passa de 2 por dia
const falha = (status, m) => Object.assign(new Error(m), { status });

// recebe o progresso do aparelho (ou nada, só para buscar), junta com o da conta e devolve o resultado
async function sincroniza(uid, body) {
  const cam = 'usuarios/' + uid + '/solo', agora = Date.now(), veio = body.solo && typeof body.solo === 'object' ? limpa(body.solo, agora) : null;
  const [hist, feitas, camp] = (await Promise.all([ler('usuarios/' + uid + '/desafio/hist'), ler('usuarios/' + uid + '/misfeitas'), ler('usuarios/' + uid + '/stats/camp')])).map(obj), hoje = diaDe(agora);
  const dsf = Object.keys(hist).filter(d => DIA.test(d) && d >= INICIO && d <= hoje).sort(); // dias em que terminou o Desafio: também valem moeda e contam nos dias seguidos
  const mis = Object.keys(feitas).filter(d => DIA.test(d) && d <= hoje).sort(); // dias em que fechou as três missões (_missoes.js)
  for (let i = 0; i < 6; i++) {
    const atual = await lerEtag(cam), tinha = limpa(atual.v, agora), r = veio ? junta(tinha, veio) : tinha; if (veio && typeof body.solo.rosto !== 'string') r.rosto = tinha.rosto; // a amostra do site não tem visuais: fica o da conta
    // visual novo que nem com todas as moedas ganhas daria para comprar não entra
    const pode = ganhas(r, dsf, mis, camp); r.tem = r.tem.filter(x => tinha.tem.includes(x) || VISUAIS[x] <= pode); if (!r.tem.includes(r.rosto)) r.rosto = '';
    if (JSON.stringify(r) === JSON.stringify(tinha)) return { solo: r, dsf, mis, camp, tem: !!atual.v };
    if (await gravaSe(cam, r, atual.etag)) return { solo: r, dsf, mis, camp, tem: true };
    await new Promise(ok => setTimeout(ok, 80 + Math.random() * 200)); // outro aparelho gravou no meio: lê de novo e junta
  }
  throw falha(503, 'Sua conta está ocupada. Tente de novo.');
}
module.exports = { sincroniza, limpa, junta };
