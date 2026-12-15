// Histograma de recursos: distribui a quantidade de cada atribuição pelo tempo de trabalho da atividade
// (calendário dela) e soma por semana ou mês. Realizado até a data de status, previsto depois, e a
// mesma quantidade espalhada nas datas da linha de base para comparar (curva S).
import { fromMin } from './cpm.js';

export const unitOf = r => r ? r.unit || (r.type === 'mat' ? 'un' : 'h') : '';
export const TIPO = { labor: 'Mão de obra', equip: 'Equipamentos', mat: 'Materiais' };

// árvore de recursos (pais do P6) com contagem; um nó pai soma os filhos de mesma unidade
export function resourceTree(resources, tasks) {
  const used = new Map();
  for (const t of tasks) for (const a of t.rsrc || []) used.set(a.r, (used.get(a.r) || 0) + a.plan);
  const nodes = new Map([...resources.values()].map(r => [r.id, { ...r, kids: [], used: used.get(r.id) || 0 }]));
  const roots = [];
  for (const n of nodes.values()) (nodes.get(n.parent)?.kids || roots).push(n);
  const prune = list => list.filter(n => { n.kids = prune(n.kids); return n.used || n.kids.length; });
  const out = prune(roots);
  const sortR = l => { l.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')); l.forEach(n => sortR(n.kids)); };
  sortR(out);
  return { roots: out, nodes };
}
// ids das folhas debaixo de um nó (ele incluído), só as que têm a mesma unidade
export function leavesOf(node) {
  const out = new Set(), u = new Set();
  const walk = n => { if (n.used) { out.add(n.id); u.add(unitOf(n)); } n.kids.forEach(walk); };
  walk(node);
  return { ids: out, units: [...u] };
}

function periods(a, b, kind) { // minutos "ingênuos"; semanas de segunda a domingo
  const d = new Date(a * 60000), out = [];
  let s = kind === 'month' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  s /= 60000;
  while (s < b && out.length < 5000) {
    const x = new Date(s * 60000);
    const e = (kind === 'month' ? Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1) : Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() + 7)) / 60000;
    out.push({ s, e, act: 0, rem: 0, base: 0 });
    s = e;
  }
  return out;
}
function spread(B, cal, a, b, qty, key) {
  if (!qty || a == null || b == null || !B.length) return;
  let i = Math.max(0, B.findIndex(p => p.e > a));
  if (B[i].s > b) return;
  const W = b > a ? cal.work(a, b) : 0;
  if (!(W > 0)) { const p = B.find(p => p.e > a) || B.at(-1); p[key] += qty; return; }
  for (; i < B.length && B[i].s < b; i++) {
    const w = cal.work(Math.max(a, B[i].s), Math.min(b, B[i].e));
    if (w > 0) B[i][key] += qty * w / W;
  }
}

// tasks: atividades com _cal, _es, _ef, _dur (restante), done, active, pctEff, code, rsrc
// base: {code: [ini, fim]} em minutos ou null; filter(t) escolhe as atividades
export function computeHisto({ tasks, ids, kind, statusMin, base, filter, from, to }) {
  const B = periods(from, to, kind);
  let tot = { act: 0, rem: 0, base: 0 };
  for (const t of tasks) {
    if (!t.rsrc || !t._cal || (filter && !filter(t))) continue;
    let plan = 0, act = 0;
    for (const a of t.rsrc) {
      if (!ids.has(a.r)) continue;
      plan += a.plan;
      // o P6 nem sempre grava quantidade real: usa a do arquivo, senão o % físico
      act += t.edited || !(a.act > 0) ? a.plan * (t.done ? 1 : (t.pctEff || 0) / 100) : a.act;
    }
    if (!plan) continue;
    act = Math.min(act, plan); const rem = plan - act;
    if (t.done) spread(B, t._cal, t._es, t._ef, act, 'act');
    else if (t.active) { spread(B, t._cal, t._es, Math.max(t._es, statusMin), act, 'act'); spread(B, t._cal, t._cal.sub(t._ef, t._dur), t._ef, rem, 'rem'); }
    else spread(B, t._cal, t._es, t._ef, plan, 'rem');
    const bd = base && base[t.code];
    if (bd) spread(B, t._cal, bd[0], bd[1], plan, 'base');
    tot.act += act; tot.rem += rem; if (bd) tot.base += plan;
  }
  let ca = 0, cb = 0;
  for (const p of B) { ca += p.act + p.rem; cb += p.base; p.cum = ca; p.cumBase = cb; }
  return { B, tot };
}

