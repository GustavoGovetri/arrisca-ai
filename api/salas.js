// Lista de salas do Arrisca Aí (função da Vercel).
//   GET  /api/salas?acao=lista       salas com quem criou conectado (abertas, privadas com cadeado e em partida)
//   POST /api/salas?acao=anunciar    {sala} confere a sala no Firebase e põe (ou tira) da lista
//
// Quem decide se a sala aparece é o servidor, lendo a própria sala: o dono precisa estar presente (privada aparece
// com cadeado; entrar pede a senha). O índice fica em /publicas, que só esta função lê e escreve (fechado para o público).
const { dbGet, dbReq } = require('./_fb');
const { limpa: semPalavrao } = require('./_palavrao');
const crypto = require('crypto');
const ST = require('./_store');
const juiz = require('./_juiz');
const STATS = require('./_stats');
const PES = require('./_pessoas');
const IDADE = require('./_idade');
const { freia, rede } = require('./_limite');
const FREIO = { reportar: 15, ver: 200, criar: 40, entrar: 200, jogada: 3000, votar: 1000, palpite: 1000, titulo: 200, lista: 400, anunciar: 400, sv: 4000, chaveTime: 400, senha: 100, tirar: 200 };

const MAX = 10;              // jogadores por partida
const POR_REDE = 5;          // salas da mesma rede nas primeiras linhas da lista
const VIVAS_REDE = 30;       // salas que uma rede pode ter ao mesmo tempo (operadora de celular junta muita gente no mesmo endereço)
const VIVA = 3 * 60 * 1000;  // sem notícia do dono por 3 minutos, a sala sai da lista
const CODIGO = /^[A-Z0-9]{4,6}$/;
const COR = /^#[0-9a-fA-F]{6}$/;
const CLASSICO = ['M', 'AL', 'S', 'CT', 'ES', 'V'];

// testes locais (simulador de sala no navegador): guarda em memória e confia no que o aparelho manda
const DEV = !!process.env.ARRISCA_DEV_SALAS;
const MEM = {};

// toda sala com quem criou conectado aparece na lista: as privadas com cadeado (entrar pede a senha) e as que estão em partida
function resumo(meta, g, jog, comSenha) {
  if (!meta || !g) return null;
  const vistos = new Set();
  const lista = Object.entries(jog || {}).filter(([, p]) => p && p.on !== false && +p.ts > 0) // sem a hora de entrada não conta
    .filter(([, p]) => !p.u || (!vistos.has(p.u) && vistos.add(p.u))); // a mesma identidade conta uma vez só
  const dono = (jog || {})[meta.host];
  if (!dono || dono.on === false) return null;
  const n = lista.length;
  if (n < 1) return null;
  const temas = Array.isArray(g.selThemes) ? g.selThemes.filter(t => typeof t === 'string').slice(0, 20) : [];
  return {
    dono: semPalavrao(String(dono.nome || '').trim().slice(0, 16)) || 'Sem nome',
    cor: COR.test(dono.cor || '') ? dono.cor : '#ffd23f',
    n, max: MAX,
    modo: String(g.modo || 'classico').slice(0, 12),
    temas: temas.length,
    classico: temas.length === CLASSICO.length && CLASSICO.every(t => temas.includes(t)),
    nivel: String(g.level || 'misto').slice(0, 6),
    sv: !!g.sv, // Sobrevivência relâmpago (ou Pirâmide, com pi, Todos juntos, com tj, ou Quem sou eu?, com qe)
    pi: !!(g.sv && g.pi),
    piN: g.sv && g.pi ? PI.config(g).N : 0, // níveis da Pirâmide (aparece na lista de salas)
    tjN: g.sv && g.tj && !g.pi ? JT.config(g).N : 0, // perguntas do Todos juntos (0: não é esse modo)
    qeN: g.sv && g.qe && !g.pi && !g.tj ? QE.config(g).N : 0, // rodadas do Quem sou eu?
    tam: g.sv ? 0 : ({ curto: 30, normal: 40, longo: 50 })[g.size || 'normal'] || 0, // casas do tabuleiro (aparece no convite)
    // quem está na sala (aparece no convite); numa sala privada, ninguém
    quem: g.publica ? lista.slice(0, 8).map(([, p]) => ({ n: semPalavrao(String(p.nome || '').trim().slice(0, 16)) || 'Sem nome', c: COR.test(p.cor || '') ? p.cor : '#ffd23f' })) : [],
    privada: !g.publica, senha: !!comSenha, jogando: g.phase !== 'setup',
    ts: Date.now()
  };
}

async function leSala(code, dev, de) {
  const [meta, estado, jog, hs] = await Promise.all([dbGet('salas/' + code + '/meta'), dbGet('salas/' + code + '/estado'), dbGet('salas/' + code + '/jogadores'), ST.ler('srv/senhas/' + code)]);
  let g = null;
  try { g = estado && estado.g ? JSON.parse(estado.g) : null } catch (e) { g = null }
  const r = resumo(meta, g, jog, !!hs);
  // de que rede é a sala (embaralhado e só para o servidor): a lista não deixa uma rede só tomar as primeiras linhas. Quem diz é quem criou.
  // Sem marca nenhuma, vale a rede de quem está anunciando.
  if (r) { const o = meta.host === dev ? null : await dbGet('publicas/' + code + '/o'); r.o = typeof o === 'string' ? o : marcaRede('lista', de) }
  return r;
}

// ---------------------------------------------------------------- estado da partida: quem grava é o servidor
//   POST criar   {sala, dev, chave, g}        cria a sala (meta e estado inicial); quem cria vira o dono
//   POST entrar  {sala, dev, chave, senha?}   registra o aparelho na sala (a chave fica guardada só como hash); sala privada pede a senha
//   POST senha   {sala, dev, chave, senha}    quem criou põe, troca ou tira (null) a senha da sala
//   POST tirar   {sala, dev, chave, alvo}     quem criou tira alguém da sala: o aparelho perde a chave e entra de novo como qualquer um
//   POST jogada  {sala, dev, chave, base, g}  confere a jogada com o juiz e grava a versão base+1
//   POST votar   {sala, dev, chave, id, voto} voto na resposta (id = dev) ou no desfazer (id = dev_u)
//   POST reportar {sala, dev, chave, alvo, motivo, nota, msg}  avisa o dono do jogo sobre alguém da sala (_pessoas.js)
//   POST sv      {sala, dev, chave, op, ...}   Sobrevivência relâmpago (mais abaixo)
// O aparelho prova quem é com uma chave aleatória que só ele tem. Ninguém grava "meta", "estado" ou "votos" direto.
const ID = /^[A-Za-z0-9_-]{1,60}$/;
// tamanho máximo do estado da sala: uma partida longa fica em ~20 KB; a sala de espera, em ~2 KB
const MAX_G = 120000, MAX_G_ESPERA = 20000;
const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const erro = (status, msg, extra) => Object.assign(new Error(msg), { status }, extra || {});
function codigo(x) { const c = String(x || '').toUpperCase(); if (!CODIGO.test(c)) throw erro(400, 'Sala inválida'); return c }
function quem(body) {
  const dev = String(body.dev || ''), chave = String(body.chave || '');
  if (!ID.test(dev) || chave.length < 20 || chave.length > 100) throw erro(400, 'Aparelho inválido');
  const h = hash(chave);
  // id novo ("k" + começo do hash da chave): só quem tem a chave usa esse id, ninguém consegue tomar o lugar de outro aparelho.
  // Ids antigos continuam valendo do jeito de antes (a primeira chave que aparece na sala fica guardada).
  if (/^k[0-9a-f]{16}$/.test(dev) && dev !== 'k' + h.slice(0, 16)) throw erro(400, 'Aparelho inválido');
  return { dev, h };
}
// sala privada: a senha fica só como hash em srv/senhas/<sala> (fechado). Letras e números, de 4 a 20, sem diferença de maiúscula.
const SENHA_RE = /^[A-Za-z0-9]{4,20}$/;
const hashSenha = (code, s) => hash('senha|' + code + '|' + String(s).toLowerCase());
async function confereChave(code, q, guardada, liberado) {
  if (guardada == null) {
    // aparelho novo na sala com senha: só entra pela ação "entrar", com a senha certa
    if (!liberado && await ST.ler('srv/senhas/' + code)) throw erro(403, 'Essa sala tem senha. Entre de novo pelo código.', { senha: true });
    await ST.grava('PUT', 'srv/chaves/' + code + '/' + q.dev, q.h); return;
  }
  if (guardada !== q.h) throw erro(403, 'Este aparelho não confere com o que entrou na sala. Saia e entre de novo.');
}
function estadoG(e) { try { return e && e.g ? JSON.parse(e.g) : null } catch (x) { return null } }

