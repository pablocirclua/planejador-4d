// Exporta XER (Primavera P6) a partir do XER original, com as mudanças feitas no FV Planner 4D:
// nomes, durações, calendários, atividades novas e excluídas, vínculos (tipo e defasagem), avanço e as datas recalculadas.
// Todas as outras tabelas (calendários, recursos, códigos, UDFs, EAP...) saem como vieram.

function parse(txt) {
  const lines = txt.split(/\r?\n/), out = { head: '', tables: [], tail: '%E' };
  let cur = null;
  for (const ln of lines) {
    if (ln.startsWith('ERMHDR')) out.head = ln;
    else if (ln.startsWith('%T\t')) { cur = { name: ln.slice(3).trim(), fields: [], rows: [] }; out.tables.push(cur); }
    else if (ln.startsWith('%F\t') && cur) cur.fields = ln.slice(3).split('\t');
    else if (ln.startsWith('%R\t') && cur) cur.rows.push(ln.slice(3).split('\t'));
  }
  return out;
}
function serialize(x) {
  const L = [x.head];
  for (const t of x.tables) { L.push('%T\t' + t.name, '%F\t' + t.fields.join('\t')); for (const r of t.rows) L.push('%R\t' + r.join('\t')); }
  L.push(x.tail);
  return L.join('\r\n') + '\r\n';
}
// windows-1252 (o padrão do P6) — caracteres fora dele viram "?"
const CP = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
export function encode1252(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i] = c < 0x80 || (c >= 0xa0 && c < 0x100) ? c : CP[c] ?? 0x3f; }
  return b;
}
const p6guid = () => { const a = crypto.getRandomValues(new Uint8Array(16)); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22); };
const clean = s => String(s ?? '').replace(/[\t\r\n]+/g, ' ');

