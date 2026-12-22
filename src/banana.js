// Curva banana: curvas S do mais cedo e do mais tarde possível, com o realizado e a tendência comparados.
// Também dá as datas mais cedo / mais tarde de cada atividade para a vista 3D do mais tarde possível.
import { schedule, fromMin } from './cpm.js';

export const BASES = { plano: 'Plano sem avanço (desde o início)', atual: 'Cronograma atual (a partir da data de status)' };
export const COR = { cedo: '#2563eb', tarde: '#d9480f', real: '#26262a', banana: 'rgba(37,99,235,.09)', grade: '#ececef', txt: '#6d6e71', hoje: '#EC008B' };
const DAY = 864e5;
const lin = (m, a, b) => m <= a ? 0 : m >= b ? 1 : (m - a) / Math.max(1, b - a);

// items: os itens do último CPM (cpmItems). base 'plano' recalcula o caminho crítico sem avanço, com as durações
// totais, desde o início do projeto; 'atual' usa as datas mais cedo e mais tarde do cronograma calculado na data de status.
export function calcBanana(items, { base = 'plano', lagCal = 'pred', statusMs, weight }) {
  if (!items?.length) return null;
  const tasks = new Map(); let finish;
  if (base === 'plano') {
    const durPlan = i => {
      const t = i.ref;
      if (i.actStart == null && i.actEnd == null) return i.dur;
      if (t.durTotal > 0) return t.durTotal;
      if (i.actEnd != null) return Math.max(0, i.cal.work(i.actStart ?? i.actEnd, i.actEnd));
      return Math.max(i.dur, t.dur0 || 0);
    };
    const cl = items.map(i => ({ id: i.id, dur: /Mile/i.test(i.type || '') ? 0 : durPlan(i), cal: i.cal, type: i.type, preds: i.preds, ref: i.ref }));
    let start = Infinity;
    for (const i of items) start = Math.min(start, i.actStart ?? i.actEnd ?? i.es);
    if (!isFinite(start)) return null;
    finish = schedule(cl, { start, lagCal }).finish;
    for (const c of cl) tasks.set(c.ref, { e0: +fromMin(c.es), e1: +fromMin(c.ef), l0: +fromMin(c.ls ?? c.es), l1: +fromMin(c.lf ?? c.ef), tf: c.tf });
  } else {
    finish = Math.max(...items.map(i => i.ef));
    for (const i of items) tasks.set(i.ref, { e0: +fromMin(i.es), e1: +fromMin(i.ef), l0: +fromMin(i.ls ?? i.es), l1: +fromMin(i.lf ?? i.ef), tf: i.tf });
  }
  // curvas: peso por custo (se houver orçamento) ou duração; marcos não pesam
  const sd = statusMs ?? Date.now(), cut = base === 'atual' ? sd : -Infinity;
  const rows = [];
  for (const i of items) {
    const t = i.ref, d = tasks.get(t); if (!d || /Mile/i.test(t.type || '')) continue;
    const w = weight(t); if (!(w > 0)) continue;
    const p = Math.min(100, t.pctEff || 0) / 100;
    const as = i.actStart != null ? +fromMin(i.actStart) : null, ae = i.actEnd != null ? +fromMin(i.actEnd) : null;
    rows.push({ t, w, p, as, ae, ...d, f0: +fromMin(i.es), f1: +fromMin(i.ef) });
  }
  const W = rows.reduce((a, r) => a + r.w, 0) || 1;
  const realOf = (r, m) => { // fração realizada na data m (até a data de status)
    if (r.as == null) return r.p > 0 && m >= sd ? r.p : 0;
    if (r.ae != null) return r.ae > r.as ? lin(m, r.as, r.ae) : m >= r.ae ? 1 : 0;
    return sd > r.as ? r.p * lin(m, r.as, sd) : m >= r.as ? r.p : 0;
  };
  const planOf = (r, m, a, b) => m <= cut ? realOf(r, m) : base === 'atual' ? r.p + (1 - r.p) * lin(m, Math.max(a, cut), b) : (b > a ? lin(m, a, b) : m >= b ? 1 : 0);
  const at = m => {
    let e = 0, l = 0, re = 0, f = 0;
    for (const r of rows) {
      e += r.w * planOf(r, m, r.e0, r.e1); l += r.w * planOf(r, m, r.l0, r.l1);
      if (m <= sd) re += r.w * realOf(r, m);
      f += r.w * (r.p >= 1 ? 1 : r.p + (1 - r.p) * lin(m, Math.max(r.f0, sd), r.f1)); // tendência: o que falta pelo cronograma atual
    }
    return { m, cedo: e / W, tarde: l / W, real: m <= sd ? re / W : null, tend: m >= sd ? f / W : null };
  };
  let t0 = Infinity, t1 = -Infinity;
  for (const r of rows) { t0 = Math.min(t0, r.e0, r.as ?? Infinity); t1 = Math.max(t1, r.l1, r.e1, r.f1, r.ae ?? -Infinity); }
  if (!isFinite(t0)) return { tasks, finish, rows, pts: [], ind: null, base };
  const step = Math.max(DAY, Math.ceil((t1 - t0) / 360 / DAY) * DAY), pts = [];
  for (let m = t0; m < t1 + step; m += step) pts.push(at(Math.min(m, t1)));
  if (sd > t0 && sd < t1) { pts.push(at(sd)); pts.sort((a, b) => a.m - b.m); }
  const res = { tasks, finish, rows, pts, at, t0, t1, sd, base, W };
  res.ind = indicadores(res);
  return res;
}

