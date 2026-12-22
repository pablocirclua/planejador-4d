// Painéis do vídeo da simulação: histograma, curva S, cronograma e indicadores/recursos FV, mais a logo do usuário.
// Cada painel pode entrar ou sair do vídeo, ser arrastado e redimensionado na prévia do diálogo de vídeo.
// Posições em frações do quadro (0 a 1), então valem para qualquer resolução.

const DAY = 864e5;
const KEY = 'p4d-vpan-v1';
const MAG = '#EC008B', GRAF = '#26262a', SUAVE = '#6D6E71', LINHA = '#e6e6ea';
const SIT = { feita: '#16a34a', exec: '#f59e0b', futura: '#94a3b8' };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export const PAINEIS = [
  { id: 'fv', nome: 'Indicadores e recursos FV' },
  { id: 'crono', nome: 'Cronograma' },
  { id: 'curva', nome: 'Curva S' },
  { id: 'histo', nome: 'Histograma de recursos' },
];
const PADRAO = () => ({
  paineis: {
    fv: { on: true, x: 0.019, y: 0.205, w: 0.25, h: 0.33 },
    crono: { on: true, x: 0.019, y: 0.565, w: 0.4, h: 0.31 },
    curva: { on: true, x: 0.705, y: 0.19, w: 0.276, h: 0.33 },
    histo: { on: true, x: 0.705, y: 0.545, w: 0.276, h: 0.33 },
  },
  logo: { on: false, src: '', x: 0.62, y: 0.033, w: 0.12 },
  fvLogo: true,
});

const junta = s => { const d = PADRAO(); return s ? { ...d, ...s, paineis: Object.fromEntries(PAINEIS.map(p => [p.id, { ...d.paineis[p.id], ...(s.paineis?.[p.id] || {}) }])), logo: { ...d.logo, ...(s.logo || {}) } } : d; };
let st = (() => { try { return junta(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return junta(null); } })();
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* logo grande demais: fica só nesta sessão */ } }
export const getPanelState = () => st;
export function setPanelState(s) { if (!s) return; st = junta(s); save(); loadLogo(); }

let userLogo = null;
function loadLogo() {
  userLogo = null;
  if (!st.logo.src) return Promise.resolve();
  const im = new Image(); im.src = st.logo.src; userLogo = im;
  return im.decode().catch(() => { });
}
loadLogo();
export const panelsReady = () => loadLogo();

