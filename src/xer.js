// Leitor de XER (Primavera P6): texto em tabelas separadas por tabulação
export function readXer(buf) {
  let txt;
  try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { txt = new TextDecoder('windows-1252').decode(buf); }
  const t = {}; let cur = null, fields = null;
  for (const line of txt.split(/\r?\n/)) {
    const p = line.split('\t');
    if (p[0] === '%T') { cur = p[1]; t[cur] = []; }
    else if (p[0] === '%F') fields = p.slice(1);
    else if (p[0] === '%R' && cur) { const r = {}; fields.forEach((f, i) => r[f] = p[i + 1] ?? ''); t[cur].push(r); }
  }
  const d = s => s ? new Date(s.replace(' ', 'T') + ':00') : null;
  const num = s => +String(s || '0').replace(',', '.') || 0; // o XER pode vir com vírgula decimal
  const tasks = (t.TASK || []).map(x => ({
    id: x.task_id, code: x.task_code, name: x.task_name, wbs: x.wbs_id,
    start: d(x.act_start_date) || d(x.target_start_date) || d(x.early_start_date),
    end: d(x.act_end_date) || d(x.target_end_date) || d(x.early_end_date),
    pct: num(x.phys_complete_pct), type: x.task_type, as: x.act_start_date || null, durTotal: Math.round(num(x.target_drtn_hr_cnt) * 60), ae: x.act_end_date || null,
    clndr: x.clndr_id, dur: Math.round(num(x.status_code === 'TK_NotStart' ? x.target_drtn_hr_cnt : x.remain_drtn_hr_cnt) * 60), status: x.status_code,
    p6: { es: x.early_start_date, ef: x.early_end_date, ls: x.late_start_date, lf: x.late_end_date, tf: num(x.total_float_hr_cnt) },
    preds: []
  }));
  const byTask = new Map(tasks.map(k => [k.id, k]));
  for (const r of t.TASKPRED || []) byTask.get(r.task_id)?.preds.push({ id: r.pred_task_id, type: (r.pred_type || 'PR_FS').slice(3), lag: Math.round(num(r.lag_hr_cnt) * 60) });
  const calendars = new Map((t.CALENDAR || []).map(c => [c.clndr_id, c]));
  const opt = (t.SCHEDOPTIONS || [])[0] || {};
  const wbs = new Map((t.PROJWBS || []).map(w => [w.wbs_id, { id: w.wbs_id, short: w.wbs_short_name, name: w.wbs_name, parent: w.parent_wbs_id, kids: [], tasks: [] }]));
  for (const w of wbs.values()) wbs.get(w.parent)?.kids.push(w);
  for (const k of tasks) wbs.get(k.wbs)?.tasks.push(k);
  // códigos de atividade e campos do usuário (UDF): servem para as regras de vínculo
  const attrNames = new Set();
  const codeType = new Map((t.ACTVTYPE || []).map(r => [r.actv_code_type_id, r.actv_code_type]));
  const codeVal = new Map((t.ACTVCODE || []).map(r => [r.actv_code_id, r.short_name || r.actv_code_name]));
  for (const r of t.TASKACTV || []) {
    const k = byTask.get(r.task_id), ty = codeType.get(r.actv_code_type_id), v = codeVal.get(r.actv_code_id);
    if (k && ty && v) { (k.attrs ||= {})[ty] = v; attrNames.add(ty); }
  }
  const udf = new Map((t.UDFTYPE || []).filter(r => r.table_name === 'TASK').map(r => [r.udf_type_id, r.udf_type_label || r.udf_type_name]));
  for (const r of t.UDFVALUE || []) {
    const k = byTask.get(r.fk_id), ty = udf.get(r.udf_type_id), v = r.udf_text || r.udf_number || (r.udf_date || '').slice(0, 10);
    if (k && ty && v) { (k.attrs ||= {})[ty] = v; attrNames.add(ty); }
  }
  // recursos e quantidades (mão de obra, equipamento, material)
  const units = new Map((t.UMEASURE || []).map(r => [r.unit_id, r.unit_abbrev]));
  const RT = { RT_Labor: 'labor', RT_Equip: 'equip', RT_Mat: 'mat' };
  const resources = new Map((t.RSRC || []).map(r => [r.rsrc_id, { id: r.rsrc_id, name: r.rsrc_name, short: r.rsrc_short_name, parent: r.parent_rsrc_id, type: RT[r.rsrc_type] || 'equip', unit: units.get(r.unit_id) || '' }]));
  for (const r of t.TASKRSRC || []) {
    const k = byTask.get(r.task_id); if (!k || !resources.has(r.rsrc_id)) continue;
    (k.rsrc ||= []).push({ r: r.rsrc_id, plan: num(r.target_qty), act: num(r.act_reg_qty) + num(r.act_ot_qty), rem: num(r.remain_qty),
      cost: num(r.target_cost), actCost: num(r.act_reg_cost) + num(r.act_ot_cost), remCost: num(r.remain_cost) });
  }
  const proj = (t.PROJECT || [])[0] || {};
  return { tasks, resources, wbs, project: proj.proj_short_name || '', calendars, defaultCal: proj.clndr_id,
    dataDate: proj.last_recalc_date || proj.plan_start_date, lagCal: /Successor/.test(opt.sched_calendar_on_relationship_lag || '') ? 'succ' : 'pred', source: 'p6', attrNames: [...attrNames].sort() };
}
