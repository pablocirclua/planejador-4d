import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { readFbxMeta } from './fbxmeta.js';
import { loadIfc as readIfc } from './ifc.js';
import { readXer } from './xer.js';
import { readMspdi } from './mspdi.js';
import { parseCalendar, schedule, toMin, fromMin } from './cpm.js';
import { elementInfo, buildLinker } from './link.js';
import { isDesktop, pickFiles, readPath, saveBytes, relPath, joinPath } from './platform.js';
import { exportVideo } from './video.js';
import { createGantt } from './gantt.js';
import logoUrl from './assets/logo-fv.png';
import conchaUrl from './assets/concha.png';

{
const $ = id => document.getElementById(id);
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
camera.position.set(1000, 1000, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 2, 1.3); scene.add(sun);
const root = new THREE.Group(); scene.add(root);

const DISC = { C: ['Civil', '#e2600a'], S: ['Estrutura metálica', '#1240e0'], M: ['Mecânica', '#0f9d58'] };
const M = {
  doing: Object.fromEntries(Object.entries(DISC).map(([k, [, c]]) => [k, new THREE.MeshLambertMaterial({ color: c })])),
  ghost: new THREE.MeshBasicMaterial({ color: 0x8a93ad, transparent: true, opacity: 0.08, depthWrite: false }),
  unlinked: new THREE.MeshLambertMaterial({ color: 0xa3a9b8, transparent: true, opacity: 0.35, depthWrite: false }),
  sel: new THREE.MeshLambertMaterial({ color: 0xffc400, emissive: 0x553300 })
};

let xer = null, elements = [], tasksLinked = [], t0 = 0, t1 = 0, cur = 0, playing = false, selected = new Set(), files = [];
let loaded = { schedule: null, models: [] }; // arquivos abertos (nome e, no desktop, caminho)
let selWbs = null, showCrit = false;
let selTask = null, onlyModel = true, query = '', expanded = new Set(), agg = new Map(), linkCount = new Map();
const keyOf = el => el.info.guid ? 'g:' + el.info.guid : 'n:' + el.file + '|' + el.info.tag + '|' + el.info.name;
const store = { get() { try { return new Map(JSON.parse(localStorage.getItem('p4d-manual-v1') || '[]')); } catch { return new Map(); } },
  set(m) { try { localStorage.setItem('p4d-manual-v1', JSON.stringify([...m])); } catch {} } };
let manual = store.get();
const durStore = { get() { try { return new Map(JSON.parse(localStorage.getItem('p4d-dur-v1') || '[]')); } catch { return new Map(); } },
  set(m) { try { localStorage.setItem('p4d-dur-v1', JSON.stringify([...m])); } catch {} } };
let durEdits = durStore.get(), cpmInfo = null;

// calcula o cronograma (caminho crítico) com as durações atuais
function runCpm() {
  if (!xer) return;
  const cals = new Map();
  const calOf = id => {
    if (cals.has(id)) return cals.get(id);
    const c = xer.calendars.get(id), base = c && c.base_clndr_id && c.base_clndr_id !== id ? calOf(c.base_clndr_id) : null;
    const k = parseCalendar(c ? c.clndr_data : '(0||CalendarData()((0||DaysOfWeek()((0||1()())(0||2()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))(0||3()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))(0||4()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))(0||5()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))(0||6()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))(0||7()()))))', base);
    cals.set(id, k); return k;
  };
  const byId = new Map(xer.tasks.map(t => [t.id, t]));
  const items = [];
  for (const t of xer.tasks) {
    const cal = calOf(t.clndr || xer.defaultCal);
    if (t.dur0 === undefined) t.dur0 = t.dur ?? (t.start && t.end ? cal.work(toMin(t.start.toISOString().slice(0, 16)) , toMin(t.end.toISOString().slice(0, 16))) : 0);
    t.dur = durEdits.has(t.code) ? durEdits.get(t.code) : t.dur0;
    items.push({ id: t.id, dur: t.dur, cal, type: t.type, preds: (t.preds || []).filter(p => byId.has(p.id)), ref: t });
  }
  const start = toMin(xer.dataDate) ?? Math.min(...items.map(i => i.ref.start ? toMin(i.ref.start.toISOString().slice(0, 16)) : Infinity));
  const r = schedule(items, { start, lagCal: xer.lagCal });
  for (const i of items) { const t = i.ref; t.start = fromMin(i.es); t.end = fromMin(i.ef); t.tf = i.tf; t.critical = i.tf <= 0; t.calDay = 480; }
  if (!cpmInfo) cpmInfo = { finish0: r.finish };
  cpmInfo.finish = r.finish; cpmInfo.loops = r.loops;
  $('proj').textContent = (xer.project ? '· ' + xer.project + ' ' : '') + '· término ' + fmt(fromMin(r.finish));
}
const fmt = d => d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const status = s => { $('status').textContent = s; };
const tick = () => new Promise(r => setTimeout(r, 30));

function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);