// ---------- dados: calculados uma vez por vídeo ----------
// d = { titulo, t0, t1, status, tarefas: [{ nome, codigo, s, e, bs, be, pct, w, marco, crit, ligada, rec: [{ nome, un, taxa, pessoas }] }],
//       histo: { nome, un, tipo, B: [{ s, e, act, rem, base }] } | null, fv: [[título, valor, detalhe]], construido(ms) -> 0..1, termino }
export function preparePanels(d) {
  const ts = d.tarefas.filter(t => t.s && t.e);
  const obras = ts.filter(t => !t.marco);
  let a = Infinity, b = -Infinity;
  for (const t of ts) { a = Math.min(a, t.s, t.bs || Infinity); b = Math.max(b, t.e, t.be || -Infinity); }
  if (!(b > a)) { a = d.t0; b = d.t1; }
  const W = obras.reduce((s, t) => s + t.w, 0) || 1;
  const lin = (m, s, e) => m <= s ? 0 : m >= e ? 1 : (m - s) / Math.max(1, e - s);
  const at = d.status || a;
  const prevSimples = m => obras.reduce((s, t) => s + t.w * lin(m, t.s, t.e), 0) / W;
  const temBase = obras.some(t => t.bs);
  const base = temBase ? m => obras.reduce((s, t) => s + t.w * (t.bs ? lin(m, t.bs, t.be) : lin(m, t.s, t.e)), 0) / W : null;
  const realNow = obras.reduce((s, t) => s + t.w * Math.min(1, (t.pct || 0) / 100), 0) / W;
  const temReal = realNow > 0 && !!d.status;
  // realizado até m (antes da data de status): o % de cada atividade espalhado entre o início dela e a data de status
  const realAt = m => obras.reduce((s, t) => { const p = Math.min(1, (t.pct || 0) / 100); if (!p) return s; const e = p >= 1 ? t.e : Math.max(t.s + 1, Math.min(t.e, at)); return s + t.w * p * lin(m, t.s, e); }, 0) / W;
  // depois da data de status: o que falta de cada atividade, entre a data de status e o término previsto
  const resto = m => obras.reduce((s, t) => { const p = Math.min(1, (t.pct || 0) / 100); return s + t.w * (p >= 1 ? 1 : p + (1 - p) * lin(m, Math.max(t.s, at), t.e)); }, 0) / W;
  const prevAt = temReal ? m => m <= at ? realAt(m) : resto(m) : prevSimples;
  const N = 160, amostra = f => Array.from({ length: N + 1 }, (_, i) => { const m = a + (b - a) * i / N; return [m, f(m)]; });
  const curva = { a, b, prev: amostra(prevAt), base: base ? amostra(base) : null, real: temReal ? { m: at, v: realNow } : null };
  const sorted = [...ts].sort((x, y) => x.s - y.s);
  const ligadas = sorted.filter(t => t.ligada);
  const histo = d.histo && d.histo.B.length ? d.histo : null;
  const crono = ligadas.length ? ligadas : sorted;
  // janela do cronograma: umas 8 durações típicas, entre 3 semanas e 1/4 da obra
  const durs = crono.filter(t => !t.marco).map(t => t.e - t.s).sort((x, y) => x - y), med = durs.length ? durs[durs.length >> 1] : 30 * DAY;
  const janela = Math.min(Math.max(med * 8, 21 * DAY), Math.max(21 * DAY, (b - a) / 4));
  return { d, curva, crono: sorted, histo, prevAt, a, b, todas: ts, janela };
}

