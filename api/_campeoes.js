// Campeão do mês: quando o mês vira (horário de Brasília), o pódio de ranking/mes/<mês> fica guardado em ranking/campeoes/<mês>
// e não muda mais. O uid fica só no banco: as respostas públicas levam nome, cor, foto e pontos.
const { limpa: semPalavrao } = require('./_palavrao');
const { ler, grava } = require('./_store');
const ST = require('./_stats');

const INICIO = '2026-12'; // novembro ficou de fora: o ranking foi apagado sem querer em 28/11/2026
const FOLGA = 2 * 60e3; // uma partida que acaba na virada ainda pode estar gravando os pontos
const VALE = 5 * 60e3;
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const nomeMes = id => MESES[+id.slice(5) - 1];
const mesAntes = id => { const [a, m] = id.split('-').map(Number); return m === 1 ? (a - 1) + '-12' : a + '-' + String(m - 1).padStart(2, '0') };
const agora = () => ST.periodo(Date.now() - FOLGA);

const fotoMini = f => typeof f === 'string' && f.length <= 12000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(f) ? f : null;
const tituloOk = t => t && typeof t === 'object' && typeof t.x === 'string' ? { x: t.x.slice(0, 40), n: Math.max(1, Math.min(11, +t.n || 1)) } : null;
// ranking de um período em ordem, com a posição (empate fica na mesma)
function linhas(dados) {
  const l = Object.entries(dados || {}).filter(([, v]) => v && +v.p > 0)
    .map(([uid, v]) => ({ uid, p: Math.floor(+v.p), n: semPalavrao(String(v.n || 'Jogador').slice(0, 16)), c: /^#[0-9a-f]{6}$/i.test(v.c || '') ? v.c : null, t: tituloOk(v.t), f: fotoMini(v.f) }))
    .sort((a, b) => b.p - a.p || a.n.localeCompare(b.n));
  let pos = 0;
  l.forEach((x, i) => { if (i > 0 && x.p < l[i - 1].p) pos = i; x.pos = pos + 1 });
  return l;
}

// guarda o pódio de um mês que já acabou; mês sem ninguém também fica marcado, para não procurar de novo
async function fecha(mes) {
  const l = linhas(await ler('ranking/mes/' + mes)).filter(x => x.pos <= 3).slice(0, 6).map(({ uid, pos, p, n, c, f }) => ({ uid, pos, p, n, c, f }));
  const v = l.length ? { l } : { vazio: true };
  await grava('PUT', 'ranking/campeoes/' + mes, v);
  return v;
}
let ULT = null; // o último mês fechado (coroa e início), guardado por 5 min
function ultimo() {
  const mes = mesAntes(agora().mes);
  if (mes < INICIO) return Promise.resolve({ mes: null, l: [] });
  if (!ULT || ULT.mes !== mes || Date.now() - ULT.t > VALE) {
    const c = ULT = { mes, t: Date.now(), p: ler('ranking/campeoes/' + mes).then(v => v || fecha(mes)).then(v => ({ mes, l: lista(v) })) };
    c.p.catch(() => { if (ULT === c) ULT = null });
  }
  return ULT.p;
}
const lista = v => Object.values((v && v.l) || {}).filter(x => x && +x.p > 0);
// contas que usam a coroa agora; se o banco falhar, ninguém fica sem entrar na sala por causa dela
const coroas = () => ultimo().then(u => new Set(u.l.filter(x => x.pos === 1 && x.uid).map(x => x.uid)), () => new Set());

// o prêmio de quem ficou entre os três: devolve { mes, nome, pos } se a conta está no pódio do último mês fechado e ainda não recebeu
async function premio(uid) {
  const u = await ultimo(), x = u.l.find(y => y.uid === uid);
  if (!x || !(x.pos >= 1 && x.pos <= 3) || await ler('usuarios/' + uid + '/stats/camp/' + u.mes)) return null;
  return { mes: u.mes, nome: nomeMes(u.mes), pos: x.pos };
}

const publica = (x, comFoto) => x.uid ? { pos: x.pos, p: x.p, n: x.n, c: x.c || null, f: comFoto ? fotoMini(x.f) : null } : { pos: x.pos, p: x.p, n: 'Conta apagada', c: null, f: null };
async function doMes() {
  const u = await ultimo();
  return { mes: u.l.length ? u.mes : null, nome: u.mes && nomeMes(u.mes), l: u.l.map(x => publica(x, true)) };
}
async function galeria() {
  const per = agora(), [guardados, doAtual] = await Promise.all([ler('ranking/campeoes'), ler('ranking/mes/' + per.mes)]);
  const meses = [], vezes = {}; // vezes: ano → conta → vitórias
  for (let m = mesAntes(per.mes); m >= INICIO; m = mesAntes(m)) {
    const l = lista((guardados || {})[m] || await fecha(m));
    l.forEach(x => { if (x.pos === 1 && x.uid) { const y = vezes[m.slice(0, 4)] = vezes[m.slice(0, 4)] || {}; y[x.uid] = y[x.uid] || { n: x.n, v: 0 }; y[x.uid].v++ } });
    if (l.length) meses.push({ mes: m, nome: nomeMes(m), l: l.map(x => publica(x, x.pos === 1)) }); // no resto da lista só aparece o nome
  }
  const anos = {}; // quem mais ganhou no ano, se ganhou mais de uma vez e ninguém empatou
  Object.entries(vezes).forEach(([y, o]) => { const r = Object.values(o).sort((a, b) => b.v - a.v); if (r[0].v > 1 && !(r[1] && r[1].v === r[0].v)) anos[y] = r[0] });
  const [a, m, d] = per.dia.split('-').map(Number);
  return { meses, anos, atual: { nome: nomeMes(per.mes), dias: new Date(Date.UTC(a, m, 0)).getUTCDate() - d, l: linhas(doAtual).filter(x => x.pos === 1).slice(0, 3).map(x => publica(x, true)) } };
}
// conta apagada: sai o nome e a foto, ficam os pontos e o lugar. Com um nome, a conta continua ali com ele e sem a foto
async function apagaDe(uid, nome) {
  const mapa = {};
  Object.entries(await ler('ranking/campeoes') || {}).forEach(([mes, v]) => Object.entries((v && v.l) || {}).forEach(([i, x]) => {
    if (x && x.uid === uid) mapa['ranking/campeoes/' + mes + '/l/' + i] = nome ? { uid, pos: x.pos, p: x.p, n: nome, c: x.c || null } : { pos: x.pos, p: x.p };
  }));
  return mapa;
}

module.exports = { linhas, nomeMes, coroas, premio, doMes, galeria, apagaDe };