// identidade anônima do Firebase deste aparelho (a do app da sala): o servidor guarda em srv/donos, e as regras do banco
// só deixam criar a entrada do aparelho na lista de jogadores para essa identidade. Assim ninguém "guarda o lugar" de outro.
// srv/membros/<sala>/<identidade> diz quem entrou: na sala com senha, as regras só deixam ler (chat, nomes, fotos) quem está ali.
// O valor é o aparelho, para tirar as identidades dele quando ele sai (nas salas mais antigas é só true).
const membro = (code, dev, uid) => uid ? { ['srv/donos/' + code + '/' + dev]: uid, ['srv/membros/' + code + '/' + uid]: dev } : {};
const POR_PESSOA = 5; // aparelhos da mesma identidade numa sala
// o que apagar para estes aparelhos deixarem de ser da sala (fica: devolve true para quem continua)
function esquece(code, chaves, donos, membros, fica) {
  const mapa = {}, ok = new Set(Object.entries(donos || {}).filter(([d]) => fica(d)).map(([, u]) => u));
  for (const d of new Set(Object.keys(chaves || {}).concat(Object.keys(donos || {})))) if (!fica(d)) { mapa['srv/chaves/' + code + '/' + d] = null; mapa['srv/donos/' + code + '/' + d] = null } // srv/contas fica: ainda dá para reportar quem saiu
  for (const [u, d] of Object.entries(membros || {})) if (!ok.has(u) && (typeof d === 'string' ? !fica(d) : true)) mapa['srv/membros/' + code + '/' + u] = null;
  return mapa;
}
// a rede de quem pede, embaralhada com um segredo do servidor: dá para contar por rede sem guardar o endereço de ninguém
function marcaRede(para, de) {
  const seg = process.env.ARRISCA_DEV_KEY || (DEV ? 'dev' : require('./_fb').cred().private_key);
  return crypto.createHmac('sha256', seg + '|rede').update(para + '|' + (de || 'x')).digest('hex').slice(0, 16);
}
// Senhas erradas numa sala, em 10 minutos: 20 por rede (quem erra trava só a si mesmo) e 300 na sala toda.
// Guardado em srv/tentativas/<sala> = {desde, i: {rede: quantas}}. A tentativa é anotada antes de a senha ser comparada, e só
// entra se ninguém mexeu no meio: muitos pedidos juntos não passam do limite. Quem acerta tem a conta da rede zerada.
const ERROS_REDE = 20, ERROS_SALA = 300, ERROS_JANELA = 600e3;
async function anotaTentativa(code, r) {
  const cam = 'srv/tentativas/' + code;
  for (let k = 0; k < 12; k++) {
    const t = await ST.lerEtag(cam), agora = Date.now(), v = t.v && agora - (+t.v.desde || 0) < ERROS_JANELA ? t.v : { desde: agora };
    const i = v.i && typeof v.i === 'object' ? v.i : {}, minhas = +i[r] || 0, todas = Object.values(i).reduce((n, x) => n + (+x || 0), 0);
    if (minhas >= ERROS_REDE || todas >= ERROS_SALA) break;
    if (await ST.gravaSe(cam, { desde: +v.desde, i: Object.assign({}, i, { [r]: minhas + 1 }) }, t.etag)) return;
    await new Promise(ok => setTimeout(ok, 20 + Math.random() * 60 * (k + 1)));
  }
  throw erro(429, 'Muitas senhas erradas. Espere uns minutos e tente de novo.', { senha: true });
}
async function donoAnon(body) {
  if (!body.anon) return null;
  try { return (await require('./_auth').verifica(String(body.anon).slice(0, 4000))).uid } catch (e) { return null }
}
const FECHADO = () => Date.now() + 3650 * 864e5; // sem chat até segunda ordem (srv/semchat)
async function criar(body, de) {
  const code = codigo(body.sala), q = quem(body);
  const g = typeof body.g === 'string' && body.g.length < MAX_G_ESPERA ? estadoG({ g: body.g }) : null;
  if (!g) throw erro(400, 'Estado inválido');
  // tudo de uma vez: cada ida e volta ao banco custa tempo de quem espera
  const [, usado, uid, redes] = await Promise.all([PES.aparelhoEntra(q.dev), ST.ler('salas/' + code + '/meta'), donoAnon(body), ST.ler('srv/redesala')]), minha = marcaRede('sala', de);
  if (usado) throw erro(409, 'Esse código já está em uso');
  if (!(DEV && !process.env.ARRISCA_VARRE) && Object.values(redes || {}).filter(x => x === minha).length >= VIVAS_REDE) throw erro(429, 'Tem salas demais abertas nesta internet. Espere uns minutos e tente de novo.');
  const r = await juiz.confere({ prev: null, next: g, dev: q.dev, host: q.dev, lobby: {}, votos: {}, hist: [], sala: code, agora: Date.now(), perg: perg() });
  if (!r.ok) throw erro(403, r.motivo);
  const agora = Date.now();
  const senha = !g.publica && typeof body.senha === 'string' ? body.senha.trim() : '';
  if (senha && !SENHA_RE.test(senha)) throw erro(400, 'A senha precisa ter de 4 a 20 letras ou números.');
  await ST.gravaVarios(Object.assign({
    ['salas/' + code + '/meta']: { host: q.dev, criada: agora },
    ['salas/' + code + '/estado']: { v: 1, g: body.g, por: q.dev, ts: agora },
    ['srv/chaves/' + code + '/' + q.dev]: q.h,
    ['srv/redesala/' + code]: minha,
    ['srv/semchat/' + code + '/' + q.dev]: FECHADO() // o chat nasce fechado: quem abre é a ação titulo, que confere a idade e os castigos
  }, senha ? { ['srv/senhas/' + code]: hashSenha(code, senha) } : {}, membro(code, q.dev, uid)));
  return { v: 1 };
}
async function entrar(body, de) {
  const code = codigo(body.sala), q = quem(body);
  const [, meta, guardada, hs, uid, donos] = await Promise.all([PES.aparelhoEntra(q.dev), ST.ler('salas/' + code + '/meta'), ST.ler('srv/chaves/' + code + '/' + q.dev), ST.ler('srv/senhas/' + code), donoAnon(body), ST.ler('srv/donos/' + code)]);
  let acertou = {};
  if (!meta) throw erro(404, 'Sala não encontrada');
  // sala privada: quem chega pela primeira vez precisa da senha (quem já entrou volta sem pedir de novo)
  if (hs && guardada == null && q.dev !== meta.host) {
    const senha = typeof body.senha === 'string' ? body.senha.trim() : '';
    if (!senha) throw erro(403, 'Essa sala tem senha.', { senha: true });
    const r = marcaRede(code, de);
    await anotaTentativa(code, r);
    if (!SENHA_RE.test(senha) || hashSenha(code, senha) !== hs) throw erro(403, 'Senha errada.', { senha: true });
    acertou = { ['srv/tentativas/' + code + '/i/' + r]: null };
  }
  // a mesma identidade com muitos aparelhos na sala não é gente: é alguém enchendo a lista
  if (uid && Object.entries(donos || {}).filter(([d, u]) => u === uid && d !== q.dev).length >= POR_PESSOA) throw erro(429, 'Você já entrou nessa sala com muitos aparelhos.');
  if (guardada != null) await confereChave(code, q, guardada, true); // chave que não confere para aqui, antes de gravar
  await ST.gravaVarios(Object.assign(guardada == null ? { ['srv/chaves/' + code + '/' + q.dev]: q.h, ['srv/semchat/' + code + '/' + q.dev]: FECHADO() } : {}, membro(code, q.dev, uid), acertou));
  return { host: meta.host || null };
}
// quem criou tira alguém: some da lista e o servidor esquece o aparelho. Numa sala com senha, só volta com a senha
async function tirar(body) {
  const code = codigo(body.sala), q = quem(body), alvo = String(body.alvo || '');
  const [meta, guardada] = await Promise.all([ST.ler('salas/' + code + '/meta'), ST.ler('srv/chaves/' + code + '/' + q.dev)]);
  if (!meta) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  if (q.dev !== meta.host) throw erro(403, 'Só quem criou a sala tira alguém');
  if (!ID.test(alvo) || alvo === q.dev) throw erro(400, 'Jogador inválido');
  await ST.grava('PUT', 'srv/chaves/' + code + '/' + alvo, null); // a chave sai antes de ler o resto: um pedido dele no meio do caminho já não vale
  const [donos, membros] = await Promise.all([ST.ler('srv/donos/' + code), ST.ler('srv/membros/' + code)]);
  const mapa = { ['srv/donos/' + code + '/' + alvo]: null, ['salas/' + code + '/jogadores/' + alvo]: null, ['salas/' + code + '/titulos/' + alvo]: null, ['salas/' + code + '/usadas/' + alvo]: null };
  const u = (donos || {})[alvo];
  for (const [id, d] of Object.entries(membros || {})) if (d === alvo || (id === u && !Object.entries(donos).some(([x, y]) => y === u && x !== alvo))) mapa['srv/membros/' + code + '/' + id] = null;
  await ST.gravaVarios(mapa);
  return { ok: true };
}
// título da conta ao lado do nome na sala: o servidor confere a conta (token do login) e grava; ninguém grava "titulos" direto
async function titulo(body) {
  const code = codigo(body.sala), q = quem(body);
  const [meta, guardada, naLista, antes] = await Promise.all([ST.ler('salas/' + code + '/meta'), ST.ler('srv/chaves/' + code + '/' + q.dev), DEV ? 1 : ST.ler('salas/' + code + '/jogadores/' + q.dev + '/ts'), ST.ler('srv/contas/' + code + '/' + q.dev)]);
  if (!meta) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  let t = null, foto = null, uid = null, coroa = false;
  if (body.token) {
    const u = await require('./_auth').verifica(String(body.token).slice(0, 4000));
    if (u.provedor !== 'anonymous' && ID.test(u.uid) && (u.verificado || u.provedor === 'google.com') && !(await PES.contaFora(u.uid))) {
      uid = u.uid;
      const [p, st] = await Promise.all([ST.ler('usuarios/' + u.uid + '/perfil'), ST.ler('usuarios/' + u.uid + '/stats')]);
      coroa = (await require('./_campeoes').coroas()).has(u.uid);
      t = p && p.titulo ? STATS.titulo(p.titulo, st, u.uid) : null;
      const jpg = (f, max) => typeof f === 'string' && f.length <= max && /^data:image\/jpeg;base64,/.test(f) ? f : null;
      foto = p ? jpg(p.foto, 60000) || jpg(p.mini, 12000) : null; // a grande: a mini ficava borrada no cartão da sala e na TV
    }
  }
  // junto vai a foto da conta (aparece ao lado do nome na sala)
  const v = naLista && (t || foto || coroa) ? Object.assign({}, t ? { x: t.x, n: t.n } : {}, foto ? { f: foto } : {}, coroa ? { k: 1 } : {}) : null; // k: campeão do mês (coroa). Só para quem está na lista de jogadores
  // qual conta está neste aparelho (fechado para o público): só ela pode somar os pontos das respostas dele
  // sem chat por castigo do dono ou por ser menor sem a liberação do responsável (_idade.js): as regras do banco conferem em srv/semchat, e a tela diz o motivo
  const [semChat, idade] = await Promise.all([PES.semChatAgora(q.dev, uid), IDADE.pode(uid, body.idade, body.loja)]).catch(() => [null, null]); // não deu para ler: a marca da sala fica como está
  await ST.gravaVarios(Object.assign({ ['salas/' + code + '/titulos/' + q.dev]: v, ['srv/contas/' + code + '/' + q.dev]: uid },
    uid ? { ['srv/contasant/' + code + '/' + q.dev]: null } : antes ? { ['srv/contasant/' + code + '/' + q.dev]: antes } : {}, // saiu da conta no meio: o bloqueio e o reporte ainda sabem quem era
    idade ? { ['srv/semchat/' + code + '/' + q.dev]: idade.chat ? semChat || null : FECHADO() } : {}));
  return Object.assign({ titulo: v, semChat: semChat || 0 }, idade ? { idade } : {});
}
const liberou = g => !!(g && g.qid && g.tk && (g.phase === 'result' || g.phase === 'won' || (g.phase === 'question' && (g.resp || (g.chosen !== null && g.chosen !== undefined)))));
let PERG = null;
function perg() { if (!PERG) PERG = require('./perguntas.js')._pergTk; return PERG }
async function jogada(body) {
  const code = codigo(body.sala), q = quem(body);
  if (typeof body.g !== 'string' || body.g.length > MAX_G) throw erro(400, 'Estado inválido');
  if (body.g.length > MAX_G_ESPERA && (estadoG({ g: body.g }) || {}).phase === 'setup') throw erro(400, 'Estado inválido');
  const base = Number(body.base), next = estadoG({ g: body.g });
  const noSorteio = next && next.phase === 'question' && TEMAS_VOTO.includes(next.theme) ? 'srv/sorteio/' + code + '/' + next.theme : null;
  const [meta, est, guardada, jog, votos, hist, sorteio] = await Promise.all([
    ST.ler('salas/' + code + '/meta'), ST.lerEtag('salas/' + code + '/estado'), ST.ler('srv/chaves/' + code + '/' + q.dev),
    DEV ? Promise.resolve(body.lobby && typeof body.lobby === 'object' ? body.lobby : {}) : ST.ler('salas/' + code + '/jogadores'),
    ST.ler('salas/' + code + '/votos'), ST.ler('srv/hist/' + code), noSorteio ? ST.ler(noSorteio) : null
  ]);
  if (!meta) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  const atual = est.v || null;
  const devolve = atual && typeof atual.v === 'number' ? { v: atual.v, g: atual.g, por: atual.por || null, ts: atual.ts || 0 } : null;
  if (!atual || atual.v !== base) throw erro(409, 'Alguém mexeu ao mesmo tempo', { estado: devolve });
  const h = Array.isArray(hist) ? hist : [], antes = estadoG(atual) || {};
  const r = await juiz.confere({ prev: estadoG(atual), next, dev: q.dev, host: meta.host, lobby: jog || {}, votos: votos || {}, hist: h,
    sala: code, agora: Date.now(), perg: perg(), semLobby: DEV && !body.lobby, porAnterior: atual.por || null, sorteio: sorteio || {} });
  if (!r.ok) {
    if (DEV) { const a = estadoG(atual) || {}; console.log('[juiz] recusou', q.dev, r.motivo, '|', a.phase, a.cur, a.qid, a.resp && a.resp.k, '→', next.phase, next.cur, next.qid, '| votos', JSON.stringify(votos)) }
    throw erro(403, r.motivo, { estado: devolve });
  }
  const agora = Date.now(), v = base + 1;
  // cada partida em equipes tem um número só do servidor, que entra na chave do chat de cada time. Antes do estado: quem recebe a partida já pede a chave
  if (r.comeco && next.equipes) await ST.grava('PUT', 'srv/semente/' + code, crypto.randomBytes(12).toString('hex'));
  const gravou = await ST.gravaSe('salas/' + code + '/estado', { v, g: body.g, por: q.dev, ts: agora }, est.etag);
  if (!gravou) { const e2 = await ST.ler('salas/' + code + '/estado'); throw erro(409, 'Alguém mexeu ao mesmo tempo', { estado: e2 }) }
  const prevN = juiz.nucleo(antes);
  const nh = (h.length ? h : [{ v: base, c: prevN }]).concat([{ v, c: juiz.nucleo(next), d: q.dev }]).slice(-25); // d: quem fez a jogada (só ela desfaz)
  const mapa = { ['srv/hist/' + code]: nh };
  // partida nova: de quem são as perguntas da turma fica decidido aqui, por quem criou a sala e com a sala como estava na espera
  if (r.comeco) mapa['srv/turma/' + code] = !next.publica && [].concat(next.selThemes, next.themes).includes('F') ? q.dev : false;
  // a pergunta sorteada foi aberta: o próximo sorteio desse tema já pode ser outra (perguntas.js, daSala)
  if (noSorteio && ((sorteio || {})[juiz.vaga(next)] || {}).i === next.qid) mapa[noSorteio + '/' + juiz.vaga(next)] = null;
  // a turma aprovou desfazer uma dica: a peça pode usar a dela de novo
  if (r.desfez) antes.players.forEach((p, i) => { const n = next.players[i]; if (p && p.aj && p.aj.dica && !(n && n.aj && n.aj.dica) && ID.test(String(p.dev))) mapa['srv/dica/' + code + '/' + p.dev] = null });
  // quem criou a sala foi tirado da partida: o comando da sala passa para o primeiro da roda
  if (r.expulso && (r.saiu || [r.expulso]).includes(meta.host) && Array.isArray(next.players) && next.players[0]) mapa['salas/' + code + '/meta/host'] = juiz.devsDe(next.players[0])[0] || next.players[0].dev;
  if (r.resp) mapa['srv/resp/' + code + '/' + r.resp.qid] = Object.assign({}, r.resp, { jogo: next.jogo || null, w: agora });
  // a jogada que mostra a resposta (respondeu, escolheu, "não sei", tempo esgotado) já leva a resposta oficial:
  // quem jogou recebe aqui e os outros pela sala, sem precisar pedir de novo
  let resposta = null;
  if (liberou(next)) {
    const info = await perg()(next.tk).catch(() => null);
    if (info && info.qid === next.qid && info.s === code) {
      resposta = { a: info.a, m: info.mapa || null };
      // palpites de quem estava esperando: guardados fechados até agora, saem junto com a resposta oficial
      const pp = await ST.ler('srv/palp/' + code + '/' + next.qid).catch(() => null);
      const p = palpitesAbertos(pp, next, info.a);
      if (p) { resposta.p = p; resposta.j = String(next.jogo || '').slice(0, 40) }
      mapa['salas/' + code + '/respostas/' + next.qid] = Object.assign({ w: agora }, resposta);
    }
  }
  await ST.gravaVarios(mapa);
  return resposta ? { v, qid: next.qid, resposta } : { v };
}
// ---------------------------------------------------------------- palpite de quem está esperando
//   POST palpite {sala, dev, chave, qid, t | o}  t = texto (resposta digitada), o = alternativa escolhida
// Fica em srv/ (fechado) enquanto quem está na vez responde: ninguém, nem quem está na vez, vê antes da hora.
function palpitesAbertos(pp, g, oficial) {
  if (!pp || typeof pp !== 'object') return null;
  const devs = new Set((g.players || []).flatMap(x => juiz.devsDe(x))); // no modo equipes, os membros dos times
  const ops = g.q && Array.isArray(g.q[1]) ? g.q[1] : null, out = {};
  for (const [d, v] of Object.entries(pp)) {
    if (!ID.test(d) || !devs.has(d) || !v || typeof v !== 'object') continue;
    if (typeof v.t === 'string' && v.t) out[d] = { t: v.t.slice(0, 80) };
    else if (Number.isInteger(v.o) && ops && v.o >= 0 && v.o < ops.length) out[d] = { o: v.o, ok: ops[v.o] === oficial ? 1 : 0 };
  }
  return Object.keys(out).length ? out : null;
}
async function palpite(body) {
  const code = codigo(body.sala), q = quem(body);
  const qid = String(body.qid || '');
  if (!/^[a-z0-9]{1,16}$/.test(qid)) throw erro(400, 'Pergunta inválida');
  const [est, guardada] = await Promise.all([ST.ler('salas/' + code + '/estado'), ST.ler('srv/chaves/' + code + '/' + q.dev)]);
  if (!est) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  const g = estadoG(est);
  if (!g || g.phase !== 'question' || g.qid !== qid || liberou(g)) throw erro(409, 'Essa pergunta já foi respondida');
  const eu = juiz.pecaDe((g.players || []).filter(Boolean), q.dev);
  if (eu < 0) throw erro(403, 'Só quem está na partida palpita');
  if (eu === +g.cur) throw erro(403, 'Quem está na vez responde, não palpita');
  let v;
  if (body.o !== undefined) {
    const o = Number(body.o), n = g.q && Array.isArray(g.q[1]) ? g.q[1].length : 0;
    if (!Number.isInteger(o) || o < 0 || o >= n) throw erro(400, 'Palpite inválido');
    v = { o };
  } else {
    const t = semPalavrao(String(body.t || '').replace(/\s+/g, ' ').trim().slice(0, 80));
    if (!t) throw erro(400, 'Palpite vazio');
    v = { t };
  }
  await ST.grava('PUT', 'srv/palp/' + code + '/' + qid + '/' + q.dev, Object.assign(v, { ts: Date.now() }));
  return { ok: true, palpite: v };
}
const TEMAS_VOTO = ['M', 'H', 'AL', 'MU', 'CS', 'S', 'CT', 'TI', 'ES', 'GG', 'V', 'N', 'F'];
async function votar(body) {
  const code = codigo(body.sala), q = quem(body);
  const id = String(body.id || '');
  if (id !== q.dev && id !== q.dev + '_u' && id !== q.dev + '_x' && id !== q.dev + '_t') throw erro(403, 'Voto de outro aparelho');
  const voto = body.voto && typeof body.voto === 'object' ? body.voto : null;
  if (!voto || typeof voto.k !== 'string' || voto.k.length > 60) throw erro(400, 'Voto inválido');
  const [guardada, est] = await Promise.all([ST.ler('srv/chaves/' + code + '/' + q.dev), ST.ler('salas/' + code + '/estado')]);
  if (!est) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  // o voto só vale para a votação que está aberta agora (votos antigos não podem aprovar outra coisa)
  const g = estadoG(est) || {};
  const aberta = id === q.dev ? (g.resp && g.resp.k) : id.endsWith('_u') ? (g.desfazer && 'u:' + g.desfazer.id)
    : id.endsWith('_x') ? (g.expulsar && 'x:' + g.expulsar.id) : (g.vt && 'f:' + g.vt.id);
  if (!aberta || voto.k !== aberta) throw erro(409, 'Essa votação já fechou');
  if (juiz.pecaDe((g.players || []).filter(Boolean), q.dev) < 0) throw erro(403, 'Só quem está na partida vota');
  const tema = id.endsWith('_t') ? String(voto.t || '') : null; // voto no tema da pergunta final
  if (tema !== null && !TEMAS_VOTO.includes(tema)) throw erro(400, 'Voto inválido');
  const v = { k: voto.k, v: !!voto.v, ts: Date.now() };
  if (tema !== null) v.t = tema;
  await ST.grava('PUT', 'salas/' + code + '/votos/' + id, v);
  return { ok: true, voto: v };
}

