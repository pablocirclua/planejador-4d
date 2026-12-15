// Exporta o cronograma (com as mudanças feitas no FV Planner 4D) em MS Project XML (MSPDI).
// O MS Project abre direto; o Primavera P6 importa pelo assistente de importação (formato "Microsoft Project XML").

const xe = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const p2 = n => String(n).padStart(2, '0');
const iso = d => d ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:00` : '';
const dur = m => { m = Math.max(0, Math.round(m || 0)); return `PT${Math.floor(m / 60)}H${m % 60}M0S`; };
const LINK = { FF: 0, FS: 1, SF: 2, SS: 3 };

// opts: { nome, tasks, wbs, pieces: t => n, base: { datas: { código: [iniMin, fimMin] } }, fromMin, statusDate }
export function writeMspdi(opts) {
  const { tasks, wbs = new Map(), pieces = () => 0, base, fromMin } = opts;
  const out = [], uidOf = new Map(); let uid = 0, id = 0, pStart = null, pEnd = null;
  for (const t of tasks) if (t.start) { if (!pStart || t.start < pStart) pStart = t.start; if (t.end && (!pEnd || t.end > pEnd)) pEnd = t.end; }
  // datas dos resumos (EAP)
  const span = new Map();
  const walk = w => { let s = null, e = null; const upd = (a, b) => { if (a && (!s || a < s)) s = a; if (b && (!e || b > e)) e = b; };
    for (const t of w.tasks) upd(t.start, t.end); for (const k of w.kids) { const r = walk(k); upd(r.s, r.e); } const r = { s, e }; span.set(w, r); return r; };
  const roots = [...wbs.values()].filter(w => !wbs.has(w.parent));
  roots.forEach(walk);
  for (const t of tasks) uidOf.set(t.id, ++uid); // UIDs das atividades primeiro, para os vínculos
  const rows = [];
  const addTask = (t, lvl) => {
    const mile = /Mile/.test(t.type || ''), b = base?.datas?.[t.code];
    const preds = (t.preds || []).filter(p => uidOf.has(p.id)).map(p => `<PredecessorLink><PredecessorUID>${uidOf.get(p.id)}</PredecessorUID><Type>${LINK[p.type] ?? 1}</Type><CrossProject>0</CrossProject><LinkLag>${Math.round((p.lag || 0) * 10)}</LinkLag><LagFormat>7</LagFormat></PredecessorLink>`).join('');
    const d = mile ? 0 : (t.durTotal || t.dur || t._dur || 0), pc = Math.round(t.pctEff || 0);
    rows.push(`<Task><UID>${uidOf.get(t.id)}</UID><ID>${++id}</ID><Name>${xe(t.name)}</Name><Type>1</Type><IsNull>0</IsNull><WBS>${xe(t.code)}</WBS><OutlineLevel>${lvl}</OutlineLevel>` +
      `<Start>${iso(t.start)}</Start><Finish>${iso(t.end)}</Finish><Duration>${dur(d)}</Duration><DurationFormat>7</DurationFormat><Milestone>${mile ? 1 : 0}</Milestone><Summary>0</Summary>` +
      `<PercentComplete>${pc}</PercentComplete>${t.as ? `<ActualStart>${iso(new Date(t.as.replace(' ', 'T')))}</ActualStart>` : ''}${t.ae ? `<ActualFinish>${iso(new Date(t.ae.replace(' ', 'T')))}</ActualFinish>` : ''}` +
      `<RemainingDuration>${dur(t.done ? 0 : (t._dur ?? d * (1 - pc / 100)))}</RemainingDuration>` +
      (!preds && t.start ? `<ConstraintType>4</ConstraintType><ConstraintDate>${iso(t.start)}</ConstraintDate>` : '<ConstraintType>0</ConstraintType>') +
      `${preds}<ExtendedAttribute><FieldID>188743731</FieldID><Value>${xe(t.code)}</Value></ExtendedAttribute><ExtendedAttribute><FieldID>188743767</FieldID><Value>${pieces(t) || 0}</Value></ExtendedAttribute>` +
      (b && fromMin ? `<Baseline><Number>0</Number><Start>${iso(fromMin(b[0]))}</Start><Finish>${iso(fromMin(b[1]))}</Finish></Baseline>` : '') + '</Task>');
  };
  const addWbs = (w, lvl) => {
    const r = span.get(w); if (!r?.s) return; // EAP sem atividades com data
    rows.push(`<Task><UID>${++uid}</UID><ID>${++id}</ID><Name>${xe(w.name)}</Name><Type>1</Type><IsNull>0</IsNull><WBS>${xe(w.short || '')}</WBS><OutlineLevel>${lvl}</OutlineLevel><Start>${iso(r.s)}</Start><Finish>${iso(r.e)}</Finish><Summary>1</Summary><Milestone>0</Milestone></Task>`);
    for (const t of [...w.tasks].filter(t => t.start).sort((a, b) => a.start - b.start)) addTask(t, lvl + 1);
    for (const k of w.kids) addWbs(k, lvl + 1);
  };
  for (const w of roots) addWbs(w, 1);
  for (const t of tasks) if (t.start && !wbs.has(t.wbs)) addTask(t, 1);
  // calendário padrão: seg–sex, 8h–12h e 13h–17h
  const wd = n => `<WeekDay><DayType>${n}</DayType><DayWorking>${n === 1 || n === 7 ? 0 : 1}</DayWorking>${n === 1 || n === 7 ? '' : '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>'}</WeekDay>`;
  out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>${xe(opts.nome)}</Name><Title>${xe(opts.nome)}</Title><Author>FV Planner 4D</Author>`,
    `<StartDate>${iso(pStart)}</StartDate><FinishDate>${iso(pEnd)}</FinishDate>${opts.statusDate ? `<StatusDate>${iso(opts.statusDate)}</StatusDate>` : ''}<ScheduleFromStart>1</ScheduleFromStart><CalendarUID>1</CalendarUID>`,
    '<DefaultStartTime>08:00:00</DefaultStartTime><DefaultFinishTime>17:00:00</DefaultFinishTime><MinutesPerDay>480</MinutesPerDay><MinutesPerWeek>2400</MinutesPerWeek><DaysPerMonth>20</DaysPerMonth><DurationFormat>7</DurationFormat><NewTasksAreManual>0</NewTasksAreManual>',
    '<ExtendedAttributes><ExtendedAttribute><FieldID>188743731</FieldID><FieldName>Text1</FieldName><Alias>Código da atividade</Alias></ExtendedAttribute><ExtendedAttribute><FieldID>188743767</FieldID><FieldName>Number1</FieldName><Alias>Peças 4D</Alias></ExtendedAttribute></ExtendedAttributes>',
    `<Calendars><Calendar><UID>1</UID><Name>Padrão</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>${[1, 2, 3, 4, 5, 6, 7].map(wd).join('')}</WeekDays></Calendar></Calendars>`,
    `<Tasks>${rows.join('\n')}</Tasks></Project>`);
  return out.join('\n');
}