async function loadFbx(file) {
  status(`Lendo ${file.name}…`); await tick();
  const buf = await file.arrayBuffer();
  const meta = readFbxMeta(buf);
  const group = new FBXLoader().parse(buf, '');
  group.name = file.name;
  const byNode = new Map();
  group.traverse(o => {
    if (o.isLine || o.isPoints) { o.visible = false; return; }
    if (!o.isMesh) return;
    o.userData.orig = o.material;
    let n = o, el = null;
    while (n && n !== group) {
      if (byNode.has(n)) { el = byNode.get(n); break; }
      const info = n.ID !== undefined && meta.has(n.ID) ? elementInfo(meta.get(n.ID)) : null;
      if (info) { el = { info, meshes: [], file: file.name }; byNode.set(n, el); elements.push(el); break; }
      n = n.parent;
    }
    o.userData.el = el;
    if (el) el.meshes.push(o);
  });
  root.add(group);
  files.push(file.name);
  fit();
  relink();
}

async function loadIfc(file) {
  status(`Lendo ${file.name}…`); await tick();
  const { group, items } = await readIfc(await file.arrayBuffer(), file.name, (i, n) => status(`Lendo ${file.name}… ${Math.round(i / n * 100)}%`));
  for (const it of items) {
    const info = elementInfo(it.props);
    const el = { info, meshes: it.meshes, file: file.name, props: it.props };
    for (const m of it.meshes) { m.userData.orig = m.material; m.userData.el = el; }
    elements.push(el);
  }
  root.add(group);
  files.push(file.name);
  fit();
  relink();
}

function fit() {
  root.position.set(0, 0, 0); root.updateMatrixWorld(true);
  // enquadra pelo miolo do modelo (percentis 5–95), ignorando peças soltas longe da obra
  const cs = [], box = new THREE.Box3(), v = new THREE.Vector3();
  root.traverse(m => { if (m.isMesh) { box.setFromObject(m); if (!box.isEmpty()) cs.push(box.getCenter(new THREE.Vector3())); } });
  if (!cs.length) return;
  const q = (ax, f) => { const a = cs.map(c => c[ax]).sort((x, y) => x - y); return a[Math.floor((a.length - 1) * f)]; };
  const lo = new THREE.Vector3(q('x', .05), q('y', .05), q('z', .05)), hi = new THREE.Vector3(q('x', .95), q('y', .95), q('z', .95));
  const core = new THREE.Box3();
  root.traverse(m => { if (m.isMesh) { box.setFromObject(m); box.getCenter(v); if (v.x >= lo.x - 1 && v.y >= lo.y - 1 && v.z >= lo.z - 1 && v.x <= hi.x + 1 && v.y <= hi.y + 1 && v.z <= hi.z + 1) core.union(box); } });
  const c = core.getCenter(new THREE.Vector3()), s = core.getSize(v).length() || 10;
  root.position.copy(c).multiplyScalar(-1); root.updateMatrixWorld(true);
  camera.near = s / 2000; camera.far = s * 200; camera.updateProjectionMatrix();
  camera.position.set(s * 0.9, s * 0.65, s * 0.9); controls.target.set(0, 0, 0); controls.update();
  $('drop').classList.add('hide');
}

function relink() {
  for (const o of root.children) o.updateMatrixWorld(true);
  if (!xer) { for (const el of elements) el.link = null; paint(); return renderGantt(); }
  const link = buildLinker(xer);
  const groups = new Map();
  for (const el of elements) {
    el.link = link(el.info); el.task = null; el.start = el.end = null; el.span = null; el.tasksAll = [];
    if (!el.link) continue;
    const g = groups.get(el.link.group) || []; g.push(el); groups.set(el.link.group, g);
  }
  const box = new THREE.Box3();
  for (const g of groups.values()) {
    const tasks = g[0].link.tasks;
    const elev = tasks.length > 1 && tasks.every(t => /eleva[çc][ãa]o\s*\d+/i.test(t.name));
    if (elev) {
      const sorted = [...tasks].sort((a, b) => +a.name.match(/eleva[çc][ãa]o\s*(\d+)/i)[1] - +b.name.match(/eleva[çc][ãa]o\s*(\d+)/i)[1]);
      for (const el of g) { box.makeEmpty(); el.meshes.forEach(m => box.expandByObject(m)); el.y = (box.min.y + box.max.y) / 2; }
      const ys = g.map(e => e.y), y0 = Math.min(...ys), y1 = Math.max(...ys), n = sorted.length;
      for (const el of g) {
        el.task = sorted[Math.min(n - 1, Math.floor((el.y - y0) / (y1 - y0 + 1e-9) * n))];
        el.link = { ...el.link, rule: el.link.rule + ', faixa de altura = elevação' };
      }
    } else if (tasks.length === 1) for (const el of g) el.task = tasks[0];
    else for (const el of g) el.span = tasks;
    for (const el of g) {
      const ts = el.task ? [el.task] : el.span;
      el.start = new Date(Math.min(...ts.map(t => t.start))); el.end = new Date(Math.max(...ts.map(t => t.end)));
      el.tasksAll = ts;
    }
  }
  const byCode = new Map(xer.tasks.map(t => [t.code, t]));
  for (const el of elements) {
    const k = keyOf(el);
    if (!manual.has(k)) { el.manual = false; continue; }
    const code = manual.get(k), t = byCode.get(code);
    if (code === '') { el.manual = true; el.link = { rule: 'desvinculado à mão' }; el.task = null; el.start = el.end = null; el.tasksAll = []; }
    else if (t) { el.manual = true; el.link = { rule: 'vínculo manual' }; el.task = t; el.tasksAll = [t]; el.start = t.start; el.end = t.end; }
  }
  const linked = elements.filter(e => e.start);
  const tm = new Map();
  for (const el of linked) for (const t of el.tasksAll) { const r = tm.get(t) || { t, els: [] }; r.els.push(el); tm.set(t, r); }
  tasksLinked = [...tm.values()].sort((a, b) => a.t.start - b.t.start);
  linkCount = new Map(tasksLinked.map(r => [r.t, r.els]));
  computeAgg();
  if (linked.length) {
    t0 = Math.min(...linked.map(e => +e.start)); t1 = Math.max(...linked.map(e => +e.end));
    cur = cur > 0 ? Math.min(Math.max(cur, t0), t1) : t0; $('slider').disabled = $('play').disabled = false; $('slider').value = (cur - t0) / (t1 - t0 || 1) * 1000;
  }
  $('kEl').textContent = `${linked.length} de ${elements.length}`;
  $('kTk').textContent = tasksLinked.length;
  renderGantt(); paint();
}

