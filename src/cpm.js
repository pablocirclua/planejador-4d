// Motor de caminho crítico (CPM) com calendários de trabalho no formato do Primavera P6.
// Tempo em minutos "ingênuos" desde 1970-01-01 (sem fuso), como o P6 grava as datas.
export const toMin = s => { if (!s) return null; const m = s.match(/(\d+)-(\d+)-(\d+)[ T](\d+):(\d+)/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 60000 : null; };
export const fromMin = m => { const d = new Date(m * 60000); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()); };
export const fmtMin = m => new Date(m * 60000).toISOString().slice(0, 16).replace('T', ' ');

// --- calendários ---------------------------------------------------------
function parseTree(s) { // "(0||nome(atributos)(filhos))"
  let i = 0;
  const ws = () => { while (i < s.length && /[\s\x7f]/.test(s[i])) i++; }; // o P6 usa o caractere 0x7F como quebra de linha
  function node() {
    ws(); if (s[i] !== '(') return null; i++;
    let head = ''; while (s[i] !== '(') head += s[i++];
    i++; let attrs = ''; while (s[i] !== ')') attrs += s[i++]; i++;
    ws(); const kids = [];
    if (s[i] === '(') { i++; ws(); while (s[i] === '(') { kids.push(node()); ws(); } i++; }
    ws(); i++; // ')'
    return { name: head.split('||')[1] ?? head, attrs, kids };
  }
  const out = []; ws(); while (i < s.length && s[i] === '(') { out.push(node()); ws(); }
  return out;
}
const hm = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function intervals(kids) {
  const r = [];
  for (const k of kids) {
    const a = k.attrs.match(/s\|(\d+:\d+)/), b = k.attrs.match(/f\|(\d+:\d+)/);
    if (!a || !b) continue;
    let s = hm(a[1]), f = hm(b[1]); if (f <= s) f += 1440;
    r.push([s, Math.min(f, 1440)]);
  }
  return r.sort((x, y) => x[0] - y[0]);
}
export function parseCalendar(data, base) {
  const week = base ? base.week.map(x => x.slice()) : Array.from({ length: 7 }, (_, d) => d === 0 || d === 6 ? [] : [[480, 960]]);
  const exc = new Map(base ? base.exc : []);
  const find = (nodes, n) => { for (const x of nodes || []) { if (x.name === n) return x; const y = find(x.kids, n); if (y) return y; } };
  let tree = []; try { tree = parseTree(data || ''); } catch { /* calendário ilegível: usa padrão */ }
  const dow = find(tree, 'DaysOfWeek');
  if (dow) for (const d of dow.kids) { const n = +d.name; if (n >= 1 && n <= 7) week[n - 1] = intervals(d.kids); }
  const ex = find(tree, 'Exceptions');
  if (ex) for (const e of ex.kids) { const m = e.attrs.match(/d\|(\d+)/); if (m) exc.set(+m[1] - 25569, intervals(e.kids)); }
  return makeCal(week, exc);
}
export const defaultCalendar = () => parseCalendar('');
function makeCal(week, exc) {
  const day = n => exc.get(n) ?? week[((n % 7) + 4 + 7) % 7]; // 1970-01-01 foi quinta-feira (índice 4, domingo = 0)
  const hasWork = week.some(w => w.length) || [...exc.values()].some(w => w.length);
  return {
    week, exc,
    // avança m minutos de trabalho a partir de t (m = 0: primeiro instante de trabalho >= t)
    add(t, m) {
      if (!hasWork) return t + m;
      let n = Math.floor(t / 1440);
      for (let guard = 0; guard < 40000; guard++, n++) {
        const base = n * 1440;
        for (const [a, b] of day(n)) {
          const s = Math.max(base + a, t), e = base + b;
          if (e <= s) continue;
          if (m === 0) return s;
          if (m <= e - s) return s + m;
          m -= e - s;
        }
      }
      return t + m;
    },
    // recua m minutos de trabalho a partir de t (m = 0: último instante de trabalho <= t)
    sub(t, m) {
      if (!hasWork) return t - m;
      let n = Math.floor((t - 1) / 1440);
      for (let guard = 0; guard < 40000; guard++, n--) {
        const base = n * 1440, iv = day(n);
        for (let k = iv.length - 1; k >= 0; k--) {
          const [a, b] = iv[k];
          const e = Math.min(base + b, t), s = base + a;
          if (e <= s) continue;
          const avail = e - s;
          if (m === 0) return e;
          if (m <= avail) return e - m;
          m -= avail;
        }
      }
      return t - m;
    },
    // minutos de trabalho entre a e b (a <= b)
    work(a, b) {
      if (b <= a) return -this.workPos(b, a);
      return this.workPos(a, b);
    },
    workPos(a, b) {
      if (!hasWork) return b - a;
      let tot = 0;
      for (let n = Math.floor(a / 1440); n * 1440 < b; n++) {
        const base = n * 1440;
        for (const [x, y] of day(n)) { const s = Math.max(base + x, a), e = Math.min(base + y, b); if (e > s) tot += e - s; }
      }
      return tot;
    }
  };
}

