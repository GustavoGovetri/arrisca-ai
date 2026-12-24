// Cópia de segurança diária das contas, ranking, amigos e desafios no repositório privado de perguntas (ramo "copias").
// O Firebase no plano grátis não guarda backup: em 28/11/2026 uma importação na raiz apagou tudo isso.
// Roda junto da revisão (api/revisao.js, uma vez por dia), com o mesmo token do GitHub. Cada dia vira uma pasta
// (AAAA-MM-DD/<nó>.json, pronto para importar no próprio nó) e só ficam os últimos 30 dias, como diz a política de
// privacidade: o ramo tem sempre um commit só, sem histórico, então conta apagada some das cópias também.
// Fica de fora: salas e srv (passageiros), banco (sai do repo privado), bugs e reportes (têm aparelho; a revisão já
// copia os abertos) e o aviso no celular de cada conta (push/pushvez: chaves do aparelho; basta ligar de novo em Amigos).
const { ler } = require('./_store');
const { git } = require('./_revisao');

const NOS = ['usuarios', 'ranking', 'ids', 'desafio2', 'notas'];
const RAMO = 'copias', DIAS = 30; // mudou os dias? mudar também em privacidade/ e apagar-conta/
const vazio = v => v == null || (typeof v === 'object' && !Object.keys(v).length);
const dataDe = t => new Date(t).toISOString().slice(0, 10);

function semPush(us) {
  for (const u of Object.values(us || {})) if (u && typeof u === 'object') { delete u.push; delete u.pushvez }
  return us;
}

async function copia(agora = Date.now()) {
  const lidos = await Promise.all(NOS.map(n => ler(n)));
  // contas sumiram do banco: não grava nem apaga nada, para as cópias boas não vencerem antes de alguém restaurar
  if (vazio(lidos[0])) return { erro: 'Nenhuma conta no banco: as cópias ficaram como estavam.' };
  const dia = dataDe(agora), limite = dataDe(agora - DIAS * 86400e3), out = { dia }, novos = [];
  NOS.forEach((n, i) => {
    if (vazio(lidos[i])) { out[n] = 'vazio'; return }
    const content = JSON.stringify(n === 'usuarios' ? semPush(lidos[i]) : lidos[i], null, 1) + '\n';
    novos.push({ path: dia + '/' + n + '.json', mode: '100644', type: 'blob', content });
    out[n] = Math.ceil(Buffer.byteLength(content) / 1024) + ' KB';
  });
  const ref = await git('GET', 'git/ref/heads/' + RAMO);
  const antes = ref ? (await git('GET', 'git/trees/' + ref.object.sha)).tree : [];
  const ficam = antes.filter(x => x.type === 'tree' && /^\d{4}-\d\d-\d\d$/.test(x.path) && x.path > limite && x.path !== dia)
    .map(({ path, mode, type, sha }) => ({ path, mode, type, sha }));
  const arvore = await git('POST', 'git/trees', { tree: ficam.concat(novos) });
  const commit = await git('POST', 'git/commits', { message: 'Cópia de ' + dia, tree: arvore.sha, parents: [] });
  if (ref) await git('PATCH', 'git/refs/heads/' + RAMO, { sha: commit.sha, force: true });
  else await git('POST', 'git/refs', { ref: 'refs/heads/' + RAMO, sha: commit.sha });
  out.dias = ficam.length + 1;
  return out;
}

module.exports = { copia, NOS, RAMO, DIAS };