function stateOf(el) {
  if (!el.start) return 'unlinked';
  if (cur < el.start) return 'before';
  if (cur <= el.end) return 'doing';
  return 'done';
}
function paint() {
  const ghost = $('ghost').checked;
  let done = 0, linked = 0;
  for (const o of root.children) o.traverse(m => {
    if (!m.isMesh) return;
    const el = m.userData.el;
    const st = el && xer ? stateOf(el) : 'orig';
    if (el && el.start) { linked++; }
    let mat = m.userData.orig, vis = true;
    if (selected.has(el)) mat = M.sel;
    else if (st === 'before') { mat = M.ghost; vis = ghost; }
    else if (st === 'doing') mat = M.doing[el.info.disc] || M.doing.C;
    else if (st === 'unlinked' || (!el && xer)) mat = M.unlinked;
    if (m.material !== mat) m.material = mat;
    m.visible = vis;
  });
  const lk = elements.filter(e => e.start);
  done = lk.filter(e => cur > e.end).length;
  $('legend').hidden = !xer;
  $('kPc').textContent = lk.length ? Math.round(done / lk.length * 100) + '%' : '0%';
  $('date').textContent = xer && lk.length ? fmt(new Date(cur)) : '—';
  $('hud').hidden = !(xer && lk.length);
  $('hudDate').textContent = $('date').textContent;
  $('hudPc').textContent = lk.length ? `${Math.round(done / lk.length * 100)}% construído · ${lk.filter(e => cur >= e.start && cur <= e.end).length} peças em execução` : '';
  gantt?.redraw();
}

function computeAgg() {
  agg = new Map();
  if (!xer) return;
  const walk = w => {
    let st = Infinity, en = -Infinity, n = 0, tk = 0;
    for (const t of w.tasks) { if (t.start) st = Math.min(st, t.start); if (t.end) en = Math.max(en, t.end); n += linkCount.get(t)?.length || 0; tk++; }
    for (const k of w.kids) { const a = walk(k); st = Math.min(st, a.st); en = Math.max(en, a.en); n += a.n; tk += a.tk; }
    const r = { st, en, n, tk }; agg.set(w, r); return r;
  };
  for (const w of xer.wbs.values()) if (!xer.wbs.has(w.parent)) walk(w);
  if (!expanded.size) for (const [w, a] of agg) if (a.n) expanded.add(w.id);
}

