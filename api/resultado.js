// Foto do link do resultado do Desafio: /?desafio=43.rr (número do dia e, em base 36, os 10 acertos e erros).
// O vercel.json manda esse link para cá. Com r: a página com o título e o endereço da foto, que leva a pessoa para o jogo por script.
// Nada de separar robô de pessoa pelo nome nem de <meta refresh>: o WhatsApp ia parar na página do jogo e mostrava a foto de sempre.
// Com img: a foto, montada com as peças do _resultado_desenho.js.
const zlib = require('zlib');
const { mapa, dados } = require('./_resultado_desenho.js');
const SITE = 'https://arriscaai.com.br', L = 1200, A = 630, INICIO = Date.parse('2026-11-21T12:00:00Z');
let PECAS = null;
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });

function le(r) { // '43.rr' → { n: 43, certas: [true, …] }; só dias que já existem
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
function pagina(r, d) {
  const q = d.certas.filter(Boolean).length, tit = `${q} de 10 no Desafio do dia nº ${d.n}`, desc = 'Dez perguntas por dia, as mesmas para todo mundo. Toque e tente também.', img = `${SITE}/api/resultado?img=${r}`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${tit}</title><meta name="description" content="${desc}"><meta property="og:type" content="website"><meta property="og:site_name" content="Arrisca Aí"><meta property="og:locale" content="pt_BR"><meta property="og:title" content="${tit}"><meta property="og:description" content="${desc}"><meta property="og:image" content="${img}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="${L}"><meta property="og:image:height" content="${A}"><meta name="twitter:card" content="summary_large_image"><style>body{margin:0;background:#103A2A}a{display:block;padding:40vh 20px 0;text-align:center;font:700 20px sans-serif;color:#FFC93C}</style></head><body><script>location.replace("/?desafio")</script><noscript><a href="/?desafio">Jogar o Desafio do dia</a></noscript></body></html>`;
}
module.exports = (req, res) => {
  const q = req.query || {}, r = String(q.img || q.r || ''), d = le(r);
  if (!d) { res.statusCode = 302; res.setHeader('Location', '/?desafio'); return res.end(); }
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000');
  res.setHeader('Content-Type', q.img ? 'image/png' : 'text/html; charset=utf-8');
  res.statusCode = 200; res.end(q.img ? foto(d) : pagina(r, d));
};