const C = { act: '#4D4D4F', rem: '#EC008B', base: '#6b6b73', grid: '#eeeef1', txt: '#6D6E71', now: '#EC008B', dd: '#26262a' };
const nf = (v, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
const nu = (v, unit, d = 0) => unit === 'R$' ? 'R$ ' + nf(v, unit === 'R$' ? 0 : d) : nf(v, d) + ' ' + unit;
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const fmtPer = (p, kind) => { const d = new Date(p.s * 60000); return kind === 'month' ? MES[d.getUTCMonth()] + '/' + String(d.getUTCFullYear()).slice(2) : d.toISOString().slice(8, 10) + '/' + d.toISOString().slice(5, 7) + '/' + String(d.getUTCFullYear()).slice(2); };

// desenha no canvas; devolve a função que acha o período sob o ponto x
export function drawHisto(cv, H, { kind, unit, curMin, statusMin, showCum, showBase, hover }) {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.font = '11px Segoe UI, system-ui, sans-serif';
  const B = H ? H.B : [];
  if (!B.length || !(H.tot.act + H.tot.rem + H.tot.base)) { g.fillStyle = C.txt; g.fillText('Escolha um recurso à esquerda. Nenhuma quantidade para mostrar.', 16, 24); return () => -1; }
  const L = 64, R = showCum || showBase ? 70 : 14, T = 14, Bm = 34, pw = w - L - R, ph = h - T - Bm;
  const maxV = Math.max(...B.map(p => Math.max(p.act + p.rem, showBase ? p.base : 0))) || 1;
  const maxC = Math.max(B.at(-1).cum, showBase ? B.at(-1).cumBase : 0) || 1;
  const nice = v => { const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
  const stepV = nice(maxV / 4), topV = Math.ceil(maxV / stepV) * stepV;
  const bw = pw / B.length, x0 = L, xOf = m => x0 + (m - B[0].s) / (B.at(-1).e - B[0].s) * pw;
  const yOf = v => T + ph - v / topV * ph, yC = v => T + ph - v / maxC * ph;
  // grade e eixo da esquerda
  g.strokeStyle = C.grid; g.fillStyle = C.txt; g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let v = 0; v <= topV + 1e-9; v += stepV) { const y = Math.round(yOf(v)) + .5; g.beginPath(); g.moveTo(L, y); g.lineTo(L + pw, y); g.stroke(); g.fillText(nf(v), L - 6, y); }
  g.save(); g.translate(12, T + ph / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(unit + (kind === 'month' ? ' por mês' : ' por semana'), 0, 0); g.restore();
  // barras: realizado embaixo, previsto em cima
  const gap = bw > 6 ? Math.min(3, bw * .2) : 0;
  B.forEach((p, i) => {
    const x = x0 + i * bw + gap / 2, ww = Math.max(1, bw - gap);
    if (p.act) { g.fillStyle = C.act; g.fillRect(x, yOf(p.act), ww, ph + T - yOf(p.act)); }
    if (p.rem) { g.fillStyle = C.rem; g.fillRect(x, yOf(p.act + p.rem), ww, yOf(p.act) - yOf(p.act + p.rem)); }
    if (showBase && p.base) { const y = Math.round(yOf(p.base)); g.fillStyle = '#fff'; g.fillRect(x, y - 2, ww, 4); g.fillStyle = '#26262a'; g.fillRect(x, y - 1, ww, 2); }
    if (i === hover) { g.fillStyle = '#0000000f'; g.fillRect(x0 + i * bw, T, bw, ph); }
  });
  // eixo do tempo
  g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = C.txt; g.strokeStyle = '#c9c9d1';
  g.beginPath(); g.moveTo(L, T + ph + .5); g.lineTo(L + pw, T + ph + .5); g.stroke();
  let last = -1e9;
  B.forEach((p, i) => {
    const d = new Date(p.s * 60000), yr = d.getUTCMonth() === 0 && (kind === 'month' || d.getUTCDate() <= 7);
    const lab = kind === 'month' ? (yr ? String(d.getUTCFullYear()) : MES[d.getUTCMonth()]) : (d.getUTCDate() <= 7 ? (yr ? String(d.getUTCFullYear()) : MES[d.getUTCMonth()]) : '');
    const x = x0 + i * bw;
    if (!lab || x - last < (yr ? 30 : 34)) return;
    g.fillStyle = yr ? '#26262a' : C.txt; g.fillText(lab, x + 2, T + ph + 6); last = x;
    g.strokeStyle = yr ? '#dcdce2' : C.grid; g.beginPath(); g.moveTo(Math.round(x) + .5, T); g.lineTo(Math.round(x) + .5, T + ph); g.stroke();
  });
  // curvas acumuladas (eixo da direita, em % do total)
  const curve = (key, color, dash) => { g.strokeStyle = color; g.lineWidth = 2; g.setLineDash(dash); g.beginPath(); g.moveTo(x0, yC(0)); B.forEach((p, i) => g.lineTo(x0 + (i + 1) * bw, yC(p[key]))); g.stroke(); g.setLineDash([]); g.lineWidth = 1; };
  if (showBase && H.tot.base) curve('cumBase', C.base, [6, 4]);
  if (showCum) curve('cum', C.rem, []);
  if (showCum || showBase) {
    g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = C.txt;
    for (let k = 0; k <= 4; k++) g.fillText(nf(maxC * k / 4 / 1, 0), L + pw + 6, yC(maxC * k / 4));
    g.save(); g.translate(w - 8, T + ph / 2); g.rotate(Math.PI / 2); g.textAlign = 'center'; g.fillText('acumulado (' + unit + ')', 0, 0); g.restore();
  }
  // data de status e data da simulação
  const vline = (m, color, dash, lab) => {
    if (m == null || m < B[0].s || m > B.at(-1).e) return;
    const x = Math.round(xOf(m)) + .5; g.strokeStyle = color; g.setLineDash(dash); g.beginPath(); g.moveTo(x, T); g.lineTo(x, T + ph); g.stroke(); g.setLineDash([]);
    if (lab) { g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(lab, x + 3, T); }
  };
  vline(statusMin, C.dd, [4, 3], 'data de status');
  vline(curMin, C.now, [], '');
  // dica do período sob o mouse
  if (hover >= 0 && B[hover]) {
    const p = B[hover], lines = [fmtPer(p, kind) + (kind === 'week' ? ' (semana)' : ''), 'Realizado: ' + nu(p.act, unit, 1), 'Previsto: ' + nu(p.rem, unit, 1)];
    if (showBase && H.tot.base) lines.push('Linha de base: ' + nu(p.base, unit, 1));
    lines.push('Acumulado: ' + nu(p.cum, unit) + (showBase && H.tot.base ? ' (LB ' + nf(p.cumBase, 0) + ')' : ''));
    const tw = Math.max(...lines.map(s => g.measureText(s).width)) + 16, th = lines.length * 15 + 8;
    let tx = x0 + (hover + 1) * bw + 8; if (tx + tw > w - 4) tx = x0 + hover * bw - tw - 8;
    g.fillStyle = '#fffffff2'; g.strokeStyle = '#d8d8de'; g.fillRect(tx, T + 6, tw, th); g.strokeRect(tx + .5, T + 6.5, tw, th);
    g.fillStyle = '#26262a'; g.textAlign = 'left'; g.textBaseline = 'top'; lines.forEach((s, k) => g.fillText(s, tx + 8, T + 10 + k * 15));
  }
  return x => { const i = Math.floor((x - x0) / bw); return x >= x0 && i < B.length ? i : -1; };
}

// CSV para Excel em português (ponto e vírgula, vírgula decimal)
export function histoCsv(H, { kind, unit, name }) {
  const n = v => (Math.round(v * 100) / 100).toString().replace('.', ',');
  const d = m => fromMin(m).toLocaleDateString('pt-BR');
  const rows = [['Recurso', name], ['Unidade', unit], [], ['Início do período', 'Fim do período', 'Realizado', 'Previsto', 'Total', 'Acumulado', 'Linha de base', 'Acumulado linha de base']];
  for (const p of H.B) rows.push([d(p.s), d(p.e - 1), n(p.act), n(p.rem), n(p.act + p.rem), n(p.cum), n(p.base), n(p.cumBase)]);
  return '﻿' + rows.map(r => r.map(c => /[;"\n]/.test(c) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(';')).join('\r\n');
}