// tasks: atividades atuais (depois das edições); removed: ids originais excluídos; dt: minuto -> 'AAAA-MM-DD HH:MM'
export function patchXer(txt, { tasks, removed, dt, statusDate }) {
  const x = parse(txt), T = n => x.tables.find(t => t.name === n);
  const task = T('TASK'); if (!task) throw new Error('o XER original não tem a tabela TASK');
  const F = f => task.fields.indexOf(f), set = (r, f, v) => { const i = F(f); if (i >= 0) r[i] = v; };
  const rowsById = new Map(task.rows.map(r => [r[F('task_id')], r]));
  const hr = m => String(Math.round(m / 60 * 100) / 100);
  let maxId = Math.max(0, ...task.rows.map(r => +r[F('task_id')] || 0));
  const newId = new Map(); // id interno da atividade nova -> task_id do XER
  const idOf = t => t.isNew ? newId.get(t.id) : t.id;
  for (const t of tasks) if (t.isNew) newId.set(t.id, String(++maxId));
  // tabelas filhas: tira as linhas das atividades excluídas
  const rem = new Set(removed);
  if (rem.size) {
    task.rows = task.rows.filter(r => !rem.has(r[F('task_id')]));
    for (const tb of x.tables) {
      if (tb === task) continue;
      const ti = tb.fields.indexOf('task_id'), pi = tb.fields.indexOf('pred_task_id');
      if (tb.name === 'UDFVALUE') { const fi = tb.fields.indexOf('fk_id'); if (fi >= 0) tb.rows = tb.rows.filter(r => !rem.has(r[fi])); continue; } // (UDF de outras tabelas usa outros ids)
      if (ti >= 0 || pi >= 0) tb.rows = tb.rows.filter(r => !(ti >= 0 && rem.has(r[ti])) && !(pi >= 0 && rem.has(r[pi])));
    }
  }
  const tmpl = task.rows[0];
  for (const t of tasks) {
    let r = t.isNew ? null : rowsById.get(t.id);
    if (!r) {
      if (!t.isNew || !tmpl) continue;
      const near = task.rows.find(q => q[F('wbs_id')] === t.wbs) || tmpl;
      r = near.slice(); task.rows.push(r);
      for (const f of ['act_start_date', 'act_end_date', 'act_work_qty', 'act_equip_qty', 'act_this_per_work_qty', 'act_this_per_equip_qty', 'suspend_date', 'resume_date', 'external_early_start_date', 'external_late_end_date', 'cstr_date', 'cstr_date2', 'expect_end_date', 'cstr_type', 'cstr_type2', 'driving_path_flag']) set(r, f, '');
      set(r, 'task_id', idOf(t)); set(r, 'task_code', clean(t.code)); set(r, 'wbs_id', t.wbs); set(r, 'guid', p6guid());
      set(r, 'status_code', 'TK_NotStart'); set(r, 'phys_complete_pct', '0'); set(r, 'complete_pct_type', 'CP_Drtn');
      set(r, 'target_work_qty', '0'); set(r, 'remain_work_qty', '0'); set(r, 'target_equip_qty', '0'); set(r, 'remain_equip_qty', '0');
    }
    set(r, 'task_name', clean(t.name)); if (t.clndr) set(r, 'clndr_id', t.clndr); if (t.isNew) set(r, 'task_type', t.type || 'TT_Task');
    const done = !!t._ae, started = t._as != null;
    if (t.pe) { // avanço lançado aqui
      set(r, 'status_code', done ? 'TK_Complete' : started ? 'TK_Active' : 'TK_NotStart');
      set(r, 'act_start_date', started ? dt(t._as) : ''); set(r, 'act_end_date', done ? dt(t._ae) : '');
      if (t.pe.pct != null) set(r, 'phys_complete_pct', String(t.pe.pct));
    }
    if (!done) {
      const rem2 = t._dur ?? t.dur ?? 0;
      set(r, 'remain_drtn_hr_cnt', hr(rem2));
      if (!started) set(r, 'target_drtn_hr_cnt', hr(rem2));
      if (t._es != null) {
        set(r, 'early_start_date', dt(t._es)); set(r, 'early_end_date', dt(t._ef)); set(r, 'restart_date', dt(t._es)); set(r, 'reend_date', dt(t._ef));
        if (!started) { set(r, 'target_start_date', dt(t._es)); set(r, 'target_end_date', dt(t._ef)); }
        if (t.tf != null && isFinite(t.tf)) set(r, 'total_float_hr_cnt', hr(t.tf));
      }
    } else set(r, 'remain_drtn_hr_cnt', '0');
  }
  // vínculos: reescreve TASKPRED a partir dos vínculos atuais, mantendo ids e campos das linhas que já existiam
  const tp = T('TASKPRED');
  if (tp) {
    const G = f => tp.fields.indexOf(f), have = new Map(tp.rows.map(r => [r[G('task_id')] + '>' + r[G('pred_task_id')], r]));
    let maxP = Math.max(0, ...tp.rows.map(r => +r[G('task_pred_id')] || 0));
    const proj = tmpl ? tmpl[F('proj_id')] : '', out = [];
    const byInner = new Map(tasks.map(t => [t.id, t]));
    for (const t of tasks) for (const p of t.preds || []) {
      const pt = byInner.get(p.id); if (!pt) continue;
      const a = idOf(t), b = idOf(pt); let r = have.get(a + '>' + b);
      if (!r) { r = new Array(tp.fields.length).fill(''); r[G('task_pred_id')] = String(++maxP); r[G('task_id')] = a; r[G('pred_task_id')] = b; if (G('proj_id') >= 0) r[G('proj_id')] = proj; if (G('pred_proj_id') >= 0) r[G('pred_proj_id')] = proj; }
      else r = r.slice();
      r[G('pred_type')] = 'PR_' + (p.type || 'FS'); r[G('lag_hr_cnt')] = hr(p.lag || 0);
      out.push(r);
    }
    tp.rows = out;
  }
  if (statusDate) { const pr = T('PROJECT'); const i = pr?.fields.indexOf('last_recalc_date'); if (pr && i >= 0) pr.rows.forEach(r => { r[i] = statusDate; }); }
  return serialize(x);
}
