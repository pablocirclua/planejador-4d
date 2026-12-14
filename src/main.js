import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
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
  const pos = t1 > t0 ? (cur - t0) / (t1 - t0) * 100 : 0;
  document.querySelectorAll('.bar .now').forEach(n => n.style.left = pos + '%');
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

function bar(start, end, span0, span, color) {
  const b = document.createElement('div'); b.className = 'bar';
  if (start && end) {
    const i = document.createElement('i');
    i.style.left = (start - span0) / span * 100 + '%'; i.style.width = Math.max(0.6, (end - start) / span * 100) + '%';
    i.style.background = color; b.append(i);
  }
  const now = document.createElement('b'); now.className = 'now'; b.append(now);
  return b;
}

function renderGantt() {
  const g = $('gantt'); g.textContent = '';
  if (!xer) { g.innerHTML = '<p style="padding:14px;color:var(--mut)">Abra o cronograma (XER do P6 ou XML do MS Project).</p>'; return; }
  const all = xer.tasks.filter(t => t.start && t.end);
  const s0 = onlyModel && tasksLinked.length ? t0 : Math.min(...all.map(t => +t.start));
  const s1 = onlyModel && tasksLinked.length ? t1 : Math.max(...all.map(t => +t.end));
  const span = s1 - s0 || 1;
  const frag = document.createDocumentFragment();
  const taskRow = (t, depth) => {
    const els = linkCount.get(t) || [];
    const d = document.createElement('div'); d.className = 'row task' + (els.length ? '' : ' off') + (selTask === t ? ' sel' : '');
    d.style.paddingLeft = 14 + depth * 14 + 'px';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = (t.critical ? '● ' : '') + (durEdits.has(t.code) ? '✎ ' : '') + t.name; nm.title = t.name + (t.critical ? ' (caminho crítico)' : '');
    if (t.critical) d.classList.add('crit');
    const cd = document.createElement('div'); cd.className = 'cd';
    const a = document.createElement('span'); a.textContent = t.code;
    const b = document.createElement('span'); b.textContent = (els.length ? els.length + ' peças · ' : '') + fmt(t.start) + ' a ' + fmt(t.end);
    cd.append(a, b);
    const color = els.length ? (DISC[els[0].info.disc] || DISC.C)[1] : '#8a93ad';
    d.append(nm, cd, bar(t.start, t.end, s0, span, color));
    d.onclick = () => { selTask = t; selected = new Set(els); renderGantt(); paint(); showInfo(); };
    frag.append(d);
  };
  if (query) {
    const ql = query.toLowerCase();
    const hits = xer.tasks.filter(t => (t.code + ' ' + t.name).toLowerCase().includes(ql) && (!onlyModel || linkCount.has(t))).slice(0, 300);
    hits.forEach(t => taskRow(t, 0));
    if (!hits.length) frag.append(Object.assign(document.createElement('p'), { textContent: 'Nenhuma atividade encontrada.', style: 'padding:14px;color:var(--mut)' }));
  } else {
    const node = (w, depth) => {
      const a = agg.get(w); if (!a || !a.tk || (onlyModel && !a.n)) return;
      const open = expanded.has(w.id);
      const d = document.createElement('div'); d.className = 'row wbs'; d.style.paddingLeft = 14 + depth * 14 + 'px';
      const nm = document.createElement('div'); nm.className = 'nm';
      nm.textContent = (open ? '▾ ' : '▸ ') + (w.short && !w.name.startsWith(w.short) ? w.short + ' · ' : '') + w.name;
      const cd = document.createElement('div'); cd.className = 'cd';
      const x = document.createElement('span'); x.textContent = a.tk + ' ativ.' + (a.n ? ' · ' + a.n + ' peças' : '');
      const y = document.createElement('span'); y.textContent = isFinite(a.st) ? fmt(new Date(a.st)) + ' a ' + fmt(new Date(a.en)) : '';
      cd.append(x, y);
      d.append(nm, cd, bar(isFinite(a.st) && a.st, isFinite(a.en) && a.en, s0, span, 'var(--mut)'));
      d.onclick = () => { open ? expanded.delete(w.id) : expanded.add(w.id); renderGantt(); paint(); };
      frag.append(d);
      if (!open) return;
      for (const t of [...w.tasks].sort((p, q) => p.start - q.start)) if (!onlyModel || linkCount.has(t)) taskRow(t, depth + 1);
      for (const k of w.kids) node(k, depth + 1);
    };
    for (const w of xer.wbs.values()) if (!xer.wbs.has(w.parent)) node(w, 0);
    if (!xer.wbs.size) xer.tasks.filter(t => !onlyModel || linkCount.has(t)).forEach(t => taskRow(t, 0));
  }
  g.append(frag);
  $('gTitle').textContent = onlyModel ? 'Atividades com peças do modelo' : 'Cronograma completo';
}

function setManual(els, code) {
  for (const el of els) code === undefined ? manual.delete(keyOf(el)) : manual.set(keyOf(el), code);
  store.set(manual); relink(); showInfo();
}