// ---------------------------------------------------------------- Sobrevivência relâmpago (quem conduz é o servidor)
//   POST sv {sala, dev, chave, op:'comeca'}        quem criou a sala começa (ou joga de novo) com quem está conectado
//   POST sv {sala, dev, chave, op:'responde', qid, o} a alternativa escolhida (a primeira é a que vale)
//   POST sv {sala, dev, chave, op:'palpite', qid, k, p | ns:1} Quem sou eu?: o nome escolhido na pista k (um por pista), ou ns: "Não sei"
//   POST sv {sala, dev, chave, op:'avanca'}         fecha a rodada (tempo esgotado ou todo mundo respondeu) ou sorteia a próxima
//   POST sv {sala, dev, chave, op:'admite', alvo}   Pirâmide: quem criou aceita quem pediu para entrar no meio
//   POST sv {sala, dev, chave, op:'dica', qid, tipo} Pirâmide: m = 50/50 (devolve fora), u = universitários (devolve votos),
//                                                    p = pular (troca a pergunta de quem pediu). Uma de cada por partida.
// A certa fica em srv/sv/<sala>/<qid> e as respostas em srv/svresp/<sala>/<qid>/<aparelho> até a rodada fechar.
// Em salas/<sala>/votos/<aparelho>_s fica só que o aparelho já respondeu (sem dizer o quê).
const SV = require('./_sobrev');
let SV_SORTEIA = null;
function svSorteia(temas, nv, evitar) { if (!SV_SORTEIA) SV_SORTEIA = require('./perguntas.js')._svSorteia; return SV_SORTEIA(temas, nv, evitar) }
// Perguntas que não devem voltar: as que a sala já usou em partidas anteriores (srv/svhist/<sala>, montado no "comeca")
// e as da partida atual. Se isso não deixar nenhuma pergunta, sorteia evitando só as da partida.
const SV_HIST = 3000;
const HIST_MEM = new Map();
function histGuarda(code, jogo, l) { if (HIST_MEM.size > 60) HIST_MEM.clear(); HIST_MEM.set(code + '|' + jogo, l) }
async function histDe(code, g) { // gravada só no "comeca": durante a partida é sempre a mesma
  const m = HIST_MEM.get(code + '|' + g.jogo); if (m) return m;
  let h; try { h = await ST.ler('srv/svhist/' + code) } catch (e) { return [] }
  const l = typeof h === 'string' && h ? h.split(' ') : []; histGuarda(code, g.jogo, l); return l;
}
async function svSorteiaSemRepetir(code, g, nv, hist) {
  const seen = (g.seen || []).map(s => s && s[1]).filter(Boolean);
  if (hist === undefined) hist = await histDe(code, g);
  return (hist.length && await svSorteia(svTemas(g), nv, hist.concat(seen))) || svSorteia(svTemas(g), nv, seen);
}
// no começo de cada partida: junta o que a sala já guardava, a partida que acabou e o histórico de cada aparelho que vai jogar
const svLeHist = code => Promise.all([ST.ler('srv/svhist/' + code).catch(() => null), ST.ler('salas/' + code + '/usadas').catch(() => null)]);
async function svMontaHist(code, g, P, [h, us]) {
  const temas = svTemas(g), devs = new Set(P.map(p => p.dev)), ids = [];
  if (us && typeof us === 'object') for (const [d, o] of Object.entries(us)) {
    if (!devs.has(d) || !o || typeof o !== 'object') continue;
    for (const t of temas) if (typeof o[t] === 'string') ids.push(...o[t].split(' ').slice(-6000));
  }
  if (typeof h === 'string' && h) ids.push(...h.split(' '));
  (g.seen || []).forEach(s => s && s[1] && ids.push(String(s[1])));
  if (!SV_FILTRA) SV_FILTRA = require('./perguntas.js')._svFiltra;
  return (await SV_FILTRA(temas, ids)).slice(-SV_HIST);
}
let SV_FILTRA = null;
function svTemas(g) { const t = (Array.isArray(g.selThemes) ? g.selThemes : []).filter(x => TEMAS_VOTO.includes(x) && x !== 'F'); return t.length ? t : TEMAS_VOTO.filter(x => x !== 'N' && x !== 'F') }
async function svGrava(code, atual, est, next, antes, depois) { // nova versão do estado, só se ninguém mexeu no meio
  if (antes) await ST.gravaVarios(antes); // a certa da pergunta nova é guardada antes de a pergunta aparecer
  const agora = Date.now(), v = atual.v + 1, gs = JSON.stringify(next);
  if (gs.length > MAX_G) throw erro(500, 'Estado grande demais');
  if (!(await ST.gravaSe('salas/' + code + '/estado', { v, g: gs, por: 'srv', ts: agora }, est.etag))) return { ja: true };
  if (depois) await ST.gravaVarios(depois);
  return { v, g: gs };
}
// Cada ida ao banco custa tempo de quem está esperando: o que dá para pedir junto vai junto (ferramentas/testes/lentidao.js conta as idas).
const leRodada = async (code, qid) => { const [resp, seg] = await Promise.all([ST.ler('srv/svresp/' + code + '/' + qid), ST.ler('srv/sv/' + code + '/' + qid)]); return [resp || {}, seg] };
async function svAvanca(code, atual, est, g, lobby) {
  if (g.so && g.so.pi) return piAvanca(code, atual, est, g, lobby);
  if (g.so && g.so.tj) return jtAvanca(code, atual, est, g, lobby);
  if (g.so && g.so.qe) return qeAvanca(code, atual, est, g, lobby);
  const agora = Date.now(), on = d => !!lobby[d] && lobby[d].on !== false;
  if (g.phase === 'svq' && g.so) {
    const [resp, seg] = await leRodada(code, g.so.qid);
    if (!SV.podeFechar(g, resp, on, agora)) return { cedo: true };
    if (!seg || !Number.isInteger(seg.c)) throw erro(500, 'Rodada sem a resposta guardada');
    const r = SV.fecha(g, resp, seg.c, agora), nj = g.players.length;
    const depois = { ['srv/svreg/' + code + '/' + g.so.qid]: { jogo: g.jogo, t: seg.t, nv: seg.nv, r: r.reg, nj, w: agora } };
    if (r.fim) depois['srv/svfim/' + code + '/' + g.jogo] = { v: r.fim, nj, w: agora };
    return svGrava(code, atual, est, r.g, null, depois);
  }
  if (g.phase === 'svr' && g.so) {
    if (agora < (+g.so.prox || 0)) return { cedo: true };
    const n = (+g.so.n || 1) + 1, x = await svSorteiaSemRepetir(code, g, SV.nivelDa(n));
    if (!x) throw erro(503, 'Não consegui sortear a próxima pergunta. Tente de novo.');
    return svGrava(code, atual, est, SV.rodada(g, x, agora, n), { ['srv/sv/' + code + '/' + x.qid]: { c: x.c, t: x.t, nv: x.nv, jogo: g.jogo } }, null);
  }
  return { nada: true };
}
// ---------------------------------------------------------------- Pirâmide (api/_piramide.js): a mesma ação "sv", numa sala com g.pi
// Cada rodada tem uma pergunta para cada nível ocupado. As certas da rodada ficam juntas em srv/sv/<sala>/<id da rodada>
// e as respostas em srv/svresp/<sala>/<id da rodada>/<aparelho> = {o, q (a pergunta respondida)}.
const PI = require('./_piramide');
async function piSorteia(code, g, n, hist) { // uma pergunta para cada nível ocupado na rodada n, sem repetir entre elas
  if (hist === undefined) hist = await histDe(code, g);
  const N = PI.config(g).N, out = [];
  let g2 = g;
  for (const L of PI.niveis(g, n)) {
    const x = await svSorteiaSemRepetir(code, g2, PI.faixa(L, N), hist);
    if (!x) return null;
    out.push(Object.assign({ k: L }, x));
    g2 = Object.assign({}, g2, { seen: (g2.seen || []).concat([[x.t, x.qid]]) });
  }
  return out;
}
// cada certa num caminho próprio (srv/sv/<sala>/<rodada>/pi/<pergunta>): se dois aparelhos pedirem a próxima rodada juntos,
// os dois sorteios ficam guardados e quem ganhar a gravação do estado acha as suas (antes um apagava o do outro e a rodada travava)
const piCertas = (code, rid, xs, jogo) => Object.assign({ ['srv/sv/' + code + '/' + rid + '/jogo']: jogo },
  Object.fromEntries(xs.map(x => ['srv/sv/' + code + '/' + rid + '/pi/' + x.qid, { c: x.c, t: x.t, nv: x.nv }])));