// onde a curva c atinge o valor v (data), por interpolação
function quando(pts, c, v) {
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1][c], b = pts[i][c]; if (a == null || b == null) continue; if (b >= v - 1e-9) return b > a ? pts[i - 1].m + (pts[i].m - pts[i - 1].m) * Math.max(0, (v - a) / (b - a)) : pts[i].m; }
  return null;
}
function indicadores(r) {
  const { sd, t0, t1, pts } = r;
  if (!(sd > t0)) return { antes: true };
  const n = r.at(Math.min(sd, t1)), real = n.real ?? 0;
  const dCedo = quando(pts, 'cedo', real), dTarde = quando(pts, 'tarde', real);
  const atrasoCedo = dCedo != null ? Math.round((sd - dCedo) / DAY) : null; // dias que o realizado está atrás do mais cedo
  const folgaTarde = dTarde != null ? Math.round((dTarde - sd) / DAY) : null; // dias de sobra até o mais tarde (negativo = atrás do mais tarde)
  const zona = real < n.tarde - 0.0005 ? 'abaixo' : real > n.cedo + 0.0005 ? 'acima' : 'dentro';
  return { data: sd, cedo: n.cedo, tarde: n.tarde, real, atrasoCedo, folgaTarde, zona };
}

// cada peça recebe as datas mais cedo (eStart/eEnd) e mais tarde (lStart/lEnd) das suas atividades
export function datasDasPecas(elements, res) {
  for (const el of elements) {
    el.eStart = el.eEnd = el.lStart = el.lEnd = null;
    if (!res || !el.tasksAll?.length) continue;
    let e0 = Infinity, e1 = -Infinity, l0 = Infinity, l1 = -Infinity;
    for (const t of el.tasksAll) { const d = res.tasks.get(t); if (!d) continue; e0 = Math.min(e0, d.e0); e1 = Math.max(e1, d.e1); l0 = Math.min(l0, d.l0); l1 = Math.max(l1, d.l1); }
    if (isFinite(e0)) { el.eStart = new Date(e0); el.eEnd = new Date(e1); el.lStart = new Date(l0); el.lEnd = new Date(l1); }
  }
}

// comparação do realizado de uma peça com o mais cedo e o mais tarde na data (posições 0 antes, 1 em execução, 2 concluída)
export function situacaoBanana(real, cedo, tarde) {
  if (real < tarde) return 'atras';  // devia já ter avançado até pelo mais tarde: atraso que empurra o término
  if (real < cedo) return 'folga';   // atrás do mais cedo, mas dentro da folga
  if (real > 0) return 'emdia';      // executado em dia (ou adiantado) em relação ao mais cedo
  return '';
}
export const SIT = {
  atras: ['Atrás do mais tarde (empurra o término)', '#dc2626'],
  folga: ['Atrás do mais cedo, dentro da folga', '#f59e0b'],
  emdia: ['Em dia com o mais cedo', '#16a34a']
};

