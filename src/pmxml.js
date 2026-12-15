// Leitor de XML do Primavera P6 (PMXML, "Exportar > XML"). Devolve a mesma estrutura do leitor de XER,
// para o caminho crítico, o Gantt e as regras de vínculo funcionarem igual.
export const isPmxml = txt => /<APIBusinessObjects[\s>]/.test(txt.slice(0, 2000));

const TYPE = { 'Task Dependent': 'TT_Task', 'Resource Dependent': 'TT_Rsrc', 'Level of Effort': 'TT_LOE', 'Start Milestone': 'TT_Mile', 'Finish Milestone': 'TT_FinMile', 'WBS Summary': 'TT_WBS' };
const REL = { 'Finish to Start': 'FS', 'Start to Start': 'SS', 'Finish to Finish': 'FF', 'Start to Finish': 'SF' };
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "08:00:00" / "11:59:00" -> "08:00" / "12:00": o horário do P6 anda de meia em meia hora,
// e o fim às vezes vem gravado um minuto antes (15:29 = 15:30)
function hm(s) {
  let [h, m] = (s || '0:0').split(':').map(Number);
  if (m % 30 === 29) { m += 1; if (m === 60) { m = 0; h += 1; } }
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
const kids = (n, tag) => [...n.children].filter(c => c.localName === tag);
const kid = (n, tag) => [...n.children].find(c => c.localName === tag);
const val = (n, tag) => kid(n, tag)?.textContent ?? '';

// converte o calendário do PMXML para o texto clndr_data do XER, que o motor de CPM já entende
function calData(c) {
  const iv = node => kids(node, 'WorkTime').map((w, i) => `(0||${i}(s|${hm(val(w, 'Start'))}|f|${hm(val(w, 'Finish'))})())`).join('');
  const week = kid(c, 'StandardWorkWeek');
  let days = '';
  if (week) for (const sw of kids(week, 'StandardWorkHours')) {
    const d = DOW.indexOf(val(sw, 'DayOfWeek')); if (d < 0) continue;
    days += `(0||${d + 1}()(${iv(sw)}))`;
  }
  let exc = '';
  const he = kid(c, 'HolidayOrExceptions');
  if (he) kids(he, 'HolidayOrException').forEach((e, i) => {
    const [y, m, d] = val(e, 'Date').slice(0, 10).split('-').map(Number);
    const serial = Date.UTC(y, m - 1, d) / 864e5 + 25569;
    exc += `(0||${i}(d|${serial})(${iv(e)}))`;
  });
  return `(0||CalendarData()(${week ? `(0||DaysOfWeek()(${days}))` : ''}(0||Exceptions()(${exc}))))`;
}

export function readPmxml(buf) {
  const txt = typeof buf === 'string' ? buf : new TextDecoder('utf-8').decode(buf);
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('XML inválido');
  const all = tag => [...doc.getElementsByTagName(tag)];
  const proj = all('Project')[0];
  if (!proj) throw new Error('o XML do P6 não tem projeto');
  const d = s => s ? new Date(s) : null;
  const num = s => +s || 0;

  const calendars = new Map();
  for (const c of all('Calendar')) {
    const id = val(c, 'ObjectId'); if (!id) continue;
    calendars.set(id, { clndr_id: id, clndr_name: val(c, 'Name'), base_clndr_id: val(c, 'BaseCalendarObjectId'), clndr_data: calData(c), default_flag: val(c, 'IsDefault') === '1' ? 'Y' : 'N' });
  }
  const wbs = new Map();
  for (const w of kids(proj, 'WBS')) {
    const id = val(w, 'ObjectId');
    wbs.set(id, { id, short: val(w, 'Code'), name: val(w, 'Name'), parent: val(w, 'ParentObjectId'), seq: num(val(w, 'SequenceNumber')), kids: [], tasks: [] });
  }
  for (const w of wbs.values()) wbs.get(w.parent)?.kids.push(w);
  for (const w of wbs.values()) w.kids.sort((a, b) => a.seq - b.seq);

  // códigos de atividade e campos do usuário
  const codeType = new Map(all('ActivityCodeType').map(n => [val(n, 'ObjectId'), val(n, 'Name')]));
  const codeVal = new Map(all('ActivityCode').map(n => [val(n, 'ObjectId'), val(n, 'CodeValue') || val(n, 'Description')]));
  const udfType = new Map(all('UDFType').filter(n => val(n, 'SubjectArea') === 'Activity').map(n => [val(n, 'ObjectId'), val(n, 'Title')]));
  const attrNames = new Set();

  const tasks = [];
  for (const a of kids(proj, 'Activity')) {
    const status = val(a, 'Status');
    const st = /Not/i.test(status) ? 'TK_NotStart' : /Complete/i.test(status) ? 'TK_Complete' : 'TK_Active';
    const hours = st === 'TK_NotStart' ? val(a, 'PlannedDuration') : val(a, 'RemainingDuration');
    const t = {
      id: val(a, 'ObjectId'), code: val(a, 'Id'), name: val(a, 'Name'), wbs: val(a, 'WBSObjectId'),
      start: d(val(a, 'ActualStartDate')) || d(val(a, 'PlannedStartDate')) || d(val(a, 'RemainingEarlyStartDate')),
      end: d(val(a, 'ActualFinishDate')) || d(val(a, 'PlannedFinishDate')) || d(val(a, 'RemainingEarlyFinishDate')),
      durTotal: Math.round(num(val(a, 'AtCompletionDuration') || val(a, 'PlannedDuration')) * 60),
      as: val(a, 'ActualStartDate') || null, ae: val(a, 'ActualFinishDate') || null,
      pct: num(val(a, 'PhysicalPercentComplete')), type: TYPE[val(a, 'Type')] || 'TT_Task',
      clndr: val(a, 'CalendarObjectId'), dur: Math.round(num(hours) * 60), status: st,
      p6: { es: val(a, 'RemainingEarlyStartDate'), ef: val(a, 'RemainingEarlyFinishDate'), ls: val(a, 'RemainingLateStartDate'), lf: val(a, 'RemainingLateFinishDate') },
      preds: []
    };
    for (const c of kids(a, 'Code')) {
      const ty = codeType.get(val(c, 'TypeObjectId')), v = codeVal.get(val(c, 'ValueObjectId'));
      if (ty && v) { (t.attrs ||= {})[ty] = v; attrNames.add(ty); }
    }
    for (const u of kids(a, 'UDF')) {
      const ty = udfType.get(val(u, 'TypeObjectId'));
      const v = val(u, 'TextValue') || val(u, 'DoubleValue') || val(u, 'IntegerValue') || val(u, 'CostValue') || val(u, 'StartDateValue').slice(0, 10) || val(u, 'FinishDateValue').slice(0, 10);
      if (ty && v) { (t.attrs ||= {})[ty] = v; attrNames.add(ty); }
    }
    tasks.push(t);
  }
  const byId = new Map(tasks.map(t => [t.id, t]));
  const seen = new Set();
  for (const r of all('Relationship')) {
    const s = byId.get(val(r, 'SuccessorActivityObjectId')), oid = val(r, 'ObjectId');
    if (!s || (oid && seen.has(oid))) continue;
    seen.add(oid);
    s.preds.push({ id: val(r, 'PredecessorActivityObjectId'), type: REL[val(r, 'Type')] || 'FS', lag: Math.round(num(val(r, 'Lag')) * 60) });
  }
  for (const t of tasks) wbs.get(t.wbs)?.tasks.push(t);
  // recursos e quantidades
  const units = new Map(all('UnitOfMeasure').map(n => [val(n, 'ObjectId'), val(n, 'Abbreviation')]));
  const RT = { Labor: 'labor', Nonlabor: 'equip', Material: 'mat' };
  const resources = new Map(all('Resource').map(n => [val(n, 'ObjectId'), { id: val(n, 'ObjectId'), name: val(n, 'Name'), short: val(n, 'Id'), parent: val(n, 'ParentObjectId'), type: RT[val(n, 'ResourceType')] || 'equip', unit: units.get(val(n, 'UnitOfMeasureObjectId')) || '' }]));
  for (const n of all('ResourceAssignment')) {
    const t = byId.get(val(n, 'ActivityObjectId')), r = val(n, 'ResourceObjectId'); if (!t || !resources.has(r)) continue;
    (t.rsrc ||= []).push({ r, plan: num(val(n, 'PlannedUnits')), act: num(val(n, 'ActualUnits')), rem: num(val(n, 'RemainingUnits')),
      cost: num(val(n, 'PlannedCost')), actCost: num(val(n, 'ActualCost')), remCost: num(val(n, 'RemainingCost')) });
  }
  const so = kid(proj, 'ScheduleOptions');
  const dd = val(proj, 'DataDate') || val(proj, 'LastScheduleDate') || val(proj, 'PlannedStartDate');
  return {
    tasks, resources, wbs, project: val(proj, 'Id'), calendars, defaultCal: val(proj, 'ActivityDefaultCalendarObjectId'),
    dataDate: dd ? dd.slice(0, 16).replace('T', ' ') : '',
    lagCal: /Successor/i.test(so ? val(so, 'RelationshipLagCalendar') : '') ? 'succ' : 'pred', source: 'p6', attrNames: [...attrNames].sort()
  };
}
