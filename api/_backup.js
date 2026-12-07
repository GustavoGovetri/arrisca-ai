// Cópia de segurança diária das contas, ranking, amigos e desafios no repositório privado de perguntas (pasta backup/).
// O Firebase no plano grátis não guarda backup: em 28/11/2026 uma importação na raiz apagou tudo isso.
// Roda junto da revisão (api/revisao.js, uma vez por dia), com o mesmo token do GitHub. Cada nó vira um arquivo
// (backup/<nó>.json, pronto para importar no próprio nó); os dias anteriores ficam no histórico do git.
// Fica de fora: salas e srv (passageiros), banco (sai do repo privado), bugs e reportes (têm IP e aparelho; a revisão já
// copia os abertos) e o aviso no celular de cada conta (push/pushvez: chaves do aparelho; basta ligar de novo em Amigos).
const { ler } = require('./_store');
const { shasPasta, gravaArq, blobSha } = require('./_revisao');

const NOS = ['usuarios', 'ranking', 'ids', 'desafio2', 'notas'];
const vazio = v => v == null || (typeof v === 'object' && !Object.keys(v).length);

function semPush(us) {
  for (const u of Object.values(us || {})) if (u && typeof u === 'object') { delete u.push; delete u.pushvez }
  return us;
}

async function copia() {
  const [lidos, shas] = await Promise.all([Promise.all(NOS.map(n => ler(n))), shasPasta('backup')]);
  const out = {};
  for (let i = 0; i < NOS.length; i++) { // um de cada vez: o GitHub recusa duas gravações ao mesmo tempo no mesmo ramo
    const n = NOS[i], v = n === 'usuarios' ? semPush(lidos[i]) : lidos[i], caminho = 'backup/' + n + '.json';
    // nó vazio não apaga a cópia: se o banco sumir, a última cópia boa continua lá
    if (vazio(v)) { out[n] = 'vazio, cópia mantida'; continue }
    const texto = JSON.stringify(v, null, 1) + '\n', sha = shas[n + '.json'] || null;
    if (sha === blobSha(texto)) { out[n] = 'igual'; continue }
    try { await gravaArq(caminho, v, sha, 'Backup: ' + n); out[n] = Math.ceil(Buffer.byteLength(texto) / 1024) + ' KB' }
    catch (e) { out[n] = 'erro: ' + e.message } // um nó que falhar não impede os outros
  }
  return out;
}

module.exports = { copia, NOS };