const fmtD = ms => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: '2-digit' });
const pc = v => v == null ? '—' : (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

// desenha o gráfico no canvas; cur = data da simulação (linha vertical); hover = x do mouse (px CSS) ou null
export function drawBanana(cv, r, { cur, hover } = {}) {
  const k = devicePixelRatio || 1, W = cv.width = Math.max(1, cv.clientWidth * k), H = cv.height = Math.max(1, cv.clientHeight * k), g = cv.getContext('2d');
  g.clearRect(0, 0, W, H); g.font = `${11 * k}px Segoe UI, system-ui, sans-serif`;
  const L = 44 * k, R = W - 96 * k, T = 26 * k, B = H - 24 * k;
  cv._geo = null;
  if (!r?.pts?.length) { g.fillStyle = COR.txt; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(r ? 'Nenhuma atividade com duração ou custo para montar as curvas' : 'Abra um cronograma para ver a curva banana', W / 2, H / 2); return; }
  const { t0, t1, pts, sd } = r, X = m => L + (R - L) * (m - t0) / Math.max(1, t1 - t0), Y = v => B - (B - T) * v;
  cv._geo = { L: L / k, R: R / k, t0, t1 };
  // grade
  g.strokeStyle = COR.grade; g.lineWidth = k; g.fillStyle = COR.txt; g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let v = 0; v <= 1.001; v += 0.25) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.fillText(Math.round(v * 100) + '%', L - 6 * k, Y(v)); }
  g.textAlign = 'center'; g.textBaseline = 'top';
  const nx = Math.max(2, Math.min(8, Math.floor((R - L) / (90 * k))));
  for (let i = 0; i <= nx; i++) { const m = t0 + (t1 - t0) * i / nx; g.fillText(new Date(m).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }), X(m), B + 6 * k); }
  // banana (área entre o mais cedo e o mais tarde)
  g.fillStyle = COR.banana; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p.m), Y(p.cedo)) : g.moveTo(X(p.m), Y(p.cedo)));
  for (let i = pts.length - 1; i >= 0; i--) g.lineTo(X(pts[i].m), Y(pts[i].tarde)); g.closePath(); g.fill();
  const curve = (c, cor, w, dash) => { g.strokeStyle = cor; g.lineWidth = w * k; g.setLineDash(dash ? dash.map(x => x * k) : []); g.lineJoin = 'round'; g.beginPath(); let on = false; for (const p of pts) { if (p[c] == null) continue; on ? g.lineTo(X(p.m), Y(p[c])) : g.moveTo(X(p.m), Y(p[c])); on = true; } g.stroke(); g.setLineDash([]); };
  curve('cedo', COR.cedo, 2); curve('tarde', COR.tarde, 2); curve('tend', COR.real, 1.5, [5, 4]); curve('real', COR.real, 2.5);
  // rótulos diretos no fim de cada curva (afastados para não se sobreporem)
  const last = c => { for (let i = pts.length - 1; i >= 0; i--) if (pts[i][c] != null) return pts[i]; };
  const labs = [['Mais cedo', 'cedo', COR.cedo], ['Mais tarde', 'tarde', COR.tarde], ['Tendência', 'tend', COR.real]].map(([n, c, cor]) => { const p = last(c); return p && { n, cor, y: Y(p[c]), x: X(p.m) }; }).filter(Boolean);
  const pr = last('real'); if (pr && pr.m < t1) labs.push({ n: 'Realizado ' + pc(pr.real), cor: COR.real, y: Y(pr.real), x: X(pr.m), dentro: true });
  labs.filter(l => !l.dentro).sort((a, b) => a.y - b.y).forEach((l, i, a) => { if (i && l.y - a[i - 1].y < 13 * k) l.y = a[i - 1].y + 13 * k; });
  g.textBaseline = 'middle';
  for (const l of labs) { g.fillStyle = l.cor; g.beginPath(); g.arc(l.dentro ? l.x : R + 8 * k, l.dentro ? l.y : l.y, 3 * k, 0, 7); g.fill(); g.fillStyle = '#26262a'; g.textAlign = 'left';
    if (l.dentro) { g.textAlign = 'right'; g.fillText(l.n, l.x - 7 * k, l.y - 10 * k); } else g.fillText(l.n, R + 14 * k, l.y); }
  // data de status e data da simulação
  const vline = (m, cor, txt, dash) => { if (!(m >= t0 && m <= t1)) return; g.strokeStyle = cor; g.lineWidth = k; g.setLineDash(dash ? [3 * k, 3 * k] : []); g.beginPath(); g.moveTo(X(m), T - 4 * k); g.lineTo(X(m), B); g.stroke(); g.setLineDash([]); g.fillStyle = cor; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(txt, Math.min(R - 30 * k, Math.max(L + 30 * k, X(m))), T - 6 * k); };
  vline(sd, COR.real, 'status ' + fmtD(sd), true);
  if (cur && Math.abs(cur - sd) > (t1 - t0) / 200) vline(cur, COR.hoje, 'simulação ' + fmtD(cur));
  // passar o mouse: linha e valores
  if (hover != null) {
    const m = t0 + (t1 - t0) * (hover * k - L) / (R - L); if (m < t0 || m > t1) return;
    const p = r.at(m), x = X(m);
    g.strokeStyle = '#9a9aa2'; g.lineWidth = k; g.beginPath(); g.moveTo(x, T); g.lineTo(x, B); g.stroke();
    const lines = [[fmtD(m), null], ['Mais cedo ' + pc(p.cedo), COR.cedo], ['Mais tarde ' + pc(p.tarde), COR.tarde]];
    if (p.real != null) lines.push(['Realizado ' + pc(p.real), COR.real]); if (p.tend != null && m > sd) lines.push(['Tendência ' + pc(p.tend), COR.real]);
    for (const [c, cor] of [['cedo', COR.cedo], ['tarde', COR.tarde], ['real', COR.real], ['tend', COR.real]]) if (p[c] != null && (c !== 'tend' || m > sd)) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, Y(p[c]), 5 * k, 0, 7); g.fill(); g.fillStyle = cor; g.beginPath(); g.arc(x, Y(p[c]), 3.5 * k, 0, 7); g.fill(); }
    const bw = 150 * k, bh = (lines.length * 15 + 8) * k, bx = x + 10 * k + bw > R ? x - 10 * k - bw : x + 10 * k, by = T + 4 * k;
    g.fillStyle = 'rgba(255,255,255,.96)'; g.strokeStyle = '#d4d4d8'; g.fillRect(bx, by, bw, bh); g.strokeRect(bx, by, bw, bh);
    g.textAlign = 'left'; g.textBaseline = 'top';
    lines.forEach(([s, cor], i) => { const y = by + (5 + i * 15) * k; if (cor) { g.fillStyle = cor; g.fillRect(bx + 8 * k, y + 4 * k, 8 * k, 3 * k); } g.fillStyle = '#26262a'; g.font = `${i ? '' : 'bold '}${11 * k}px Segoe UI, system-ui, sans-serif`; g.fillText(s, bx + (cor ? 22 : 8) * k, y); });
  }
}