let SV_CERTA = null;
async function piRecupera(code, g, seg) { // rodada que travou sem a certa guardada: busca no banco pelo texto das alternativas na tela
  if (!SV_CERTA) SV_CERTA = require('./perguntas.js')._svCerta;
  const pi = Object.assign({}, seg && seg.pi), falta = {};
  for (const x of g.so.qs.concat(Object.values(g.so.tr || {}))) {
    if (pi[x.qid] && Number.isInteger(pi[x.qid].c)) continue;
    const c = await SV_CERTA(x.t, x.qid, x.o).catch(() => -1);
    if (c < 0) return null;
    pi[x.qid] = falta['srv/sv/' + code + '/' + g.so.qid + '/pi/' + x.qid] = { c, t: x.t, nv: x.nv };
  }
  if (Object.keys(falta).length) await ST.gravaVarios(falta);
  return { jogo: g.jogo, pi };
}
async function piAvanca(code, atual, est, g, lobby) {
  const agora = Date.now(), on = d => !!lobby[d] && lobby[d].on !== false;
  if (g.phase === 'svq') {
    let [resp, seg] = await leRodada(code, g.so.qid);
    if (!PI.podeFechar(g, resp, on, agora)) return { cedo: true };
    const todas = g.so.qs.concat(Object.values(g.so.tr || {}));
    if (!seg || !seg.pi || !todas.every(x => seg.pi[x.qid] && Number.isInteger(seg.pi[x.qid].c))) seg = await piRecupera(code, g, seg);
    if (!seg) throw erro(500, 'Rodada sem a resposta guardada');
    const certas = Object.fromEntries(Object.entries(seg.pi).map(([q, v]) => [q, v.c]));
    const r = PI.fecha(g, resp, certas, agora), nj = g.players.length, depois = {};
    for (const [qid, rr] of Object.entries(r.reg)) depois['srv/svreg/' + code + '/' + qid] = { jogo: g.jogo, t: seg.pi[qid].t, nv: seg.pi[qid].nv, r: rr, nj, w: agora, m: 'pi' };
    if (r.fim) depois['srv/svfim/' + code + '/' + g.jogo] = { v: r.fim, nj, w: agora, m: 'pi' };
    return svGrava(code, atual, est, r.g, null, depois);
  }
  if (g.phase === 'svr') {
    if (agora < (+g.so.prox || 0)) return { cedo: true };
    const n = (+g.so.n || 1) + 1, xs = await piSorteia(code, g, n);
    if (!xs) throw erro(503, 'Não consegui sortear as próximas perguntas. Tente de novo.');
    const next = PI.rodada(g, xs, agora, n);
    return svGrava(code, atual, est, next, piCertas(code, next.so.qid, xs, g.jogo), null);
  }
  return { nada: true };
}
// ---------------------------------------------------------------- Todos juntos (api/_juntos.js): a mesma ação "sv", numa sala com g.tj
// Os caminhos são os da Sobrevivência: a certa em srv/sv/<sala>/<qid> e as respostas, com a hora, em srv/svresp/<sala>/<qid>/<aparelho>.
const JT = require('./_juntos');
async function jtAvanca(code, atual, est, g, lobby) {
  const agora = Date.now(), on = d => !!lobby[d] && lobby[d].on !== false, nj = g.players.length;
  if (g.phase === 'svq') {
    const [resp, seg] = await leRodada(code, g.so.qid);
    if (!JT.podeFechar(g, resp, on, agora)) return { cedo: true };
    if (!seg || !Number.isInteger(seg.c)) throw erro(500, 'Rodada sem a resposta guardada');
    const r = JT.fecha(g, resp, seg.c, agora);
    return svGrava(code, atual, est, r.g, null, { ['srv/svreg/' + code + '/' + g.so.qid]: { jogo: g.jogo, t: seg.t, nv: seg.nv, r: r.reg, nj, w: agora, m: 'tj' } });
  }
  if (g.phase === 'svr') {
    if (agora < (+g.so.prox || 0)) return { cedo: true };
    if (JT.acabou(g)) { const r = JT.termina(g); return svGrava(code, atual, est, r.g, null, { ['srv/svfim/' + code + '/' + g.jogo]: { v: r.fim, nj, w: agora, m: 'tj' } }) }
    const n = (+g.so.n || 1) + 1, x = await svSorteiaSemRepetir(code, g, JT.nivelDa(n, g.so.N));
    if (!x) throw erro(503, 'Não consegui sortear a próxima pergunta. Tente de novo.');
    return svGrava(code, atual, est, JT.rodada(g, x, agora, n), { ['srv/sv/' + code + '/' + x.qid]: { c: x.c, t: x.t, nv: x.nv, jogo: g.jogo } }, null);
  }
  return { nada: true };
}
// ---------------------------------------------------------------- Quem sou eu? (api/_quem.js): a mesma ação "sv", numa sala com g.qe
// Em srv/sv/<sala>/<qid> ficam a resposta e as pistas; cada pista só entra no estado da sala na hora dela, e a resposta, no fim da rodada.
const QE = require('./_quem');
const quemBanco = () => require('./perguntas.js')._quem();
const embaralha = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a };
async function qeSorteia(code, g, hist) { // primeiro o que ninguém ali viu; se acabou, só não repete dentro da partida
  const Q = await quemBanco(), seen = (g.seen || []).map(s => s && s[1]).filter(Boolean), ult = g.so && g.so.qe ? g.so.cat : null;
  if (hist === undefined) hist = await histDe(code, g);
  const cats = QE.config(g).C, x = QE.sorteia(Q, cats, hist.concat(seen), ult, crypto.randomInt) || QE.sorteia(Q, cats, seen, ult, crypto.randomInt);
  if (!x) throw erro(503, Q.r.length ? 'Não consegui sortear a próxima rodada. Tente de novo.' : 'O Quem sou eu? ainda não está disponível.');
  return x;
}
async function qeHist(code, g, P, [h, us]) { // o que a sala e os aparelhos de quem vai jogar já viram
  const Q = await quemBanco();
  const ids = [];
  if (us && typeof us === 'object') P.forEach(p => { const o = us[p.dev]; if (o && typeof o.QE === 'string') ids.push(...o.QE.split(' ').slice(-2000)) });
  if (typeof h === 'string' && h) ids.push(...h.split(' '));
  (g.seen || []).forEach(s => s && s[1] && ids.push(String(s[1])));
  const tem = new Set(Q.r.flatMap(x => [x.id, x.v])); // v: o id que os aparelhos guardavam até 26/12/2026
  return [...new Set(ids)].filter(i => tem.has(i)).slice(-SV_HIST);
}
const qeGuarda = (code, x, jogo) => ({ ['srv/sv/' + code + '/' + x.id]: { n: x.n, ps: x.ps, al: x.al, c: x.c, t: x.t, jogo } });
async function qeAvanca(code, atual, est, g, lobby) {
  const agora = Date.now(), on = d => !!lobby[d] && lobby[d].on !== false, nj = g.players.length;
  if (g.phase === 'svq') {
    const [resp, seg] = await leRodada(code, g.so.qid);
    if (!QE.podePassar(g, resp, on, agora)) return { cedo: true };
    if (!seg || !seg.n || !Array.isArray(seg.ps)) throw erro(500, 'Rodada sem a resposta guardada');
    if (!QE.terminou(g, resp, on)) return svGrava(code, atual, est, QE.proxima(g, resp, seg, agora, embaralha), null, null);
    const r = QE.fecha(g, resp, seg, agora);
    return svGrava(code, atual, est, r.g, null, { ['srv/svreg/' + code + '/' + g.so.qid]: { jogo: g.jogo, t: seg.t, nv: 1, l: r.niv, r: r.reg, nj, w: agora, m: 'qe' } });
  }
  if (g.phase === 'svr') {
    if (agora < (+g.so.prox || 0)) return { cedo: true };
    if (QE.acabou(g)) { const r = QE.termina(g); return svGrava(code, atual, est, r.g, null, { ['srv/svfim/' + code + '/' + g.jogo]: { v: r.fim, nj, w: agora, m: 'qe' } }) }
    const x = await qeSorteia(code, g);
    return svGrava(code, atual, est, QE.rodada(g, x, agora, (+g.so.n || 1) + 1), qeGuarda(code, x, g.jogo), null);
  }
  return { nada: true };
}
// gravar a partida e avisar os aparelhos leva uns 400 ms: a contagem 3, 2, 1 começa um pouco depois, para sair inteira em todos
const FOLGA_INICIO = 600;
async function sobrev(body) {
  const code = codigo(body.sala), q = quem(body), op = String(body.op || '');
  const rid = op === 'responde' && ID.test(String(body.qid || '')) ? String(body.qid) : ''; // na resposta, já vem junto se este aparelho respondeu antes
  const [meta, est, guardada, jog, minha] = await Promise.all([
    ST.ler('salas/' + code + '/meta'), ST.lerEtag('salas/' + code + '/estado'), ST.ler('srv/chaves/' + code + '/' + q.dev),
    DEV ? Promise.resolve(body.lobby && typeof body.lobby === 'object' ? body.lobby : {}) : ST.ler('salas/' + code + '/jogadores'),
    rid ? ST.lerEtag('srv/svresp/' + code + '/' + rid + '/' + q.dev) : null
  ]);
  if (!meta) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  const atual = est.v, g = estadoG(atual), lobby = jog || {};
  if (!atual || !g) throw erro(409, 'Sala sem estado');
  if (op === 'comeca') {
    if (q.dev !== meta.host) throw erro(403, 'Só quem criou a sala começa a partida');
    if (g.phase !== 'setup' && g.phase !== 'svfim') throw erro(409, 'A partida já começou');
    const pi = !!g.pi, tj = !pi && !!g.tj, qe = !pi && !tj && !!g.qe, P = pi ? PI.jogadores(lobby, g.ordem, semPalavrao) : qe ? QE.jogadores(lobby, g.ordem, semPalavrao) : tj ? JT.jogadores(lobby, g.ordem, semPalavrao) : SV.jogadores(lobby, g.ordem, semPalavrao, SV.config(g).V);
    if (P.length < 2) throw erro(400, 'Precisa de pelo menos 2 jogadores conectados');
    if (P.length > MAX) throw erro(400, 'No máximo ' + MAX + ' jogadores');
    const hist = await (qe ? qeHist : svMontaHist)(code, g, P, await svLeHist(code)); // a lista é grande: só depois de conferir quem pediu
    const jogo = crypto.randomBytes(6).toString('hex');
    histGuarda(code, jogo, hist);
    const base = Object.assign({}, g, { sv: true, jogo, players: P, cur: 0, round: 1, seen: [], so: null, board: null, themes: null, equipes: false, times: {},
      theme: null, qt: null, q: null, qid: null, tk: null, qd: null, token: null, resp: null, chosen: null, ult: null, vt: null, desfazer: null, expulsar: null, tEnd: null },
      { pi, tj, qe }, (pi ? PI : tj ? JT : qe ? QE : SV).opcoes(g));
    if (pi) {
      const xs = await piSorteia(code, base, 1, hist);
      if (!xs) throw erro(503, 'Não consegui sortear uma pergunta. Tente de novo.');
      const next = PI.rodada(base, xs, Date.now() + FOLGA_INICIO, 1);
      const r = await svGrava(code, atual, est, next, Object.assign(piCertas(code, next.so.qid, xs, jogo), { ['srv/svhist/' + code]: hist.join(' ') || null }), null);
      if (!r.v) throw erro(409, 'Alguém mexeu na sala ao mesmo tempo. Tente de novo.');
      return { estado: r };
    }
    const x = qe ? await qeSorteia(code, base, hist) : await svSorteiaSemRepetir(code, base, 1, hist);
    if (!x) throw erro(503, 'Não consegui sortear uma pergunta. Tente de novo.');
    const guarda = qe ? qeGuarda(code, x, jogo) : { ['srv/sv/' + code + '/' + x.qid]: { c: x.c, t: x.t, nv: x.nv, jogo } };
    const r = await svGrava(code, atual, est, (qe ? QE : tj ? JT : SV).rodada(base, x, Date.now() + FOLGA_INICIO, 1), { ...guarda, ['srv/svhist/' + code]: hist.join(' ') || null }, null);
    if (!r.v) throw erro(409, 'Alguém mexeu na sala ao mesmo tempo. Tente de novo.');
    return { estado: r };
  }
  if (op === 'palpite') { // Quem sou eu?: um palpite por pista; quem acertou espera a cortina abrir
    const qid = String(body.qid || ''), k = Number(body.k), agora = Date.now(), nome = String(body.p || '').slice(0, 80);
    const comEstado = { estado: { v: atual.v, g: atual.g, por: atual.por || null, ts: atual.ts || 0 } };
    const motivo = QE.palpiteOk(g, q.dev, qid, k, agora);
    if (motivo) throw erro(409, motivo, comEstado);
    const so = g.so, ns = body.ns === 1, p = ns ? '' : Array.isArray(so.o) ? so.o.find(x => x === nome) : ((await quemBanco()).ok[so.cat] || new Map()).get(QE.norm(nome));
    if (!p && !ns) throw erro(400, 'Escolha um nome da lista');
    const base = 'srv/svresp/' + code + '/' + qid + '/' + q.dev, cam = base + '/p' + k;
    const [seg, meus, ja] = await Promise.all([ST.ler('srv/sv/' + code + '/' + qid), ST.ler(base), ST.lerEtag(cam)]);
    if (!seg || !seg.n) throw erro(500, 'Rodada sem a resposta guardada');
    if (QE.acertos({ eu: meus }).eu) throw erro(409, 'Você já descobriu. Espere a cortina abrir.', comEstado);
    let v = ja.v;
    if (!v) { v = ns ? { p: '', ok: 0, ns: 1, ts: agora } : { p, ok: QE.norm(p) === QE.norm(seg.n) ? 1 : 0, ts: agora }; if (!(await ST.gravaSe(cam, v, ja.etag))) v = (await ST.ler(cam)) || v }
    // os outros veem só que acertou (e com quantas pistas), que errou ou que não sabe, nunca o nome
    const marca = Object.assign({ k: 's:' + qid, q: k, r: v.ok ? 1 : 0, ts: agora }, v.ns ? { ns: 1 } : {});
    const [r] = await Promise.all([svAvanca(code, atual, est, g, lobby).catch(() => null), ST.grava('PUT', 'salas/' + code + '/votos/' + q.dev + '_s', marca)]);
    return Object.assign({ ok: true, p: v.p, certo: !!v.ok, ns: !!v.ns, k, marca }, r && r.v ? { estado: r } : {});
  }
  if (op === 'responde') {
    const qid = String(body.qid || ''), o = Number(body.o), agora = Date.now();
    const pi = !!(g && g.so && g.so.pi);
    const motivo = (pi ? PI : g && g.so && g.so.tj ? JT : SV).respostaOk(g, q.dev, qid, o, agora);
    if (motivo) throw erro(409, motivo, { estado: { v: atual.v, g: atual.g, por: atual.por || null, ts: atual.ts || 0 } });
    const cam = 'srv/svresp/' + code + '/' + qid + '/' + q.dev, ja = minha || await ST.lerEtag(cam);
    if (ja.v) return { ok: true, o: ja.v.o, ja: true }; // a primeira resposta é a que vale
    // na Pirâmide, junto vai qual pergunta foi respondida (a do nível de quem respondeu)
    const v = pi ? { o, q: PI.pergDo(g.so, g.players.find(p => p.dev === q.dev)).qid, ts: agora } : { o, ts: agora };
    if (!(await ST.gravaSe(cam, v, ja.etag))) { const v2 = await ST.ler(cam); return { ok: true, o: v2 ? v2.o : o, ja: true } }
    const marca = { k: 's:' + qid, ts: agora };
    // foi a última resposta que faltava: a rodada fecha agora (se duas chegarem juntas, o próximo "avanca" fecha)
    const [r] = await Promise.all([svAvanca(code, atual, est, g, lobby).catch(() => null), ST.grava('PUT', 'salas/' + code + '/votos/' + q.dev + '_s', marca)]);
    return Object.assign({ ok: true, o, marca }, r && r.v ? { estado: r } : {});
  }
  if (op === 'dica') { // Pirâmide: 50/50, universitários ou pular, antes de responder
    const tipo = String(body.tipo || ''), qid = String(body.qid || ''), agora = Date.now(), so = g && g.so;
    const comEstado = { estado: { v: atual.v, g: atual.g, por: atual.por || null, ts: atual.ts || 0 } };
    const d = PI.dicaOk(g, q.dev, tipo, qid, agora);
    if (d.erro) throw erro(409, d.erro, comEstado);
    const cam = 'srv/svdica/' + code + '/' + qid + '/' + q.dev;
    const [resp, guard] = await Promise.all([ST.ler('srv/svresp/' + code + '/' + qid + '/' + q.dev), ST.ler(cam)]);
    const ja = guard && guard[tipo];
    if (ja && ja.q === d.x.qid) return { ok: true, tipo, q: ja.q, v: ja.v }; // pediu de novo (recarregou a página): o mesmo resultado
    if (resp) throw erro(409, 'Você já respondeu esta pergunta', comEstado);
    if (d.usada) throw erro(409, 'Você já usou essa dica nesta partida', comEstado);
    if (tipo === 'p') {
      const nova = await svSorteiaSemRepetir(code, g, PI.faixa(d.eu.lv, so.N));
      if (!nova) throw erro(503, 'Não consegui sortear outra pergunta. Tente de novo.');
      await ST.grava('PUT', 'srv/sv/' + code + '/' + qid + '/pi/' + nova.qid, { c: nova.c, t: nova.t, nv: nova.nv }); // a certa antes de a pergunta aparecer
      const w = await svGrava(code, atual, est, PI.usaDica(g, q.dev, 'p', nova), null, null);
      if (!w.v) throw erro(409, 'Alguém mexeu na sala ao mesmo tempo. Tente de novo.', comEstado);
      await ST.grava('PUT', cam + '/p', { q: d.x.qid, v: nova.qid });
      return { ok: true, tipo, q: nova.qid, estado: w };
    }
    const seg = await ST.ler('srv/sv/' + code + '/' + qid + '/pi/' + d.x.qid);
    if (!seg || !Number.isInteger(seg.c)) throw erro(500, 'Rodada sem a resposta guardada');
    const n = (d.x.o || []).length, fora = guard && guard.m && guard.m.q === d.x.qid ? guard.m.v : [];
    const val = tipo === 'm' ? PI.meio(n, seg.c) : PI.univ(n, seg.c, d.x.nv, fora);
    const w = await svGrava(code, atual, est, PI.usaDica(g, q.dev, tipo), null, null); // primeiro marca como usada (uma por partida)
    if (!w.v) throw erro(409, 'Alguém mexeu na sala ao mesmo tempo. Tente de novo.', comEstado);
    await ST.grava('PUT', cam + '/' + tipo, { q: d.x.qid, v: val });
    return { ok: true, tipo, q: d.x.qid, v: val, estado: w };
  }
  if (op === 'admite') { // Pirâmide, Todos juntos e Quem sou eu?: quem criou aceita quem pediu para entrar no meio (joga a partir da próxima rodada)
    if (q.dev !== meta.host) throw erro(403, 'Só quem criou a sala aceita quem quer entrar');
    const r = (g.so && g.so.tj ? JT : g.so && g.so.qe ? QE : PI).admite(g, lobby, String(body.alvo || ''), semPalavrao, MAX);
    if (r.erro) throw erro(409, r.erro, { estado: { v: atual.v, g: atual.g, por: atual.por || null, ts: atual.ts || 0 } });
    const w = await svGrava(code, atual, est, r.g, null, null);
    if (!w.v) throw erro(409, 'Alguém mexeu na sala ao mesmo tempo. Tente de novo.');
    return { estado: w };
  }
  if (op === 'avanca') {
    if (!(g.players || []).some(p => p && p.dev === q.dev) && q.dev !== meta.host && !lobby[q.dev]) throw erro(403, 'Só quem está na sala');
    const r = await svAvanca(code, atual, est, g, lobby);
    if (r.v) return { estado: r };
    return Object.assign({}, r, { estado: { v: atual.v, g: atual.g, por: atual.por || null, ts: atual.ts || 0 } });
  }
  throw erro(400, 'Ação inválida');
}

