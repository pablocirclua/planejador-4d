// Gantt com tabela e escala de tempo. Só desenha as linhas visíveis (aguenta milhares de atividades).
// Linhas: { kind:'wbs'|'task', key, depth, code, name, start, end (ms), dur, tf (dias), n (peças), crit, edited, open, dim }
const RH = 24, DAY = 864e5;
const C = { bar: '#4f6bed', barDim: '#b9c2e6', crit: '#c81e1e', critDim: '#e7a3a3', wbs: '#4D4D4F', mile: '#26262a', now: '#EC008B', grid: '#eeeef1', gridMaj: '#dcdce2', sel: '#fde3f1', txt: '#6D6E71', wbsBg: '#f7f7f9', pc: '#EC008B', base: '#a9adb8', done: '#1f3aa8', doneCrit: '#8a0f0f', data: '#26262a', prob: '#e07b00' };
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// colunas: [{ id, label, w, num }]; getCell(linha, id) -> texto da célula (código e nome são desenhados aqui)
export function createGantt({ onSelect, onToggle, onSetDate, getCur, getDataDate = () => 0, getCell = () => '', onColResize = () => {}, onHeadMenu = () => {}, onRowMenu = () => {} }) {
  const $ = id => document.getElementById(id);
  const gth = $('gth'), gtb = $('gtb'), grows = $('grows'), gch = $('gch'), gcb = $('gcb'), head = $('gcHead'), body = $('gcBody'), sp = $('gsp');
  let cols = [], tpl = '';
  function setColumns(c) {
    cols = c; tpl = cols.map(x => x.w + 'px').join(' ');
    const tw = cols.reduce((a, x) => a + x.w, 0) + 'px';
    gth.style.gridTemplateColumns = tpl; gth.style.width = gtb.style.width = grows.style.width = tw;
    gth.innerHTML = cols.map((x, i) => `<div class="${x.num ? 'n' : ''}" title="${esc(x.label)} (clique com o botão direito para escolher as colunas)">${esc(x.label)}<span class="rz" data-i="${i}"></span></div>`).join('');
    draw();
  }
  let rows = [], d0 = 0, d1 = 1, ppm = 1e-7, fitMode = true, selKey = null, empty = '';

  const domain = () => {
    let a = Infinity, b = -Infinity;
    for (const r of rows) {
      if (r.start && r.end) { a = Math.min(a, +r.start); b = Math.max(b, +r.end); }
      if (r.bs && r.be) { a = Math.min(a, +r.bs); b = Math.max(b, +r.be); }
      if (r.pe) b = Math.max(b, +r.pe);
    }
    if (!isFinite(a)) { a = Date.now(); b = a + 30 * DAY; }
    const pad = Math.max((b - a) * 0.05, 14 * DAY); // folga dos dois lados: o término do cronograma não fica colado na borda
    d0 = a - pad; d1 = b + pad;
  };
  const fitZoom = () => { ppm = Math.max(1e-9, (gcb.clientWidth - 4) / (d1 - d0)); };
  const xOf = t => (t - d0) * ppm;

  function sizeCanvas(cv, w, h) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return g;
  }

  // unidades da escala conforme o zoom
  function tiers() {
    const pd = ppm * DAY;
    const startOf = {
      year: d => new Date(d.getFullYear(), 0, 1), next_year: d => new Date(d.getFullYear() + 1, 0, 1),
      quarter: d => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1), next_quarter: d => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 + 3, 1),
      month: d => new Date(d.getFullYear(), d.getMonth(), 1), next_month: d => new Date(d.getFullYear(), d.getMonth() + 1, 1),
      week: d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }, next_week: d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7),
      day: d => new Date(d.getFullYear(), d.getMonth(), d.getDate()), next_day: d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
    };
    const lab = {
      year: d => String(d.getFullYear()), quarter: d => 'T' + (Math.floor(d.getMonth() / 3) + 1), month: (d, w) => w > 60 ? MES[d.getMonth()] + '/' + String(d.getFullYear()).slice(2) : w > 22 ? MES[d.getMonth()] : MES[d.getMonth()][0].toUpperCase(),
      week: d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'), day: d => String(d.getDate())
    };
    const pair = pd >= 18 ? ['month', 'day'] : pd >= 2.6 ? ['month', 'week'] : pd >= 0.3 ? ['year', 'month'] : ['year', 'quarter'];
    return pair.map(u => ({ u, start: startOf[u], next: startOf['next_' + u], lab: lab[u] }));
  }
  function eachUnit(t, x0, x1, fn) {
    let d = t.start(new Date(d0 + x0 / ppm));
    for (let i = 0; i < 4000; i++) {
      const n = t.next(d), a = xOf(+d), b = xOf(+n);
      if (a > x1) break;
      fn(d, a, b);
      d = n;
    }
  }

  function drawHead() {
    const w = gch.clientWidth, h = gch.clientHeight, sl = gcb.scrollLeft;
    const g = sizeCanvas(head, w, h);
    g.clearRect(0, 0, w, h); g.font = '11px "Segoe UI",system-ui,sans-serif'; g.textBaseline = 'middle';
    const [top, bot] = tiers();
    g.translate(-sl, 0);
    eachUnit(top, sl, sl + w, (d, a, b) => {
      g.fillStyle = C.gridMaj; g.fillRect(Math.round(a), 0, 1, h);
      g.fillStyle = '#4D4D4F'; g.font = '600 11px "Segoe UI",system-ui,sans-serif';
      g.fillText(top.lab(d, b - a), Math.max(a, sl) + 4, 10);
    });
    g.font = '11px "Segoe UI",system-ui,sans-serif';
    eachUnit(bot, sl, sl + w, (d, a, b) => {
      g.fillStyle = C.grid; g.fillRect(Math.round(a), 19, 1, h - 19);
      if (b - a > 14) { g.fillStyle = C.txt; g.fillText(bot.lab(d, b - a), a + 3, 29); }
    });
    g.fillStyle = C.gridMaj; g.fillRect(sl, 19, w, 1);
    const cx = xOf(getCur());
    if (getCur() > 0) { g.fillStyle = C.now; g.beginPath(); g.moveTo(cx - 6, h); g.lineTo(cx + 6, h); g.lineTo(cx, h - 8); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawBody() {
    const w = gcb.clientWidth, h = gcb.clientHeight, sl = gcb.scrollLeft, st = gcb.scrollTop;
    const g = sizeCanvas(body, w, h);
    g.clearRect(0, 0, w, h);
    g.translate(-sl, -st);
    const i0 = Math.max(0, Math.floor(st / RH)), i1 = Math.min(rows.length, Math.ceil((st + h) / RH) + 1);
    // linhas da grade
    const [, bot] = tiers();
    eachUnit(bot, sl, sl + w, (d, a) => { g.fillStyle = C.grid; g.fillRect(Math.round(a), st, 1, h); });
    for (let i = i0; i < i1; i++) {
      const r = rows[i], y = i * RH;
      if (r.key === selKey) { g.fillStyle = C.sel; g.fillRect(sl, y, w, RH); }
      else if (r.kind === 'wbs') { g.fillStyle = C.wbsBg; g.fillRect(sl, y, w, RH); }
      g.fillStyle = '#f0f0f2'; g.fillRect(sl, y + RH - 1, w, 1);
      if (r.bs && r.be) { // linha de base: barra cinza fina embaixo
        const ba = xOf(+r.bs), bb = xOf(+r.be);
        g.fillStyle = C.base;
        if (bb - ba < 1) { g.beginPath(); g.moveTo(ba, y + 15); g.lineTo(ba + 4, y + 19); g.lineTo(ba, y + 23); g.lineTo(ba - 4, y + 19); g.fill(); }
        else g.fillRect(ba, y + RH - 6, Math.max(2, bb - ba), 4);
      }
      if (!r.start || !r.end) continue;
      const a = xOf(+r.start), b = xOf(+r.end);
      if (b < sl - 50 || a > sl + w + 50) continue;
      if (r.kind === 'wbs') { // barra de resumo
        g.fillStyle = C.wbs; g.fillRect(a, y + 8, Math.max(2, b - a), 5);
        g.beginPath(); g.moveTo(a, y + 8); g.lineTo(a + 5, y + 8); g.lineTo(a, y + 17); g.fill();
        g.beginPath(); g.moveTo(b, y + 8); g.lineTo(b - 5, y + 8); g.lineTo(b, y + 17); g.fill();
      } else if (r.mile || b - a < 1 && r.dur === 0) { // marco
        g.fillStyle = r.crit ? C.crit : C.mile; g.beginPath(); g.moveTo(a, y + 5); g.lineTo(a + 6, y + 12); g.lineTo(a, y + 19); g.lineTo(a - 6, y + 12); g.fill();
      } else {
        g.fillStyle = r.crit ? (r.dim ? C.critDim : C.crit) : (r.dim ? C.barDim : C.bar);
        const bw = Math.max(2, b - a), top = r.bs ? y + 4 : y + 6, bh = r.bs ? RH - 12 : RH - 12;
        g.fillRect(a, top, bw, bh);
        if (r.pct > 0) { g.fillStyle = r.crit ? C.doneCrit : C.done; g.fillRect(a, top + bh / 2 - 2, bw * Math.min(100, r.pct) / 100, 4); } // parte feita
        if (r.n) { g.fillStyle = C.pc; g.fillRect(a, top + bh - 2, bw, 2); }
      }
      if (r.ps && r.pe) { // faixa probabilística do término (P50 a P90, FV Riscos)
        const pa = xOf(+r.ps), pb = xOf(+r.pe), my = y + 12;
        g.fillStyle = C.prob; g.fillRect(Math.min(b, pa), my - 1, Math.max(1, pb - Math.min(b, pa)), 2);
        g.fillRect(pa - 1, my - 4, 2, 8); g.fillRect(pb - 1, my - 4, 2, 8);
      }
    }
    const dd = getDataDate();
    if (dd > 0) { const x = Math.round(xOf(dd)); g.fillStyle = C.data; for (let yy = st; yy < st + h; yy += 8) g.fillRect(x, yy, 1, 4); } // data de status
    const cx = xOf(getCur());
    if (getCur() > 0) { g.fillStyle = C.now; g.fillRect(cx - 1, st, 2, h); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  function drawTable() {
    const st = gcb.scrollTop, h = gtb.clientHeight;
    const i0 = Math.max(0, Math.floor(st / RH)), i1 = Math.min(rows.length, Math.ceil((st + h) / RH) + 1);
    grows.style.transform = `translateY(${-st}px)`;
    let html = '';
    for (let i = i0; i < i1; i++) {
      const r = rows[i];
      const cls = 'gr ' + r.kind + (r.key === selKey ? ' sel' : '') + (r.dim ? ' dim' : '') + (r.crit ? ' crit' : '');
      const tog = r.kind === 'wbs' ? `<span class="tg">${r.open ? '▾' : '▸'}</span>` : '<span class="tg"></span>';
      const nm = (r.crit && r.kind === 'task' ? '● ' : '') + (r.edited ? '✎ ' : '') + esc(r.name);
      html += `<div class="${cls}" data-i="${i}" style="top:${i * RH}px;height:${RH}px;grid-template-columns:${tpl}">`;
      for (const c of cols) {
        if (c.id === 'code') html += `<div title="${esc(r.code || '')}">${esc(r.code || '')}</div>`;
        else if (c.id === 'name') html += `<div class="nm" style="padding-left:${6 + r.depth * 14}px" title="${esc(r.name)}">${tog}${nm}</div>`;
        else if (c.id === 'n') html += `<div class="n">${r.n ? `<span class="pc">${r.n}</span>` : ''}</div>`;
        else { const v = getCell(r, c.id); html += `<div class="${c.num ? 'n' : ''}" title="${esc(v)}">${esc(v)}</div>`; }
      }
      html += '</div>';
    }
    grows.innerHTML = html || (empty ? `<div class="gempty">${esc(empty)}</div>` : '');
  }

  let raf = 0;
  const draw = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; drawTable(); drawHead(); drawBody(); }); };

  function layout() {
    sp.style.width = Math.max(gcb.clientWidth, (d1 - d0) * ppm) + 'px';
    sp.style.height = (rows.length + 2) * RH + 'px'; // folga no fim: a última linha não fica atrás da barra de rolagem
  }

  // eventos
  gcb.addEventListener('scroll', draw);
  gth.addEventListener('contextmenu', e => { e.preventDefault(); onHeadMenu(e); });
  gth.addEventListener('pointerdown', e => { // arrastar a borda do título muda a largura da coluna
    const h = e.target.closest('.rz'); if (!h) return;
    e.preventDefault(); const i = +h.dataset.i, x0 = e.clientX, w0 = cols[i].w;
    const mv = ev => { cols[i] = { ...cols[i], w: Math.max(36, Math.round(w0 + ev.clientX - x0)) }; setColumns(cols); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); onColResize(cols[i].id, cols[i].w); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  gtb.addEventListener('wheel', e => { if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; gcb.scrollTop += e.deltaY; e.preventDefault(); }, { passive: false });
  grows.addEventListener('click', e => {
    const el = e.target.closest('.gr'); if (!el) return;
    const r = rows[+el.dataset.i];
    if (r.kind === 'wbs' && (e.target.classList.contains('tg') || e.detail === 2)) onToggle(r); else onSelect(r);
  });
  grows.addEventListener('contextmenu', e => { const el = e.target.closest('.gr'); if (!el) return; e.preventDefault(); onRowMenu(rows[+el.dataset.i], e); });
  body.addEventListener('contextmenu', e => { e.preventDefault(); const rect = body.getBoundingClientRect(), i = Math.floor((e.clientY - rect.top + gcb.scrollTop) / RH); onRowMenu(rows[i] || null, e); });
  grows.addEventListener('dblclick', e => { const el = e.target.closest('.gr'); if (el && rows[+el.dataset.i].kind === 'wbs') onToggle(rows[+el.dataset.i]); });
  body.addEventListener('click', e => {
    const rect = body.getBoundingClientRect(), i = Math.floor((e.clientY - rect.top + gcb.scrollTop) / RH);
    if (rows[i]) onSelect(rows[i]);
  });
  let dragging = false;
  const setFromX = e => { const rect = head.getBoundingClientRect(); onSetDate(d0 + (e.clientX - rect.left + gcb.scrollLeft) / ppm); };
  gch.addEventListener('pointerdown', e => { dragging = true; gch.setPointerCapture(e.pointerId); setFromX(e); });
  gch.addEventListener('pointermove', e => { if (dragging) setFromX(e); });
  gch.addEventListener('pointerup', () => { dragging = false; });
  gcb.addEventListener('wheel', e => { // Ctrl + roda = zoom no ponto do mouse
    if (!e.ctrlKey) return; e.preventDefault();
    const rect = gcb.getBoundingClientRect(), x = e.clientX - rect.left, t = d0 + (x + gcb.scrollLeft) / ppm;
    zoomBy(e.deltaY < 0 ? 1.25 : 0.8, t, x);
  }, { passive: false });
  new ResizeObserver(() => { if (fitMode) fitZoom(); layout(); draw(); }).observe(gcb);

  function zoomBy(f, t, x) {
    if (t === undefined) { x = gcb.clientWidth / 2; t = d0 + (x + gcb.scrollLeft) / ppm; }
    fitMode = false;
    ppm = Math.min(60 / DAY, Math.max(((gcb.clientWidth - 4) / (d1 - d0)) * 0.5, ppm * f));
    layout(); gcb.scrollLeft = (t - d0) * ppm - x; draw();
  }

  return {
    render(newRows, sel, emptyMsg) {
      const keep = rows.length && newRows.length;
      rows = newRows; selKey = sel; empty = emptyMsg || '';
      const old = [d0, d1]; domain();
      if (fitMode || !keep) fitZoom();
      else if (old[0] !== d0) gcb.scrollLeft += (old[0] - d0) * ppm;
      layout(); draw();
    },
    redraw: draw,
    setColumns,
    // linha sob o ponteiro (tabela ou gráfico) e sua faixa na tela, para arrastar peças até uma atividade
    rowAtPoint(y) {
      const rect = gcb.getBoundingClientRect(); if (y < rect.top || y > rect.bottom) return null;
      const i = Math.floor((y - rect.top + gcb.scrollTop) / RH);
      return rows[i] ? { row: rows[i], top: rect.top + i * RH - gcb.scrollTop, h: RH } : null;
    },
    zoomIn: () => zoomBy(1.6), zoomOut: () => zoomBy(1 / 1.6),
    zoomFit() { fitMode = true; fitZoom(); layout(); gcb.scrollLeft = 0; draw(); },
    scrollToDate(t) { gcb.scrollLeft = Math.max(0, xOf(t) - gcb.clientWidth / 2); draw(); },
    scrollToKey(key) {
      const i = rows.findIndex(r => r.key === key); if (i < 0) return;
      if (i * RH < gcb.scrollTop || (i + 1) * RH > gcb.scrollTop + gcb.clientHeight) gcb.scrollTop = i * RH - gcb.clientHeight / 3;
      const r = rows[i]; if (r.start && !fitMode) { const a = xOf(+r.start); if (a < gcb.scrollLeft || a > gcb.scrollLeft + gcb.clientWidth - 40) gcb.scrollLeft = a - 60; }
      draw();
    }
  };
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