// linhas do Gantt (árvore da EAP achatada, só os ramos abertos)
function ganttRows() {
  if (!xer) return [];
  const out = [], d = m => m === undefined ? undefined : m / 480;
  const taskRow = (t, depth) => {
    const n = linkCount.get(t)?.length || 0;
    out.push({ kind: 'task', key: 't:' + t.id, ref: t, depth, code: t.code, name: t.name, start: t.start, end: t.end, dur: d(t.dur), tf: d(t.tf), n,
      crit: t.critical, edited: durEdits.has(t.code), mile: /Mile/.test(t.type || ''), dim: !n && !onlyModel });
  };
  if (showCrit) { // só o caminho crítico, em ordem de início
    xer.tasks.filter(t => t.critical).sort((a, b) => a.start - b.start).forEach(t => taskRow(t, 0));
    return out;
  }
  if (query) {
    const ql = query.toLowerCase();
    xer.tasks.filter(t => (t.code + ' ' + t.name).toLowerCase().includes(ql) && (!onlyModel || linkCount.has(t))).slice(0, 2000).forEach(t => taskRow(t, 0));
    return out;
  }
  const node = (w, depth) => {
    const a = agg.get(w); if (!a || !a.tk || (onlyModel && !a.n)) return;
    const open = expanded.has(w.id);
    out.push({ kind: 'wbs', key: 'w:' + w.id, ref: w, depth, code: w.short && !w.name.startsWith(w.short) ? w.short : '', name: w.name,
      start: isFinite(a.st) ? new Date(a.st) : null, end: isFinite(a.en) ? new Date(a.en) : null, n: a.n, open });
    if (!open) return;
    for (const t of [...w.tasks].sort((p, q) => p.start - q.start)) if (!onlyModel || linkCount.has(t)) taskRow(t, depth + 1);
    for (const k of w.kids) node(k, depth + 1);
  };
  for (const w of xer.wbs.values()) if (!xer.wbs.has(w.parent)) node(w, 0);
  if (!xer.wbs.size) xer.tasks.filter(t => !onlyModel || linkCount.has(t)).forEach(t => taskRow(t, 0));
  return out;
}
let gantt = null;
function renderGantt() {
  if (!gantt) gantt = createGantt({
    onSelect: r => {
      if (r.kind === 'task') { selTask = r.ref; selWbs = null; selected = new Set(linkCount.get(r.ref) || []); }
      else { selWbs = r.ref; selTask = null; const s = new Set(); const walk = w => { for (const t of w.tasks) for (const e of linkCount.get(t) || []) s.add(e); w.kids.forEach(walk); }; walk(r.ref); selected = s; }
      renderGantt(); paint(); showInfo();
    },
    onToggle: r => { expanded.has(r.ref.id) ? expanded.delete(r.ref.id) : expanded.add(r.ref.id); renderGantt(); },
    onSetDate: t => { if (!(t1 > t0)) return; cur = Math.min(Math.max(t, t0), t1); $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint(); },
    getCur: () => xer && t1 > t0 ? cur : 0
  });
  const sel = selTask ? 't:' + selTask.id : selWbs ? 'w:' + selWbs.id : null;
  gantt.render(ganttRows(), sel, xer ? (query ? 'Nenhuma atividade encontrada.' : onlyModel ? 'Nenhuma atividade com peças. Desmarque “Só atividades com peças” (aba Exibir) para ver o cronograma todo.' : '') : 'Abra o cronograma (XER do Primavera P6 ou XML do MS Project).');
  $('gTitle').textContent = 'Gantt · ' + (showCrit ? 'caminho crítico' : query ? 'resultado da busca' : onlyModel ? 'atividades com peças do modelo' : 'cronograma completo');
}

function setManual(els, code) {
  for (const el of els) code === undefined ? manual.delete(keyOf(el)) : manual.set(keyOf(el), code);
  store.set(manual); relink(); showInfo();
}