// ---------------------------------------------------------------- sala privada: quem criou põe, troca ou tira a senha
//   POST senha {sala, dev, chave, senha}   senha = texto (sala privada) ou null (sala aberta a todos)
async function senhaSala(body) {
  const code = codigo(body.sala), q = quem(body);
  const [meta, guardada] = await Promise.all([ST.ler('salas/' + code + '/meta'), ST.ler('srv/chaves/' + code + '/' + q.dev)]);
  if (!meta) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  if (q.dev !== meta.host) throw erro(403, 'Só quem criou a sala muda a senha');
  if (body.senha === null || body.senha === '') { await ST.grava('PUT', 'srv/senhas/' + code, null); return { senha: false } }
  const senha = String(body.senha || '').trim();
  if (!SENHA_RE.test(senha)) throw erro(400, 'A senha precisa ter de 4 a 20 letras ou números.');
  // a senha nova vale para todo mundo que não está na sala agora: quem já foi embora (ou foi tirado) perde a chave.
  // A TV não aparece na lista: ela vê a marca meta/s mudar e pede a senha nova.
  const s = Date.now();
  await ST.gravaVarios({ ['srv/senhas/' + code]: hashSenha(code, senha), ['srv/tentativas/' + code]: null, ['salas/' + code + '/meta/s']: s });
  // a senha já vale; espera terminar o pedido de quem estava entrando neste instante, para a lista de quem sai não deixar ninguém de fora
  if (!DEV) await new Promise(ok => setTimeout(ok, 700));
  const [jog, est, chaves, donos, membros] = await Promise.all([DEV ? body.lobby || null : ST.ler('salas/' + code + '/jogadores'), ST.ler('salas/' + code + '/estado'),
    ST.ler('srv/chaves/' + code), ST.ler('srv/donos/' + code), ST.ler('srv/membros/' + code)]);
  const naSala = new Set([q.dev].concat(Object.keys(jog || {}).filter(d => jog[d] && +jog[d].ts > 0), ((estadoG(est) || {}).players || []).filter(Boolean).flatMap(p => juiz.devsDe(p))));
  // sai também o lugar na lista de quem não fica: a regra do chat olha para ele
  if (!(DEV && !jog)) await ST.gravaVarios(Object.assign(esquece(code, chaves, donos, membros, d => naSala.has(d)), Object.fromEntries(Object.keys(jog || {}).filter(d => ID.test(d) && !naSala.has(d)).map(d => ['salas/' + code + '/jogadores/' + d, null]))));
  return { senha: true, s };
}