// --- cálculo -----------------------------------------------------------------
// tasks: [{id, dur (min), cal, type, preds: [{id, type: 'FS'|'SS'|'FF'|'SF', lag (min)}], actStart?, actEnd? (min)}]
// Avanço como o P6 em "lógica retida": concluída fica nas datas reais; em andamento começa na data real
// e o restante (dur) só corre a partir da data de status e depois das predecessoras.
export function schedule(tasks, { start, lagCal = 'pred' }) {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const succ = new Map(tasks.map(t => [t.id, []]));
  for (const t of tasks) for (const p of t.preds) if (byId.has(p.id)) succ.get(p.id).push({ ...p, to: t.id });
  // ordem topológica
  const indeg = new Map(tasks.map(t => [t.id, t.preds.filter(p => byId.has(p.id)).length]));
  const order = [], q = tasks.filter(t => !indeg.get(t.id));
  while (q.length) { const t = q.pop(); order.push(t); for (const s of succ.get(t.id)) { indeg.set(s.to, indeg.get(s.to) - 1); if (!indeg.get(s.to)) q.push(byId.get(s.to)); } }
  const loops = tasks.length - order.length;
  const lagC = (p, s) => (lagCal === 'succ' ? s.cal : p.cal);
  // ida
  for (const t of order) {
    if (t.actEnd != null) { t.es = t.actStart ?? t.actEnd; t.ef = t.actEnd; t.done = true; continue; }
    let es = t.cal.add(start, 0), efMin = -Infinity;
    for (const r of t.preds) {
      const p = byId.get(r.id); if (!p || p.es === undefined) continue;
      const c = lagC(p, t), mv = (x, l) => l > 0 ? c.add(x, l) : l < 0 ? c.sub(x, -l) : x;
      // P6: datas reais de predecessora concluída valem no máximo até a data de status (a defasagem conta a partir delas)
      const pes = p.done ? Math.min(p.es, start) : p.es, pef = p.done ? Math.min(p.ef, start) : p.ef;
      if (r.type === 'FS') es = Math.max(es, mv(pef, r.lag));
      else if (r.type === 'SS') es = Math.max(es, mv(pes, r.lag));
      else if (r.type === 'FF') efMin = Math.max(efMin, mv(pef, r.lag));
      else if (r.type === 'SF') efMin = Math.max(efMin, mv(pes, r.lag));
    }
    if (t.dur === 0 && t.type === 'TT_FinMile') { // marco de término: termina no fim do trabalho anterior
      let ef = Math.max(es, efMin); if (t.cal.sub(ef, 0) !== ef) ef = t.cal.add(ef, 0); t.es = t.ef = ef; continue;
    }
    es = t.cal.add(es, 0);
    if (t.actStart != null) { t.ef = t.cal.add(Math.max(es, t.actStart), t.dur); t.es = t.actStart; t.active = true; continue; }
    let ef = t.cal.add(es, t.dur);
    if (efMin > ef) { ef = t.cal.sub(efMin, 0) === efMin ? efMin : t.cal.add(efMin, 0); es = Math.max(es, t.cal.sub(ef, t.dur)); } // término puxado por FF/SF: o P6 leva ao próximo instante de trabalho e mantém o início
    t.es = es; t.ef = ef;
  }
  const finish = Math.max(...order.map(t => t.ef));
  // volta
  for (let i = order.length - 1; i >= 0; i--) {
    const t = order[i];
    if (t.done) { t.ls = t.es; t.lf = t.ef; t.tf = undefined; continue; }
    let lf = t.cal.sub(finish, 0), lsMax = Infinity;
    for (const r of succ.get(t.id)) {
      const s = byId.get(r.to); if (s.ls === undefined || s.done) continue;
      const c = lagC(t, s), mv = (x, l) => l > 0 ? c.sub(x, l) : l < 0 ? c.add(x, -l) : x;
      if (r.type === 'FS') lf = Math.min(lf, mv(s.ls, r.lag));
      else if (r.type === 'FF') lf = Math.min(lf, mv(s.lf, r.lag));
      else if (r.type === 'SS') lsMax = Math.min(lsMax, mv(s.ls, r.lag));
      else if (r.type === 'SF') lsMax = Math.min(lsMax, mv(s.lf, r.lag));
    }
    lf = t.cal.sub(lf, 0);
    let ls = t.cal.sub(lf, t.dur);
    if (lsMax < ls) { ls = t.cal.add(lsMax, 0); lf = t.cal.add(ls, t.dur); }
    t.ls = ls; t.lf = lf;
    t.tf = t.active ? t.cal.work(t.ef, t.lf) : Math.min(t.cal.work(t.es, t.ls), t.cal.work(t.ef, t.lf)); // folga total (mínima, como FT_Min)
  }
  return { finish, loops };
}
