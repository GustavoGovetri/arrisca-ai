// Link do resultado do Desafio: /d/43-rr (número do dia e, em base 36, os 10 acertos e erros). O vercel.json traz para cá.
// Responde o próprio jogo com o título e a foto do resultado, sem desvio e sem "?": com eles o WhatsApp mostrava a foto de sempre do site.
// /d/43-rr.png é a foto, montada com as peças do _resultado_desenho.js.
const fs = require('fs'), path = require('path');
const zlib = require('zlib');
const { mapa, dados } = require('./_resultado_desenho.js');
const SITE = 'https://arriscaai.com.br', L = 1200, A = 630, INICIO = Date.parse('2026-11-21T12:00:00Z');
let PECAS = null, PAGINA = null;
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });

function le(r) { // '43-rr' → { n: 43, certas: [true, …] }; só dias que já existem
  const m = /^(\d{1,4})[.-]([0-9a-z]{1,2})$/.exec(String(r || '')); if (!m) return null;
  const n = +m[1], v = parseInt(m[2], 36), hoje = Math.floor((Date.now() - INICIO) / 864e5) + 2;
  return n >= 1 && n <= hoje && v < 1024 ? { n, certas: [...v.toString(2).padStart(10, '0')].map(b => b === '1') } : null;
}
function parte(tipo, d) {
  const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length, 0); b.write(tipo, 4, 'latin1'); d.copy(b, 8);
  let c = 0xffffffff; for (let i = 4; i < d.length + 8; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  b.writeUInt32BE((c ^ 0xffffffff) >>> 0, d.length + 8); return b;
}
function foto({ n, certas }) {
  PECAS = PECAS || zlib.gunzipSync(Buffer.from(dados, 'base64'));
  const t = Buffer.alloc((L * 3 + 1) * A); // cada linha do PNG começa com um zero (sem filtro)
  for (let y = 0; y < A; y++) PECAS.copy(t, y * (L * 3 + 1) + 1, y * L * 3, (y + 1) * L * 3);
  const poe = (p, X, Y) => {
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const o = p.o + (y * p.w + x) * 4, a = PECAS[o + 3]; if (!a) continue;
      const q = (Y + y) * (L * 3 + 1) + 1 + (X + x) * 3;
      for (let k = 0; k < 3; k++) t[q + k] = (PECAS[o + k] * a + t[q + k] * (255 - a) + 127) / 255;
    }
  };
  let X = mapa.n0.x; for (const d of String(n)) { poe(mapa['n' + d], Math.round(X), mapa.n0.y); X += mapa['n' + d].anda; }
  const pl = mapa['p' + certas.filter(Boolean).length]; poe(pl, pl.x, pl.y);
  certas.forEach((ok, i) => { const p = ok ? mapa.ok : mapa.x; poe(p, p.x + i % 5 * p.passo[0], p.y + (i > 4 ? p.passo[1] : 0)); });
  const cab = Buffer.alloc(13); cab.writeUInt32BE(L, 0); cab.writeUInt32BE(A, 4); cab[8] = 8; cab[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parte('IHDR', cab), parte('IDAT', zlib.deflateSync(t, { level: 9 })), parte('IEND', Buffer.alloc(0))]);
}
function pagina(r, d) { // o próprio jogo, com o título e a foto do resultado; a primeira linha troca o endereço por /?desafio, que abre o Desafio
  const q = d.certas.filter(Boolean).length, troca = (t, nome, v) => t.replace(new RegExp('(<meta property="' + nome + '" content=")[^"]*'), (_, a) => a + v);
  let t = PAGINA = PAGINA || fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  t = troca(t, 'og:title', `${q} de 10 no Desafio do dia nº ${d.n}`);
  t = troca(t, 'og:description', 'Dez perguntas por dia, as mesmas para todo mundo. Toque e tente também.');
  t = troca(t, 'og:image', `${SITE}/d/${r}.png`);
  t = troca(t, 'og:image:alt', 'O placar do Desafio do dia');
  return t.replace('<meta property="og:type"', () => `<meta property="og:url" content="${SITE}/d/${r}">\n<meta property="og:type"`)
    .replace('<meta name="viewport"', () => '<script>history.replaceState(null,"","/?desafio")</script>\n<meta name="viewport"');
}
module.exports = (req, res) => {
  const q = req.query || {}, r = String(q.img || q.r || ''), d = le(r);
  const jogo = () => { res.statusCode = 302; res.setHeader('Location', '/?desafio'); res.end(); };
  if (!d) return jogo();
  let corpo; try { corpo = q.img ? foto(d) : pagina(r, d); } catch (e) { console.error('resultado:', e && e.message); return jogo(); }
  res.setHeader('Cache-Control', q.img ? 'public, max-age=86400, s-maxage=31536000' : 'public, max-age=0, s-maxage=86400');
  res.setHeader('Content-Type', q.img ? 'image/png' : 'text/html; charset=utf-8');
  res.statusCode = 200; res.end(corpo);
};
