// Gerador de PDF mínimo, sem biblioteca: Helvetica/Helvetica-Bold (WinAnsi, acentos do português), retângulos, linhas e imagens JPEG.
// Coordenadas em pontos, com origem no canto SUPERIOR esquerdo (convertidas para o PDF).

const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, '·': 0xB7 };
const BASE = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
function charW(ch) {
  const c = ch.charCodeAt(0);
  if (c >= 32 && c < 127) return W[c - 32];
  const b = BASE(ch); if (b && b !== ch && b.charCodeAt(0) < 127) return W[b.charCodeAt(0) - 32];
  return 556;
}
export const textWidth = (s, size, bold) => [...String(s)].reduce((a, ch) => a + charW(ch), 0) * size / 1000 * (bold ? 1.07 : 1);
const toWin = s => [...String(s)].map(ch => { const c = ch.charCodeAt(0); if (c < 256) return ch; if (WIN[ch]) return String.fromCharCode(WIN[ch]); const b = BASE(ch); return b.length === 1 && b.charCodeAt(0) < 128 ? b : '?'; }).join('');
const esc = s => toWin(s).replace(/[\\()]/g, c => '\\' + c).replace(/[\r\n\t]/g, ' ');
const rgb = hex => { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => (v / 255).toFixed(3)).join(' '); };
const f2 = v => (Math.round(v * 100) / 100).toString();

export class Pdf {
  constructor(w = 842, h = 595) { this.w = w; this.h = h; this.pages = []; this.imgs = []; this.page(); }
  page() { this.cur = []; this.pages.push(this.cur); return this; }
  text(x, y, s, { size = 10, bold = false, color = '#222222', align = 'left', maxW } = {}) {
    s = String(s ?? '');
    if (maxW && textWidth(s, size, bold) > maxW) { while (s.length > 1 && textWidth(s + '…', size, bold) > maxW) s = s.slice(0, -1); s += '…'; }
    const tw = textWidth(s, size, bold), x0 = align === 'right' ? x - tw : align === 'center' ? x - tw / 2 : x;
    this.cur.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb(color)} rg ${f2(x0)} ${f2(this.h - y)} Td (${esc(s)}) Tj ET`);
    return tw;
  }
  rect(x, y, w, h, fill, stroke) {
    if (fill) this.cur.push(`${rgb(fill)} rg ${f2(x)} ${f2(this.h - y - h)} ${f2(w)} ${f2(h)} re f`);
    if (stroke) this.cur.push(`${rgb(stroke)} RG 0.5 w ${f2(x)} ${f2(this.h - y - h)} ${f2(w)} ${f2(h)} re S`);
  }
  line(x1, y1, x2, y2, color = '#cccccc', lw = 0.5) { this.cur.push(`${rgb(color)} RG ${lw} w ${f2(x1)} ${f2(this.h - y1)} m ${f2(x2)} ${f2(this.h - y2)} l S`); }
  // jpeg: Uint8Array de um JPEG; pw x ph = tamanho em pixels
  image(jpeg, pw, ph, x, y, w, h) {
    let i = this.imgs.findIndex(m => m.data === jpeg); if (i < 0) { this.imgs.push({ data: jpeg, pw, ph }); i = this.imgs.length - 1; }
    this.cur.push(`q ${f2(w)} 0 0 ${f2(h)} ${f2(x)} ${f2(this.h - y - h)} cm /Im${i} Do Q`);
  }
  output() {
    const chunks = [], offs = []; let len = 0;
    const push = s => { const b = typeof s === 'string' ? Uint8Array.from(s, c => c.charCodeAt(0) & 255) : s; chunks.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const nP = this.pages.length, nI = this.imgs.length, imgBase = 5, pageBase = imgBase + nI;
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${nP} /Kids [${this.pages.map((_, i) => `${pageBase + i * 2} 0 R`).join(' ')}] >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.imgs.forEach((m, i) => obj(imgBase + i, [`<< /Type /XObject /Subtype /Image /Width ${m.pw} /Height ${m.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.data.length} >>\nstream\n`, m.data, '\nendstream']));
    const xo = nI ? `/XObject << ${this.imgs.map((_, i) => `/Im${i} ${imgBase + i} 0 R`).join(' ')} >>` : '';
    this.pages.forEach((ops, i) => {
      const content = ops.join('\n');
      obj(pageBase + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.w} ${this.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xo} >> /Contents ${pageBase + i * 2 + 1} 0 R >>`);
      obj(pageBase + i * 2 + 1, [`<< /Length ${toWin(content).length} >>\nstream\n`, toWin(content), '\nendstream']);
    });
    const n = pageBase + nP * 2, xref = len;
    push(`xref\n0 ${n}\n0000000000 65535 f \n`);
    for (let i = 1; i < n; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    push(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
  }
}