function showInfo() {
  const info = $('info'); info.textContent = '';
  const els = [...selected].filter(Boolean);
  const dlOf = rows => { const dl = document.createElement('dl'); for (const [k, v] of rows) if (v) { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; dl.append(dt, dd); } return dl; };
  const btn = (txt, fn, primary) => { const b = document.createElement('button'); b.textContent = txt; b.onclick = fn; if (primary) b.className = 'pri'; return b; };
  if (selTask) {
    const h = document.createElement('b'); h.textContent = 'Atividade: ' + selTask.name;
    const tf = selTask.tf !== undefined ? (selTask.tf / 480).toFixed(1).replace('.', ',') + ' dias' : '';
    info.append(h, dlOf([['Código', selTask.code], ['Período', fmt(selTask.start) + ' a ' + fmt(selTask.end)], ['Folga total', tf + (selTask.critical ? ' (crítica)' : '')], ['Peças ligadas', String(linkCount.get(selTask)?.length || 0)]]));
    if (selTask.dur !== undefined && !/Mile/.test(selTask.type)) {
      const row = document.createElement('div'); row.className = 'durrow';
      const lab = document.createElement('label'); lab.textContent = 'Duração (dias de 8 h)';
      const inp = document.createElement('input'); inp.type = 'number'; inp.min = '0'; inp.step = '0.5'; inp.value = +(selTask.dur / 480).toFixed(2); inp.id = 'durInput';
      const ok = document.createElement('button'); ok.textContent = 'Recalcular'; ok.className = 'pri';
      ok.onclick = () => { const v = Math.max(0, +inp.value || 0); setDur(selTask, Math.round(v * 480)); };
      inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
      lab.append(inp); row.append(lab, ok);
      if (durEdits.has(selTask.code)) row.append(Object.assign(document.createElement('button'), { textContent: 'Voltar ao original (' + +(selTask.dur0 / 480).toFixed(2) + ' d)', onclick: () => setDur(selTask, null) }));
      info.append(row);
    }
  }
  if (cpmInfo && durEdits.size) {
    const p = document.createElement('p'); p.className = 'delta';
    const dd = Math.round((cpmInfo.finish - cpmInfo.finish0) / 1440);
    p.textContent = `${durEdits.size} duração(ões) alterada(s). Término do projeto: ${fmt(fromMin(cpmInfo.finish))} (${dd === 0 ? 'sem mudança' : (dd > 0 ? '+' : '') + dd + ' dias corridos'}).`;
    const u = document.createElement('button'); u.textContent = 'Desfazer todas'; u.onclick = () => { durEdits = new Map(); durStore.set(durEdits); runCpm(); relink(); showInfo(); };
    p.append(' ', u); info.append(p);
  }
  if (els.length === 1) {
    const e = els[0], i = e.info;
    const h = document.createElement('b'); h.textContent = 'Peça: ' + (i.desc || i.name || i.tag);
    info.append(h, dlOf([['Tag', i.tag], ['Disciplina', (DISC[i.disc] || [i.disc])[0]], ['Tipo', i.type], ['Classe', i.ifc], ['GUID', i.guid], ['CWP', i.cwp], ['Arquivo', e.file],
      ['Atividade', e.start ? e.tasksAll.map(t => t.code + ' ' + t.name).join(' | ') : (xer ? 'nenhuma' : 'abra o cronograma')], ['Regra', e.link?.rule], ['Período', e.start ? fmt(e.start) + ' a ' + fmt(e.end) : '']]));
  } else if (els.length > 1) {
    const h = document.createElement('b'); h.textContent = els.length + ' peças selecionadas';
    const tags = [...new Set(els.map(e => e.info.tag))];
    info.append(h, dlOf([['Tags', tags.slice(0, 6).join(', ') + (tags.length > 6 ? '…' : '')], ['Manuais', String(els.filter(e => e.manual).length)]]));
  }
  const acts = document.createElement('div'); acts.className = 'acts';
  if (els.length) {
    if (els.length === 1 && els[0].info.tag) acts.append(btn('Selecionar o tag inteiro', () => { selected = new Set(elements.filter(e => e.info.tag === els[0].info.tag)); paint(); showInfo(); }));
    if (els.length === 1 && els[0].info.ifc && els[0].props) acts.append(btn('Selecionar a mesma classe', () => { selected = new Set(elements.filter(e => e.file === els[0].file && e.info.ifc === els[0].info.ifc)); paint(); showInfo(); }));
    if (selTask && xer) acts.append(btn(`Ligar ${els.length === 1 ? 'a peça' : 'as ' + els.length + ' peças'} a ${selTask.code}`, () => setManual(els, selTask.code), true));
    if (els.some(e => e.start)) acts.append(btn('Desvincular', () => setManual(els, '')));
    if (els.some(e => e.manual)) acts.append(btn('Voltar à regra automática', () => setManual(els, undefined)));
  }
  if (selTask || els.length) acts.append(btn('Limpar seleção', clearSel));
  if (!selTask && !els.length) info.append(Object.assign(document.createElement('span'), { textContent: 'Clique numa peça (Shift + clique soma peças) ou numa atividade. Para ligar à mão: escolha a atividade, selecione as peças e clique em Ligar.' }));
  if (acts.children.length) info.append(acts);
}
function setDur(t, mins) {
  mins === null ? durEdits.delete(t.code) : durEdits.set(t.code, mins);
  durStore.set(durEdits); runCpm(); relink(); showInfo();
}
function clearSel() { selTask = null; selected = new Set(); renderGantt(); paint(); showInfo(); }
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
  $('fPrj').onclick = async e => { e.preventDefault(); const [f] = await pickFiles('Abrir projeto', 'Projeto 4D', ['p4d', 'json'], false); if (f) openProject(f); };
}
$('fPrj').onchange = e => { if (e.target.files[0]) openProject(e.target.files[0]); e.target.value = ''; };