function showInfo() {
  const info = $('info'); info.textContent = '';
  const els = [...selected].filter(Boolean);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const dlOf = rows => { const dl = document.createElement('dl'); for (const [k, v] of rows) if (v) dl.append(el('dt', '', k), el('dd', '', v)); return dl; };
  const btn = (txt, fn, primary) => { const b = el('button', primary ? 'pri' : '', txt); b.onclick = fn; return b; };
  const dias = m => m === undefined ? '' : (m / 480).toFixed(1).replace('.', ',') + ' d';
  if (selTask) {
    const t = selTask;
    info.append(el('h3', '', 'Atividade'), el('b', 'tt', t.name));
    info.append(dlOf([['Código', t.code], ['Início', fmt(t.start)], ['Término', fmt(t.end)], ['Duração', dias(t.dur) + (durEdits.has(t.code) ? ' (editada; original ' + dias(t.dur0) + ')' : '')],
      ['Folga total', t.tf !== undefined ? dias(t.tf) + (t.critical ? ' · caminho crítico' : '') : ''], ['Peças ligadas', String(linkCount.get(t)?.length || 0)]]));
    if (t.dur !== undefined && !/Mile/.test(t.type)) {
      const row = el('div', 'durrow');
      const lab = el('label', '', 'Nova duração (dias de 8 h)');
      const inp = el('input'); inp.type = 'number'; inp.min = '0'; inp.step = '0.5'; inp.value = +(t.dur / 480).toFixed(2); inp.id = 'durInput';
      const ok = btn('Recalcular', () => setDur(t, Math.round(Math.max(0, +inp.value || 0) * 480)), true);
      inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
      lab.append(inp); row.append(lab, ok);
      if (durEdits.has(t.code)) row.append(btn('Voltar ao original', () => setDur(t, null)));
      info.append(row);
    }
  } else if (selWbs) {
    const a = agg.get(selWbs) || {};
    info.append(el('h3', '', 'Grupo da EAP'), el('b', 'tt', selWbs.name));
    info.append(dlOf([['Código', selWbs.short], ['Início', isFinite(a.st) ? fmt(new Date(a.st)) : ''], ['Término', isFinite(a.en) ? fmt(new Date(a.en)) : ''], ['Atividades', String(a.tk || 0)], ['Peças ligadas', String(a.n || 0)]]));
  }
  if (cpmInfo && durEdits.size) {
    const p = el('p', 'delta');
    const dd = Math.round((cpmInfo.finish - cpmInfo.finish0) / 1440);
    p.textContent = `${durEdits.size} duração(ões) alterada(s). Término do projeto: ${fmt(fromMin(cpmInfo.finish))} (${dd === 0 ? 'sem mudança' : (dd > 0 ? '+' : '') + dd + ' dias corridos'}). `;
    p.append(btn('Desfazer todas', () => { durEdits = new Map(); durStore.set(durEdits); runCpm(); relink(); showInfo(); }));
    info.append(p);
  }
  if (els.length === 1) {
    const e = els[0], i = e.info;
    info.append(el('h3', '', 'Peça do modelo'), el('b', 'tt', i.desc || i.name || i.tag || 'Peça'));
    info.append(dlOf([['Tag', i.tag], ['Disciplina', (DISC[i.disc] || [i.disc])[0]], ['Tipo', i.type], ['Classe', i.ifc], ['GUID', i.guid], ['CWP', i.cwp], ['Arquivo', e.file],
      ['Atividade', e.start ? e.tasksAll.map(t => t.code + ' ' + t.name).join(' | ') : (xer ? 'nenhuma' : 'abra o cronograma')], ['Vínculo', e.link?.rule], ['Período', e.start ? fmt(e.start) + ' a ' + fmt(e.end) : '']]));
  } else if (els.length > 1) {
    const tags = [...new Set(els.map(e => e.info.tag).filter(Boolean))];
    info.append(el('h3', '', 'Peças selecionadas'), el('b', 'tt', els.length + ' peças'));
    info.append(dlOf([['Tags', tags.slice(0, 6).join(', ') + (tags.length > 6 ? '…' : '')], ['Vinculadas', String(els.filter(e => e.start).length)], ['Vínculo manual', String(els.filter(e => e.manual).length)]]));
  }
  const acts = el('div', 'acts');
  if (els.length) {
    if (selTask && xer) acts.append(btn(`Ligar ${els.length === 1 ? 'a peça' : 'as ' + els.length + ' peças'} a ${selTask.code}`, () => setManual(els, selTask.code), true));
    if (els.length === 1 && els[0].info.ifc && els[0].props) acts.append(btn('Selecionar a mesma classe', () => { selected = new Set(elements.filter(e => e.file === els[0].file && e.info.ifc === els[0].info.ifc)); paint(); showInfo(); }));
  }
  if (acts.children.length) info.append(acts);
  if (!selTask && !selWbs && !els.length) info.append(el('p', 'vazio', 'Clique numa peça no 3D (Shift + clique soma peças) ou numa atividade no Gantt. Para ligar à mão: escolha a atividade, selecione as peças e use a aba Vínculo 4D.'));
  // estado dos botões da faixa
  $('rbLink').disabled = !(selTask && els.length);
  $('rbUnlink').disabled = !els.some(e => e.start);
  $('rbReset').disabled = !els.some(e => e.manual);
  $('rbTag').disabled = !(els.length === 1 && els[0].info.tag);
  $('rbSelTask').disabled = !(selTask && linkCount.get(selTask)?.length);
}
function setDur(t, mins) {
  mins === null ? durEdits.delete(t.code) : durEdits.set(t.code, mins);
  durStore.set(durEdits); runCpm(); relink(); showInfo();
}
function clearSel() { selTask = null; selWbs = null; selected = new Set(); renderGantt(); paint(); showInfo(); }
function select(els) { selected = new Set(els); paint(); showInfo(); }

// seleção por clique no modelo
const ray = new THREE.Raycaster(); let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hits = ray.intersectObject(root, true).filter(h => h.object.visible && h.object.isMesh);
  const hit = hits.find(h => h.object.material !== M.ghost) || hits[0]; // peças ainda não construídas também podem ser escolhidas
  const el = hit && hit.object.userData.el;
  if (e.shiftKey || e.ctrlKey || e.metaKey) { if (el) { selected.has(el) ? selected.delete(el) : selected.add(el); select([...selected]); } return; }
  select(el ? [el] : []);
});