// ---------------------------------------------------------------- chat do time (modo equipes)
//   POST chaveTime {sala, dev, chave} → a chave do chat do time deste aparelho, nesta partida
// As mensagens do time vão no chat da sala, cifradas (AES-GCM) com essa chave: quem é de outro time recebe só o texto embaralhado.
// A chave sai de um segredo do servidor + sala + partida + time, e só quem está no time recebe.
function segredoTime() {
  if (process.env.ARRISCA_DEV_KEY) return process.env.ARRISCA_DEV_KEY + '|time';
  return require('./_fb').cred().private_key + '|arrisca-time';
}
function timeDe(code, g, dev, semente) { // null: não está num time
  const p = g && g.equipes && Array.isArray(g.players) && g.jogo ? g.players.find(x => x && Array.isArray(x.membros) && juiz.devsDe(x).includes(dev)) : null;
  if (!p || !/^eq[0-3]$/.test(String(p.dev))) return null;
  return { eq: p.dev, jogo: g.jogo, k: crypto.createHmac('sha256', segredoTime()).update('time|' + code + '|' + g.jogo + '|' + p.dev + (semente ? '|' + semente : '')).digest() };
}
async function chaveTime(body) {
  const code = codigo(body.sala), q = quem(body);
  const [est, guardada, semente] = await Promise.all([ST.ler('salas/' + code + '/estado'), ST.ler('srv/chaves/' + code + '/' + q.dev), ST.ler('srv/semente/' + code)]);
  if (!est) throw erro(404, 'Sala não encontrada');
  await confereChave(code, q, guardada);
  const g = estadoG(est);
  if (!g || !g.equipes || !Array.isArray(g.players) || !g.jogo) throw erro(409, 'A partida não é em equipes');
  const t = timeDe(code, g, q.dev, semente);
  if (!t) throw erro(403, 'Só quem está num time');
  return { eq: t.eq, jogo: t.jogo, k: t.k.toString('base64') };
}
// reportar alguém: só quem entrou na sala com este aparelho
async function reportar(body) {
  const code = codigo(body.sala), q = quem(body);
  const [est, guardada, semente] = await Promise.all([ST.ler('salas/' + code + '/estado'), ST.ler('srv/chaves/' + code + '/' + q.dev), ST.ler('srv/semente/' + code)]);
  if (guardada !== q.h) throw erro(403, 'Só quem está na sala pode reportar alguém dela.');
  return PES.reporta(code, q.dev, body, timeDe(code, estadoG(est), q.dev, semente));
}

