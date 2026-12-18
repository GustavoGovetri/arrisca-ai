// Erros que acontecem sozinhos (na tela de alguém ou no servidor), agrupados: cada erro diferente vira uma linha em /erros
// com quantas vezes aconteceu e quando foi a última. O dono vê no Painel (aba Erros); a cópia diária leva para o repo de perguntas.
// Sem IP, conta, aparelho ou nome. Só esta função escreve em /erros e ninguém de fora lê (as regras fecham tudo que não está listado).
const crypto = require('crypto');
const { DEV, ler, grava } = require('./_store');

const corta = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const VERSAO = (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 12);
const espera = ms => new Promise(r => setTimeout(r, ms));
const idOk = id => typeof id === 'string' && /^[0-9a-f]{16}$/.test(id);

async function registra(e) {
  try {
    const origem = e.origem === 'tela' ? 'tela' : 'servidor';
    const msg = corta(e.msg, 300) || 'Erro sem mensagem', onde = corta(e.onde, 120);
    // o mesmo erro com números diferentes (rodada 3, rodada 7) fica na mesma linha
    const id = crypto.createHash('sha1').update(origem + '|' + msg.replace(/\d+/g, '#') + '|' + onde).digest('hex').slice(0, 16);
    const dados = { origem, msg, onde, ultimo: new Date().toISOString(), versao: /^[0-9a-f]{7,12}$/.test(String(e.v)) ? String(e.v) : VERSAO };
    ['acao', 'modo', 'fase', 'nav', 'tela'].forEach(k => { const v = corta(e[k], 40); if (v) dados[k] = v });
    const p = 'erros/' + id;
    const soma = async () => { const a = await ler(p + '/vezes'); await grava('PATCH', p, Object.assign({}, dados, { vezes: (+a || 0) + 1 })) };
    await Promise.race([
      DEV ? soma() : grava('PATCH', p, Object.assign({}, dados, { vezes: { '.sv': { increment: 1 } } })).catch(soma),
      espera(2500) // não segura a resposta de quem estava jogando
    ]);
  } catch (x) {} // anotar o erro nunca pode virar outro erro
}

// para o catch das funções: só erro nosso (500 sem status, banco fora do ar…), não recusa normal (400, 403, 409, 429)
function doServidor(req, e, api) {
  if (e && e.status && e.status < 500) return null;
  const m = /api[\\/]([\w.]+\.js):(\d+)/.exec(String(e && e.stack || ''));
  return registra({ origem: 'servidor', msg: e && e.message, onde: m ? 'api/' + m[1] + ':' + m[2] : 'api/' + api, acao: req.query && req.query.acao });
}

module.exports = { registra, doServidor, idOk };