// arquivos
async function handle(list) {
  const arr = [...list];
  for (const f of arr.filter(f => /\.(xer|xml)$/i.test(f.name))) {
    status(`Lendo ${f.name}…`); await tick();
    try { xer = /\.xml$/i.test(f.name) ? readMspdi(await f.arrayBuffer()) : readXer(await f.arrayBuffer()); }
    catch (err) { status(`Erro ao ler ${f.name}: ${err.message}`); return; }
    expanded = new Set(); selTask = null; cpmInfo = null; loaded.schedule = { name: f.name, path: f.path || null };
    try { runCpm(); } catch (err) { console.error(err); status('Não foi possível calcular o caminho crítico: ' + err.message); }
  }
  for (const f of arr.filter(f => /\.(fbx|ifc)$/i.test(f.name))) {
    if (files.includes(f.name)) { status(`${f.name} já está aberto`); continue; }
    try { await (/\.ifc$/i.test(f.name) ? loadIfc(f) : loadFbx(f)); loaded.models.push({ name: f.name, path: f.path || null }); } catch (err) { status(`Erro ao ler ${f.name}: ${err.message}`); return; }
  }
  relink();
  status(`${files.length} modelo(s)${xer ? ', cronograma com ' + xer.tasks.length + ' atividades' : ''}`);
}
$('fFbx').onchange = e => handle(e.target.files);
if (isDesktop) { // no desktop usa a janela nativa, que dá o caminho do arquivo (para reabrir o projeto depois)
  document.body.classList.add('desktop');
  $('fFbx').onclick = async e => { e.preventDefault(); handle(await pickFiles('Abrir modelos', 'Modelos 3D', ['fbx', 'ifc'], true)); };
  $('fXer').onclick = async e => { e.preventDefault(); handle(await pickFiles('Abrir cronograma', 'Cronograma', ['xer', 'xml'], false)); };
  $('fPrj').onclick = async e => { e.preventDefault(); const [f] = await pickFiles('Abrir projeto', 'Projeto FV Planner 4D', ['p4d', 'json'], false); if (f) openProject(f); };
}
$('fPrj').onchange = e => { if (e.target.files[0]) openProject(e.target.files[0]); e.target.value = ''; };

// ---------- projeto (.p4d): arquivos usados, vínculos manuais, durações editadas e vista ----------
let projPath = null;
async function saveProject() {
  const name = (loaded.schedule?.name || 'projeto').replace(/\.[^.]+$/, '');
  const data = (where) => ({
    formato: 'fv-planner-4d', versao: 1, salvoEm: new Date().toISOString(),
    cronograma: loaded.schedule && fileRef(loaded.schedule, where), modelos: loaded.models.map(m => fileRef(m, where)),
    vinculosManuais: [...manual], duracoes: [...durEdits],
    vista: { camera: camera.position.toArray(), alvo: controls.target.toArray(), origem: root.position.toArray(), data: cur || null }
  });
  const fileRef = (f, where) => ({ nome: f.name, caminho: f.path, relativo: where && f.path ? relPath(where, f.path) : null });
  // no desktop o caminho relativo depende de onde o projeto vai ser salvo; grava, e regrava com os relativos
  const enc = o => new TextEncoder().encode(JSON.stringify(o, null, 1));
  let path;
  try { path = await saveBytes(projPath ? projPath.split(/[\\/]/).pop() : name + '.p4d', enc(data(null)), 'Projeto FV Planner 4D', ['p4d']); } catch (err) { status('Erro ao salvar: ' + err.message); return; }
  if (!path) return;
  if (isDesktop) { projPath = path; await saveBytesTo(path, enc(data(path))); }
  status(`Projeto salvo: ${path.split(/[\\/]/).pop()}`);
}
async function saveBytesTo(path, bytes) {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('gravar_arquivo', bytes, { headers: { caminho: encodeURIComponent(path) } });
}
async function openProject(file) {
  let p;
  try { p = JSON.parse(await file.text()); if (!['fv-planner-4d', 'planejador-4d'].includes(p.formato)) throw new Error('não é um projeto do FV Planner 4D'); }
  catch (err) { status(`Erro ao abrir ${file.name}: ${err.message}`); return; }
  manual = new Map(p.vinculosManuais || []); store.set(manual);
  durEdits = new Map(p.duracoes || []); durStore.set(durEdits);
  if (file.path) projPath = file.path;
  const want = [p.cronograma, ...(p.modelos || [])].filter(Boolean);
  const missing = [];
  if (isDesktop && file.path) { // reabre os arquivos sozinho: primeiro pelo caminho relativo ao projeto, depois pelo absoluto
    const got = [];
    for (const r of want) {
      if (r === p.cronograma ? loaded.schedule?.name === r.nome : files.includes(r.nome)) continue;
      let f = null;
      for (const c of [r.relativo && joinPath(file.path, r.relativo), r.caminho].filter(Boolean)) { try { status(`Lendo ${r.nome}…`); f = await readPath(c); break; } catch { /* tenta o próximo */ } }
      f ? got.push(f) : missing.push(r.nome);
    }
    if (got.length) await handle(got);
  } else for (const r of want) if (r === p.cronograma ? loaded.schedule?.name !== r.nome : !files.includes(r.nome)) missing.push(r.nome);
  if (xer) { cpmInfo = null; runCpm(); }
  relink(); showInfo();
  const v = p.vista;
  if (v && elements.length) {
    root.position.fromArray(v.origem); root.updateMatrixWorld(true);
    camera.position.fromArray(v.camera); controls.target.fromArray(v.alvo); controls.update();
    if (v.data && t1 > t0) { cur = Math.min(Math.max(v.data, t0), t1); $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint(); }
  }
  status(missing.length ? `Projeto aberto. Abra agora: ${missing.join(', ')}` : `Projeto ${file.name} aberto`);
}