// texto curto da situação na data de status
export function resumo(ind) {
  if (!ind) return '';
  if (ind.antes) return 'A data de status é anterior ao início do projeto: ainda não há realizado para comparar.';
  const d = n => `${Math.abs(n)} dia${Math.abs(n) === 1 ? '' : 's'}`;
  const z = ind.zona === 'abaixo' ? `<b class="bz-atras">Abaixo do mais tarde</b>: o realizado está ${ind.folgaTarde != null ? d(ind.folgaTarde) + ' ' : ''}atrás do mais tarde possível, então o término já está ameaçado.`
    : ind.zona === 'acima' ? '<b class="bz-emdia">Acima do mais cedo</b>: o realizado está adiantado em relação ao plano mais cedo.'
      : `<b class="bz-folga">Dentro da banana</b>: ${ind.atrasoCedo > 0 ? d(ind.atrasoCedo) + ' atrás do mais cedo' : 'em dia com o mais cedo'}${ind.folgaTarde != null ? ` e ${d(ind.folgaTarde)} à frente do mais tarde` : ''}.`;
  return z;
}

// planilha: curvas por semana
export function bananaSheet(r) {
  const rows = [], DAY7 = 7 * DAY;
  for (let m = r.t0; m < r.t1 + DAY7; m += DAY7) { const p = r.at(Math.min(m, r.t1)); rows.push([new Date(Math.min(m, r.t1)), p.cedo, p.tarde, p.real, p.tend]); }
  return {
    name: 'Curva banana', cols: [{ h: 'Semana', w: 12, t: 'd' }, { h: 'Mais cedo', w: 14, t: 'pct' }, { h: 'Mais tarde', w: 14, t: 'pct' }, { h: 'Realizado', w: 14, t: 'pct' }, { h: 'Tendência', w: 14, t: 'pct' }],
    rows
  };
}
export const fmtPct = pc, fmtData = fmtD;
