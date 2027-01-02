// Respostas do Desafio do dia, guardadas na hora: uma por pergunta, vale a primeira, e a certa volta junto com ela.
// srv/dsf/<dia>/<quem>/<i> = alternativa escolhida (4 = acabou o tempo). Quem: u<uid> com conta, a<código do aparelho> sem conta.
// Entrou na conta no meio do dia: as do aparelho valem também (api/conta.js, desafio).
const crypto = require('crypto');
const { ler, lerEtag, gravaSe, gravaVarios } = require('./_store');
const DESDE = '2027-01-03', NO = 'srv/dsf/'; // antes desse dia, o aparelho é que mandava a lista
const exige = (dia, hoje) => dia === hoje && dia >= DESDE;
const boa = o => Number.isInteger(o) && o >= 0 && o <= 4;
const doAparelho = ap => /^[0-9a-f]{32}$/.test(String(ap || '')) ? 'a' + crypto.createHash('sha256').update(String(ap)).digest('hex').slice(0, 24) : null;

async function daConta(req) {
  const m = /^Bearer\s+(.+)$/i.exec((req && req.headers && req.headers.authorization) || '');
  if (!m) return null;
  try { return 'u' + (await require('./_auth').verifica(m[1].trim())).uid } catch (e) { return null }
}
async function responde(dia, i, body, req) { // devolve a alternativa que ficou valendo
  if (!boa(body.o)) throw Object.assign(new Error('Resposta inválida.'), { status: 400 });
  const quem = (await daConta(req)) || doAparelho(body.ap);
  if (!quem) throw Object.assign(new Error('Recarregue a página para continuar o desafio.'), { status: 409 });
  const cam = NO + dia + '/' + quem + '/' + i;
  for (let n = 0; n < 4; n++) {
    const { v, etag } = await lerEtag(cam);
    if (boa(v)) return v;
    if (await gravaSe(cam, body.o, etag)) return body.o;
  }
  throw Object.assign(new Error('Não consegui guardar a resposta. Tente de novo.'), { status: 503 });
}
async function feitas(dia, uid, ap, n) { // as n do dia: as da conta e, onde ela não tem, as do aparelho
  const a = doAparelho(ap), [x, y] = await Promise.all([ler(NO + dia + '/u' + uid), a ? ler(NO + dia + '/' + a) : null]);
  return Array.from({ length: n }, (_, i) => x && boa(x[i]) ? x[i] : y && boa(y[i]) ? y[i] : null);
}
async function limpa() { // limpeza diária: só hoje e ontem
  const ontem = require('./_stats').periodo(Date.now() - 864e5).dia, mapa = {};
  Object.keys((await ler('srv/dsf')) || {}).forEach(d => { if (d < ontem) mapa[NO + d] = null });
  await gravaVarios(mapa);
  return { apagados: Object.keys(mapa).length };
}
module.exports = { DESDE, exige, responde, feitas, limpa };