// ---------- projeto (.p4d): arquivos usados, vínculos manuais, durações editadas e vista ----------
let projPath = null;
$('savePrj').onclick = async () => {
  const name = (loaded.schedule?.name || 'projeto').replace(/\.[^.]+$/, '');
  const data = (where) => ({
    formato: 'planejador-4d', versao: 1, salvoEm: new Date().toISOString(),
    cronograma: loaded.schedule && fileRef(loaded.schedule, where), modelos: loaded.models.map(m => fileRef(m, where)),
    vinculosManuais: [...manual], duracoes: [...durEdits],
    vista: { camera: camera.position.toArray(), alvo: controls.target.toArray(), origem: root.position.toArray(), data: cur || null }
  });
  const fileRef = (f, where) => ({ nome: f.name, caminho: f.path, relativo: where && f.path ? relPath(where, f.path) : null });
  // no desktop o caminho relativo depende de onde o projeto vai ser salvo; grava, e regrava com os relativos
  const enc = o => new TextEncoder().encode(JSON.stringify(o, null, 1));
  let path;
  try { path = await saveBytes(projPath ? projPath.split(/[\\/]/).pop() : name + '.p4d', enc(data(null)), 'Projeto 4D', ['p4d']); } catch (err) { status('Erro ao salvar: ' + err.message); return; }
  if (!path) return;
  if (isDesktop) { projPath = path; await saveBytesTo(path, enc(data(path))); }
  status(`Projeto salvo: ${path.split(/[\\/]/).pop()}`);
};
async function saveBytesTo(path, bytes) {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('gravar_arquivo', bytes, { headers: { caminho: encodeURIComponent(path) } });
}
async function openProject(file) {
  let p;
  try { p = JSON.parse(await file.text()); if (p.formato !== 'planejador-4d') throw new Error('não é um projeto do Planejador 4D'); }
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
$('vidBtn').onclick = () => { if (!xer || !elements.some(e => e.start)) { status('Abra o modelo e o cronograma antes de gerar o vídeo'); return; } $('vidDlg').showModal(); };
$('vidClose').onclick = () => { vidCancel = true; $('vidDlg').close(); };
$('vidGo').onclick = async () => {
  const [w, h] = $('vidRes').value.split('x').map(Number), secs = +$('vidLen').value, fps = 30;
  const go = $('vidGo'); go.disabled = true; vidCancel = false; playing = false; $('play').textContent = 'Reproduzir';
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
        ctx.fillStyle = '#eef2ff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(renderer.domElement, 0, 0, w, h);
        const u = h / 720, lk = elements.filter(e => e.start), done = lk.filter(e => cur > e.end).length;
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(24 * u, 24 * u, 430 * u, 104 * u);
        ctx.fillStyle = '#0b0b0f'; ctx.font = `600 ${34 * u}px "Space Grotesk", sans-serif`; ctx.fillText(fmt(new Date(cur)), 44 * u, 70 * u);
        ctx.font = `${18 * u}px Inter, sans-serif`; ctx.fillStyle = '#5a6072';
        ctx.fillText(`${Math.round(done / lk.length * 100)}% construído · ${title}`.slice(0, 48), 44 * u, 104 * u);
        ctx.fillStyle = '#d6dcf0'; ctx.fillRect(0, h - 8 * u, w, 8 * u); ctx.fillStyle = '#1240e0'; ctx.fillRect(0, h - 8 * u, w * i / Math.max(1, n - 1), 8 * u);
        let x = 24 * u; ctx.font = `${16 * u}px Inter, sans-serif`;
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
addEventListener('keydown', e => { if (e.key === 'Escape') clearSel(); });
let last = 0;
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pausar' : 'Reproduzir'; if (playing && cur >= t1) cur = t0; last = performance.now(); };
function loop(now) {
  if (playing) {
    cur += (now - last) / 1000 * (+$('speed').value) * 864e5;
    if (cur >= t1) { cur = t1; playing = false; $('play').textContent = 'Reproduzir'; }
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
