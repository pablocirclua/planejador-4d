// Leitor de MS Project XML (MSPDI): "Salvar como > XML" no MS Project
export function readMspdi(buf) {
  let txt = new TextDecoder('utf-8').decode(buf);
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('XML inválido');
  const q = (n, s) => n.getElementsByTagName(s)[0]?.textContent ?? '';
  const d = s => s ? new Date(s) : null;
  const rows = [...doc.getElementsByTagName('Tasks')[0]?.children || []].filter(n => n.tagName === 'Task');
  const wbs = new Map(), tasks = [], stack = [];
  const proj = q(doc.documentElement, 'Name') || q(doc.documentElement, 'Title');
  for (const n of rows) {
    const uid = q(n, 'UID'), lvl = +q(n, 'OutlineLevel') || 0, name = q(n, 'Name');
    if (!name && lvl === 0) continue;
    while (stack.length && stack.at(-1).lvl >= lvl) stack.pop();
    const parent = stack.length ? stack.at(-1).id : '';
    const outline = q(n, 'OutlineNumber');
    if (q(n, 'Summary') === '1') {
      const id = 'msp-' + uid;
      wbs.set(id, { id, short: outline.split('.').at(-1) || '', name, parent, kids: [], tasks: [] });
      stack.push({ id, lvl });
    } else {
      const done = q(n, 'PercentComplete');
      tasks.push({
        id: 'msp-' + uid, code: q(n, 'WBS') || outline, name, wbs: parent,
        start: d(q(n, 'ActualStart') || q(n, 'Start')), end: d(q(n, 'ActualFinish') || q(n, 'Finish')),
        pct: +done || 0, type: q(n, 'Milestone') === '1' ? 'TT_Mile' : 'TT_Task'
      });
    }
  }
  for (const w of wbs.values()) wbs.get(w.parent)?.kids.push(w);
  for (const k of tasks) wbs.get(k.wbs)?.tasks.push(k);
  return { tasks, wbs, project: proj };
}
