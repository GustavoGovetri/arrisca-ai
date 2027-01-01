// Quem usa o app com conta. api/conta.js chama ao entrar; guardado em noapp/<uid> = {de, ult, v, t}: primeiro dia, último dia, versão
// e se já ganhou o título. Só o servidor lê, e só o dono vê a lista (aba App do Painel).
// Até o lançamento, quem entra na conta pelo app ganha o título Alpha Tester, para sempre. No dia do lançamento, pôr a data em FIM.
const { ler, grava } = require('./_store');
const ST = require('./_stats');
const FIM = null; // 'aaaa-mm-dd': deste dia em diante ninguém mais ganha
const LISTA = 100;

// devolve true na primeira vez que a conta ganha o título. daTitulo(uid): põe o evento nas estatísticas
async function marca(uid, req, versao, daTitulo) {
  if (!/ArriscaAiApp/.test(String((req.headers || {})['user-agent'] || ''))) return false;
  const no = 'noapp/' + uid, x = (await ler(no)) || {}, dia = ST.periodo().dia, v = /^\d[\d.]{0,11}$/.test(String(versao || '')) ? String(versao) : x.v || null;
  const ganha = !x.t && !(FIM && dia >= FIM);
  if (ganha) await daTitulo(uid);
  if (ganha || x.ult !== dia || x.v !== (v || undefined)) await grava('PUT', no, Object.assign({ de: x.de || dia, ult: dia }, v ? { v } : {}, ganha || x.t ? { t: 1 } : {}));
  return ganha;
}

// para o Painel: as contas que abriram o app, da mais recente para a mais antiga
async function lista() {
  const t = Object.entries((await ler('noapp')) || {}).filter(([, x]) => x && x.ult).sort((a, b) => b[1].ult.localeCompare(a[1].ult) || b[1].de.localeCompare(a[1].de));
  const hoje = ST.periodo().dia;
  return {
    total: t.length, hoje: t.filter(([, x]) => x.ult === hoje).length,
    l: await Promise.all(t.slice(0, LISTA).map(async ([uid, x]) => { // só o nome e o ID: a foto pesa
      const [nome, id] = await Promise.all([ler('usuarios/' + uid + '/perfil/nome'), ler('usuarios/' + uid + '/perfil/id')]);
      return { nome: nome || 'Jogador', id: id || null, de: x.de, ult: x.ult, v: x.v || null };
    }))
  };
}
module.exports = { marca, lista, FIM };
