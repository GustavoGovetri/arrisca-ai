// Limpeza diária das salas paradas: sai do banco a sala sem ninguém conectado e sem jogada há VAZIA_H horas,
// e qualquer sala sem nenhuma jogada há DIAS dias (mesmo com alguém aparecendo como conectado). Sai junto o que o servidor
// guardou dela (chaves dos aparelhos, histórico, respostas, palpites, pontos já contados, vínculo com contas, sala pública).
// Contas, ranking, conquistas e histórico de partidas de cada jogador ficam em usuarios/ e ranking/ e não são tocados.
// Além disso, varreVazias (chamada pelas salas, no máximo uma vez por minuto): sala sem ninguém conectado há 10 minutos sai também.
const ST = require('./_store');
const DIAS = 7, VAZIA_H = 12, POR_VEZ = 300, LOTE = 25, VAZIA_MIN = 10;
const CODIGO = /^[A-Z0-9]{4,6}$/;
const PREFIXOS = ['salas/', 'publicas/', 'srv/chaves/', 'srv/hist/', 'srv/resp/', 'srv/palp/', 'srv/reg/', 'srv/regv/', 'srv/regs/', 'srv/sv/', 'srv/svresp/', 'srv/svreg/', 'srv/svfim/', 'srv/svhist/', 'srv/fq/', 'srv/senhas/', 'srv/tentativas/', 'srv/vazia/', 'srv/contas/', 'srv/donos/', 'srv/membros/', 'srv/semchat/', 'srv/svdica/', 'srv/turma/', 'srv/redesala/', 'srv/contasant/', 'srv/sorteio/', 'srv/dica/', 'srv/semente/'];
const mistura = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } return l };
function mapaApaga(codes) { const m = {}; for (const c of codes) for (const p of PREFIXOS) m[p + c] = null; return m }
// alguém conectado: o Firebase marca on=false sozinho quando a conexão do aparelho cai
const temGente = j => Object.values(j && typeof j === 'object' ? j : {}).some(x => x && typeof x === 'object' && x.on !== false && +x.ts > 0); // sem a hora de entrada não é gente

// sala em que todo mundo está desconectado há 10 minutos: o servidor anota em srv/vazia/<sala> quando viu a sala vazia pela
// primeira vez (some a anotação se alguém voltar) e apaga a sala quando a anotação passa de 10 minutos.
async function varreVazias(agora = Date.now()) {
  const ult = await ST.lerEtag('srv/varredura');
  if (ult.v && agora - (+ult.v || 0) < 60e3) return { pulou: true };
  if (!(await ST.gravaSe('srv/varredura', agora, ult.etag))) return { pulou: true }; // outro servidor está varrendo
  const [todas, vazias] = await Promise.all([ST.ler('salas', 'shallow=true').then(v => Object.keys(v || {}).filter(c => CODIGO.test(c))), ST.ler('srv/vazia').then(v => v || {})]), existe = new Set(todas);
  // primeiro as que já estavam vazias, depois outras sorteadas: com muitas salas, nenhuma fica sempre para trás
  const codes = mistura(todas.filter(c => vazias[c])).concat(mistura(todas.filter(c => !vazias[c]))).slice(0, POR_VEZ);
  const jogs = await Promise.all(codes.map(c => ST.ler('salas/' + c + '/jogadores').catch(() => undefined)));
  const mapa = {}, apagar = [];
  codes.forEach((c, k) => {
    if (jogs[k] === undefined) return; // não deu para ler: fica para a próxima
    if (temGente(jogs[k])) { if (vazias[c]) mapa['srv/vazia/' + c] = null; return }
    if (!vazias[c]) mapa['srv/vazia/' + c] = agora;
    else if (agora - (+vazias[c] || 0) >= VAZIA_MIN * 60e3) apagar.push(c);
  });
  Object.keys(vazias).forEach(c => { if (!existe.has(c) && CODIGO.test(c)) mapa['srv/vazia/' + c] = null });
  Object.assign(mapa, mapaApaga(apagar));
  if (Object.keys(mapa).length) await ST.gravaVarios(mapa);
  return { salas: codes.length, apagadas: apagar.length, apagou: apagar };
}

async function limpaSalas(agora = Date.now()) {
  const todas = Object.keys((await ST.ler('salas', 'shallow=true')) || {}).filter(c => CODIGO.test(c));
  // em dias com muitas salas, olha um pedaço por vez (o resto fica para os próximos dias)
  const olhar = mistura(todas).slice(0, POR_VEZ), limite = agora - DIAS * 864e5, limiteVazia = agora - VAZIA_H * 3600e3, velhas = [];
  for (let i = 0; i < olhar.length; i += LOTE) {
    const lote = olhar.slice(i, i + LOTE);
    const ts = await Promise.all(lote.map(c => Promise.all([ST.ler('salas/' + c + '/estado/ts'), ST.ler('salas/' + c + '/meta/criada')])));
    const parados = lote.filter((c, k) => Math.max(+ts[k][0] || 0, +ts[k][1] || 0) < limiteVazia);
    const jog = await Promise.all(parados.map(c => ST.ler('salas/' + c + '/jogadores')));
    parados.forEach((c, k) => {
      const ult = Math.max(+ts[lote.indexOf(c)][0] || 0, +ts[lote.indexOf(c)][1] || 0);
      if (ult < limite || !temGente(jog[k])) velhas.push(c);
    });
  }
  if (velhas.length) await ST.gravaVarios(mapaApaga(velhas));
  return { salas: todas.length, olhadas: olhar.length, apagadas: velhas.length };
}

module.exports = { limpaSalas, varreVazias, DIAS, VAZIA_H, VAZIA_MIN };
