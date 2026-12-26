// Ranking da semana e do mês (público). Com o login no cabeçalho, também diz a posição de quem pediu.
//   GET ?periodo=semana|mes
//   GET ?acao=campeao&m=AAAA-MM (pódio do último mês fechado) e ?acao=campeoes (todos os meses e quem lidera agora): iguais para todo mundo, sem login
const { verifica } = require('./_auth');
const { ler } = require('./_store');
const ST = require('./_stats');
const CAMP = require('./_campeoes');

const TOP = 50;
let CACHE = {}; // período → { t, lista } (30 s)
let GALERIA = null; // { t, p } (60 s): cada pedido lia o ranking do mês inteiro
const galeria = () => { if (!GALERIA || Date.now() - GALERIA.t > (process.env.ARRISCA_DEV_SALAS ? 0 : 60e3)) { const g = GALERIA = { t: Date.now(), p: CAMP.galeria() }; g.p.catch(() => { if (GALERIA === g) GALERIA = null }) } return GALERIA.p };

module.exports = async (req, res) => {
  try {
    require('./_limite').freia(req, 'ranking', 600, 600e3);
    const acao = req.query && req.query.acao;
    if (acao === 'campeao') {
      const c = await CAMP.doMes();
      res.setHeader('Cache-Control', c.mes && c.mes === req.query.m ? 'public, max-age=60, s-maxage=600' : 'no-store'); // na virada, até fechar o mês, ninguém guarda a resposta antiga
      return res.status(200).json(c);
    }
    if (acao === 'campeoes') {
      const g = await galeria();
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
      return res.status(200).json(g);
    }
    const periodo = (req.query && req.query.periodo) === 'mes' ? 'mes' : 'semana';
    const per = ST.periodo(), id = per[periodo];
    let c = CACHE[periodo + id];
    if (!c || Date.now() - c.t > 30000) {
      const [dados, coroas] = await Promise.all([ler('ranking/' + periodo + '/' + id), CAMP.coroas()]);
      const lista = CAMP.linhas(dados);
      lista.forEach(x => { x.k = coroas.has(x.uid) });
      c = CACHE[periodo + id] = { t: Date.now(), lista };
    }
    let eu = null;
    const h = (req.headers && req.headers.authorization) || '';
    const m = /^Bearer\s+(.+)$/i.exec(h);
    if (m) { try { eu = (await verifica(m[1].trim())).uid } catch (e) { eu = null } }
    let minha = null;
    const top = c.lista.map(x => {
      const linha = { pos: x.pos, p: x.p, n: x.n, c: x.c, t: x.t, f: x.f, k: x.k, eu: !!eu && x.uid === eu };
      if (linha.eu) minha = linha;
      return linha;
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ periodo, id, texto: periodo === 'semana' ? 'Semana de ' + per.semanaTxt : CAMP.nomeMes(per.mes) + ' de ' + per.mes.slice(0, 4), lista: top.slice(0, TOP), minha, total: top.length });
  } catch (e) {
    await require('./_erros').doServidor(req, e, 'ranking');
    res.status(e.status || 500).json({ erro: e.message || 'Erro' });
  }
};