// ---------- desenho ----------
const F = (px, wt = '') => `${wt} ${px}px "Segoe UI", system-ui, sans-serif`;
const pct = v => Math.round(v * 100) + '%';
const fdia = m => { const x = new Date(m); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`; };
const nf = (v, dd = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: dd });
function corta(g, s, maxW) { if (g.measureText(s).width <= maxW) return s; let lo = 0, hi = s.length; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (g.measureText(s.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1; } return s.slice(0, lo) + '…'; }
function cartao(g, x, y, w, h, k, titulo, sub) {
  g.fillStyle = 'rgba(255,255,255,.93)'; g.fillRect(x, y, w, h);
  g.fillStyle = MAG; g.fillRect(x, y, 4 * k, h);
  const p = 10 * k;
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = GRAF; g.font = F(14 * k, 600); g.fillText(corta(g, titulo, w - 2 * p), x + p + 2 * k, y + p + 12 * k);
  let top = y + p + 18 * k;
  if (sub) { g.fillStyle = SUAVE; g.font = F(11 * k); g.fillText(corta(g, sub, w - 2 * p), x + p + 2 * k, y + p + 28 * k); top += 12 * k; }
  return { x: x + p + 2 * k, y: top + 4 * k, w: w - 2 * p - 2 * k, h: y + h - p - top - 4 * k };
}
function rotulosTempo(g, x, y, w, a, b, k) { // marcas de mês/ano no eixo do tempo
  const span = b - a; if (!(span > 0)) return;
  const meses = span / (30.4 * DAY), passo = meses > 60 ? 12 : meses > 30 ? 6 : meses > 14 ? 3 : meses > 6 ? 2 : 1;
  const d = new Date(a); let c = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  g.font = F(10 * k); g.fillStyle = SUAVE; g.textAlign = 'center'; g.textBaseline = 'top';
  let ult = -1e9;
  while (+c < b) {
    if (c.getMonth() % passo === 0) {
      const px = x + (+c - a) / span * w, lab = c.getMonth() === 0 ? String(c.getFullYear()) : MES[c.getMonth()] + (passo >= 3 ? '/' + String(c.getFullYear()).slice(2) : '');
      if (px - ult > 34 * k) { g.fillText(lab, px, y); ult = px; }
    }
    c = new Date(c.getFullYear(), c.getMonth() + 1, 1);
  }
}
function linhaHoje(g, px, y0, y1, k) { g.strokeStyle = MAG; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(px, y0); g.lineTo(px, y1); g.stroke(); g.lineWidth = 1; }

function pHisto(g, r, k, P, cur) {
  const H = P.histo;
  const c = cartao(g, r.x, r.y, r.w, r.h, k, 'Histograma' + (H ? ' · ' + H.nome : ''), H ? `${H.un} por ${H.tipo === 'month' ? 'mês' : 'semana'}` : '');
  if (!H) { g.fillStyle = SUAVE; g.font = F(11 * k); g.fillText('Cronograma sem recursos atribuídos', c.x, c.y + 12 * k); return; }
  const lab = c.y; c.y += 14 * k; c.h -= 14 * k;
  const B = H.B, a = B[0].s, b = B.at(-1).e, ph = c.h - 16 * k, bw = c.w / B.length;
  const max = Math.max(...B.map(p => Math.max(p.act + p.rem, p.base || 0))) || 1;
  const yOf = v => c.y + ph - v / max * ph;
  let agora = null;
  B.forEach((p, i) => {
    const x = c.x + i * bw + (bw > 5 ? bw * 0.12 : 0), ww = Math.max(1, bw > 5 ? bw * 0.76 : bw), passou = p.s <= cur, v = p.act + p.rem;
    if (p.s <= cur && cur < p.e) agora = p;
    if (p.act) { g.fillStyle = passou ? '#4D4D4F' : '#c9c9cf'; g.fillRect(x, yOf(p.act), ww, c.y + ph - yOf(p.act)); }
    if (p.rem) { g.fillStyle = passou ? MAG : '#f5c6e0'; g.fillRect(x, yOf(v), ww, yOf(p.act) - yOf(v)); }
    if (p.base) { g.fillStyle = GRAF; g.fillRect(x, yOf(p.base) - k, ww, 1.6 * k); }
  });
  g.strokeStyle = '#c9c9d1'; g.beginPath(); g.moveTo(c.x, c.y + ph + .5); g.lineTo(c.x + c.w, c.y + ph + .5); g.stroke();
  rotulosTempo(g, c.x, c.y + ph + 3 * k, c.w, a, b, k);
  if (cur >= a && cur <= b) linhaHoje(g, c.x + (cur - a) / (b - a) * c.w, c.y, c.y + ph, k);
  g.textAlign = 'right'; g.textBaseline = 'top'; g.font = F(11 * k, 600); g.fillStyle = GRAF;
  g.fillText(agora ? `${H.tipo === 'month' ? 'No mês' : 'Na semana'}: ${nf(agora.act + agora.rem)} ${H.un}` : `máx. ${nf(max)} ${H.un}`, c.x + c.w, lab - 2 * k);
}

function pCurva(g, r, k, P, cur) {
  const C = P.curva, c = cartao(g, r.x, r.y, r.w, r.h, k, 'Curva S · avanço físico', C.base ? 'previsto x linha de base' : 'previsto pelo cronograma');
  const lab = c.y; c.y += 14 * k; c.h -= 14 * k;
  const L = 30 * k, ph = c.h - 16 * k, pw = c.w - L, x0 = c.x + L, span = C.b - C.a;
  const xOf = m => x0 + (m - C.a) / span * pw, yOf = v => c.y + ph - v * ph;
  g.font = F(10 * k); g.fillStyle = SUAVE; g.textAlign = 'right'; g.textBaseline = 'middle'; g.strokeStyle = LINHA;
  for (const v of [0, 0.5, 1]) { const y = yOf(v); g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + pw, y); g.stroke(); g.fillText(pct(v), x0 - 4 * k, y); }
  rotulosTempo(g, x0, c.y + ph + 3 * k, pw, C.a, C.b, k);
  const traco = (pts, cor, larg, dash, ate) => {
    g.strokeStyle = cor; g.lineWidth = larg * k; g.setLineDash(dash.map(v => v * k)); g.beginPath(); let ok = false;
    for (const [m, v] of pts) { if (ate != null && m > ate) break; ok ? g.lineTo(xOf(m), yOf(v)) : g.moveTo(xOf(m), yOf(v)); ok = true; }
    if (ate != null && ate > C.a && ate < C.b) g.lineTo(xOf(ate), yOf(P.prevAt(ate)));
    g.stroke(); g.setLineDash([]); g.lineWidth = 1;
  };
  if (C.base) traco(C.base, '#6b6b73', 1.6, [5, 4]);
  traco(C.prev, '#f5c6e0', 2.2, []);
  traco(C.prev, MAG, 2.6, [], cur);
  if (C.real && C.real.m >= C.a && C.real.m <= C.b) { g.fillStyle = GRAF; g.beginPath(); g.arc(xOf(C.real.m), yOf(C.real.v), 3.5 * k, 0, 7); g.fill(); }
  const mc = Math.min(Math.max(cur, C.a), C.b), v = P.prevAt(mc);
  linhaHoje(g, xOf(mc), c.y, c.y + ph, k);
  g.fillStyle = MAG; g.beginPath(); g.arc(xOf(mc), yOf(v), 4.5 * k, 0, 7); g.fill();
  const bv = C.base ? C.base.reduce((acc, [m, y]) => m <= mc ? y : acc, 0) : null;
  const partes = [[`Previsto ${pct(v)}`, MAG, 600]];
  if (bv != null) partes.push([`LB ${pct(bv)}`, '#6b6b73', 400]);
  if (C.real) partes.push([`Real ${pct(C.real.v)} em ${fdia(C.real.m)}`, GRAF, 400]);
  g.textAlign = 'right'; g.textBaseline = 'top'; let xr = c.x + c.w;
  for (let i = partes.length - 1; i >= 0; i--) { const [t, cor, wt] = partes[i]; g.font = F(11 * k, wt); g.fillStyle = cor; g.fillText(t, xr, lab - 2 * k); xr -= g.measureText(t).width + 10 * k; }
}

function pCrono(g, r, k, P, cur) {
  const span = P.janela, a = cur - span * 0.3, b = cur + span * 0.7;
  const exec = [], prox = [], feitas = [];
  for (const t of P.crono) {
    if (t.s <= cur && t.e > cur) exec.push(t); else if (t.s > cur && t.s < b) prox.push(t); else if (t.e <= cur && t.e > a) feitas.push(t);
  }
  exec.sort((x, y) => (y.ligada - x.ligada) || (x.e - y.e)); prox.sort((x, y) => (x.s - y.s) || (y.ligada - x.ligada)); feitas.sort((x, y) => y.e - x.e);
  const nExec = P.crono.filter(t => t.s <= cur && t.e > cur).length;
  const c = cartao(g, r.x, r.y, r.w, r.h, k, 'Cronograma', `${nExec} em execução · janela de ${Math.round(span / DAY)} dias`);
  const head = 14 * k, rowH = 17 * k, nRows = Math.max(1, Math.floor((c.h - head) / rowH));
  const rows = [...exec, ...prox, ...feitas.slice(0, 2)].slice(0, nRows);
  const nameW = c.w * 0.44, bx = c.x + nameW + 6 * k, bw = c.w - nameW - 6 * k, xOf = m => bx + (Math.min(Math.max(m, a), b) - a) / (b - a) * bw;
  rotulosTempo(g, bx, c.y, bw, a, b, k);
  g.strokeStyle = LINHA; g.beginPath(); g.moveTo(c.x, c.y + head - 2 * k + .5); g.lineTo(c.x + c.w, c.y + head - 2 * k + .5); g.stroke();
  rows.forEach((t, i) => {
    const y = c.y + head + i * rowH, sit = t.e <= cur ? 'feita' : t.s <= cur ? 'exec' : 'futura';
    g.font = F(11 * k, sit === 'exec' ? 600 : ''); g.fillStyle = sit === 'futura' ? SUAVE : GRAF; g.textAlign = 'left'; g.textBaseline = 'middle';
    if (t.crit) { g.fillStyle = '#dc2626'; g.fillRect(c.x, y + 3 * k, 2.5 * k, rowH - 6 * k); g.fillStyle = sit === 'futura' ? SUAVE : GRAF; }
    g.fillText(corta(g, t.nome, nameW - 6 * k), c.x + 6 * k, y + rowH / 2);
    const x1 = xOf(t.s), x2 = Math.max(x1 + 2 * k, xOf(t.e)), bh = rowH * 0.5, by = y + (rowH - bh) / 2;
    if (t.marco) { g.fillStyle = sit === 'feita' ? SIT.feita : GRAF; g.save(); g.translate(x1, y + rowH / 2); g.rotate(Math.PI / 4); g.fillRect(-bh / 2.6, -bh / 2.6, bh / 1.3, bh / 1.3); g.restore(); return; }
    g.fillStyle = SIT.futura; g.globalAlpha = sit === 'futura' ? 0.55 : 0.35; g.fillRect(x1, by, x2 - x1, bh); g.globalAlpha = 1;
    if (sit !== 'futura') { g.fillStyle = sit === 'feita' ? SIT.feita : SIT.exec; g.fillRect(x1, by, Math.min(x2, xOf(cur)) - x1, bh); }
  });
  linhaHoje(g, xOf(cur), c.y + head - 2 * k, c.y + c.h, k);
  if (!rows.length) { g.fillStyle = SUAVE; g.font = F(11 * k); g.textAlign = 'left'; g.fillText('Nenhuma atividade nesta janela', c.x, c.y + head + 10 * k); }
}

function pFv(g, r, k, P, cur) {
  const d = P.d, c = cartao(g, r.x, r.y, r.w, r.h, k, 'Indicadores FV', d.titulo || '');
  const exec = P.todas.filter(t => !t.marco && t.s <= cur && t.e > cur);
  const tiles = [['Construído', pct(d.construido(cur))], ['Avanço previsto', pct(P.prevAt(Math.min(Math.max(cur, P.a), P.b)))], ['Em execução', `${exec.length} ativ.`], ['Término previsto', d.termino ? fdia(d.termino) : '—'], ...d.fv.map(([t, v]) => [t, v])];
  const cols = c.w > 330 * k ? 3 : 2, tw = (c.w - (cols - 1) * 6 * k) / cols, th = 36 * k;
  // os indicadores ocupam até metade do painel quando há recursos para mostrar
  const recs = new Map();
  for (const t of exec) for (const x of t.rec || []) { const o = recs.get(x.nome) || { nome: x.nome, un: x.un, taxa: 0, pessoas: 0 }; o.taxa += x.taxa; o.pessoas += x.pessoas || 0; recs.set(x.nome, o); }
  const lista = [...recs.values()].sort((x, y) => (y.pessoas - x.pessoas) || (y.taxa - x.taxa));
  const maxLin = Math.max(1, Math.floor((lista.length ? c.h * 0.55 : c.h) / (th + 6 * k)));
  const vis = tiles.slice(0, maxLin * cols);
  vis.forEach(([t, v], i) => {
    const x = c.x + (i % cols) * (tw + 6 * k), y = c.y + Math.floor(i / cols) * (th + 6 * k);
    g.fillStyle = '#f4f4f7'; g.fillRect(x, y, tw, th);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = SUAVE; g.font = F(9.5 * k); g.fillText(corta(g, t, tw - 10 * k), x + 6 * k, y + 13 * k);
    g.fillStyle = GRAF; g.font = F(14 * k, 600); g.fillText(corta(g, v, tw - 10 * k), x + 6 * k, y + 30 * k);
  });
  let y = c.y + Math.ceil(vis.length / cols) * (th + 6 * k) + 4 * k;
  if (y + 30 * k > c.y + c.h) return;
  g.fillStyle = GRAF; g.font = F(11.5 * k, 600); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('Recursos em uso', c.x, y + 10 * k);
  y += 16 * k;
  if (!lista.length) { g.fillStyle = SUAVE; g.font = F(10.5 * k); g.fillText(exec.length ? 'Atividades sem recursos atribuídos' : 'Nenhuma atividade em execução', c.x, y + 9 * k); return; }
  const lh = 15 * k, n = Math.max(0, Math.floor((c.y + c.h - y) / lh)), maxT = lista[0].pessoas || lista[0].taxa || 1;
  lista.slice(0, n).forEach((o, i) => {
    const yy = y + i * lh, val = o.pessoas ? `≈ ${nf(o.pessoas)} ${Math.round(o.pessoas) === 1 ? "pessoa" : "pessoas"}` : `${nf(o.taxa, o.taxa < 10 ? 1 : 0)} ${o.un}/dia`;
    g.font = F(10.5 * k, 600); const vw = g.measureText(val).width;
    g.fillStyle = '#f5c6e0'; g.fillRect(c.x, yy + 2 * k, (c.w - vw - 8 * k) * Math.min(1, (o.pessoas || o.taxa) / maxT), lh - 4 * k);
    g.fillStyle = GRAF; g.font = F(10.5 * k); g.textBaseline = 'middle'; g.fillText(corta(g, o.nome, c.w - vw - 14 * k), c.x + 4 * k, yy + lh / 2);
    g.font = F(10.5 * k, 600); g.textAlign = 'right'; g.fillText(val, c.x + c.w, yy + lh / 2); g.textAlign = 'left';
  });
}
const DESENHO = { histo: pHisto, curva: pCurva, crono: pCrono, fv: pFv };

export function panelRect(p, W, H) { return { x: p.x * W, y: p.y * H, w: p.w * W, h: p.h * H }; }
function logoRect(W, H) {
  if (!userLogo?.naturalWidth) return null;
  const w = st.logo.w * W, h = w * userLogo.naturalHeight / userLogo.naturalWidth;
  return { x: st.logo.x * W, y: st.logo.y * H, w, h };
}
// desenha os painéis ligados e as logos no quadro; u = escala do quadro (1 em 1280 × 720)
export function drawPanels(g, W, H, u, P, cur, fvLogoImg) {
  g.save();
  for (const { id } of PAINEIS) {
    const p = st.paineis[id]; if (!p.on || !P) continue;
    const r = panelRect(p, W, H), k = u * Math.max(0.55, Math.min(1.8, Math.min(r.w / (360 * u), r.h / (230 * u))));
    g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
    try { DESENHO[id](g, r, k, P, cur); } catch (err) { console.error(err); }
    g.restore();
  }
  if (st.fvLogo && fvLogoImg?.complete && fvLogoImg.naturalWidth) { const lh = 52 * u, lw = lh * fvLogoImg.naturalWidth / fvLogoImg.naturalHeight; g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(W - lw - 44 * u, 24 * u, lw + 20 * u, lh + 16 * u); g.drawImage(fvLogoImg, W - lw - 34 * u, 32 * u, lw, lh); }
  const lr = st.logo.on && logoRect(W, H);
  if (lr) { const m = 8 * u; g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(lr.x - m, lr.y - m, lr.w + 2 * m, lr.h + 2 * m); g.drawImage(userLogo, lr.x, lr.y, lr.w, lr.h); }
  g.restore();
}

// ---------- interface no diálogo de vídeo: lista de painéis, logo e prévia com arrastar/redimensionar ----------
// box: elemento onde montar; getPrev(): { img (canvas do quadro sem painéis), P, cur, fvLogo }
export function mountPanelUi(box, getPrev) {
  box.innerHTML = `<div style="display:grid;grid-template-columns:minmax(0,1fr) 200px;gap:12px;align-items:start">
    <div><canvas id="vpPrev" style="width:100%;aspect-ratio:16/9;border:1px solid var(--linha);border-radius:6px;background:#eef0f4;cursor:default;touch-action:none"></canvas>
    <p style="margin:4px 0 0;font-size:11.5px;color:var(--suave)">Arraste um painel para mudar de lugar. Puxe o canto de baixo à direita para mudar o tamanho.</p></div>
    <div id="vpList"></div></div>`;
  const cv = box.querySelector('#vpPrev'), list = box.querySelector('#vpList');
  const ck = (id, txt, on) => `<label class="ck"><input type="checkbox" data-vp="${id}"${on ? ' checked' : ''}> ${txt}</label>`;
  const renderList = () => {
    list.innerHTML = '<b style="font-size:12.5px;color:var(--grafite)">Painéis no vídeo</b>' + PAINEIS.map(p => ck(p.id, p.nome, st.paineis[p.id].on)).join('') +
      '<b style="display:block;margin-top:10px;font-size:12.5px;color:var(--grafite)">Logos</b>' +
      ck('fvLogo', 'Logo Future Vision', st.fvLogo) +
      (st.logo.src ? ck('logo', 'Minha logo', st.logo.on) : '') +
      `<div class="acts" style="margin-top:4px"><button type="button" data-vpa="logo">${st.logo.src ? 'Trocar minha logo…' : 'Colocar minha logo…'}</button>${st.logo.src ? '<button type="button" data-vpa="sem">Remover</button>' : ''}<button type="button" data-vpa="pad">Posições padrão</button></div>` +
      '<p id="vpHint" style="margin:6px 0 0;font-size:11.5px;color:var(--suave)"></p>';
    const pv = getPrev(); const hint = list.querySelector('#vpHint');
    if (pv?.P && st.paineis.histo.on) hint.textContent = pv.P.histo ? `Histograma: ${pv.P.histo.nome} (troque o recurso na aba Histograma).` : 'Histograma: o cronograma não tem recursos.';
  };
  list.onchange = e => {
    const id = e.target.dataset.vp; if (!id) return;
    if (id === 'fvLogo') st.fvLogo = e.target.checked; else if (id === 'logo') st.logo.on = e.target.checked; else st.paineis[id].on = e.target.checked;
    save(); renderList(); draw();
  };
  list.onclick = async e => {
    const a = e.target.dataset?.vpa; if (!a) return;
    if (a === 'pad') { const d = PADRAO(); st.paineis = d.paineis; Object.assign(st.logo, { x: d.logo.x, y: d.logo.y, w: d.logo.w }); st.fvLogo = true; save(); renderList(); draw(); }
    else if (a === 'sem') { st.logo = { ...PADRAO().logo }; save(); await loadLogo(); renderList(); draw(); }
    else if (a === 'logo') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
      inp.onchange = async () => {
        const f = inp.files[0]; if (!f) return;
        const url = URL.createObjectURL(f), im = new Image(); im.src = url;
        try { await im.decode(); } catch { URL.revokeObjectURL(url); return; }
        const s = Math.min(1, 800 / Math.max(im.naturalWidth || 800, im.naturalHeight || 800)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((im.naturalWidth || 800) * s)); c.height = Math.max(1, Math.round((im.naturalHeight || 400) * s));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        st.logo.src = c.toDataURL('image/png'); st.logo.on = true;
        { const w = Math.min(0.2, 0.1 * (9 / 16) * c.width / c.height); st.logo.w = w; st.logo.x = Math.max(0.02, 0.84 - w); st.logo.y = 0.045; } // logo com uns 10% da altura, ao lado da logo FV save(); await loadLogo(); renderList(); draw();
      };
      inp.click();
    }
  };
  // prévia
  let drag = null;
  const itens = () => { // retângulos em frações, de cima para baixo (logo por último = por cima)
    const out = PAINEIS.filter(p => st.paineis[p.id].on).map(p => ({ id: p.id, p: st.paineis[p.id] }));
    if (st.logo.on && userLogo?.naturalWidth) out.push({ id: 'logo', p: { x: st.logo.x, y: st.logo.y, w: st.logo.w, h: st.logo.w * (16 / 9) * userLogo.naturalHeight / userLogo.naturalWidth } });
    return out;
  };
  function draw() {
    const pv = getPrev(); const W = cv.width = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio || 1)) || 640, H = cv.height = Math.round(W * 9 / 16);
    const g = cv.getContext('2d'); g.clearRect(0, 0, W, H);
    if (pv?.img) g.drawImage(pv.img, 0, 0, W, H);
    drawPanels(g, W, H, Math.sqrt(W * H / (1280 * 720)), pv?.P, pv?.cur ?? 0, pv?.fvLogo);
    for (const it of itens()) { // contorno e alça de tamanho
      const r = panelRect(it.p, W, H), hs = 10;
      g.strokeStyle = drag?.id === it.id ? MAG : 'rgba(236,0,139,.55)'; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.strokeRect(r.x + .5, r.y + .5, r.w - 1, r.h - 1); g.setLineDash([]);
      g.fillStyle = MAG; g.fillRect(r.x + r.w - hs, r.y + r.h - hs, hs, hs);
    }
  }
  const pos = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height, b]; };
  const acha = (fx, fy, b) => {
    const its = itens().reverse(), hx = 12 / b.width, hy = 12 / b.height;
    for (const it of its) { const p = it.p; if (fx >= p.x + p.w - hx && fx <= p.x + p.w + hx / 3 && fy >= p.y + p.h - hy && fy <= p.y + p.h + hy / 3) return { ...it, modo: 'tam' }; }
    for (const it of its) { const p = it.p; if (fx >= p.x && fx <= p.x + p.w && fy >= p.y && fy <= p.y + p.h) return { ...it, modo: 'mover' }; }
    return null;
  };
  cv.onpointerdown = e => {
    const [fx, fy, b] = pos(e), it = acha(fx, fy, b); if (!it) return;
    drag = { ...it, fx, fy, o: { ...it.p } }; cv.setPointerCapture(e.pointerId); draw();
  };
  cv.onpointermove = e => {
    const [fx, fy, b] = pos(e);
    if (!drag) { const it = acha(fx, fy, b); cv.style.cursor = it ? (it.modo === 'tam' ? 'nwse-resize' : 'move') : 'default'; return; }
    const dx = fx - drag.fx, dy = fy - drag.fy, o = drag.o, cl = (v, a, z) => Math.min(Math.max(v, a), z);
    if (drag.id === 'logo') {
      if (drag.modo === 'mover') { st.logo.x = cl(o.x + dx, 0, 1 - o.w); st.logo.y = cl(o.y + dy, 0, 1 - o.h); }
      else st.logo.w = cl(o.w + dx, 0.04, 1 - o.x);
    } else {
      const p = st.paineis[drag.id];
      if (drag.modo === 'mover') { p.x = cl(o.x + dx, 0, 1 - o.w); p.y = cl(o.y + dy, 0, 1 - o.h); }
      else { p.w = cl(o.w + dx, 0.12, 1 - o.x); p.h = cl(o.h + dy, 0.12, 1 - o.y); }
    }
    draw();
  };
  cv.onpointerup = () => { if (drag) { drag = null; save(); draw(); } };
  new ResizeObserver(() => draw()).observe(cv);
  return { refresh: () => { renderList(); draw(); } };
}