// ---------- vídeo ----------
let vidCancel = false;
const logoImg = new Image(); logoImg.src = logoUrl;
function openVideo() { if (!xer || !elements.some(e => e.start)) { status('Abra o modelo e o cronograma antes de gerar o vídeo'); return; } $('vidDlg').showModal(); }
$('vidClose').onclick = () => { vidCancel = true; $('vidDlg').close(); };
$('vidGo').onclick = async () => {
  const [w, h] = $('vidRes').value.split('x').map(Number), secs = +$('vidLen').value, fps = 30;
  const go = $('vidGo'); go.disabled = true; vidCancel = false; setPlaying(false);
  const saved = { cur, size: renderer.getSize(new THREE.Vector2()), pr: renderer.getPixelRatio() };
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const title = (xer.project || loaded.schedule?.name || '');
  try {
    const r = await exportVideo({
      width: w, height: h, fps, frames: secs * fps, isCancelled: () => vidCancel,
      onProgress: f => { $('vidProg').value = f; $('vidMsg').textContent = `Gerando… ${Math.round(f * 100)}%`; },
      drawFrame: (i, n, ctx) => {
        cur = t0 + (t1 - t0) * i / Math.max(1, n - 1);
        paint(); controls.update(); renderer.render(scene, camera);
        { const gr = ctx.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f9fafc'); gr.addColorStop(1, '#e9ecf2'); ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h); }
        ctx.drawImage(renderer.domElement, 0, 0, w, h);
        const u = h / 720, lk = elements.filter(e => e.start), done = lk.filter(e => cur > e.end).length;
        ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(24 * u, 24 * u, 430 * u, 104 * u); ctx.fillStyle = '#EC008B'; ctx.fillRect(24 * u, 24 * u, 6 * u, 104 * u);
        ctx.fillStyle = '#0b0b0f'; ctx.font = `600 ${34 * u}px "Segoe UI", system-ui, sans-serif`; ctx.fillText(fmt(new Date(cur)), 44 * u, 70 * u);
        ctx.font = `${18 * u}px "Segoe UI", system-ui, sans-serif`; ctx.fillStyle = '#5a6072';
        ctx.fillText(`${Math.round(done / lk.length * 100)}% construído · ${title}`.slice(0, 48), 44 * u, 104 * u);
        ctx.fillStyle = '#d6dcf0'; ctx.fillRect(0, h - 8 * u, w, 8 * u); ctx.fillStyle = '#EC008B'; ctx.fillRect(0, h - 8 * u, w * i / Math.max(1, n - 1), 8 * u);
        if (logoImg.complete && logoImg.naturalWidth) { const lh = 52 * u, lw = lh * logoImg.naturalWidth / logoImg.naturalHeight; ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(w - lw - 44 * u, 24 * u, lw + 20 * u, lh + 16 * u); ctx.drawImage(logoImg, w - lw - 34 * u, 32 * u, lw, lh); }
        let x = 24 * u; ctx.font = `${16 * u}px "Segoe UI", system-ui, sans-serif`;
        for (const [, [nm, c]] of Object.entries(DISC)) { ctx.fillStyle = c; ctx.fillRect(x, h - 40 * u, 14 * u, 14 * u); ctx.fillStyle = '#0b0b0f'; ctx.fillText(nm, x + 20 * u, h - 28 * u); x += ctx.measureText(nm).width + 48 * u; }
      }
    });
    if (r) {
      $('vidMsg').textContent = 'Salvando…';
      const path = await saveBytes(`simulacao-4d.${r.ext}`, r.bytes, 'Vídeo', [r.ext]);
      $('vidMsg').textContent = path ? `Vídeo salvo: ${path.split(/[\\/]/).pop()} (${(r.bytes.length / 1e6).toFixed(1)} MB)` : 'Cancelado';
    } else $('vidMsg').textContent = 'Cancelado';
  } catch (err) { console.error(err); $('vidMsg').textContent = 'Erro: ' + err.message; }
  renderer.setPixelRatio(saved.pr); resize(); cur = saved.cur; $('slider').value = (cur - t0) / (t1 - t0 || 1) * 1000; paint();
  go.disabled = false;
};
$('fXer').onchange = e => handle(e.target.files);
view.addEventListener('dragover', e => e.preventDefault());
view.addEventListener('drop', e => { e.preventDefault(); handle(e.dataTransfer.files); });

$('slider').oninput = e => { cur = t0 + (t1 - t0) * e.target.value / 1000; paint(); };
$('ghost').onchange = paint;
$('onlyModel').onchange = e => { onlyModel = e.target.checked; renderGantt(); paint(); };
$('q').oninput = e => { query = e.target.value.trim(); renderGantt(); paint(); };
addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea')) return;
  if (e.key === 'Escape') clearSel();
  else if (e.key === ' ' && t1 > t0) { e.preventDefault(); setPlaying(!playing); }
});
let last = 0;
const PLAY = '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>', PAUSE = '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>';
function setPlaying(on) {
  playing = on; if (on && cur >= t1) cur = t0; last = performance.now();
  $('play').innerHTML = on ? PAUSE : PLAY; $('play').title = on ? 'Pausar' : 'Reproduzir';
  document.querySelectorAll('[data-play] span').forEach(s => s.textContent = on ? 'Pausar' : 'Reproduzir');
  document.querySelectorAll('[data-play] path').forEach(p => p.setAttribute('d', on ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'));
}
const setCur = t => { if (!(t1 > t0)) return; cur = Math.min(Math.max(t, t0), t1); $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint(); };
// ---------- faixa de comandos ----------
document.querySelectorAll('.rb-tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.rb-tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('.rb-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === b.dataset.tab));
});
const CMD = {
  openPrj: () => $('fPrj').click(), savePrj: () => saveProject(), openModels: () => $('fFbx').click(), openSched: () => $('fXer').click(),
  video: () => openVideo(), play: () => { if (t1 > t0) setPlaying(!playing); }, toStart: () => setCur(t0), toEnd: () => setCur(t1),
  fit: () => { if (elements.length) fit(); }, clearSel: () => clearSel(),
  crit: () => { showCrit = !showCrit; document.querySelectorAll('[data-toggle=crit]').forEach(b => b.classList.toggle('on', showCrit)); renderGantt(); },
  link: () => { const els = [...selected]; if (selTask && els.length) setManual(els, selTask.code); },
  unlink: () => setManual([...selected], ''), reset: () => setManual([...selected], undefined),
  selTag: () => { const [e] = selected; if (e?.info.tag) { selected = new Set(elements.filter(x => x.info.tag === e.info.tag)); paint(); showInfo(); } },
  selTask: () => { if (selTask) { selected = new Set(linkCount.get(selTask) || []); paint(); showInfo(); } },
  tglProps: b => { document.body.classList.toggle('noprops'); b.classList.toggle('on', !document.body.classList.contains('noprops')); },
  tglGantt: b => { document.body.classList.toggle('nogantt'); b.classList.toggle('on', !document.body.classList.contains('nogantt')); },
  zoomIn: () => gantt?.zoomIn(), zoomOut: () => gantt?.zoomOut(), zoomFit: () => gantt?.zoomFit(), goToday: () => gantt?.scrollToDate(cur),
  about: () => $('aboutDlg').showModal()
};
document.addEventListener('click', e => { const b = e.target.closest('[data-cmd]'); if (b && !b.disabled && CMD[b.dataset.cmd]) CMD[b.dataset.cmd](b); });
// ---------- divisórias arrastáveis ----------
function dragSplit(id, fn) {
  const s = $(id); let on = false;
  s.addEventListener('pointerdown', e => { on = true; s.setPointerCapture(e.pointerId); e.preventDefault(); });
  s.addEventListener('pointermove', e => { if (on) fn(e); });
  s.addEventListener('pointerup', () => { on = false; });
}
const ws = $('ws');
dragSplit('splitV', e => { const r = ws.getBoundingClientRect(); ws.style.setProperty('--propw', Math.min(Math.max(220, r.right - e.clientX), r.width * 0.6) + 'px'); });
dragSplit('splitH', e => { const r = ws.getBoundingClientRect(), top = Math.min(Math.max(120, e.clientY - r.top), r.height - 120); ws.style.setProperty('--topH', top + 'px'); ws.style.setProperty('--botH', (r.height - top - 6) + 'px'); });
dragSplit('splitG', e => { const r = $('gwrap').getBoundingClientRect(); $('gwrap').style.setProperty('--gtw', Math.min(Math.max(160, e.clientX - r.left), r.width - 120) + 'px'); });
$('logo').src = logoUrl; $('dropLogo').src = conchaUrl; $('aboutLogo').src = logoUrl;
function loop(now) {
  if (playing) {
    cur += (now - last) / 1000 * (+$('speed').value) * 864e5;
    if (cur >= t1) { cur = t1; setPlaying(false); }
    $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint();
  }
  last = now;
  controls.update(); renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
renderGantt();
showInfo();
  const lg = $('legend'); lg.hidden = true;
  lg.innerHTML = Object.values(DISC).map(([n, c]) => `<span><i style="background:${c}"></i>${n} em execução</span>`).join('') +
    '<span><i style="background:#8a93ad55;border:1px solid #8a93ad"></i>Ainda não iniciado</span><span><i style="background:#a3a9b8"></i>Sem atividade vinculada</span>';

}
