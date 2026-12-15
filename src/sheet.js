// Leitura de planilhas sem biblioteca externa: CSV (ponto e vírgula, vírgula ou tabulação) e XLSX
// (a primeira aba; o XLSX é um ZIP de XMLs, aberto com o DecompressionStream do próprio navegador).
export function readCsv(txt) {
  txt = txt.replace(/^﻿/, '');
  const first = txt.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].sort((x, y) => first.split(y).length - first.split(x).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function unzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
  let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('arquivo XLSX inválido');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const files = new Map();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    files.set(name, { method, csize, off });
    p += 46 + nl + xl + cl;
  }
  return async name => {
    const f = files.get(name); if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), data = u8.subarray(start, start + f.csize);
    if (f.method === 0) return dec.decode(data);
    const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(s).text();
  };
}
const xmlDoc = t => new DOMParser().parseFromString(t, 'application/xml');
const colIdx = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
export async function readXlsx(buf) {
  const get = await unzip(buf);
  const ss = [];
  const sst = await get('xl/sharedStrings.xml');
  if (sst) for (const si of xmlDoc(sst).getElementsByTagName('si')) ss.push([...si.getElementsByTagName('t')].map(t => t.textContent).join(''));
  // abas na ordem do workbook (nome e caminho); ocultas ficam de fora
  const wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels'), out = [];
  const relMap = new Map(rels ? [...xmlDoc(rels).getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]) : []);
  const sheets = wb ? [...xmlDoc(wb).getElementsByTagName('sheet')].filter(sh => sh.getAttribute('state') !== 'hidden' && sh.getAttribute('state') !== 'veryHidden') : [];
  const list = sheets.length ? sheets.map(sh => { const t = relMap.get(sh.getAttribute('r:id')) || ''; return { name: sh.getAttribute('name'), path: t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '') }; }) : [{ name: 'Planilha1', path: 'xl/worksheets/sheet1.xml' }];
  for (const sh of list) { const x = await get(sh.path); if (x) out.push({ name: sh.name, rows: sheetRows(x, ss) }); }
  if (!out.length) throw new Error('planilha vazia');
  return out;
}
function sheetRows(sheet, ss) {
  const rows = [];
  for (const r of xmlDoc(sheet).getElementsByTagName('row')) {
    const ri = (+r.getAttribute('r') || rows.length + 1) - 1, row = rows[ri] = [];
    for (const c of r.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const val = t === 's' ? ss[+v] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : t === 'b' ? (v === '1' ? 'VERDADEIRO' : 'FALSO') : v === '' ? '' : t === 'str' || t === 'e' ? v : +v;
      row[colIdx(c.getAttribute('r') || '')] = val;
    }
  }
  for (let i = 0; i < rows.length; i++) rows[i] = Array.from(rows[i] || [], x => x ?? '');
  return rows;
}

// número em formato brasileiro ou internacional: "1.234,56", "1234.56", "R$ 10,00"
export function toNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[R$\s %]/g, ''); if (!s) return NaN;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return +s.replace(/\./g, ''); // 1.234 = mil duzentos e trinta e quatro
  if (/,\d*$/.test(s) || (s.includes(',') && s.includes('.') && s.lastIndexOf(',') > s.lastIndexOf('.'))) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return +s;
}
