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
  const tasks = (t.TASK || []).map(x => ({
    id: x.task_id, code: x.task_code, name: x.task_name, wbs: x.wbs_id,
    start: d(x.act_start_date) || d(x.target_start_date) || d(x.early_start_date),
    end: d(x.act_end_date) || d(x.target_end_date) || d(x.early_end_date),
    pct: +x.phys_complete_pct || 0, type: x.task_type
  }));
  const wbs = new Map((t.PROJWBS || []).map(w => [w.wbs_id, { id: w.wbs_id, short: w.wbs_short_name, name: w.wbs_name, parent: w.parent_wbs_id, kids: [], tasks: [] }]));
  for (const w of wbs.values()) wbs.get(w.parent)?.kids.push(w);
  for (const k of tasks) wbs.get(k.wbs)?.tasks.push(k);
  const proj = (t.PROJECT || [])[0] || {};
  return { tasks, wbs, project: proj.proj_short_name || '' };
}