// sala com todo mundo desconectado há 10 minutos sai do banco (varredura no máximo uma vez por minuto, aproveitando quem
// abre a lista de salas, cria ou entra numa sala). No simulador local fica desligada (o servidor não vê quem está conectado).
async function varre() { if (DEV && !process.env.ARRISCA_VARRE) return; try { await require('./_limpeza').varreVazias() } catch (e) { console.warn('varredura:', e.message) } }

async function handle(acao, body, de) { // de: a rede de quem pede (_limite.js)
  if (['lista', 'anunciar', 'entrar'].includes(acao)) await varre(); // criar não espera a faxina: quem cria a sala anuncia logo em seguida
  if (acao === 'sv') return sobrev(body);
  if (acao === 'chaveTime') return chaveTime(body);
  if (acao === 'reportar') return reportar(body);
  if (acao === 'senha') return senhaSala(body);
  if (acao === 'criar') return criar(body, de);
  if (acao === 'entrar') return entrar(body, de);
  if (acao === 'tirar') return tirar(body);
  if (acao === 'jogada') return jogada(body);
  if (acao === 'votar') return votar(body);
  if (acao === 'palpite') return palpite(body);
  if (acao === 'titulo') return titulo(body);
  if (acao === 'lista') {
    const todas = DEV ? MEM : ((await dbGet('publicas')) || {});
    const agora = Date.now(), out = [], velhas = [], rede = {};
    for (const [code, s] of Object.entries(todas)) {
      if (!s || !CODIGO.test(code) || agora - (s.ts || 0) > VIVA) { velhas.push(code); continue }
      out.push({ sala: code, dono: s.dono, cor: s.cor, n: s.n, max: s.max || MAX, modo: s.modo, temas: s.temas, classico: !!s.classico, nivel: s.nivel, sv: !!s.sv, pi: !!s.pi, privada: !!s.privada, senha: !!s.senha, jogando: !!s.jogando, piN: +s.piN || 0, tjN: +s.tjN || 0, qeN: +s.qeN || 0 });
      if (typeof s.o === 'string') rede[code] = s.o;
    }
    if (velhas.length) { // limpa as que ninguém atualizou
      if (DEV) velhas.forEach(c => delete MEM[c]);
      else dbReq('PATCH', 'publicas', Object.fromEntries(velhas.map(c => [c, null]))).catch(() => {});
    }
    // primeiro as abertas esperando gente, depois as privadas e as que já estão jogando
    out.sort((a, b) => (a.privada || a.jogando) - (b.privada || b.jogando) || b.n - a.n || a.sala.localeCompare(b.sala));
    // no máximo 5 salas da mesma rede nas primeiras linhas; as outras dela vão para o fim
    // (m: não é a primeira da rede dela; o "Jogar agora" prefere as outras)
    const conta = {}, sobra = [];
    const antes = out.filter(x => { const o = rede[x.sala]; if (o && (conta[o] = (conta[o] || 0) + 1) > 1) x.m = 1; if (o && conta[o] > POR_REDE) { sobra.push(x); return false } return true });
    return { salas: antes.concat(sobra).slice(0, 50) };
  }
  if (acao === 'ver') { // convite (?sala=): só o que a lista de salas já mostra; sala privada mostra só que tem senha
    const code = String(body.sala || '').toUpperCase();
    if (!CODIGO.test(code)) throw erro(400, 'Sala inválida');
    const s = DEV ? MEM[code] : await dbGet('publicas/' + code);
    if (!s || Date.now() - (s.ts || 0) > VIVA) return { sala: null };
    if (s.privada) return { sala: code, privada: true };
    return { sala: code, privada: false, dono: s.dono, cor: s.cor, n: s.n, max: s.max || MAX, modo: s.modo, temas: s.temas, classico: !!s.classico, nivel: s.nivel, sv: !!s.sv, pi: !!s.pi, piN: +s.piN || 0, tjN: +s.tjN || 0, qeN: +s.qeN || 0, tam: +s.tam || 0, jogando: !!s.jogando, quem: Array.isArray(s.quem) ? s.quem.slice(0, 8) : [] };
  }
  if (acao === 'anunciar') {
    const code = String(body.sala || '').toUpperCase();
    if (!CODIGO.test(code)) throw Object.assign(new Error('Sala inválida'), { status: 400 });
    // só um aparelho que entrou na sala pede para anunciar (antes qualquer um pedia, e cada pedido lê a sala inteira no banco).
    // No simulador local o aparelho manda o retrato da sala em "dev" (objeto) e o servidor confia.
    let q = null;
    if (!DEV || typeof body.dev === 'string') {
      q = quem(body);
      if ((await ST.ler('srv/chaves/' + code + '/' + q.dev)) !== q.h) throw erro(403, 'Só quem está na sala pode anunciar.');
    }
    // quem criou a sala anuncia enquanto espera a turma: já deixa as perguntas prontas, para o Começar não esperar por isso
    const quente = require('./perguntas.js')._aquece().catch(() => {});
    let r;
    if (DEV) { const i = body.dev && typeof body.dev === 'object' ? body.dev : {}; r = resumo(i.meta, i.g, i.jog, !!(await ST.ler('srv/senhas/' + code))); if (r && de) r.o = marcaRede('lista', de) }
    else r = await leSala(code, q.dev, de);
    if (DEV) { if (r) MEM[code] = r; else delete MEM[code] }
    else if (r) await dbReq('PUT', 'publicas/' + code, r);
    else await dbReq('DELETE', 'publicas/' + code);
    await quente;
    return { publica: !!r };
  }
  throw Object.assign(new Error('Ação inválida'), { status: 400 });
}

module.exports = async (req, res) => {
  const acao = (req.query && req.query.acao) || '';
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch (e) { body = {} } }
  try {
    freia(req, 's-' + (FREIO[acao] ? acao : 'outra'), FREIO[acao] || 60, 600e3);
    if (acao === 'sv' && body && body.op === 'comeca') freia(req, 's-comeca', 60, 600e3);
    const out = await handle(acao, body || {}, rede(req));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(out);
  } catch (e) {
    await require('./_erros').doServidor(req, e, 'salas');
    res.setHeader('Cache-Control', 'no-store');
    res.status(e.status || 500).json(Object.assign({ erro: e.message || 'Erro' }, e.estado !== undefined ? { estado: e.estado } : {}, e.senha ? { senha: true } : {}));
  }
};
module.exports._handle = handle;
