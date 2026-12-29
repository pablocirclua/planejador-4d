import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { findClashes } from './clash.js';
import { clashGeometry } from './clashd.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { readFbxMeta } from './fbxmeta.js';
import { loadIfc as readIfc } from './ifc.js';
import { readXer } from './xer.js';
import { readMspdi } from './mspdi.js';
import { writeMspdi } from './mspdiw.js';
import { readPmxml, isPmxml } from './pmxml.js';
import { parseCalendar, schedule, toMin, fromMin, levelStarts, resourceProfile } from './cpm.js';
import { elementInfo, buildLinker } from './link.js';
import { isDesktop, pickFiles, readPath, saveBytes, relPath, joinPath, fbxCacheState, convertFbx, cacheSource, pickFolder, writePath } from './platform.js';
import { pecaPorNomes, limpaNome } from './nomes.js';
import { fonteArquivo, abrirIndice, grupoDoModelo, montarAreas, escolherAreas, perguntar, niveisFvc } from './fvcload.js';
import { escolherEstrutura, pecaPelaEstrutura, contarNiveis, MODOS as MODOS_EST } from './estrutura.js';
import { exportVideo } from './video.js';
import { mountPanelUi, preparePanels, drawPanels, panelsReady, getPanelState, setPanelState } from './vpanels.js';
import { createGantt } from './gantt.js';
import { elementQty, sumQty, QTY } from './qto.js';
import { writeXlsx } from './xlsxw.js';
import { TRANSICOES, animAt, animDur, sortKeys } from './anim.js';
import { Pdf, textWidth } from './pdfw.js';
import { readCsv, readXlsx, toNum } from './sheet.js';
import { parseBudget, itemQtd, itemTotal, brl } from './budget.js';
import { normalizeProfiles, defaultProfiles, TIPOS, MODOS_FORA, MODOS_DURANTE, CRESC, legendColor, mix } from './profiles.js';
import { resourceTree, leavesOf, unitOf, TIPO, computeHisto, drawHisto, histoCsv } from './histo.js';
import { BUILTIN, PSEUDO, MODOS, taskFields, propNames, buildRuleLinker, previewRule } from './rules.js';
import { taskFieldList, pieceFieldList, fieldCtx, fmtField, compileFilter, PRESETS, OPS, OPS_OF, DEFAULT_COLS } from './fields.js';
import { createBatcher } from './batch.js';
import { createLod } from './lod.js';
import { createExcl, conjuntoAcima } from './excluir.js';
import { giraEmTorno, pontoSobRaio } from './orbita.js';
import { createAssistant } from './assist.js';
import { calcCC, febre, zonaFebre, minPorDia } from './ccpm.js';
import { checkSequence } from './seq.js';
import { skpToThree } from './skp.js';
import { pdfLinhas, lerQualidade } from './sanalyzer.js';
import { buildKb } from './assistkb.js';
import { patchXer, encode1252 } from './xerw.js';
import { parseDxf, dxfPieces, coreExtent, fillGeometry, lineGeometry, polyArea } from './plan2d.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { exportAR, caixaAR, triItens } from './arexp.js';
import { calcBanana, datasDasPecas, situacaoBanana, SIT, drawBanana, resumo as banResumo, bananaSheet, BASES as BAN_BASES, fmtPct as banPct } from './banana.js';
import logoUrl from './assets/logo-fv.png';
import conchaUrl from './assets/concha.png';

{
const $ = id => document.getElementById(id);
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.localClippingEnabled = true; // crescimento das peças nos perfis de aparência
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 10, 1e7);
camera.position.set(1000, 1000, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false; // soltou o botão ou a roda, a vista para na hora (sem deslizar)
controls.zoomToCursor = true; // a roda aproxima de onde o mouse aponta (obra grande: dá para chegar em qualquer canto)
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }; // segurar a roda do mouse arrasta a vista (a roda continua dando zoom)
let gravando = false; // vídeo sendo gravado (o laço da tela não desenha)
let batchStale = true; // lotes de desenho precisam ser conferidos
let dirty = true; // só redesenha quando algo muda (poupa a placa de vídeo e a bateria)
controls.addEventListener('change', () => { dirty = true; lod.moved(); });
renderer.domElement.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // sem a rolagem automática do Windows no botão do meio
// materiais iguais viram um só (o FBX cria um material por malha)
const matCache = new Map();
function shareMat(m) {
  if (Array.isArray(m)) return m.map(shareMat);
  const k = [m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.opacity, m.transparent, m.side, m.vertexColors, m.map?.uuid, m.wireframe].join('|');
  const got = matCache.get(k); if (got && got !== m) { m.dispose(); return got; }
  matCache.set(k, m); return m;
}
scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1, 2, 1.3); scene.add(sun);
const root = new THREE.Group(); scene.add(root);

const DISC = { C: ['Civil', '#e2600a'], S: ['Estrutura metálica', '#1240e0'], M: ['Mecânica', '#0f9d58'] };
// perfis de aparência: cores de cada situação (ficam salvas no navegador e no projeto)
const LOOK0 = { C: '#e2600a', S: '#1240e0', M: '#0f9d58', doneMode: 'orig', done: '#9aa3b5', demo: '#d01c1c', temp: '#f2a900' };
const jget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const batcher = createBatcher(scene, root);
batcher.enabled = jget('p4d-batch-v1', true);
// quadro longo demais faz o Windows reiniciar a placa de vídeo e o 3D congela: avisa, volta a desenhar com orçamento menor
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); lod.perdeu(); status('A placa de vídeo reiniciou o 3D (quadro pesado demais). Retomando com menos detalhe por quadro…'); });
renderer.domElement.addEventListener('webglcontextrestored', () => { batchStale = true; dirty = true; status('3D retomado'); });
const lod = createLod(); // modelo pesado: peças pequenas somem enquanto a vista se move
let look = { ...LOOK0, ...jget('p4d-look-v1', {}) };
let profiles = new Map(jget('p4d-prof-v1', [])); // código da atividade -> id do perfil (sem registro = construção)
let profDefs = normalizeProfiles(jget('p4d-profdefs-v1', null), look);
let rules = jget('p4d-rules-v1', null) || [{ ...BUILTIN }];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const profDef = id => profDefs.find(p => p.id === id) || profDefs[0];
const M = {
  doing: Object.fromEntries(Object.entries(DISC).map(([k, [, c]]) => [k, new THREE.MeshLambertMaterial({ color: c })])),
  done: new THREE.MeshLambertMaterial({ color: LOOK0.done }),
  demo: new THREE.MeshLambertMaterial({ color: LOOK0.demo }),
  temp: new THREE.MeshLambertMaterial({ color: LOOK0.temp }),
  ahead: new THREE.MeshLambertMaterial({ color: 0x06b6d4 }),
  late: new THREE.MeshLambertMaterial({ color: 0xdc2626 }),
  ghost: new THREE.MeshBasicMaterial({ color: 0x8a93ad, transparent: true, opacity: 0.08, depthWrite: false }),
  unlinked: new THREE.MeshLambertMaterial({ color: 0xa3a9b8, transparent: true, opacity: 0.35, depthWrite: false }),
  sel: new THREE.MeshLambertMaterial({ color: 0xffc400, emissive: 0x553300 }),
  clashA: new THREE.MeshLambertMaterial({ color: 0xe11d2a, emissive: 0x400000 }),
  clashB: new THREE.MeshLambertMaterial({ color: 0x16a34a, emissive: 0x003010 }),
  cpGrey: new THREE.MeshLambertMaterial({ color: 0xc3c7d0 })
};

let xer = null, elements = [], tasksLinked = [], t0 = 0, t1 = 0, cur = 0, playing = false, selected = new Set(), files = [];
let loaded = { schedule: null, models: [] }; // arquivos abertos (nome e, no desktop, caminho)
let selWbs = null, showCrit = false;
let hidden = new Set(), isolated = null; // peças ocultas / isoladas pelo usuário (só visualização)
let placements = new Map(jget('p4d-place-v1', [])), placing = null, pathing = null; // arquivo glTF/OBJ -> {p: posição, r: giro em graus}
let budget = jget('p4d-budget-v1', null), taskCost = new Map(), oSel = new Set(), bottomTab = 'gantt', qtyCache = new Map();
let histoOn = false, hVer = 0, hSel = jget('p4d-hsel-v1', null), hTree = null, hTreeOf = null, hCache = null, hKey = '', hHover = -1, hFind = () => -1;
const excl = createExcl({ root, keyOf: el => keyOf(el), getEls: () => elements, setEls: v => { elements = v; }, novoSolto: m => novoSolto(m) }); // partes excluídas dos modelos
excl.ler(jget('p4d-excl-v1', []));
const exclPilha = []; let malhaClicada = null; // lotes excluídos nesta sessão (Ctrl+Z) e a malha do último clique
let selTask = null, onlyModel = false, query = '', expanded = new Set(), agg = new Map(), linkCount = new Map();
// identidade da peça, que sobrevive à reexportação e à troca do nome do arquivo:
// GUID quando houver; senão tag + nome + caminho na árvore do modelo
const keyOf = el => el.info.guid ? 'g:' + el.info.guid : 'n:' + el.info.tag + '|' + el.info.name + '|' + (el.path || '');
const legacyKey = el => 'n:' + el.file + '|' + el.info.tag + '|' + el.info.name; // formato da v0.1–0.5
let manualInfo = new Map(jget('p4d-manual-info-v1', [])); // chave -> [tag, nome, arquivo], para sugerir troca quando a peça some
const store = { get() { try { return new Map(JSON.parse(localStorage.getItem('p4d-manual-v1') || '[]')); } catch { return new Map(); } },
  set(m) { try { localStorage.setItem('p4d-manual-v1', JSON.stringify([...m])); } catch {} } };
let manual = store.get();
const durStore = { get() { try { return new Map(JSON.parse(localStorage.getItem('p4d-dur-v1') || '[]')); } catch { return new Map(); } },
  set(m) { try { localStorage.setItem('p4d-dur-v1', JSON.stringify([...m])); } catch {} } };
let durEdits = durStore.get(), cpmInfo = null;
// avanço físico e linhas de base (fase 2)
let progEdits = new Map(jget('p4d-prog-v1', [])); // código -> { pct, as: 'AAAA-MM-DD', ae }
let unlinkedLook = jget('p4d-unl-v1', 'orig'); // peças sem atividade: 'orig' | 'cinza' | 'oculto'
let montagem = jget('p4d-mont-v1', 'juntas'); // montagem dentro da atividade: 'juntas' | 'seq' (propriedade Sequência) | 'baixo' (de baixo para cima)
let lev = { on: false, limites: {}, ...jget('p4d-lev-v1', {}) }, levInfo = null; // nivelamento de recursos: limite por dia útil de cada recurso
let statusDate = jget('p4d-status-v1', '') || ''; // data de status escolhida aqui ('' = a do arquivo)
let baselines = jget('p4d-bases-v1', []), baseSel = jget('p4d-basesel-v1', '') || ''; // [{id, nome, criada, datas: {código: [início, fim] em minutos}}]
let simMode = 'atual', cpmStart = 0, cpmItems = null, cpmVer = 0;
let ban = { base: 'plano', ...jget('p4d-ban-v1', {}) }, banRes = null, banKey = '', banHover = null; // curva banana
function n1(v) { return v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1 }); }
let sAnal = jget('p4d-sa-v1', null), saMap = null; // avaliação de qualidade do Schedule Analyzer (PDF lido)
let cc = { corte: 50, metodo: '', plano: null, ...jget('p4d-cc-v1', {}) }, ccRes = null; // corrente crítica: parâmetros e plano gravado (pulmões e gráfico de febre) // janela 1: 'atual' | 'base' | 'real' | 'comparar' | 'p50' | 'p80' | 'p90'
let simMode2 = 'real', split = false, vm = 'atual', probRes = jget('p4d-risk-v1', null), probMap = null; // janela 2, duas janelas, modo que está sendo pintado agora
const VISTAS = { atual: 'Planejado (cronograma atual)', base: 'Linha de base', real: 'Realizado (avanço até a data de status)', comparar: 'Planejado x linha de base', p50: 'Probabilístico P50', p80: 'Probabilístico P80', p90: 'Probabilístico P90', cedo: 'Mais cedo possível', tarde: 'Mais tarde possível', rtarde: 'Realizado x mais cedo e mais tarde' };
const saveProg = () => { jset('p4d-prog-v1', [...progEdits]); jset('p4d-status-v1', statusDate); jset('p4d-bases-v1', baselines); jset('p4d-basesel-v1', baseSel); };
const curBase = () => baselines.find(b => b.id === baseSel) || null;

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
    // avanço: do arquivo ou editado aqui (datas reais em dia; o horário vem do calendário da atividade)
    const pe = progEdits.get(t.code);
    let as = toMin(t.as), ae = toMin(t.ae), dur = t.dur;
    if (pe) {
      as = pe.as ? cal.add(toMin(pe.as + ' 00:00'), 0) : null;
      ae = pe.ae ? cal.sub(toMin(pe.ae + ' 00:00') + 1440, 0) : null;
      if (as != null && ae == null && pe.pct != null) dur = Math.round((durEdits.get(t.code) ?? (t.durTotal || t.dur0)) * (1 - Math.min(100, pe.pct) / 100));
    }
    t.pctEff = ae != null ? 100 : pe?.pct ?? (t.status === 'TK_Complete' ? 100 : t.pct || 0);
    items.push({ id: t.id, dur, cal, type: t.type, preds: (t.preds || []).filter(p => byId.has(p.id)), ref: t, actStart: as, actEnd: ae });
  }
  const start = toMin(statusDate || xer.dataDate) ?? Math.min(...items.map(i => i.ref.start ? toMin(i.ref.start.toISOString().slice(0, 16)) : Infinity));
  cpmStart = start; cpmItems = items;
  let r = schedule(items, { start, lagCal: xer.lagCal });
  levInfo = null;
  if (lev.on && xer.resources && Object.values(lev.limites).some(v => v > 0)) {
    const dem = i => (i.ref.rsrc || []).map(a => ({ r: a.r, qty: a.plan * (1 - Math.min(100, i.ref.pctEff || 0) / 100) }));
    const finish0 = r.finish, L = levelStarts(items, { start, lagCal: xer.lagCal, limits: lev.limites, dem });
    for (const i of items) i.notBefore = L.starts.get(i.id) ?? null;
    r = schedule(items, { start, lagCal: xer.lagCal });
    levInfo = { atrasadas: L.starts.size, finish0, overload: L.overload };
  }
  for (const i of items) { const t = i.ref; t._cal = i.cal; t._as = i.actStart; t._ae = i.actEnd; t._es = i.es; t._ef = i.ef; t._dur = i.dur; t.edited = progEdits.has(t.code); t._lev = i.notBefore != null && i.notBefore > (i._es0 ?? -Infinity); t.start = fromMin(i.es); t.end = fromMin(i.ef); t.tf = i.tf; t.done = !!i.done; t.active = !!i.active; t.critical = !i.done && i.tf <= 0; t.calDay = 480; }
  hVer++; cpmVer++; if (histoOn) renderHList();
  if (!cpmInfo) cpmInfo = { finish0: r.finish };
  cpmInfo.finish = r.finish; cpmInfo.loops = r.loops;
  $('proj').textContent = (xer.project ? '· ' + xer.project + ' ' : '') + '· término ' + fmt(fromMin(r.finish)) + (levInfo ? ' · nivelado' : '');
}
const fmt = d => d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const status = s => { $('status').textContent = s; };
const tick = () => new Promise(r => setTimeout(r, 30));

function resize() {
  if (gravando) return; // o vídeo usa a tela no tamanho dele
  dirty = true; lod?.limpou();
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
  group.userData.mpu = (meta.unitScale || 1) / 100; // FBX guarda centímetros por unidade
  const byNode = new Map(), byGen = new Map();
  let semProps = true; for (const r of meta.values()) if (Object.keys(r).length > 1) { semProps = false; break; }
  const pathOf = n => { const a = []; while (n && n !== group) { a.unshift(n.name); n = n.parent; } return a.join('/'); };
  const nomeDe = x => x.ID !== undefined ? meta.get(x.ID)?._name ?? x.name : x.name;
  const cadeiaDe = o => { const cad = [], idx = []; for (let x = o; x && x !== group; x = x.parent) { cad.push(nomeDe(x)); idx.push(x); } return { cad, idx }; };
  const est0 = await estruturaDe(file.name, () => { const cs = []; group.traverse(o => { if (o.isMesh) cs.push(cadeiaDe(o).idx); }); return contarNiveis(cs, nomeDe); });
  const est = est0 && est0.modo !== 'auto' ? est0 : null;
  group.traverse(o => {
    if (o.isLine || o.isPoints) { o.visible = false; return; }
    if (!o.isMesh) return;
    o.material = shareMat(o.material); o.userData.orig = o.material;
    // a peça é o ancestral mais próximo com tag; sem tag, o ancestral mais próximo que tenha propriedades (peça genérica)
    let n = o, el = null, gen = null;
    if (est) { // peças pela árvore do arquivo até o nível escolhido, ou o arquivo inteiro numa peça
      const { cad, idx } = cadeiaDe(o);
      const p = pecaPelaEstrutura(est, cad, file.name, cad[cad.length - 1]);
      const en = p.i < 0 ? group : idx[p.i];
      el = byNode.get(en);
      if (!el) {
        const props = p.i >= 0 && !semProps && en.ID !== undefined ? { ...(meta.get(en.ID) || {}), ...p.rec } : p.rec;
        el = { info: elementInfo(props), meshes: [], file: file.name, props, path: p.i < 0 ? file.name : pathOf(en), arvore: p.arvore, no: en };
        byNode.set(en, el); elements.push(el);
      }
      n = null;
    } else if (semProps) { // FBX só com nomes: a peça e os dados dela saem da árvore de nomes (nomes.js)
      const cad = [], idx = []; for (let x = o; x && x !== group; x = x.parent) { cad.push(x.ID !== undefined ? meta.get(x.ID)?._name ?? x.name : x.name); idx.push(x); }
      const p = pecaPorNomes(cad, cad[cad.length - 1]);
      if (p) { const en = idx[p.i]; el = byNode.get(en); if (!el) { el = { info: elementInfo(p.rec), meshes: [], file: file.name, props: p.rec, path: pathOf(en), area: limpaNome(cad[cad.length - 1]).nome, no: en }; byNode.set(en, el); elements.push(el); } }
      n = null;
    }
    while (n && n !== group) {
      if (byNode.has(n)) { el = byNode.get(n); break; }
      const rec = n.ID !== undefined ? meta.get(n.ID) : null;
      if (rec) {
        const info = elementInfo(rec);
        if (info) { el = { info, meshes: [], file: file.name, props: rec, path: pathOf(n), no: n }; byNode.set(n, el); elements.push(el); break; }
        if (!gen && Object.keys(rec).length > 1) gen = [n, rec];
      }
      n = n.parent;
    }
    if (!el && gen) {
      el = byGen.get(gen[0]);
      if (!el) { el = { info: elementInfo({ ...gen[1], _generic: true }), meshes: [], file: file.name, props: gen[1], path: pathOf(gen[0]), no: gen[0] }; byGen.set(gen[0], el); elements.push(el); }
    }
    o.userData.el = el;
    if (el) el.meshes.push(o);
  });
  root.add(group);
  files.push(file.name);
  group.userData.rot0 = group.rotation.clone(); { const pl = placements.get(file.name); if (pl) applyPlace(group, pl); }
  aplicarExcl(file.name); fit(); afterModelLoad(group);
  applySplits(file.name); aplicarExcl(file.name, true);
  relink();
}

// ---------- modelos pesados (FBX de centenas de MB a alguns GB) ----------
// No desktop, o FBX grande não passa pela memória da janela: o programa (Rust) lê o arquivo em partes e
// grava uma vez um cache compacto ao lado dele (MODELO.fbx.fvc); a janela lê o cache em blocos, só das áreas
// escolhidas, com barra de progresso. No navegador dá para abrir o .fvc direto (gerado no desktop).
const PERF = /[?&]perf\b/.test(location.search);
const FBX_GRANDE = 150 * 1048576, FBX_NAV_MAX = 600 * 1048576, FVC_PERGUNTA = 4e6, FVC_PRE = 12e6; // bytes, bytes, triângulos, triângulos
let fvcAreas = new Map(jget('p4d-fvc-areas-v1', [])); // arquivo -> nomes das áreas abertas (reabre igual)
function fvcBar(v, max) { // barra de progresso ao lado da mensagem de status
  let b = document.getElementById('fvcProg');
  if (!b) { b = document.createElement('progress'); b.id = 'fvcProg'; b.style.cssText = 'width:160px;height:10px;margin-left:10px;vertical-align:middle'; $('status').after(b); }
  if (v == null) { b.hidden = true; return; }
  b.hidden = false; b.max = max || 1; b.value = Math.min(v, max || 1);
}
const cancelado = () => Object.assign(new Error('abertura cancelada'), { cancel: true });
// como cada modelo vira peças (estrutura.js): arquivo -> { modo, nivel }. Perguntado ao abrir um modelo novo; fica no projeto.
let estrutura = new Map(jget('p4d-estrutura-v1', [])), perguntaEstrutura = false;
const abertos = new Map(); // arquivo -> File, para remontar as peças sem pedir o arquivo de novo
async function estruturaDe(nome, contar) {
  if (estrutura.has(nome) || !perguntaEstrutura) return estrutura.get(nome) || null;
  status(`${nome}: escolha como montar as peças…`);
  const r = await escolherEstrutura(nome, contar(), null, null);
  if (!r) throw cancelado();
  estrutura.set(nome, r); jset('p4d-estrutura-v1', [...estrutura]);
  return r;
}
async function loadModelFbx(file) {
  const fvc = /\.fvc$/i.test(file.name);
  abertos.set(file.name.replace(/\.fvc$/i, ''), file);
  if (fvc || (isDesktop && file.path && file.size >= FBX_GRANDE)) return loadFbxCache(file);
  const gb = (file.size / 1073741824).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  if (isDesktop && !file.path && file.size >= FBX_GRANDE) throw new Error(`modelo grande (${gb} GB): abra pelo botão Abrir modelos (em vez de arrastar), para o programa ler o arquivo em partes`);
  if (!isDesktop && file.size >= FBX_NAV_MAX) {
    const ok = await perguntar('Modelo muito grande para o navegador', `${file.name} tem ${gb} GB. No navegador ele precisa caber inteiro na memória da página, que costuma fechar acima de ~600 MB. Use o programa desktop (ele converte o FBX em partes para um cache compacto) ou abra aqui o .fvc gerado por ele.`, ['Tentar mesmo assim', 'Cancelar']);
    if (ok !== 0) throw cancelado();
  }
  return loadFbx(file);
}
async function loadFbxCache(file) {
  const fvc = /\.fvc$/i.test(file.name), nome = fvc ? file.name.replace(/\.fvc$/i, '') : file.name;
  let fonte;
  if (fvc) fonte = file.path ? cacheSource(file.path) : fonteArquivo(file);
  else {
    let st = await fbxCacheState(file.path);
    if (!st.valido) {
      const gb = (file.size / 1073741824).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
      const r = await perguntar('Modelo grande', `${file.name} tem ${gb} GB. Para abrir sem estourar a memória, o programa vai ler o FBX em partes e gravar uma única vez um cache compacto ao lado dele (${file.name}.fvc). Leva cerca de 15 a 30 segundos por GB; as próximas aberturas usam o cache e são rápidas. Se o FBX mudar, o cache é refeito sozinho.`, ['Converter e abrir', 'Cancelar']);
      if (r !== 0) throw cancelado();
      const FASE = { lendo: 'lendo a estrutura', geometria: 'convertendo a geometria', gravando: 'gravando o cache', pronto: 'pronto' };
      const t = performance.now();
      st = { cache: await convertFbx(file.path, (fase, feito, total) => { status(`Convertendo ${file.name}: ${FASE[fase] || fase}… ${total ? Math.round(feito / total * 100) : 0}%`); fvcBar(feito, total); }) };
      farNote = (farNote ? farNote + ' · ' : '') + `cache criado em ${((performance.now() - t) / 1000).toFixed(0)} s`;
    }
    fonte = cacheSource(st.cache);
  }
  status(`Lendo ${nome}…`); fvcBar(0, 1);
  try {
    const ix = await abrirIndice(fonte);
    const com = ix.areas.filter(a => a.malhas > 0);
    const salvas = fvcAreas.get(nome);
    let quer = salvas ? new Set(com.filter(a => salvas.includes(a.nome)).map(a => a.i)) : null;
    if (!quer?.size) { // modelo enorme: já vem marcado só o que cabe com folga (~12 mi de triângulos); o resto abre depois
      let soma = 0; const pre = new Set(com.filter(a => (soma += a.tri) <= FVC_PRE || a === com[0]).map(a => a.i));
      quer = ix.triangulos > FVC_PERGUNTA && com.length > 1 ? await escolherAreas(ix, nome, pre) : new Set(com.map(a => a.i));
    }
    if (!quer) throw cancelado();
    const est = await estruturaDe(nome, () => niveisFvc(ix));
    const group = grupoDoModelo(ix, nome);
    root.add(group); files.push(nome);
    group.userData.rot0 = group.rotation.clone(); { const pl = placements.get(nome); if (pl) applyPlace(group, pl); }
    const T = (n, t) => { if (PERF) console.log('PERF', n, Math.round(performance.now() - t)); return performance.now(); };
    let t = performance.now();
    await fvcMontar(group, ix, fonte, quer, est); t = T('montar', t);
    aplicarExcl(nome); t = T('excluidas', t); fit(); t = T('fit', t); afterModelLoad(group); t = T('after', t);
    applySplits(nome); aplicarExcl(nome, true); t = T('splits', t);
    relink(); T('relink', t);
    const tri = [...group.userData.fvc.areas].reduce((s, i) => s + ix.areas[i].tri, 0);
    farNote = (farNote ? farNote + ' · ' : '') + `${nome}: ${group.userData.fvc.areas.size} de ${com.length} área(s), ${Math.round(tri).toLocaleString('pt-BR')} triângulos`;
  } finally { fvcBar(null); }
}
async function fvcMontar(group, ix, fonte, quer, est) {
  let ultimo = 0;
  const els = await montarAreas(ix, fonte, group, { areas: quer, arquivo: group.name, elementInfo, shareMat, estrutura: est,
    progresso: (feito, total) => { fvcBar(feito, total); const agora = performance.now(); if (agora - ultimo > 250) { ultimo = agora; status(`Abrindo ${group.name}… ${total ? Math.round(feito / total * 100) : 100}%`); } } });
  for (const el of els) elements.push(el);
  fvcAreas.set(group.name, [...group.userData.fvc.areas].map(i => ix.areas[i].nome)); jset('p4d-fvc-areas-v1', [...fvcAreas]);
  batchStale = true; dirty = true;
}
async function fvcMaisAreas() { // abre outras áreas de um modelo grande já aberto
  const gs = root.children.filter(g => g.userData.fvc);
  if (!gs.length) { status('Nenhum modelo grande aberto: as áreas existem nos FBX grandes abertos pelo cache (.fvc)'); return; }
  const el = [...selected][0]; const g = gs.find(x => el && el.file === x.name) || gs[0];
  const st = g.userData.fvc, faltam = st.ix.areas.filter(a => a.malhas > 0 && !st.areas.has(a.i));
  if (!faltam.length) { status(`${g.name}: todas as áreas já estão abertas`); return; }
  const quer = await escolherAreas(st.ix, g.name, new Set(), st.areas); if (!quer?.size) return;
  try { await fvcMontar(g, st.ix, st.fonte, quer); } catch (err) { status('Erro ao abrir as áreas: ' + err.message); return; } finally { fvcBar(null); }
  aplicarExcl(g.name);
  for (const e of elements) if (e.file === g.name) e.qty = null;
  hVer++; relink(); fit(); paint();
  status(`${g.name}: ${st.areas.size} área(s) abertas`);
}

// Arquivo › Peças do modelo: muda como um modelo aberto vira peças (automático, até um nível da árvore,
// árvore completa, sem árvore) e remonta só esse modelo, mantendo a vista
async function pecasDoModelo() {
  const nomes = files.filter(f => abertos.has(f) && root.children.some(g => g.name === f));
  if (!nomes.length) { status('Abra um modelo FBX para escolher como ele vira peças'); return; }
  const sel = [...selected][0]?.file;
  let nome = nomes.includes(sel) ? sel : nomes[0];
  if (nomes.length > 1 && !nomes.includes(sel)) {
    const lista = nomes.slice(0, 5), r = await perguntar('Peças do modelo', 'Qual modelo? (dica: selecione uma peça do modelo antes)', [...lista, 'Cancelar']);
    if (r < 0 || r >= lista.length) return; nome = lista[r];
  }
  const g = root.children.find(x => x.name === nome);
  let cont;
  if (g.userData.fvc) cont = niveisFvc(g.userData.fvc.ix);
  else { const cs = []; g.traverse(o => { if (!o.isMesh) return; const c = []; for (let x = o; x && x !== g; x = x.parent) c.push(x); cs.push(c); }); cont = contarNiveis(cs, x => x.name); }
  const autoN = !estrutura.get(nome) || estrutura.get(nome).modo === 'auto' ? elements.filter(e => e.file === nome).length : null;
  const r = await escolherEstrutura(nome, cont, estrutura.get(nome) || { modo: 'auto' }, autoN);
  if (!r) return;
  estrutura.set(nome, r); jset('p4d-estrutura-v1', [...estrutura]);
  await remontar(nome);
}
async function remontar(nome) {
  const file = abertos.get(nome), g = root.children.find(c => c.name === nome); if (!file || !g) return;
  const view0 = { root: root.position.clone(), cam: camera.position.clone(), tgt: controls.target.clone(), near: camera.near, far: camera.far };
  excl.soltar(nome); root.remove(g); g.traverse(o => o.geometry?.dispose());
  elements = elements.filter(e => e.file !== nome); files = files.filter(f => f !== nome);
  selected = new Set(); hidden = new Set([...hidden].filter(e => e.file !== nome)); isolated = null; selTask = null; selWbs = null;
  batchStale = true; tree = null;
  try { await loadModelFbx(file); } catch (err) { status(`Erro ao remontar ${nome}: ${err.message}`); relink(); return; }
  root.position.copy(view0.root); root.updateMatrixWorld(true); camera.position.copy(view0.cam); controls.target.copy(view0.tgt);
  camera.near = view0.near; camera.far = view0.far; camera.updateProjectionMatrix(); controls.update(); updClip();
  hVer++; relink(); paint(); renderTree?.(); fvcBar(null);
  const est = estrutura.get(nome), n = elements.filter(e => e.file === nome).length;
  status(`${nome}: ${n.toLocaleString('pt-BR')} peça(s) — ${MODOS_EST[est.modo]}${est.modo === 'nivel' ? ' ' + est.nivel : ''}`); farNote = '';
}

// glTF/GLB e OBJ: objetos de canteiro (guindaste, andaime, contêiner). Cada objeto de primeiro nível vira uma peça.
async function loadMesh(file) {
  status(`Lendo ${file.name}…`); await tick();
  const buf = await file.arrayBuffer();
  let scene;
  let skpInfo = null;
  if (/\.obj$/i.test(file.name)) scene = new OBJLoader().parse(new TextDecoder().decode(buf));
  else if (/\.skp$/i.test(file.name)) { await tick(); skpInfo = skpToThree(buf, file.name); scene = skpInfo.scene; }
  else scene = (await new GLTFLoader().parseAsync(buf, '')).scene;
  const group = new THREE.Group(); group.name = file.name; group.add(scene);
  // fica na mesma unidade do primeiro modelo aberto (o FBX do Navisworks é em cm)
  const ref = root.children.find(g => g.userData.mpu)?.userData.mpu || 1;
  group.scale.setScalar(1 / ref); group.userData.mpu = ref; group.userData.obj = true; // glTF é em metros; OBJ sem unidade: tratado como metros
  const parts = scene.isMesh ? [scene] : scene.children; // um objeto por nó de primeiro nível (um guindaste = uma peça)
  const base = file.name.replace(/\.[^.]+$/, '');
  parts.forEach((part, i) => {
    const meshes = []; part.traverse(o => { if (o.isMesh) meshes.push(o); });
    if (!meshes.length) return;
    const props = { _name: part.name || (parts.length > 1 ? `${base} ${i + 1}` : base), _generic: true, 'Item - Name': part.name || base, 'Item - Source File': file.name, ...(skpInfo ? { _skp: true } : {}), ...Object.fromEntries(Object.entries(part.userData || {}).filter(([, v]) => typeof v !== 'object')) };
    const el = { info: elementInfo(props), meshes, file: file.name, props, path: part.name || String(i) };
    for (const m of meshes) { m.material = shareMat(m.material); m.userData.orig = m.material; m.userData.el = el; }
    elements.push(el);
  });
  root.add(group);
  files.push(file.name); aplicarExcl(file.name);
  const pl = placements.get(file.name);
  if (pl) applyPlace(group, pl);
  else if (coreBox) { // ao lado da obra, no nível do chão
    group.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(group), c = b.getCenter(new THREE.Vector3());
    root.updateMatrixWorld(true); const lo = root.worldToLocal(b.min.clone()), cl = root.worldToLocal(c.clone());
    group.position.add(new THREE.Vector3(coreBox.max.x - cl.x + (b.max.x - b.min.x) * 0.6, coreBox.min.y - lo.y, (coreBox.min.z + coreBox.max.z) / 2 - cl.z));
    savePlace(group);
  }
  if (!coreBox) fit(); else dirty = true;
  baseOf(group); drawPaths();
  relink();
  if (skpInfo) farNote = (farNote ? farNote + ' · ' : '') + `${file.name}: ${skpInfo.pecas} peça(s) (grupos/componentes), ${Math.round(skpInfo.triangulos).toLocaleString('pt-BR')} triângulos${skpInfo.ocultas ? `, ${skpInfo.ocultas} entidade(s) não lidas` : ''}`;
}
function applyPlace(group, pl) {
  const R = Math.PI / 180, mpu = group.userData.mpu || 1;
  group.position.fromArray(pl.p); group.rotation.set((pl.rx || 0) * R, (pl.r || 0) * R, (pl.rz || 0) * R);
  if (pl.s) group.scale.fromArray(pl.s).multiplyScalar(1 / mpu);
  group.userData.path = (pl.caminho || []).map(a => new THREE.Vector3().fromArray(a)); group.userData.giro = pl.giro || 0;
}
// pose de origem (base) e caminho animado: o objeto anda pelos pontos durante a atividade ligada a ele
function baseOf(g) { if (!g.userData.base) g.userData.base = { p: g.position.clone(), r: g.rotation.y }; return g.userData.base; }
function toBase(g) { const b = baseOf(g); g.position.copy(b.p); g.rotation.y = b.r; g.updateMatrixWorld(true); }
function savePlace(group, fromPose = true) { // fromPose: a pose atual vira a nova origem
  if (fromPose || !group.userData.base) group.userData.base = { p: group.position.clone(), r: group.rotation.y };
  const b = group.userData.base; group.userData.cOff = null;
  const deg = v => Math.round(v * 180 / Math.PI * 100) / 100, mpu = group.userData.mpu || 1;
  placements.set(group.name, { p: b.p.toArray(), r: deg(b.r), rx: deg(group.rotation.x), rz: deg(group.rotation.z), s: group.scale.toArray().map(v => Math.round(v * mpu * 1e4) / 1e4), caminho: (group.userData.path || []).map(v => v.toArray()), giro: group.userData.giro || 0 });
  jset('p4d-place-v1', [...placements]); drawPaths();
}
const objGroupOf = el => { if (!el) return null; let o = el.meshes[0]; while (o && o.parent !== root) o = o.parent; return o?.userData.obj ? o : null; };
const objGroups = () => root.children.filter(g => g.userData.obj);
// ---------- objetos criados no programa (caixa, cilindro, esfera, cone, quadrado, círculo) ----------
const PRIM = {
  caixa: { nome: 'Caixa', dims: { l: 4, a: 3, p: 4 } }, cilindro: { nome: 'Cilindro', dims: { r: 1.5, a: 4 } }, esfera: { nome: 'Esfera', dims: { r: 1.5 } },
  cone: { nome: 'Cone', dims: { r: 1.5, a: 3 } }, quadrado: { nome: 'Quadrado', dims: { l: 6, p: 6 } }, circulo: { nome: 'Círculo', dims: { r: 3 } }
};
const DIMN = { l: 'Largura (m)', a: 'Altura (m)', p: 'Profundidade (m)', r: 'Raio (m)' };
let prims = new Map(jget('p4d-prims-v1', [])); // id -> {tipo, nome, cor, dims}
const savePrims = () => jset('p4d-prims-v1', [...prims]);
function primGeom(tipo, d) { // em metros, com a base em y = 0
  let g;
  if (tipo === 'caixa') g = new THREE.BoxGeometry(d.l, d.a, d.p).translate(0, d.a / 2, 0);
  else if (tipo === 'cilindro') g = new THREE.CylinderGeometry(d.r, d.r, d.a, 40).translate(0, d.a / 2, 0);
  else if (tipo === 'esfera') g = new THREE.SphereGeometry(d.r, 40, 24).translate(0, d.r, 0);
  else if (tipo === 'cone') g = new THREE.ConeGeometry(d.r, d.a, 40).translate(0, d.a / 2, 0);
  else if (tipo === 'quadrado') g = new THREE.PlaneGeometry(d.l, d.p).rotateX(-Math.PI / 2).translate(0, 0.01, 0);
  else g = new THREE.CircleGeometry(d.r, 48).rotateX(-Math.PI / 2).translate(0, 0.01, 0);
  return g;
}
const unitRef = () => root.children.find(g => g.userData.mpu && !g.userData.prim)?.userData.mpu || 1;
function buildPrim(id, o) {
  const name = 'obj:' + id, ref = unitRef();
  let group = root.children.find(g => g.name === name);
  if (group) { const el = elements.find(e => e.file === name); if (el) elements.splice(elements.indexOf(el), 1); root.remove(group); }
  group = new THREE.Group(); group.name = name; group.userData.obj = true; group.userData.prim = id; group.userData.mpu = ref; group.scale.setScalar(1 / ref);
  const mat = new THREE.MeshStandardMaterial({ color: o.cor, roughness: 0.75, metalness: 0.05, side: /quadrado|circulo/.test(o.tipo) ? THREE.DoubleSide : THREE.FrontSide });
  const mesh = new THREE.Mesh(primGeom(o.tipo, o.dims), mat); mesh.name = o.nome; group.add(mesh);
  const props = { _name: o.nome, _generic: true, 'Item - Name': o.nome, 'Item - GUID': 'fv-obj-' + id, 'Item - Source File': 'Criado no FV Planner 4D', 'AutoCAD - ElementType': PRIM[o.tipo]?.nome || o.tipo };
  const el = { info: elementInfo(props), meshes: [mesh], file: name, props, path: id, prim: id };
  mesh.userData.orig = mat; mesh.userData.el = el;
  elements.push(el); root.add(group);
  const pl = placements.get(name); if (pl) applyPlace(group, pl);
  baseOf(group); primQty(el);
  return { group, el };
}
// peças planas (quadrado, círculo) não têm volume: área exata, já com a escala
function primQty(el) {
  el.qty = null; const o = prims.get(el.prim); if (!o || !/quadrado|circulo/.test(o.tipo)) return;
  const g = objGroupOf(el), k = g ? g.scale.clone().multiplyScalar(g.userData.mpu || 1) : new THREE.Vector3(1, 1, 1), d = o.dims;
  const w = (o.tipo === 'quadrado' ? d.l : 2 * d.r) * k.x, dp = (o.tipo === 'quadrado' ? d.p : 2 * d.r) * k.z;
  el.qty = { vol: 0, area: o.tipo === 'quadrado' ? w * dp : Math.PI * w * dp / 4, len: Math.max(w, dp), h: 0, n: 1 };
}
function buildPrims() { // depois de abrir modelos: refaz na unidade do modelo
  if (!prims.size) return;
  const ref = unitRef();
  for (const [id, o] of prims) { const g = root.children.find(x => x.name === 'obj:' + id); if (!g || g.userData.mpu !== ref) buildPrim(id, o); }
}
function addPrim(tipo) {
  if (!elements.some(e => !e.prim)) { status('Abra um modelo antes de criar objetos (eles ficam na unidade e na posição da obra)'); return; }
  const id = Date.now().toString(36), n = [...prims.values()].filter(o => o.tipo === tipo).length + 1;
  const o = { tipo, nome: `${PRIM[tipo].nome} ${n}`, cor: tipo === 'quadrado' || tipo === 'circulo' ? '#b8bcc6' : '#f2a900', dims: { ...PRIM[tipo].dims } };
  prims.set(id, o); savePrims();
  const { group, el } = buildPrim(id, o);
  // no ponto que a câmera olha, no nível do chão da obra
  root.updateMatrixWorld(true); const t = root.worldToLocal(controls.target.clone());
  group.position.set(t.x, coreBox ? coreBox.min.y : t.y, t.z); savePlace(group);
  relink(); select([el]); setTMode('translate', true);
  status(`${o.nome} criado. Arraste as setas para mover; ligue a uma atividade como qualquer peça`);
}
function delPrim() {
  const el = [...selected].find(e => e?.prim); if (!el) { status('Selecione um objeto criado no programa'); return; }
  const id = el.prim, name = 'obj:' + id, g = root.children.find(x => x.name === name);
  tc.detach(); if (g) root.remove(g); elements.splice(elements.indexOf(el), 1);
  prims.delete(id); savePrims(); placements.delete(name); jset('p4d-place-v1', [...placements]);
  selected = new Set(); relink(); showInfo(); status(`${el.info.name} excluído`);
}
// mover, rotacionar e escalar com as setas na tela (objetos criados e objetos de canteiro)
const tc = new TransformControls(camera, renderer.domElement);
scene.add(tc.getHelper());
let tMode = null;
tc.addEventListener('dragging-changed', e => {
  controls.enabled = !e.value;
  if (!e.value && tc.object) { const g = tc.object; (g.userData.path || []).length && g.userData.base && g.userData.dragFrom && g.userData.path.forEach(v => v.add(g.position.clone().sub(g.userData.dragFrom))); g.userData.dragFrom = null; savePlace(g); const pe = elements.find(x => x.file === g.name && x.prim); if (pe) primQty(pe); else for (const x of elements) if (x.file === g.name) x.qty = null; hVer++; showObjPanel(); }
  else if (e.value && tc.object) tc.object.userData.dragFrom = tc.object.position.clone();
});
tc.addEventListener('objectChange', () => { const g = tc.object; if (g) { g.userData.base = { p: g.position.clone(), r: g.rotation.y }; g.userData.cOff = null; } dirty = true; updMarks?.(); });
tc.addEventListener('change', () => { dirty = true; });
function setTMode(m, force) {
  tMode = force ? m : tMode === m ? null : m;
  document.querySelectorAll('[data-tmode]').forEach(b => b.classList.toggle('on', b.dataset.tmode === tMode));
  syncTc();
}
const modelGroupOf = el => { if (!el?.meshes?.[0]) return null; let o = el.meshes[0]; while (o && o.parent !== root) o = o.parent; return o || null; };
let modelMove = false; // mover/girar o modelo inteiro (FBX/IFC em outra coordenada)
function syncTc() {
  const el1 = selected.size === 1 ? [...selected][0] : null;
  const g = el1 ? objGroupOf(el1) || (modelMove ? modelGroupOf(el1) : null) : null;
  if (g && tMode) { if (tc.object !== g) tc.attach(g); tc.setMode(tMode); tc.setSpace(tMode === 'scale' ? 'local' : 'world'); }
  else if (tc.object) tc.detach();
  dirty = true;
}
function showObjPanel() {
  const el = selected.size === 1 ? [...selected][0] : null, o = el?.prim ? prims.get(el.prim) : null;
  $('objPanel').hidden = !o; if (!o) return;
  $('opNome').value = o.nome; $('opCor').value = o.cor;
  const box = $('opDims'); box.textContent = '';
  for (const [k, v] of Object.entries(o.dims)) {
    const lb = document.createElement('label'); lb.textContent = DIMN[k];
    const inp = document.createElement('input'); inp.type = 'number'; inp.min = '0.01'; inp.step = '0.1'; inp.value = v; inp.dataset.dim = k;
    lb.append(inp); box.append(lb);
  }
  const g = objGroupOf(el), mpu = g?.userData.mpu || 1;
  $('opEsc').textContent = g ? `Escala ${g.scale.toArray().map(v => (v * mpu).toLocaleString('pt-BR', { maximumFractionDigits: 2 })).join(' × ')} · use Escalar para esticar` : '';
}
function editPrim(fn) {
  const el = [...selected][0], o = el?.prim && prims.get(el.prim); if (!o) return;
  fn(o); savePrims();
  if (o.nome !== el.info.name) { el.info.name = o.nome; el.props._name = el.props['Item - Name'] = o.nome; }
  const m = el.meshes[0]; m.geometry.dispose(); m.geometry = primGeom(o.tipo, o.dims); m.userData.orig.color.set(o.cor); m.name = o.nome;
  primQty(el); hVer++; dirty = true; paint(); showInfo();
}
$('opNome').onchange = e => editPrim(o => { o.nome = e.target.value.trim() || o.nome; });
$('opCor').oninput = e => editPrim(o => { o.cor = e.target.value; });
$('opDims').addEventListener('change', e => { const k = e.target.dataset.dim, v = +e.target.value; if (k && v > 0) editPrim(o => { o.dims[k] = v; }); });
document.querySelectorAll('[data-prim]').forEach(b => b.onclick = () => addPrim(b.dataset.prim));
document.querySelectorAll('[data-tmode]').forEach(b => b.onclick = () => setTMode(b.dataset.tmode));
// dividir peças em partes construtivas (laje em 3 concretagens, pilar em 2 lances): cada parte tem chave própria e liga a outra atividade
let splits = new Map(jget('p4d-split-v1', [])); // chave da peça -> {n, eixo}
const _bb2 = new THREE.Box3();
function worldBox(el, out = new THREE.Box3()) {
  out.makeEmpty();
  for (const m of el.meshes) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); _bb2.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); out.union(_bb2); }
  if (el.part && !out.isEmpty()) { const { ax, lo, hi } = el.part, o = root.position[ax]; out.min[ax] = Math.max(out.min[ax], lo + o); out.max[ax] = Math.min(out.max[ax], hi + o); }
  return out;
}
const inPart = (el, p) => !el?.part || (v => v >= el.part.lo - 1e-6 && v <= el.part.hi + 1e-6)(p[el.part.ax] - root.position[el.part.ax]);
function updPartPlanes() {
  for (const el of elements) if (el.part) {
    const { ax, lo, hi } = el.part, o = root.position[ax], n = new THREE.Vector3(); n[ax] = 1;
    el._pp[0].set(n, -(lo + o)); el._pp[1].set(n.clone().negate(), hi + o);
  }
}
function partMat(el, mat) {
  let m = el._pm.get(mat.uuid);
  if (!m) { m = mat.clone(); m.clippingPlanes = [...el._pp, ...(mat.clippingPlanes || [])]; m.side = THREE.DoubleSide; el._pm.set(mat.uuid, m); }
  return m;
}
function splitEl(el, n, ax, save = true) {
  if (el.part || el.solto || n < 2 || objGroupOf(el)) return null;
  root.updateMatrixWorld(true);
  const wb = worldBox(el); if (wb.isEmpty()) return null;
  const lo = wb.min[ax] - root.position[ax], hi = wb.max[ax] - root.position[ax];
  const q = elementQty(el, elMpu(el)), k0 = keyOf(el), parts = [];
  for (let k = 0; k < n; k++) {
    const part = {
      info: { ...el.info, name: `${el.info.name} · parte ${k + 1}/${n}`, desc: el.info.desc ? `${el.info.desc} · parte ${k + 1}/${n}` : el.info.desc, guid: el.info.guid ? `${el.info.guid}#${k + 1}` : el.info.guid },
      meshes: [], file: el.file, props: { ...el.props, Parte: `${k + 1} de ${n}` }, path: (el.path || '') + `#${k + 1}`,
      part: { k, n, ax, lo: lo + (hi - lo) * k / n, hi: lo + (hi - lo) * (k + 1) / n, of: el }, _pp: [new THREE.Plane(), new THREE.Plane()], _pm: new Map(),
      qty: { vol: q.vol / n, area: q.area / n, len: ax === 'y' ? q.len : q.len / n, h: ax === 'y' ? q.h / n : q.h, n: 1 },
    };
    for (const m of el.meshes) {
      let c = m;
      if (k > 0) { const ud = m.userData; m.userData = {}; c = m.clone(); m.userData = ud; c.userData = { orig: ud.orig }; m.parent.add(c); }
      c.userData.el = part; part.meshes.push(c);
    }
    parts.push(part);
  }
  elements.splice(elements.indexOf(el), 1, ...parts);
  // o vínculo manual da peça inteira passa para as partes
  if (manual.has(k0)) for (const p of parts) if (!manual.has(keyOf(p))) { manual.set(keyOf(p), manual.get(k0)); manualInfo.set(keyOf(p), [p.info.tag, p.info.name, p.file]); }
  if (selected.has(el)) { selected.delete(el); parts.forEach(p => selected.add(p)); }
  if (hidden.has(el)) { hidden.delete(el); parts.forEach(p => hidden.add(p)); }
  if (save) { splits.set(k0, { n, eixo: ax }); jset('p4d-split-v1', [...splits]); store.set(manual); jset('p4d-manual-info-v1', [...manualInfo]); }
  updPartPlanes();
  return parts;
}
function joinEl(el) {
  const P = el.part?.of; if (!P) return null;
  const px = excl.lista.filter(r => r.el?.part?.of === P); if (px.length) { excl.restaurar(px); salvarExcl(); } // parte excluída volta com a peça inteira
  const parts = elements.filter(e => e.part?.of === P);
  for (const p of parts) {
    if (p.part.k === 0) p.meshes.forEach(m => { m.userData.el = P; m.material = m.userData.orig; });
    else p.meshes.forEach(m => m.parent?.remove(m));
    selected.delete(p); hidden.delete(p);
    const k = keyOf(p); manual.delete(k); manualInfo.delete(k);
  }
  const i = elements.indexOf(parts[0]); elements = elements.filter(e => e.part?.of !== P); elements.splice(i, 0, P);
  splits.delete(keyOf(P)); jset('p4d-split-v1', [...splits]); store.set(manual); jset('p4d-manual-info-v1', [...manualInfo]);
  return P;
}
function applySplits(file) {
  for (const el of elements.filter(e => e.file === file && !e.part)) { const sp = splits.get(keyOf(el)); if (sp) splitEl(el, sp.n, sp.eixo, false); }
}
// posição do grupo que põe o centro da base da caixa no ponto clicado (na pose de origem)
function posFor(group, pWorld) {
  toBase(group);
  const b = new THREE.Box3().setFromObject(group), bottom = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2);
  root.updateMatrixWorld(true);
  return group.position.clone().add(root.worldToLocal(pWorld.clone()).sub(root.worldToLocal(bottom)));
}
function placeAt(group, pWorld) {
  const np = posFor(group, pWorld), d = np.clone().sub(group.position);
  group.position.copy(np); (group.userData.path || []).forEach(v => v.add(d)); // o caminho acompanha o objeto
  savePlace(group); dirty = true; paint();
}
function addPathPoint(group, pWorld) { const np = posFor(group, pWorld); (group.userData.path ||= []).push(np); savePlace(group, false); dirty = true; paint(); }
function objWindow(g) { let s = Infinity, e = -Infinity; for (const el of elements) if (el.file === g.name && el.start) { s = Math.min(s, el.start); e = Math.max(e, el.end); } return s < e ? [s, e] : null; }
function applyObjMotion() {
  for (const g of objGroups()) {
    const b = baseOf(g), path = g.userData.path || [], giro = (g.userData.giro || 0) * Math.PI / 180;
    if (!g.userData.cOff) { toBase(g); root.updateMatrixWorld(true); g.userData.cOff = root.worldToLocal(new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3())).sub(b.p); }
    const w = (path.length || giro) && xer ? objWindow(g) : null;
    const f = w ? Math.min(1, Math.max(0, (cur - w[0]) / (w[1] - w[0]))) : 0;
    // posição ao longo da polilinha, proporcional à distância
    const pts = [b.p, ...path], seg = []; let tot = 0;
    for (let i = 1; i < pts.length; i++) { const d = pts[i].distanceTo(pts[i - 1]); seg.push(d); tot += d; }
    const pos = b.p.clone();
    if (tot > 0) { let t = f * tot, i = 0; while (i < seg.length - 1 && t > seg[i]) t -= seg[i++]; pos.lerpVectors(pts[i], pts[i + 1], seg[i] ? Math.min(1, t / seg[i]) : 1); }
    // giro em torno do centro da caixa
    const a = giro * f, c = g.userData.cOff, rc = c.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    pos.add(c).sub(rc);
    g.position.copy(pos); g.rotation.y = b.r + a;
  }
}
// caminhos desenhados como linha tracejada magenta (pela base do objeto)
const pathG = new THREE.Group(); pathG.name = '_caminhos'; root.add(pathG);
let pathsOn = true;
function drawPaths() {
  pathG.clear();
  if (!pathsOn) return;
  for (const g of objGroups()) {
    const path = g.userData.path || []; if (!path.length) continue;
    const b = baseOf(g), cur0 = g.position.clone(), r0 = g.rotation.y;
    toBase(g); root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g), bot = root.worldToLocal(new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2)).sub(b.p);
    g.position.copy(cur0); g.rotation.y = r0;
    const pts = [b.p, ...path].map(v => v.clone().add(bot).add(new THREE.Vector3(0, 0.05 / (g.userData.mpu || 1), 0)));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xEC008B, dashSize: 1 / (g.userData.mpu || 1), gapSize: 0.5 / (g.userData.mpu || 1), depthTest: false }));
    line.computeLineDistances(); line.renderOrder = 10; pathG.add(line);
    line.raycast = () => {};
    const dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: 0xEC008B, size: 9, sizeAttenuation: false, depthTest: false }));
    dots.renderOrder = 10; dots.raycast = () => {}; pathG.add(dots);
  }
  dirty = true;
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
  group.userData.mpu = 1; // web-ifc entrega a geometria em metros
  root.add(group);
  files.push(file.name);
  group.userData.rot0 = group.rotation.clone(); { const pl = placements.get(file.name); if (pl) applyPlace(group, pl); }
  aplicarExcl(file.name); fit(); afterModelLoad(group);
  applySplits(file.name); aplicarExcl(file.name, true);
  relink();
}

// caixa do miolo de um conjunto de malhas (percentis 5–95 dos centros), ignorando peças soltas longe da obra
function coreOf(meshes) {
  const cs = [], box = new THREE.Box3(), v = new THREE.Vector3(), boxes = [];
  for (const m of meshes) { // só a geometria da própria malha (setFromObject somaria os filhos, que no FBX podem ser outras peças)
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
    // caixa com NaN/infinito (geometria ou matriz ruim no arquivo) estragaria o enquadramento inteiro
    if (!box.isEmpty() && isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z)) { boxes.push(box.clone()); cs.push(box.getCenter(new THREE.Vector3())); } }
  if (!cs.length) return null;
  const q = (ax, f) => { const a = cs.map(c => c[ax]).sort((x, y) => x - y); return a[Math.floor((a.length - 1) * f)]; };
  const lo = new THREE.Vector3(q('x', .05), q('y', .05), q('z', .05)), hi = new THREE.Vector3(q('x', .95), q('y', .95), q('z', .95));
  const core = new THREE.Box3();
  boxes.forEach((b, i) => { v.copy(cs[i]); if (v.x >= lo.x - 1 && v.y >= lo.y - 1 && v.z >= lo.z - 1 && v.x <= hi.x + 1 && v.y <= hi.y + 1 && v.z <= hi.z + 1) core.union(b); });
  if (core.isEmpty()) return null;
  // peça enorme com o centro no miolo (terreno, malha de topografia) não estica a vista: corta a caixa a
  // meia largura do miolo (ou 2x o tamanho das peças maiores) para cada lado
  const ds = boxes.map(b => b.getSize(v).length()).sort((x, y) => x - y), dMed = ds[Math.floor((ds.length - 1) * 0.9)];
  const ext = hi.clone().sub(lo), m = Math.max(Math.max(ext.x, ext.y, ext.z) * 0.5, dMed * 2, 1);
  core.intersect(new THREE.Box3(lo.clone().subScalar(m), hi.clone().addScalar(m)));
  return core.isEmpty() ? null : core;
}
let coreBox = null; // miolo do modelo, em coordenadas do grupo raiz (para a caixa de corte)
function fit() {
  root.position.set(0, 0, 0); root.updateMatrixWorld(true);
  // enquadra pelo miolo do modelo, ignorando peças soltas longe da obra
  const ms = []; root.traverse(m => { if (m.isMesh) ms.push(m); });
  const core = coreOf(ms), v = new THREE.Vector3();
  if (!core) return;
  coreBox = core.clone(); clearMeasures();
  const c = core.getCenter(new THREE.Vector3()), s = core.getSize(v).length() || 10;
  root.position.copy(c).multiplyScalar(-1); root.updateMatrixWorld(true);
  camera.near = s / 2000; camera.far = s * 200; camera.updateProjectionMatrix();
  camera.position.set(s * 0.9, s * 0.65, s * 0.9); controls.target.set(0, 0, 0); controls.update();
  $('drop').classList.add('hide');
  updClip();
}

function relink() {
  tree = null; hVer++;
  if (extData.length || elements.some(e => e._extKeys)) applyExt();
  for (const o of root.children) o.updateMatrixWorld(true);
  if (!xer) { for (const el of elements) el.link = null; paint(); return renderGantt(); }
  const link = buildRuleLinker(rules, xer, buildLinker(xer));
  const groups = new Map();
  for (const el of elements) {
    el.link = link(el); el.task = null; el.start = el.end = null; el.span = null; el.tasksAll = [];
    if (!el.link) continue;
    const g = groups.get(el.link.group) || []; g.push(el); groups.set(el.link.group, g);
  }
  const box = new THREE.Box3();
  for (const g of groups.values()) {
    const tasks = g[0].link.tasks;
    const elev = tasks.length > 1 && tasks.every(t => /eleva[çc][ãa]o\s*\d+/i.test(t.name));
    if (elev) {
      const sorted = [...tasks].sort((a, b) => +a.name.match(/eleva[çc][ãa]o\s*(\d+)/i)[1] - +b.name.match(/eleva[çc][ãa]o\s*(\d+)/i)[1]);
      for (const el of g) { worldBox(el, box); el.y = (box.min.y + box.max.y) / 2; }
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
  let migrated = false;
  for (const el of elements) {
    const k = keyOf(el);
    if (!manual.has(k) && manual.has(legacyKey(el))) { manual.set(k, manual.get(legacyKey(el))); manual.delete(legacyKey(el)); migrated = true; }
    if (!manual.has(k)) { el.manual = false; continue; }
    const code = manual.get(k), t = byCode.get(code);
    if (code === '') { el.manual = true; el.link = { rule: 'desvinculado à mão' }; el.task = null; el.start = el.end = null; el.tasksAll = []; }
    else if (t) { el.manual = true; el.link = { rule: 'vínculo manual' }; el.task = t; el.tasksAll = [t]; el.start = t.start; el.end = t.end; }
  }
  if (migrated) store.set(manual);
  const linked = elements.filter(e => e.start);
  const tm = new Map();
  for (const el of linked) for (const t of el.tasksAll) { const r = tm.get(t) || { t, els: [] }; r.els.push(el); tm.set(t, r); }
  tasksLinked = [...tm.values()].sort((a, b) => a.t.start - b.t.start);
  linkCount = new Map(tasksLinked.map(r => [r.t, r.els]));
  computeSeqRank();
  computeAgg(); computeBaseEls(); computeProbEls(); applyBudget(); banCalc(true);
  const allT = (xer?.tasks || []).filter(t => t.start && t.end);
  if (linked.length || allT.length) {
    // a simulação vai do início ao término do cronograma inteiro (não só das atividades com peças)
    t0 = Infinity; t1 = -Infinity;
    for (const e of linked) { t0 = Math.min(t0, +e.start); t1 = Math.max(t1, +e.end); }
    for (const t of allT) { t0 = Math.min(t0, +t.start); t1 = Math.max(t1, +t.end); }
    for (const e of linked) if (e.bStart) { t0 = Math.min(t0, +e.bStart); t1 = Math.max(t1, +e.bEnd); }
    for (const e of linked) if (e.lEnd) { t0 = Math.min(t0, +e.eStart); t1 = Math.max(t1, +e.lEnd); }
    for (const e of linked) if (e.prob?.p90) { t0 = Math.min(t0, +e.prob.p50[0]); t1 = Math.max(t1, +e.prob.p90[1]); }
    cur = cur > 0 ? Math.min(Math.max(cur, t0), t1) : t0; $('slider').disabled = $('play').disabled = false; $('slider').value = (cur - t0) / (t1 - t0 || 1) * 1000;
  }
  $('kEl').textContent = `${linked.length} de ${elements.length}`;
  $('kTk').textContent = tasksLinked.length;
  renderGantt(); paint();
}

function applyLook() {
  for (const k of Object.keys(DISC)) M.doing[k].color.set(look[k]);
  jset('p4d-look-v1', look); jset('p4d-profdefs-v1', profDefs); updLegend();
}
const profOf = el => (el.task ? profiles.get(el.task.code) : el.tasksAll?.length ? profiles.get(el.tasksAll[0].code) : null) || 'build';
// itens da legenda: disciplinas (se algum perfil usa a cor da disciplina) e a cor "durante" de cada perfil em uso
function legendItems() {
  const used = new Set(['build', ...profiles.values()]), out = [];
  const defs = profDefs.filter(p => used.has(p.id));
  if (defs.some(p => p.durante.modo === 'disciplina')) for (const [k, [n]] of Object.entries(DISC)) out.push([n + ' em execução', look[k]]);
  for (const p of defs) { const c = legendColor(p, look); if (c) out.push([p.nome + (p.durante.cor2 ? ' (início)' : ''), c]); if (c && p.durante.cor2) out.push([p.nome + ' (fim)', p.durante.cor2]); }
  const b = profDef('build');
  if (b.depois.modo === 'cor') out.push(['Concluído', b.depois.cor]);
  return out;
}
function updLegend() {
  if (rev) { $('legend').innerHTML = Object.entries(REV_CAT).filter(([k]) => revShow.has(k)).map(([, [t, c]]) => `<span><i style="background:${c}"></i>${t}</span>`).join(''); $('legend').hidden = false; return; }
  if (clashView) { $('legend').innerHTML = '<span><i style="background:#e11d2a"></i>Peça A</span><span><i style="background:#16a34a"></i>Peça B</span><span><i style="background:#8a93ad55;border:1px solid #8a93ad"></i>Demais peças</span>'; return; }
  if (cprof.on && cLegend.length) { $('legend').innerHTML = `<b class="lgt">${esc(cprof.modo === 'calor' ? 'Mapa de calor: ' + (HEAT[cprof.calor]?.nome || '') : cprof.modo === 'filtros' ? 'Cor por filtro' : 'Cor por ' + (pieceFields().find(f => f.id === cprof.campo)?.label || 'propriedade'))}</b>` + cLegend.slice(0, 24).map(([n, c, k]) => `<span><i style="background:${c}"></i>${esc(n)} <small>${k}</small></span>`).join('') + (cLegend.length > 24 ? `<span>+${cLegend.length - 24}</span>` : ''); return; }
  if (simMode === 'rtarde' && !split) { $('legend').innerHTML = '<b class="lgt">Realizado x mais cedo e mais tarde</b>' + Object.values(SIT).map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('') + '<span><i style="background:#8a93ad55;border:1px solid #8a93ad"></i>Ainda não iniciado</span><span><i style="background:#a3a9b8"></i>Sem atividade vinculada</span>'; return; }
  $('legend').innerHTML = legendItems().map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join('') +
    (simMode === 'comparar' || (split && simMode2 === 'comparar') ? '<span><i style="background:#06b6d4"></i>Adiantado em relação à linha de base</span><span><i style="background:#dc2626"></i>Atrasado</span>' : '') +
    (simMode === 'rtarde' || (split && simMode2 === 'rtarde') ? Object.values(SIT).map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('') : '') +
    '<span><i style="background:#8a93ad55;border:1px solid #8a93ad"></i>Ainda não iniciado</span><span><i style="background:#a3a9b8"></i>Sem atividade vinculada</span>';
}
// materiais dos perfis: um por cor e transparência (arredondada), e cópias com plano de corte para o crescimento
const lookMats = new Map();
function matOf(hex, op) {
  op = Math.round(op * 20) / 20; const k = hex + '|' + op; let m = lookMats.get(k);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: hex, transparent: op < 1, opacity: op, depthWrite: op >= 0.95 }); lookMats.set(k, m); }
  return m;
}
function origOp(orig, op) {
  op = Math.round(op * 20) / 20; if (op >= 1) return orig;
  const k = orig.uuid + '|' + op; let m = lookMats.get(k);
  if (!m) { m = orig.clone(); m.transparent = true; m.opacity = op; m.depthWrite = false; lookMats.set(k, m); }
  return m;
}
const _gb = new THREE.Box3(), _bb = new THREE.Box3();
function growMat(el, base, f, dir) {
  if (!el._plane) { el._plane = new THREE.Plane(); el._gm = new Map(); }
  if (el._gf !== f || el._gdir !== dir) {
    worldBox(el, _gb);
    const ax = dir[0], sg = dir[1] === '+' ? 1 : -1, lo = _gb.min[ax], hi = _gb.max[ax], L = sg > 0 ? lo + (hi - lo) * f : hi - (hi - lo) * f;
    el._plane.normal.set(ax === 'x' ? -sg : 0, ax === 'y' ? -sg : 0, ax === 'z' ? -sg : 0); el._plane.constant = sg * L;
    el._gf = f; el._gdir = dir;
  }
  let m = el._gm.get(base.uuid);
  if (!m) { m = base.clone(); m.clippingPlanes = [el._plane]; m.side = THREE.DoubleSide; el._gm.set(base.uuid, m); }
  return m;
}
// aparência da peça pelo perfil da atividade, na situação atual
function lookAt(el, m, p, st) {
  const ghost = $('ghost').checked, orig = m.userData.orig;
  const fora = s => s.modo === 'oculto' ? [orig, false] : s.modo === 'fantasma' ? [M.ghost, ghost] : s.modo === 'cor' ? [matOf(s.cor, 1 - (s.transp || 0) / 100), true] : [origOp(orig, 1 - (s.transp || 0) / 100), true];
  if (st === 'before') return fora(p.antes);
  if (st === 'done') return fora(p.depois);
  const d = p.durante, f = fracOf(el);
  const op = 1 - ((d.transpIni || 0) + ((d.transpFim || 0) - (d.transpIni || 0)) * f) / 100;
  let mat = d.modo === 'original' ? origOp(orig, op) : matOf(d.modo === 'disciplina' ? look[el.info.disc] || look.C : mix(d.cor, d.cor2, f), op);
  if (d.crescimento && d.crescimento !== 'nenhum') mat = growMat(el, mat, Math.round(f * 200) / 200, d.crescimento);
  return [mat, true];
}
const stAt = (s, e) => !s ? 'unlinked' : cur < s ? 'before' : cur <= e ? 'doing' : 'done';
const dataStatus = () => { const v = statusDate || xer?.dataDate; return v ? new Date(String(v).replace(' ', 'T')) : null; };
// período da peça no modo em pintura (vm)
function winOf(el) {
  if (vm === 'base' && curBase()) return seqWin(el, el.bStart ? [el.bStart, el.bEnd] : null);
  if (vm === 'real' || vm === 'rtarde') return el.rStart ? [el.rStart, el.rEnd] : null;
  if (vm === 'cedo' || vm === 'tarde') { banCalc(); const k = vm === 'cedo' ? ['eStart', 'eEnd'] : ['lStart', 'lEnd']; return seqWin(el, el[k[0]] ? [el[k[0]], el[k[1]]] : null); }
  if (/^p\d+$/.test(vm)) return seqWin(el, el.prob?.[vm] || (el.start ? [el.start, el.end] : null));
  return seqWin(el, el.start ? [el.start, el.end] : null);
}
// montagem peça a peça: cada peça ocupa a sua fatia da duração da atividade, na ordem da sequência
function seqWin(el, w) {
  if (!w || !el.seqFr) return w;
  const s = +w[0], e = +w[1], [a, b] = el.seqFr;
  return [new Date(s + (e - s) * a), new Date(s + (e - s) * b)];
}
const seqProp = el => { const P = el.props || {}; for (const k in P) if (/(^|[\s_-])sequ[eê]ncia$/i.test(k)) { const v = parseFloat(String(P[k]).replace(',', '.')); if (isFinite(v)) return v; } return null; };
function computeSeqRank() {
  for (const el of elements) el.seqFr = null;
  if (montagem === 'juntas' || !xer) return;
  const byT = new Map(), box = new THREE.Box3();
  for (const el of elements) { if (!el.start || !el.task || el.tasksAll?.length !== 1) continue; const g = byT.get(el.task) || []; g.push(el); byT.set(el.task, g); }
  for (const g of byT.values()) {
    if (g.length < 2) continue;
    const val = new Map();
    for (const el of g) { let v = null;
      if (montagem === 'seq') v = seqProp(el);
      if (v === null) { worldBox(el, box); v = box.isEmpty() ? 0 : (montagem === 'seq' ? 1e6 : 0) + Math.round(box.min.y * 4) / 4; } // sem número: depois das numeradas, de baixo para cima
      val.set(el, v); }
    const nv = [...new Set(val.values())].sort((a, b) => a - b), n = nv.length; if (n < 2) continue;
    const ix = new Map(nv.map((v, i) => [v, i]));
    for (const el of g) { const i = ix.get(val.get(el)); el.seqFr = [i / n, (i + 1) / n]; }
  }
}
function stateOf(el) {
  if (!el.start) return 'unlinked';
  if (vm === 'real' || vm === 'rtarde') { if (!el.rStart || cur < el.rStart) return 'before'; return el.rEnd && cur > el.rEnd ? 'done' : 'doing'; }
  const w = winOf(el); return w ? stAt(w[0], w[1]) : 'before';
}
// fração executada da peça na data (para crescimento e transições do perfil)
function fracOf(el) {
  if (vm === 'real' || vm === 'rtarde') {
    if (!el.rStart) return 0;
    if (el.rEnd) return el.rEnd > el.rStart ? Math.min(1, Math.max(0, (cur - el.rStart) / (el.rEnd - el.rStart))) : 1;
    const sd = dataStatus(), k = (el.rPct || 0) / 100; // em andamento: chega ao % físico na data de status e para
    return sd && sd > el.rStart ? Math.min(1, Math.max(0, (cur - el.rStart) / (sd - el.rStart))) * k : k;
  }
  const w = winOf(el); if (!w) return 0; const [s0, e0] = w;
  return e0 > s0 ? Math.min(1, Math.max(0, (cur - s0) / (e0 - s0))) : 1;
}
const RANK = { before: 0, doing: 1, done: 2 };
// comparação com a linha de base na data da simulação: adiantada, atrasada ou no prazo
function cmpOf(el) {
  if (vm === 'rtarde') { // realizado x mais cedo e mais tarde possível (curva banana no modelo)
    if (!el.lStart || !el.start) return '';
    const r = RANK[stateOf(el)], w = (a, b) => { const x = seqWin(el, [a, b]); return RANK[stAt(x[0], x[1])]; };
    return situacaoBanana(r, w(el.eStart, el.eEnd), w(el.lStart, el.lEnd));
  }
  if (vm !== 'comparar' || !el.bStart || !el.start) return '';
  const d = RANK[stAt(el.start, el.end)] - RANK[stAt(el.bStart, el.bEnd)];
  return d > 0 ? 'ahead' : d < 0 ? 'late' : '';
}
// datas da linha de base de cada peça (a partir das atividades ligadas)
function computeBaseEls() {
  const b = curBase(), dt = v => v instanceof Date ? v : v ? new Date(String(v).replace(' ', 'T')) : null;
  for (const el of elements) { // realizado: datas reais das atividades ligadas
    el.rStart = el.rEnd = null; el.rPct = 0;
    const ts = el.tasksAll || []; if (!ts.length) continue;
    const as = ts.map(t => t._as != null ? fromMin(t._as) : dt(t.as)).filter(Boolean), ae = ts.map(t => t._ae != null ? fromMin(t._ae) : t._as !== undefined ? null : dt(t.ae)); // datas reais com o avanço editado aqui
    if (as.length) el.rStart = new Date(Math.min(...as));
    if (ae.every(Boolean)) el.rEnd = new Date(Math.max(...ae));
    el.rPct = ts.reduce((a, t) => a + ((t._ae ?? (t._as === undefined ? t.ae : null)) != null ? 100 : t.pctEff || 0), 0) / ts.length;
    if (el.rPct > 0 && !el.rStart) el.rStart = dt(ts[0].start); // tem avanço mas o arquivo não traz início real
  }
  for (const el of elements) {
    el.bStart = el.bEnd = null;
    if (!b || !el.tasksAll?.length) continue;
    let s = Infinity, e = -Infinity;
    for (const t of el.tasksAll) { const d = b.datas[t.code]; if (d) { s = Math.min(s, d[0]); e = Math.max(e, d[1]); } }
    if (isFinite(s)) { el.bStart = fromMin(s); el.bEnd = fromMin(e); }
  }
}
let needApply = true, appliedMode = null;
const CMPMAT = { ahead: M.ahead, late: M.late, ...Object.fromEntries(Object.entries(SIT).map(([k, [, c]]) => [k, new THREE.MeshLambertMaterial({ color: c })])) };
function applyMode(mode) {
  vm = mode; appliedMode = mode; needApply = false; batchStale = true;
  const ghost = $('ghost').checked;
  for (const o of root.children) o.traverse(m => {
    if (!m.isMesh || m.userData.bg) return;
    const el = m.userData.el;
    const st = el && xer ? stateOf(el) : 'orig';
    let mat = m.userData.orig, vis = true;
    const cp = el ? cmpOf(el) : '';
    if (selected.has(el)) mat = M.sel;
    else if (cp) mat = CMPMAT[cp];
    else if (st === 'unlinked' && (el?.prim || el?._len2 !== undefined)) mat = m.userData.orig; // objeto criado ou desenho 2D ainda sem atividade: fica com a cor dele
    else if (st === 'unlinked' || (!el && xer)) { if (unlinkedLook === 'orig') mat = m.userData.orig; else if (unlinkedLook === 'oculto') vis = false; else mat = M.unlinked; }
    else if (el && el.start && st !== 'orig') [mat, vis] = lookAt(el, m, profDef(profOf(el)), st);
    if (hidden.has(el) || (isolated && !isolated.has(el)) || fHide.has(el)) vis = false;
    else if (fGhost.has(el) && !selected.has(el)) { mat = M.ghost; vis = $('ghost').checked; }
    if (cprof.on && el && !selected.has(el) && (vis || !cprof.sim4d) && !hidden.has(el) && !fHide.has(el) && !(isolated && !isolated.has(el))) { // cor por propriedade
      const c = cMap.get(el);
      if (!cprof.sim4d || (mat !== M.ghost && mat !== M.unlinked)) {
        if (c) { mat = matOf(c, 1); vis = true; }
        else if (cprof.outros === 'cinza') { mat = M.cpGrey; vis = true; }
        else if (cprof.outros === 'transp') { mat = M.ghost; vis = ghost; }
      }
    }
    if (rev && el) { const rm = revMat(el); if (rm) { if (rm[0]) mat = rm[0]; vis = rm[1]; } }
    if (clashView) { // interferência aberta: A vermelho, B verde, o resto esmaecido
      const inA = clashView.a.has(el), inB = clashView.b.has(el);
      if (inA || inB) { mat = inA ? M.clashA : M.clashB; vis = true; } else if (vis) mat = M.ghost;
    }
    if (el?._pp) mat = partMat(el, mat);
    if (m.material !== mat) m.material = mat;
    m.visible = vis;
  });
}
function hudStats(mode) {
  const keep = vm; vm = mode;
  const lk = elements.filter(e => e.start), done = lk.filter(e => stateOf(e) === 'done').length, doing = lk.filter(e => stateOf(e) === 'doing').length;
  vm = keep; return { lk, done, doing, pc: lk.length ? Math.round(done / lk.length * 100) : 0 };
}
function paint() {
  dirty = true;
  if (actFilt.peca || (actFilt.ativ3d && actFilt.ativ)) computeFilterMask();
  if (cprof.on) computeColorMap(); else if (fHide.size || fGhost.size) { fHide = new Set(); fGhost = new Set(); }
  applyObjMotion(); updPartPlanes();
  if (histoOn) drawHistoNow();
  if (bottomTab === 'ban') drawBananaNow();
  needApply = true;
  const hs = hudStats(simMode);
  const lk = hs.lk;
  $('legend').hidden = !xer;
  $('kPc').textContent = hs.pc + '%';
  $('date').textContent = xer && lk.length ? fmt(new Date(cur)) : '—';
  $('hud').hidden = !(xer && lk.length);
  $('hudDate').textContent = $('date').textContent;
  $('hudPc').textContent = lk.length ? `${hs.pc}% construído · ${hs.doing} peças em execução` + (simMode === 'atual' ? costAt() : '') : '';
  $('hudMode').textContent = split || simMode !== 'atual' ? VISTAS[simMode] : '';
  $('hud2').hidden = !(split && xer && lk.length);
  if (split) { const h2 = hudStats(simMode2); $('hud2Mode').textContent = VISTAS[simMode2]; $('hud2Date').textContent = $('date').textContent; $('hud2Pc').textContent = `${h2.pc}% construído · ${h2.doing} peças em execução`; }
  $('view').classList.toggle('split', split);
  if (bottomTab === 'qto' && $('qScope').value === 'done') renderQto();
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
  if (!expanded.size) for (const w of xer.wbs.values()) if (!xer.wbs.has(w.parent) || !xer.wbs.has(xer.wbs.get(w.parent)?.parent)) expanded.add(w.id); // sem vínculos: abre os dois primeiros níveis
}

// linhas do Gantt (árvore da EAP achatada, só os ramos abertos)
function ganttRows() {
  if (!xer) return [];
  const out = [], d = m => m === undefined ? undefined : m / 480;
  const at = actTest(), ok = t => (!onlyModel || linkCount.has(t)) && (!at || at(t));
  const taskRow = (t, depth) => {
    const n = linkCount.get(t)?.length || 0;
    const bd = curBase()?.datas[t.code];
    out.push({ kind: 'task', key: 't:' + t.id, ref: t, depth, code: t.code, name: t.name, start: t.start, end: t.end, dur: d(t.dur), tf: d(t.tf), n,
      bs: bd ? fromMin(bd[0]) : null, be: bd ? fromMin(bd[1]) : null, pct: t.pctEff || 0,
      ...probRow(t),
      crit: t.critical, edited: durEdits.has(t.code), mile: /Mile/.test(t.type || ''), dim: !n && !onlyModel });
  };
  if (showCrit) { // só o caminho crítico, em ordem de início
    xer.tasks.filter(t => t.critical && (!at || at(t))).sort((a, b) => a.start - b.start).forEach(t => taskRow(t, 0));
    return out;
  }
  if (query) {
    const ql = query.toLowerCase();
    xer.tasks.filter(t => (t.code + ' ' + t.name).toLowerCase().includes(ql) && ok(t)).slice(0, 2000).forEach(t => taskRow(t, 0));
    return out;
  }
  const has = new Map(), hasOk = w => { if (has.has(w)) return has.get(w); const v = w.tasks.some(ok) || w.kids.map(hasOk).some(Boolean); has.set(w, v); return v; };
  const node = (w, depth) => {
    const a = agg.get(w); if (!a || !a.tk || !hasOk(w)) return;
    const open = expanded.has(w.id);
    out.push({ kind: 'wbs', key: 'w:' + w.id, ref: w, depth, code: w.short && !w.name.startsWith(w.short) ? w.short : '', name: w.name,
      start: isFinite(a.st) ? new Date(a.st) : null, end: isFinite(a.en) ? new Date(a.en) : null, n: a.n, open });
    if (!open) return;
    for (const t of [...w.tasks].sort((p, q) => p.start - q.start)) if (ok(t)) taskRow(t, depth + 1);
    for (const k of w.kids) node(k, depth + 1);
  };
  for (const w of xer.wbs.values()) if (!xer.wbs.has(w.parent)) node(w, 0);
  if (!xer.wbs.size) xer.tasks.filter(ok).forEach(t => taskRow(t, 0));
  return out;
}
function ganttSelect(r) {
  if (r.kind === 'task' && pick3d.size) { selTask = r.ref; selWbs = null; selected = new Set(pick3d); status(`Atividade ${r.ref.code} selecionada; ${pick3d.size} peça(s) do modelo continuam selecionadas. Clique com o botão direito › Associar`); }
  else if (r.kind === 'task') { selTask = r.ref; selWbs = null; selected = new Set(linkCount.get(r.ref) || []); }
  else { pick3d = new Set(); selWbs = r.ref; selTask = null; const s = new Set(); const walk = w => { for (const t of w.tasks) for (const e of linkCount.get(t) || []) s.add(e); w.kids.forEach(walk); }; walk(r.ref); selected = s; }
  renderGantt(); paint(); showInfo();
}
let gantt = null;
function renderGantt() {
  if (!gantt) gantt = createGantt({
    onSelect: r => ganttSelect(r),
    onToggle: r => { expanded.has(r.ref.id) ? expanded.delete(r.ref.id) : expanded.add(r.ref.id); renderGantt(); },
    onSetDate: t => { if (!(t1 > t0)) return; cur = Math.min(Math.max(t, t0), t1); $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint(); },
    getCur: () => xer && t1 > t0 ? cur : 0,
    getDataDate: () => xer && cpmStart ? +fromMin(cpmStart) : 0,
    getCell: (r, id) => { const f = fieldById(id); if (!f || (r.kind === 'wbs' && !f.wbs)) return ''; const o = r.kind === 'wbs' ? { ...r.ref, start: r.start, end: r.end } : r.ref; return fmtField(f, f.get(o, fctx())); },
    onColResize: (id, w) => { const c = ganttCols.find(x => x.id === id); if (c) { c.w = w; saveCols(); } },
    onHeadMenu: () => openCols(),
    onRowMenu: (r, e) => { if (r && r.kind === 'task' && r.ref !== selTask) ganttSelect(r); ctxMenu(e.clientX, e.clientY); }
  });
  if (gantt._cols !== xer) { gantt._cols = xer; applyCols(); }
  const sel = selTask ? 't:' + selTask.id : selWbs ? 'w:' + selWbs.id : null;
  fctxCache = null;
  gantt.render(ganttRows(), sel, xer ? (query || actFilt.ativ ? 'Nenhuma atividade atende à busca ou ao filtro.' : onlyModel ? 'Nenhuma atividade com peças. Desmarque “Só atividades com peças” (aba Exibir) para ver o cronograma todo.' : '') : 'Abra o cronograma (XER do Primavera P6 ou XML do MS Project).');
  const fa = actFilt.ativ && filterById(actFilt.ativ);
  $('gTitle').textContent = 'Gantt · ' + (showCrit ? 'caminho crítico' : query ? 'resultado da busca' : onlyModel ? 'atividades com peças do modelo' : 'cronograma completo') + (fa ? ' · filtro: ' + fa.nome : '');
}

// ---------- colunas do Gantt e filtros (atividades, 3D e personalizados) ----------
let ganttCols = jget('p4d-cols-v1', null) || DEFAULT_COLS.map(id => ({ id }));
let userFilters = jget('p4d-filt-v1', []); // filtros personalizados
let actFilt = { ativ: '', ativ3d: false, peca: '', acao: 'mostrar', ...jget('p4d-filtsel-v1', {}) };
let fctxCache = null, succMap = null, succOfXer = null, fHide = new Set(), fGhost = new Set(), fVer = 0;
const saveCols = () => jset('p4d-cols-v1', ganttCols);
const saveFilters = () => { jset('p4d-filt-v1', userFilters); jset('p4d-filtsel-v1', actFilt); };
const taskFieldsNow = () => taskFieldList(xer);
const fieldById = id => taskFieldsNow().find(f => f.id === id);
function fctx() {
  if (fctxCache) return fctxCache;
  if (succOfXer !== xer) { // sucessoras de cada atividade
    succOfXer = xer; succMap = new Map();
    const byId = new Map((xer?.tasks || []).map(t => [t.id, t]));
    for (const t of xer?.tasks || []) for (const p of t.preds || []) { const a = byId.get(p.id); if (a) { if (!succMap.has(a)) succMap.set(a, []); succMap.get(a).push([t, p]); } }
    fctx.byId = byId;
  }
  const b = curBase();
  fctxCache = fieldCtx({
    xer, fromMin, succOf: t => succMap.get(t), codeOf: id => fctx.byId?.get(id)?.code || '',
    base: t => { const d = b?.datas[t.code]; return d ? [fromMin(d[0]), fromMin(d[1])] : null; },
    calName: t => { const c = xer?.calendars?.get(t.clndr || xer.defaultCal); return c?.clndr_name || c?.name || (t.clndr ? String(t.clndr) : ''); },
    pieces: t => linkCount.get(t)?.length || 0, cost: t => taskCost.get(t.code), prob: (t, k) => probMap?.get(t.code)?.[k]?.[1],
    profile: t => profDef(profiles.get(t.code) || 'build')?.nome || '',
    cur: () => cur, statusDate: dataStatus, stateOf: e => { const k = vm; vm = simMode; const s = stateOf(e); vm = k; return s; }
  });
  return fctxCache;
}
function applyCols() {
  const all = taskFieldsNow();
  const cols = ganttCols.map(c => { const f = all.find(x => x.id === c.id); return f && { id: f.id, label: f.label, w: c.w || f.w, num: f.type === 'num' || f.type === 'date' }; }).filter(Boolean);
  gantt?.setColumns(cols.length ? cols : DEFAULT_COLS.map(id => all.find(f => f.id === id)).map(f => ({ id: f.id, label: f.label, w: f.w, num: f.type !== 'text' })));
}
function openCols() {
  const all = taskFieldsNow(), on = new Set(ganttCols.map(c => c.id));
  const order = [...ganttCols.map(c => all.find(f => f.id === c.id)).filter(Boolean), ...all.filter(f => !on.has(f.id))];
  $('colList').innerHTML = order.map(f => `<div class="cl" data-id="${esc(f.id)}"><label><input type="checkbox" ${on.has(f.id) ? 'checked' : ''} ${f.id === 'name' ? 'disabled' : ''}> ${esc(f.label)}</label><button data-mv="-1" title="Subir">▲</button><button data-mv="1" title="Descer">▼</button></div>`).join('');
  if (!$('colDlg').open) $('colDlg').showModal();
}
function readColList() {
  const all = taskFieldsNow();
  ganttCols = [...$('colList').children].filter(d => d.querySelector('input').checked).map(d => { const id = d.dataset.id, o = ganttCols.find(c => c.id === id); return { id, ...(o?.w ? { w: o.w } : {}) }; });
  if (!ganttCols.some(c => c.id === 'name')) ganttCols.splice(1, 0, { id: 'name' });
  void all; saveCols(); applyCols();
}
$('colList').addEventListener('change', readColList);
$('colList').addEventListener('click', e => {
  const b = e.target.closest('[data-mv]'); if (!b) return;
  const row = b.closest('.cl'), mv = +b.dataset.mv, sib = mv < 0 ? row.previousElementSibling : row.nextElementSibling;
  if (!sib) return; mv < 0 ? sib.before(row) : sib.after(row); readColList(); b.focus();
});
$('colDef').onclick = () => { ganttCols = DEFAULT_COLS.map(id => ({ id })); saveCols(); applyCols(); openCols(); };
$('colClose').onclick = () => $('colDlg').close();

// filtros
const allFilters = () => [...PRESETS, ...userFilters];
const filterById = id => allFilters().find(f => f.id === id);
function actTest() {
  const f = actFilt.ativ && filterById(actFilt.ativ); if (!f || !xer) return null;
  return compileFilter(f, taskFieldsNow(), fctx());
}
let pieceFieldsCache = null, pieceFieldsOf = null;
function pieceFields() {
  if (pieceFieldsOf !== elements.length + ':' + extVer) { pieceFieldsOf = elements.length + ':' + extVer; pieceFieldsCache = pieceFieldList(propNames(elements).slice(0, 300), { stateOf: e => fctx().stateOf(e) }); }
  return pieceFieldsCache;
}
// peças escondidas / esmaecidas pelos filtros (refeito a cada pintura, pois a situação na data muda)
function computeFilterMask() {
  fHide = new Set(); fGhost = new Set();
  const pf = actFilt.peca && filterById(actFilt.peca);
  const at = actFilt.ativ3d && actFilt.ativ ? actTest() : null;
  if (!pf && !at) return;
  fctxCache = null;
  const pt = pf ? compileFilter(pf, pieceFields(), fctx()) : null;
  for (const e of elements) {
    if (at && !(e.tasksAll || (e.task ? [e.task] : [])).some(at)) { fHide.add(e); continue; }
    if (!pt) continue;
    const m = pt(e);
    if (actFilt.acao === 'ocultar' ? m : actFilt.acao === 'mostrar' ? !m : false) fHide.add(e);
    else if (actFilt.acao === 'transp' && !m) fGhost.add(e);
  }
}
function fillFilterSelects() {
  const opt = (alvo, sel) => '<option value="">(nenhum)</option>' +
    ['Prontos', 'Personalizados'].map((g, i) => { const l = allFilters().filter(f => f.alvo === alvo && !!f.pronto === !i); return l.length ? `<optgroup label="${g}">${l.map(f => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}</optgroup>` : ''; }).join('');
  $('fAtiv').innerHTML = $('gFiltro').innerHTML = opt('ativ', actFilt.ativ);
  $('fPeca').innerHTML = opt('peca', actFilt.peca);
  $('fAtiv').value = $('gFiltro').value = actFilt.ativ; $('fPeca').value = actFilt.peca;
  $('fAtiv3d').checked = actFilt.ativ3d; $('fPecaAcao').value = actFilt.acao;
  $('gFiltro').classList.toggle('on', !!actFilt.ativ);
}
function setFilters(ch) {
  Object.assign(actFilt, ch);
  if (actFilt.ativ && !filterById(actFilt.ativ)) actFilt.ativ = '';
  if (actFilt.peca && !filterById(actFilt.peca)) actFilt.peca = '';
  if (ch.ativ && xer) { // abre a EAP até as atividades que passam no filtro
    fctxCache = null; const at = actTest();
    if (at) for (const t of xer.tasks) if ((!onlyModel || linkCount.has(t)) && at(t)) { let w = xer.wbs.get(t.wbs), g = 0; while (w && g++ < 60) { expanded.add(w.id); w = xer.wbs.get(w.parent); } }
  }
  saveFilters(); fillFilterSelects(); renderGantt(); paint();
  const fa = filterById(actFilt.ativ), fp = filterById(actFilt.peca);
  status(fa || fp ? 'Filtros: ' + [fa && 'atividades = ' + fa.nome, fp && '3D = ' + fp.nome].filter(Boolean).join(' · ') : 'Sem filtros');
}
$('fAtiv').onchange = e => setFilters({ ativ: e.target.value });
$('gFiltro').onchange = e => setFilters({ ativ: e.target.value });
$('fAtiv3d').onchange = e => setFilters({ ativ3d: e.target.checked });
$('fPeca').onchange = e => setFilters({ peca: e.target.value });
$('fPecaAcao').onchange = e => setFilters({ acao: e.target.value });
function selectByPieceFilter() {
  const pf = filterById(actFilt.peca); if (!pf) { status('Escolha um filtro 3D'); return; }
  fctxCache = null; const pt = compileFilter(pf, pieceFields(), fctx());
  selected = new Set(elements.filter(pt)); paint(); showInfo(); status(`${selected.size} peça(s) selecionada(s) pelo filtro ${pf.nome}`);
}

// editor de filtros personalizados
let fEdit = null; // id do filtro aberto no editor
function openFilters(id) {
  fEdit = id || fEdit || actFilt.ativ || allFilters()[0].id;
  renderFilterList(); renderFilterForm();
  if (!$('filtDlg').open) $('filtDlg').showModal();
}
function renderFilterList() {
  const grp = (alvo, t) => `<h4>${t}</h4>` + allFilters().filter(f => f.alvo === alvo).map(f => `<button type="button" role="option" data-id="${esc(f.id)}" aria-selected="${f.id === fEdit}">${esc(f.nome)}${f.pronto ? ' <small>pronto</small>' : ''}</button>`).join('');
  $('flList').innerHTML = grp('ativ', 'Atividades (Gantt)') + grp('peca', 'Peças (3D)');
}
function renderFilterForm() {
  const f = filterById(fEdit); if (!f) { $('flForm').innerHTML = ''; return; }
  const ro = f.pronto ? 'disabled' : '';
  const fields = f.alvo === 'ativ' ? taskFieldsNow() : pieceFields();
  const row = (r, i) => {
    const fd = fields.find(x => x.id === r.campo) || fields[0], ops = OPS_OF[fd?.type || 'text'];
    const noVal = ['vazio', 'nvazio', 'sim', 'nao'].includes(r.op);
    return `<div class="fr" data-i="${i}"><select data-k="campo" ${ro}>${fields.map(x => `<option value="${esc(x.id)}" ${x.id === fd?.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` +
      `<select data-k="op" ${ro}>${ops.map(o => `<option value="${o}" ${o === r.op ? 'selected' : ''}>${OPS[o]}</option>`).join('')}</select>` +
      `<input data-k="valor" value="${esc(r.valor ?? '')}" ${ro} ${noVal ? 'hidden' : ''} placeholder="${fd?.type === 'date' ? 'dd/mm/aaaa, data, hoje+30' : fd?.type === 'num' ? 'número' : 'texto (a|b = a ou b)'}">` +
      (ro ? '' : `<button type="button" data-del="${i}" title="Tirar a condição">×</button>`) + '</div>';
  };
  $('flForm').innerHTML =
    (f.pronto ? '<p class="fnote">Filtro pronto: não pode ser alterado. Use Duplicar para criar um personalizado a partir dele.</p>' : '') +
    `<label>Nome <input id="flNome" value="${esc(f.nome)}" ${ro}></label>` +
    `<div class="inl"><label>Vale para <select id="flAlvo" ${ro}><option value="ativ" ${f.alvo === 'ativ' ? 'selected' : ''}>atividades (Gantt)</option><option value="peca" ${f.alvo === 'peca' ? 'selected' : ''}>peças (3D)</option></select></label>` +
    `<label>Mostrar quando <select id="flModo" ${ro}><option value="e" ${f.modo !== 'ou' ? 'selected' : ''}>todas as condições valem (E)</option><option value="ou" ${f.modo === 'ou' ? 'selected' : ''}>qualquer condição vale (OU)</option></select></label></div>` +
    `<div class="frs">${(f.regras || []).map(row).join('')}</div>` + (ro ? '' : '<button type="button" id="flAddC">+ Condição</button>') +
    `<p class="fprev" id="flPrev"></p>`;
  previewFilter();
}
function previewFilter() {
  const f = filterById(fEdit); if (!f || !$('flPrev')) return;
  fctxCache = null;
  if (f.alvo === 'ativ') { if (!xer) { $('flPrev').textContent = 'Abra o cronograma para ver quantas atividades atendem.'; return; } const t = compileFilter(f, taskFieldsNow(), fctx()); $('flPrev').textContent = `${xer.tasks.filter(t).length} de ${xer.tasks.length} atividades atendem ao filtro.`; }
  else { if (!elements.length) { $('flPrev').textContent = 'Abra um modelo para ver quantas peças atendem.'; return; } const t = compileFilter(f, pieceFields(), fctx()); $('flPrev').textContent = `${elements.filter(t).length} de ${elements.length} peças atendem ao filtro.`; }
}
function editFilter(fn) {
  const f = userFilters.find(x => x.id === fEdit); if (!f) return;
  fn(f); saveFilters(); fillFilterSelects();
  if (actFilt.ativ === f.id || actFilt.peca === f.id) { renderGantt(); paint(); }
}
$('flForm').addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'flNome') { editFilter(f => f.nome = t.value || 'Filtro sem nome'); renderFilterList(); return; }
  if (t.dataset.k === 'valor') { const i = +t.closest('.fr').dataset.i; editFilter(f => f.regras[i].valor = t.value); previewFilter(); }
});
$('flForm').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'flAlvo') { editFilter(f => { f.alvo = t.value; f.regras = [{ campo: t.value === 'ativ' ? 'name' : '@tag', op: 'contem', valor: '' }]; if (actFilt.ativ === f.id) actFilt.ativ = ''; if (actFilt.peca === f.id) actFilt.peca = ''; }); renderFilterList(); renderFilterForm(); return; }
  if (t.id === 'flModo') { editFilter(f => f.modo = t.value); previewFilter(); return; }
  const k = t.dataset.k; if (!k || k === 'valor') return;
  const i = +t.closest('.fr').dataset.i;
  editFilter(f => {
    const r = f.regras[i]; r[k] = t.value;
    if (k === 'campo') { const fd = (f.alvo === 'ativ' ? taskFieldsNow() : pieceFields()).find(x => x.id === t.value); const ops = OPS_OF[fd?.type || 'text']; if (!ops.includes(r.op)) r.op = ops[0]; }
  });
  renderFilterForm();
});
$('flForm').addEventListener('click', e => {
  if (e.target.id === 'flAddC') { editFilter(f => { const l = f.regras.at(-1); f.regras.push({ campo: l?.campo || (f.alvo === 'ativ' ? 'name' : '@tag'), op: l?.op || 'contem', valor: '' }); }); renderFilterForm(); }
  const d = e.target.closest('[data-del]'); if (d) { editFilter(f => f.regras.splice(+d.dataset.del, 1)); renderFilterForm(); }
});
$('flList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; fEdit = b.dataset.id; renderFilterList(); renderFilterForm(); });
const newFid = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
$('flNew').onclick = () => {
  const cur0 = filterById(fEdit), alvo = cur0?.alvo || 'ativ';
  const f = { id: newFid(), nome: 'Novo filtro', alvo, modo: 'e', regras: [{ campo: alvo === 'ativ' ? 'name' : '@tag', op: 'contem', valor: '' }] };
  userFilters.push(f); saveFilters(); fEdit = f.id; fillFilterSelects(); renderFilterList(); renderFilterForm(); $('flNome')?.select();
};
$('flDup').onclick = () => {
  const o = filterById(fEdit); if (!o) return;
  const f = { id: newFid(), nome: o.nome + ' (cópia)', alvo: o.alvo, modo: o.modo || 'e', regras: JSON.parse(JSON.stringify(o.regras || [])) };
  userFilters.push(f); saveFilters(); fEdit = f.id; fillFilterSelects(); renderFilterList(); renderFilterForm();
};
$('flDel').onclick = () => {
  const i = userFilters.findIndex(x => x.id === fEdit); if (i < 0) { status('Filtros prontos não podem ser excluídos'); return; }
  userFilters.splice(i, 1); fEdit = null; setFilters({}); fEdit = allFilters()[0].id; renderFilterList(); renderFilterForm();
};
$('flApply').onclick = () => { const f = filterById(fEdit); if (!f) return; setFilters(f.alvo === 'ativ' ? { ativ: f.id } : { peca: f.id }); $('filtDlg').close(); };
$('flClose').onclick = () => $('filtDlg').close();
fillFilterSelects();

// ---------- cor por propriedade (como o Appearance Profiler do Navisworks) ----------
const CP_PAL = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#469990', '#9a6324', '#800000', '#808000', '#000075', '#ffe119', '#aaffc3', '#dcbeff', '#fabed4', '#a9a9a9'];
let cprof = { on: false, modo: 'prop', campo: '@disc', cores: [], regras: [], outros: 'manter', sim4d: false, ...jget('p4d-cprof-v1', {}) };
let cMap = new Map(), cLegend = [];
const saveCprof = () => jset('p4d-cprof-v1', cprof);
const cpVal = v => v === undefined || v === null || v === '' ? '(vazio)' : String(v);
function computeColorMap() {
  cMap = new Map(); cLegend = [];
  if (!cprof.on || !elements.length) return;
  fctxCache = null;
  if (cprof.modo === 'calor') { heatMap(); return; }
  if (cprof.modo === 'filtros') {
    const tests = cprof.regras.map(r => { const f = filterById(r.filtro); return f ? [compileFilter(f, pieceFields(), fctx()), r.cor, f.nome] : null; }).filter(Boolean);
    const n = tests.map(() => 0);
    for (const e of elements) for (let i = 0; i < tests.length; i++) if (tests[i][0](e)) { cMap.set(e, tests[i][1]); n[i]++; break; } // a primeira regra que atende vale
    cLegend = tests.map(([, c, nome], i) => [nome, c, n[i]]);
  } else {
    const f = pieceFields().find(x => x.id === cprof.campo); if (!f) return;
    const cor = new Map(cprof.cores), cnt = new Map();
    for (const e of elements) { const v = cpVal(f.get(e, fctx())), c = cor.get(v); cnt.set(v, (cnt.get(v) || 0) + 1); if (c) cMap.set(e, c); }
    cLegend = cprof.cores.filter(([v]) => cnt.has(v)).map(([v, c]) => [v, c, cnt.get(v)]);
  }
}
// ---------- mapas de calor: o modelo pintado por um número da atividade de cada peça ----------
const HEAT_CORES = ['#16a34a', '#84cc16', '#facc15', '#f97316', '#dc2626', '#7f1d1d'];
const HEAT = {
  folga: { nome: 'Folga total', faixas: [[-Infinity, -0.5, 'negativa', '#7f1d1d'], [-0.5, 0.5, 'zero (caminho crítico)', '#dc2626'], [0.5, 10, '1 a 10 dias', '#f97316'], [10, 30, '10 a 30 dias', '#facc15'], [30, 90, '30 a 90 dias', '#84cc16'], [90, Infinity, 'mais de 90 dias', '#16a34a']],
    val: t => t.done ? null : t.tf == null ? null : t.tf / 480 },
  atraso: { nome: 'Atraso x linha de base', precisa: () => curBase() ? '' : 'Grave e escolha uma linha de base (Planejamento) para ver o atraso',
    faixas: [[-Infinity, -5, 'adiantada', '#0ea5e9'], [-5, 5, 'no prazo (±5 dias)', '#16a34a'], [5, 30, '5 a 30 dias', '#facc15'], [30, 90, '30 a 90 dias', '#f97316'], [90, 180, '90 a 180 dias', '#dc2626'], [180, Infinity, 'mais de 180 dias', '#7f1d1d']],
    val: t => { const b = curBase()?.datas?.[t.code]; return b && t.end ? (+t.end - +fromMin(b[1])) / DAY : null; } },
  risco: { nome: 'Risco (P80 − planejado)', precisa: () => probRes ? '' : 'Importe o resultado do FV Riscos (Planejamento › Importar do FV Riscos)',
    faixas: [[-Infinity, 5, 'até 5 dias', '#16a34a'], [5, 15, '5 a 15 dias', '#84cc16'], [15, 30, '15 a 30 dias', '#facc15'], [30, 60, '30 a 60 dias', '#f97316'], [60, 120, '60 a 120 dias', '#dc2626'], [120, Infinity, 'mais de 120 dias', '#7f1d1d']],
    val: t => { if (!probMap) buildProbMap(); const p = probMap?.get(t.code)?.p80; return p && t.end ? (+new Date(p[1]) - +t.end) / DAY : null; } },
  custo: { nome: 'Custo da atividade', precisa: () => taskCost.size ? '' : 'Importe o orçamento e ligue os itens às atividades (Custos 5D)', quantis: true,
    val: t => taskCost.get(t.code) ?? null },
  avanco: { nome: '% concluído', faixas: [[-Infinity, 0.5, 'não iniciada', '#94a3b8'], [0.5, 25, '1 a 25%', '#fde68a'], [25, 50, '25 a 50%', '#facc15'], [50, 75, '50 a 75%', '#84cc16'], [75, 99.5, '75 a 99%', '#22c55e'], [99.5, Infinity, 'concluída', '#15803d']],
    val: t => t.pctEff ?? t.pct ?? 0 },
  medido: { nome: 'Avanço medido por peça', porPeca: true, precisa: () => medicao.size ? '' : 'Nenhuma peça medida ainda (Planejamento › Avanço pelo modelo)', faixas: [[-Infinity, 0.5, '0% (medida)', '#94a3b8'], [0.5, 50, '1 a 49%', '#facc15'], [50, 99.5, '50 a 99%', '#84cc16'], [99.5, Infinity, 'construída (100%)', '#15803d']],
    val: e => medicao.get(keyOf(e))?.pct ?? null },
  cpi: { nome: 'CPI (FV Custos)', precisa: () => fvCustos ? '' : 'Importe o resultado do FV Custos (aba Suíte FV)', faixas: [[-Infinity, 0.8, 'abaixo de 0,80', '#7f1d1d'], [0.8, 0.9, '0,80 a 0,90', '#dc2626'], [0.9, 0.95, '0,90 a 0,95', '#f97316'], [0.95, 1, '0,95 a 1,00', '#facc15'], [1, 1.05, '1,00 a 1,05', '#84cc16'], [1.05, Infinity, 'acima de 1,05', '#16a34a']],
    val: t => fvCustos?.ativ?.[t.code]?.cpi ?? null },
  spi: { nome: 'SPI (FV Custos)', precisa: () => fvCustos ? '' : 'Importe o resultado do FV Custos (aba Suíte FV)', faixas: [[-Infinity, 0.8, 'abaixo de 0,80', '#7f1d1d'], [0.8, 0.9, '0,80 a 0,90', '#dc2626'], [0.9, 0.95, '0,90 a 0,95', '#f97316'], [0.95, 1, '0,95 a 1,00', '#facc15'], [1, 1.05, '1,00 a 1,05', '#84cc16'], [1.05, Infinity, 'acima de 1,05', '#16a34a']],
    val: t => fvCustos?.ativ?.[t.code]?.spi ?? null },
  qualidade: { nome: 'Qualidade do cronograma (Schedule Analyzer)', precisa: () => sAnal ? '' : 'Importe a avaliação de qualidade do Schedule Analyzer (aba Suíte FV)',
    faixas: [[-Infinity, 0.5, 'sem apontamento', '#16a34a'], [0.5, 1.5, '1 regra não atendida', '#facc15'], [1.5, 2.5, '2 regras', '#f97316'], [2.5, Infinity, '3 ou mais regras', '#dc2626']],
    val: t => saRegras(t.code).length },
  corrente: { nome: 'Corrente crítica e cadeias de alimentação', precisa: () => ccRes ? '' : 'Calcule a corrente crítica (Planejamento › Corrente crítica)',
    faixas: [[1.5, Infinity, 'corrente crítica', '#dc2626'], [0.5, 1.5, 'cadeia de alimentação', '#f97316'], [-Infinity, 0.5, 'demais atividades', '#cbd5e1']],
    val: t => t.done ? null : ccRes ? (ccRes.naCadeia.has(t.id) ? 2 : ccRes.naAlim.has(t.id) ? 1 : 0) : null },
  inicio: { nome: 'Dias até começar (a partir da data da simulação)', faixas: [[-Infinity, 0.5, 'já começou', '#94a3b8'], [0.5, 30, 'próximos 30 dias', '#dc2626'], [30, 90, '30 a 90 dias', '#f97316'], [90, 180, '90 a 180 dias', '#facc15'], [180, 365, '6 a 12 meses', '#84cc16'], [365, Infinity, 'mais de 1 ano', '#16a34a']],
    val: t => t.start ? (+t.start - cur) / DAY : null },
};
function heatMap() {
  const H = HEAT[cprof.calor]; if (!H) return;
  const msg = H.precisa?.(); if (msg) { status(msg); cLegend = [[msg, '#c3c7d0', 0]]; return; }
  const taskOf = e => e.task || e.tasksAll?.[0] || null;
  const vals = new Map();
  if (H.porPeca) { const n = H.faixas.map(() => 0); for (const e of elements) { const v = H.val(e); if (v == null) continue; const i = H.faixas.findIndex(([a, b]) => v >= a && v < b); if (i >= 0) { cMap.set(e, H.faixas[i][3]); n[i]++; } } cLegend = H.faixas.map(([, , nome, c], i) => [nome, c, n[i]]); return; }
  for (const e of elements) { const t = taskOf(e); if (!t) continue; if (!vals.has(t)) vals.set(t, H.val(t)); }
  let faixas = H.faixas;
  if (H.quantis) { // custo: 5 faixas pelos quantis das atividades com peças
    const v = [...vals.values()].filter(x => x != null && x > 0).sort((a, b) => a - b);
    if (!v.length) { cLegend = [['Nenhuma atividade com peças tem custo', '#c3c7d0', 0]]; return; }
    const q = k => v[Math.min(v.length - 1, Math.floor(v.length * k))], cuts = [0, q(0.2), q(0.4), q(0.6), q(0.8), Infinity];
    const CC = ['#16a34a', '#84cc16', '#facc15', '#f97316', '#dc2626'];
    faixas = cuts.slice(0, -1).map((c, i) => [i ? c : -Infinity, cuts[i + 1], i === 4 ? `acima de ${brlK(c)}` : i ? `${brlK(c)} a ${brlK(cuts[i + 1])}` : `até ${brlK(cuts[1])}`, CC[i]]);
  }
  const n = faixas.map(() => 0);
  for (const e of elements) {
    const t = taskOf(e), v = t ? vals.get(t) : null; if (v == null) continue;
    const i = faixas.findIndex(([a, b]) => v >= a && v < b); if (i < 0) continue;
    cMap.set(e, faixas[i][3]); n[i]++;
  }
  cLegend = faixas.map(([, , nome, c], i) => [nome, c, n[i]]);
}
function cpGenerate() { // uma cor para cada valor do campo (os mais comuns primeiro)
  const f = pieceFields().find(x => x.id === cprof.campo); if (!f) return;
  fctxCache = null; const cnt = new Map();
  for (const e of elements) { const v = cpVal(f.get(e, fctx())); cnt.set(v, (cnt.get(v) || 0) + 1); }
  const old = new Map(cprof.cores);
  let ci = 0; cprof.cores = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([v]) => [v, old.get(v) || (v === '(vazio)' ? '#c3c7d0' : CP_PAL[ci++ % CP_PAL.length])]);
}
function cpApply() { saveCprof(); computeColorMap(); updLegend(); paint(); $('cpBtn')?.classList.toggle('on', cprof.on); }
function openCprof() {
  const fl = pieceFields();
  $('cpCampo').innerHTML = fl.map(f => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join(''); $('cpCampo').value = cprof.campo;
  $('cpOn').checked = cprof.on; $('cpOutros').value = cprof.outros; $('cpSim').checked = cprof.sim4d;
  document.querySelectorAll('[name=cpModo]').forEach(r => r.checked = r.value === cprof.modo);
  renderCprof(); if (!$('cpDlg').open) $('cpDlg').showModal();
}
function renderCprof() {
  $('cpProp').hidden = cprof.modo !== 'prop'; $('cpFilt').hidden = cprof.modo !== 'filtros';
  computeColorMap(); const n = new Map(cLegend.map(([v, , k]) => [v, k]));
  if (cprof.modo === 'prop') {
    $('cpVals').innerHTML = cprof.cores.length ? cprof.cores.map(([v, c], i) => `<div class="cpv"><input type="color" data-cv="${i}" value="${c}"><span title="${esc(v)}">${esc(v)}</span><small>${n.get(v) || 0}</small><button type="button" data-cx="${i}" title="Sem cor">×</button></div>`).join('') : '<p class="vazio">Escolha a propriedade e clique em Gerar cores.</p>';
  } else {
    const opts = sel => allFilters().filter(f => f.alvo === 'peca').map(f => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(f.nome)}</option>`).join('');
    $('cpRegras').innerHTML = cprof.regras.map((r, i) => `<div class="cpv"><input type="color" data-rc="${i}" value="${r.cor}"><select data-rf="${i}">${opts(r.filtro)}</select><small>${cLegend[i]?.[2] ?? 0}</small><button type="button" data-rx="${i}" title="Tirar">×</button></div>`).join('') || '<p class="vazio">Adicione uma regra para cada filtro 3D que deve ganhar cor. A primeira regra que a peça atende vale.</p>';
  }
}
$('cpOn').onchange = e => { cprof.on = e.target.checked; cpApply(); renderCprof(); };
$('cpSim').onchange = e => { cprof.sim4d = e.target.checked; cpApply(); };
$('cpOutros').onchange = e => { cprof.outros = e.target.value; cpApply(); };
document.querySelectorAll('[name=cpModo]').forEach(r => r.onchange = () => { cprof.modo = r.value; cpApply(); renderCprof(); });
$('cpCampo').onchange = e => { cprof.campo = e.target.value; cprof.cores = []; cpGenerate(); cprof.on = true; $('cpOn').checked = true; cpApply(); renderCprof(); };
$('cpGen').onclick = () => { cpGenerate(); cprof.on = true; $('cpOn').checked = true; cpApply(); renderCprof(); };
$('cpVals').addEventListener('input', e => { const i = e.target.dataset.cv; if (i != null) { cprof.cores[+i][1] = e.target.value; cpApply(); } });
$('cpVals').addEventListener('click', e => { const i = e.target.dataset.cx; if (i != null) { cprof.cores.splice(+i, 1); cpApply(); renderCprof(); } });
$('cpRegras').addEventListener('input', e => { const i = e.target.dataset.rc; if (i != null) { cprof.regras[+i].cor = e.target.value; cpApply(); } });
$('cpRegras').addEventListener('change', e => { const i = e.target.dataset.rf; if (i != null) { cprof.regras[+i].filtro = e.target.value; cpApply(); renderCprof(); } });
$('cpRegras').addEventListener('click', e => { const i = e.target.dataset.rx; if (i != null) { cprof.regras.splice(+i, 1); cpApply(); renderCprof(); } });
$('cpAddR').onclick = () => { const f = allFilters().find(x => x.alvo === 'peca'); cprof.regras.push({ filtro: f?.id || '', cor: CP_PAL[cprof.regras.length % CP_PAL.length] }); cprof.on = true; $('cpOn').checked = true; cpApply(); renderCprof(); };
$('cpClose').onclick = () => $('cpDlg').close();

function setManual(els, code) {
  els = els.filter(e => !e.solto); if (!els.length) { status('Geometria sem dados no arquivo não liga a atividade; dá para ocultar ou excluir'); return; }
  for (const el of els) {
    const k = keyOf(el);
    if (code === undefined) { manual.delete(k); manualInfo.delete(k); } else { manual.set(k, code); manualInfo.set(k, [el.info.tag, el.info.name, el.file]); }
  }
  store.set(manual); jset('p4d-manual-info-v1', [...manualInfo]); relink(); showInfo();
}

function showInfo() {
  const info = $('info'); info.textContent = '';
  const els = [...selected].filter(Boolean);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const dlOf = rows => { const dl = document.createElement('dl'); for (const [k, v] of rows) if (v) dl.append(el('dt', '', k), el('dd', '', v)); return dl; };
  const btn = (txt, fn, primary) => { const b = el('button', primary ? 'pri' : '', txt); b.onclick = fn; return b; };
  const profSel = (label, tasks, v) => {
    const row = el('div', 'durrow'), lab = el('label', '', label), s = el('select', 'prof');
    if (!v) s.append(new Option('(vários)', ''));
    for (const p of profDefs) s.append(new Option(p.nome, p.id));
    s.value = v; s.onchange = () => s.value && setProfile(tasks, s.value);
    lab.append(s); row.append(lab); return row;
  };
  const dias = m => m === undefined ? '' : (m / 480).toFixed(1).replace('.', ',') + ' d';
  if (selTask) {
    const t = selTask;
    info.append(el('h3', '', 'Atividade'), el('b', 'tt', t.name));
    info.append(dlOf([['Código', t.code], ['Início', fmt(t.start)], ['Término', fmt(t.end)], ['Duração', dias(t.dur) + (durEdits.has(t.code) ? ' (editada; original ' + dias(t.dur0) + ')' : '')],
      ['Folga total', t.tf !== undefined ? dias(t.tf) + (t.critical ? ' · caminho crítico' : '') : ''], ['Peças ligadas', String(linkCount.get(t)?.length || 0)], ['Nivelamento', t._lev ? 'início adiado para caber nos limites de recursos' : ''], ['FV Custos', fvcTxt(t)], ['Schedule Analyzer', saTxt(t)]]));
    info.append(profSel('Tipo de atividade', [t], profiles.get(t.code) || 'build'));
    logicPanel(t, info, el, btn);
    { // avanço físico
      const pe = progEdits.get(t.code) || {};
      const isoDay = s => s ? String(s).slice(0, 10) : '';
      const bd = curBase()?.datas[t.code];
      info.append(el('h3', '', 'Avanço'));
      info.append(dlOf([['Situação', t.done ? 'concluída' : t.active ? 'em andamento' : 'não iniciada'], ['% concluído', Math.round(t.pctEff || 0) + '%'],
        ['Linha de base', bd ? fmt(fromMin(bd[0])) + ' a ' + fmt(fromMin(bd[1])) : '']]));
      const row = el('div', 'progrow');
      const mk = (lab, type, v) => { const l = el('label', '', lab), i = el('input'); i.type = type; i.value = v ?? ''; l.append(i); row.append(l); return i; };
      const ip = mk('% concluído', 'number', pe.pct ?? (t.pctEff || '')); ip.min = '0'; ip.max = '100'; ip.id = 'pctInput';
      const ia = mk('Início real', 'date', pe.as ?? isoDay(t.as)); ia.id = 'asInput';
      const ie = mk('Término real', 'date', pe.ae ?? isoDay(t.ae)); ie.id = 'aeInput';
      info.append(row);
      const acts2 = el('div', 'durrow');
      acts2.append(btn('Gravar avanço', () => setProg(t, { pct: ip.value === '' ? null : Math.max(0, Math.min(100, +ip.value)), as: ia.value || ie.value || null, ae: ie.value || null }), true));
      if (progEdits.has(t.code)) acts2.append(btn('Voltar ao do arquivo', () => setProg(t, null)));
      info.append(acts2);
    }
    if (t.rsrc?.length && xer.resources) { // recursos da atividade
      info.append(el('h3', '', 'Recursos'));
      const tb = el('table', 'rs'), nf = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
      tb.innerHTML = '<tr><th>Recurso</th><th class="n">Planejado</th><th class="n">Realizado</th><th class="n">Restante</th></tr>';
      for (const a of t.rsrc) {
        const r = xer.resources.get(a.r), act = Math.min(a.plan, t.edited || !(a.act > 0) ? a.plan * (t.done ? 1 : (t.pctEff || 0) / 100) : a.act), u = ' ' + unitOf(r);
        const tr = tb.insertRow(); tr.insertCell().textContent = r ? r.name : a.r;
        [a.plan, act, a.plan - act].forEach(v => { const c = tr.insertCell(); c.className = 'n'; c.textContent = nf(v) + u; });
        tr.title = 'Ver no histograma'; tr.style.cursor = 'pointer'; tr.onclick = () => { hSel = a.r; jset('p4d-hsel-v1', hSel); setHisto(true); };
      }
      info.append(tb);
    }
    if (budget && taskCost.has(t.code)) { // orçamento da atividade
      info.append(el('h3', '', 'Orçamento'));
      const tb = el('table', 'rs'), q = code => qtyOfCode(code);
      tb.innerHTML = '<tr><th>Item</th><th class="n">Quantidade</th><th class="n">Total</th></tr>';
      for (const it of budget.itens) if (it.ativ === t.code && !it.grupo) {
        const tr = tb.insertRow(); tr.insertCell().textContent = (it.codigo ? it.codigo + ' ' : '') + it.desc; tr.title = it.desc;
        const c1 = tr.insertCell(), c2 = tr.insertCell(); c1.className = c2.className = 'n';
        c1.textContent = itemQtd(it, q).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' ' + it.un + (it.fonte !== 'planilha' ? ' (modelo)' : ''); c2.textContent = brl(itemTotal(it, q));
      }
      const tr = tb.insertRow(); tr.insertCell().innerHTML = '<b>Total da atividade</b>'; tr.insertCell(); const c = tr.insertCell(); c.className = 'n'; c.innerHTML = '<b>' + brl(taskCost.get(t.code)) + '</b>';
      info.append(tb);
    }
    if (t.dur !== undefined && !/Mile/.test(t.type) && !t.done) {
      const row = el('div', 'durrow');
      const lab = el('label', '', t.active ? 'Duração restante (dias de 8 h)' : 'Nova duração (dias de 8 h)');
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
    wbsLogicPanel(selWbs, info, el, btn);
    const ts = []; const walk = w => { ts.push(...w.tasks); w.kids.forEach(walk); }; walk(selWbs);
    const kinds = new Set(ts.map(t => profiles.get(t.code) || 'build'));
    info.append(profSel('Tipo de todas as atividades do grupo', ts, kinds.size === 1 ? [...kinds][0] : ''));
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
    info.append(dlOf([['Tag', i.tag], ['Disciplina', (DISC[i.disc] || [i.disc])[0]], ['Tipo', i.type], ['Classe', i.ifc], ['GUID', i.guid], ['CWP', i.cwp], ['Arquivo', e.prim ? 'criado no FV Planner 4D' : e.file], ['Dados', e.solto ? 'geometria sem dados no arquivo: não liga a atividade, mas dá para ocultar ou excluir' : ''],
      ['Atividade', e.start ? e.tasksAll.map(t => t.code + ' ' + t.name).join(' | ') : (xer ? 'nenhuma' : 'abra o cronograma')], ['Vínculo', e.link?.rule], ['Período', e.start ? fmt(e.start) + ' a ' + fmt(e.end) : '']]));
    const q = elementQty(e, mpuOf(e.meshes[0])), n2 = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    info.append(dlOf(e._len2 !== undefined ? [['Área', q.area ? n2(q.area) + ' m²' : ''], ['Maior dimensão', n2(q.len) + ' m']] : [['Volume', n2(q.vol) + ' m³'], ['Área de superfície', n2(q.area) + ' m²'], ['Maior dimensão', n2(q.len) + ' m']]));
    if (e._extKeys?.length) { info.append(el('h3', '', 'Dados externos')); info.append(dlOf(e._extKeys.map(k => [k, String(e.props[k] ?? '')]))); }
    const pk = Object.keys(e.props || {}).filter(k => !k.startsWith('_') && !e._extKeys?.includes(k));
    if (pk.length) { const d = el('details'); d.append(el('summary', '', `Todas as propriedades do modelo (${pk.length})`), dlOf(pk.slice(0, 300).map(k => [k, String(e.props[k] ?? '')]))); info.append(d); }
  } else if (els.length > 1) {
    const tags = [...new Set(els.map(e => e.info.tag).filter(Boolean))];
    info.append(el('h3', '', 'Peças selecionadas'), el('b', 'tt', els.length + ' peças'));
    const q = els.length <= 3000 ? sumQty(els, e => mpuOf(e.meshes[0])) : null, n2 = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    info.append(dlOf([['Tags', tags.slice(0, 6).join(', ') + (tags.length > 6 ? '…' : '')], ['Vinculadas', String(els.filter(e => e.start).length)], ['Vínculo manual', String(els.filter(e => e.manual).length)],
      ['Volume', q ? n2(q.vol) + ' m³' : ''], ['Área de superfície', q ? n2(q.area) + ' m²' : '']]));
  }
  const acts = el('div', 'acts');
  if (els.length) {
    if (selTask && xer) acts.append(btn(`Ligar ${els.length === 1 ? 'a peça' : 'as ' + els.length + ' peças'} a ${selTask.code}`, () => setManual(els, selTask.code), true));
    if (els.length === 1 && els[0].info.ifc && els[0].props) acts.append(btn('Selecionar a mesma classe', () => { selected = new Set(elements.filter(e => e.file === els[0].file && e.info.ifc === els[0].info.ifc)); paint(); showInfo(); }));
  }
  if (acts.children.length) info.append(acts);
  if (!selTask && !selWbs && !els.length) info.append(el('p', 'vazio', 'Clique numa peça no 3D (Shift + clique soma peças) ou numa atividade no Gantt. Para ligar à mão: escolha a atividade, selecione as peças e use a aba Vínculo 4D.'));
  // estado dos botões da faixa
  $('rbLink').disabled = !(selTask && els.some(e => !e.solto));
  $('rbUnlink').disabled = !els.some(e => e.start);
  $('rbReset').disabled = !els.some(e => e.manual);
  $('rbTag').disabled = !(els.length === 1 && els[0].info.tag);
  $('rbSelTask').disabled = !(selTask && linkCount.get(selTask)?.length);
  document.querySelectorAll('[data-needsel]').forEach(b => { b.disabled = !els.length; });
  const og = els.length ? objGroupOf(els[0]) : null;
  document.querySelectorAll('[data-needobj]').forEach(b => { b.disabled = !og; });
  document.querySelectorAll('[data-needmodel]').forEach(b => { b.disabled = els.length !== 1 || !modelGroupOf(els[0]); });
  $('mMove')?.classList.toggle('on', modelMove);
  if (og) $('giroObj').value = og.userData.giro || 0;
  document.querySelectorAll('[data-needprim]').forEach(b => { b.disabled = !els.some(e => e?.prim); });
  syncTc(); showObjPanel();
  $('oLink').disabled = !(oSel.size && selTask);
  renderTree();
}
function setProg(t, v) {
  if (v && v.pct == null && !v.as && !v.ae) v = null; // nada preenchido = sem avanço editado
  v === null ? progEdits.delete(t.code) : progEdits.set(t.code, v);
  saveProg(); runCpm(); relink(); showInfo();
  status(v === null ? `Avanço de ${t.code} voltou ao do arquivo` : `Avanço de ${t.code} gravado`);
}
function setDur(t, mins) {
  mins === null ? durEdits.delete(t.code) : durEdits.set(t.code, mins);
  durStore.set(durEdits); runCpm(); relink(); showInfo();
}
function clearSel() { pick3d = new Set(); if (clashView) { clashView = null; $('ctExit').hidden = true; updLegend(); } selTask = null; selWbs = null; selected = new Set(); renderGantt(); paint(); showInfo(); }
function select(els) { selected = new Set(els); paint(); showInfo(); }

// seleção por clique no modelo
const ray = new THREE.Raycaster(); let down = null, pick3d = new Set(); // pick3d: peças escolhidas no modelo (vista 3D ou árvore), mantidas ao clicar numa atividade
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || tc.dragging || tc.axis) return;
  const r = renderer.domElement.getBoundingClientRect();
  let nx = (e.clientX - r.left) / r.width;
  if (split) { const half = nx >= 0.5 ? 1 : 0; nx = (nx - half / 2) * 2; applyMode(half ? simMode2 : simMode); needApply = true; dirty = true; }
  ray.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hits = ray.intersectObject(root, true).filter(h => h.object.visible && h.object.isMesh && !clipped(h.point) && inPart(h.object.userData.el, h.point));
  const hit = hits.find(h => h.object.material !== M.ghost) || hits[0]; // peças ainda não construídas também podem ser escolhidas
  if (draw2d) { click2d(new THREE.Vector2(nx * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)); return; }
  if (measuring) { if (hit) addMeasurePoint(hit); return; }
  if (pathing) { const g = pathing; if (hit && objGroupOf(hit.object.userData.el) !== g) { addPathPoint(g, hit.point); status(`${g.name}: ${g.userData.path.length} ponto(s) no caminho. Clique o próximo ou Esc para terminar`); } else status('Clique num ponto da obra (fora do próprio objeto)'); return; }
  if (placing) { const g = placing; if (hit && objGroupOf(hit.object.userData.el) !== g) { placeAt(g, hit.point); placing = null; view.classList.remove('measuring'); status(`${g.name} posicionado`); } else status('Clique num ponto da obra (fora do próprio objeto)'); return; }
  const el = hit && (hit.object.userData.el || novoSolto(hit.object)); malhaClicada = el ? hit.object : null;
  if (e.button === 2) { if (el && !selected.has(el)) { pick3d = new Set([el]); select([el]); } ctxMenu(e.clientX, e.clientY); return; }
  if (e.shiftKey || e.ctrlKey || e.metaKey) { if (el) { selected.has(el) ? selected.delete(el) : selected.add(el); pick3d = new Set(selected); select([...selected]); } return; }
  pick3d = new Set(el ? [el] : []); select(el ? [el] : []);
});
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

// girar em torno do ponto sob a seta do mouse: o ponto é achado no primeiro movimento do arrasto (o clique simples não paga por isso)
let pivo = null;
function acharPivo() {
  if (!down) return controls.target.clone();
  const r = renderer.domElement.getBoundingClientRect();
  let nx = (down[0] - r.left) / r.width; const ny = (down[1] - r.top) / r.height;
  if (split) { const half = nx >= 0.5 ? 1 : 0; nx = (nx - half / 2) * 2; applyMode(half ? simMode2 : simMode); needApply = true; }
  camera.updateMatrixWorld(); ray.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), camera);
  const p = pontoSobRaio(ray, root, h => !clipped(h.point) && inPart(h.object.userData.el, h.point) && (h.object.material === M.ghost ? 'fantasma' : true));
  const m = $('pivo'); m.style.left = down[0] - r.left + 'px'; m.style.top = down[1] - r.top + 'px'; m.hidden = !p;
  return p || controls.target.clone();
}
const girar = (dT, dP) => giraEmTorno(camera, controls.target, pivo ||= acharPivo(), dT, dP);
controls._rotateLeft = a => girar(-a, 0); // o OrbitControls chama estes dois a cada movimento do arrasto e em seguida o update()
controls._rotateUp = a => girar(0, -a);
for (const ev of ['start', 'end']) controls.addEventListener(ev, () => { pivo = null; $('pivo').hidden = true; });

// arquivos
async function handle(list, doProjeto = false) {
  const arr = [...list];
  const mppMsg = arr.some(f => /\.mpp$/i.test(f.name)) ? 'Arquivo .mpp: no MS Project use Arquivo › Salvar como › XML (*.xml) e abra aqui o .xml (formato fechado da Microsoft)' : '';
  if (mppMsg && arr.every(f => /\.mpp$/i.test(f.name))) { status(mppMsg); return; }
  for (const f of arr.filter(f => /\.(xer|xml)$/i.test(f.name))) {
    status(`Lendo ${f.name}…`); await tick();
    try {
      const buf = await f.arrayBuffer();
      if (/\.xml$/i.test(f.name)) { const txt = new TextDecoder('utf-8').decode(buf); xer = isPmxml(txt) ? readPmxml(txt) : readMspdi(buf); }
      else { xer = readXer(buf); xer._raw = buf; }
    }
    catch (err) { status(`Erro ao ler ${f.name}: ${err.message}`); return; }
    expanded = new Set(); selTask = null; cpmInfo = null; loaded.schedule = { name: f.name, path: f.path || null };
    applyLogic();
    try { runCpm(); } catch (err) { console.error(err); status('Não foi possível calcular o caminho crítico: ' + err.message); }
    updBaseUi();
  }
  for (const f of arr.filter(f => /\.(fbx|fvc|ifc|glb|gltf|obj|skp|dxf|pdf|png|jpe?g)$/i.test(f.name))) {
    if (files.includes(f.name.replace(/\.fvc$/i, ''))) { status(`${f.name} já está aberto`); continue; }
    perguntaEstrutura = !doProjeto; // modelo novo: pergunta como montar as peças; ao reabrir projeto, usa o que está salvo
    try { await (/\.ifc$/i.test(f.name) ? loadIfc(f) : /\.(glb|gltf|obj|skp)$/i.test(f.name) ? loadMesh(f) : /\.(dxf|pdf|png|jpe?g)$/i.test(f.name) ? load2d(f) : loadModelFbx(f)); loaded.models.push({ name: f.name, path: f.path || null }); } catch (err) { status(err.cancel ? 'Abertura cancelada' : `Erro ao ler ${f.name}: ${err.message}`); return; }
    finally { perguntaEstrutura = false; }
  }
  buildPrims(); relink();
  status(mppMsg || `${files.length} modelo(s)${xer ? ', cronograma com ' + xer.tasks.length + ' atividades' : ''}` + (farNote ? ' · ' + farNote : '')); farNote = '';
}
$('fFbx').onchange = e => handle(e.target.files);
if (isDesktop) { // no desktop usa a janela nativa, que dá o caminho do arquivo (para reabrir o projeto depois)
  document.body.classList.add('desktop');
  $('fFbx').onclick = async e => { e.preventDefault(); handle(await pickFiles('Abrir modelos', 'Modelos 3D', ['fbx', 'fvc', 'ifc', 'skp', 'glb', 'gltf', 'obj', 'dxf', 'pdf', 'png', 'jpg', 'jpeg'], true)); };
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
    vinculosManuais: [...manual], vinculosInfo: [...manualInfo].filter(([k]) => manual.has(k)), duracoes: [...durEdits], perfis: [...profiles], perfisDef: profDefs, posicoes: [...placements], divisoes: [...splits], aparencia: look, regras: rules, avanco: [...progEdits], dataStatus: statusDate, linhasDeBase: baselines, linhaDeBaseAtiva: baseSel, orcamento: budget, riscos: probRes, animacao: anim, objetosCriados: [...prims], colunas: ganttCols, filtros: userFilters, filtrosAtivos: actFilt, corPorPropriedade: cprof, testesInterferencia: ctests, sequenciaIgnorar: [...seqIgn], correnteCritica: cc, scheduleAnalyzer: sAnal, fvCustos, medicaoPecas: [...medicao], bookHistorico: bookHist, paineisVideo: getPanelState(), pontosDeVista: vps, dadosExternos: extData, desenhos2d: [...plans2d], logica: logic, cenarios: (scStore(), scen), nivelamento: lev, montagem, estruturaModelos: [...estrutura], excluidas: excl.gravar(), ocultas: [...hidden].map(keyOf),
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
  manualInfo = new Map(p.vinculosInfo || []); jset('p4d-manual-info-v1', [...manualInfo]);
  durEdits = new Map(p.duracoes || []); durStore.set(durEdits);
  profiles = new Map(p.perfis || []); jset('p4d-prof-v1', [...profiles]);
  if (Array.isArray(p.regras)) { rules = p.regras; saveRules(); }
  progEdits = new Map(p.avanco || []); statusDate = p.dataStatus || ''; baselines = p.linhasDeBase || []; baseSel = p.linhaDeBaseAtiva || ''; saveProg(); updBaseUi();
  if (p.orcamento !== undefined) { budget = p.orcamento; saveBudget(); }
  if (p.objetosCriados) { for (const id of prims.keys()) { const g = root.children.find(x => x.name === 'obj:' + id); if (g) { root.remove(g); const el = elements.find(e => e.file === g.name); if (el) elements.splice(elements.indexOf(el), 1); } } prims = new Map(p.objetosCriados); savePrims(); }
  if (p.paineisVideo) setPanelState(p.paineisVideo);
  if (p.animacao) { anim = { keys: p.animacao.keys || [] }; saveAnim(); animSel = -1; }
  if (Array.isArray(p.colunas)) { ganttCols = p.colunas; saveCols(); applyCols(); }
  if (Array.isArray(p.filtros)) userFilters = p.filtros;
  if (p.filtrosAtivos) actFilt = { ativ: '', ativ3d: false, peca: '', acao: 'mostrar', ...p.filtrosAtivos };
  if (p.filtros || p.filtrosAtivos) { saveFilters(); fillFilterSelects(); }
  if (p.corPorPropriedade) { cprof = { ...cprof, ...p.corPorPropriedade }; saveCprof(); }
  if (Array.isArray(p.dadosExternos)) { extData = p.dadosExternos; saveExt(); }
  if (Array.isArray(p.desenhos2d)) { plans2d = new Map(p.desenhos2d); save2d(); }
  if (p.logica) { logic = { ...LOGIC0(), ...p.logica }; newTaskObjs.clear(); saveLogic(); if (xer) { applyLogic(); } }
  if (p.cenarios?.lista) { scen = p.cenarios; saveScen(); fillScen(); }
  if (p.nivelamento) { lev = { on: false, limites: {}, ...p.nivelamento }; jset('p4d-lev-v1', lev); }
  if (p.montagem) { montagem = p.montagem; jset('p4d-mont-v1', montagem); $('montSeq').value = montagem; }
  if (Array.isArray(p.pontosDeVista)) { vps = p.pontosDeVista; vpSel = vps[0]?.id || null; vpShown = null; saveVps(); }
  if (Array.isArray(p.bookHistorico)) { bookHist = p.bookHistorico; jset('p4d-book-v1', bookHist); }
  if (Array.isArray(p.medicaoPecas)) { medicao = new Map(p.medicaoPecas); saveMed(); }
  if (p.fvCustos !== undefined) { fvCustos = p.fvCustos; try { jset('p4d-fvc-v1', fvCustos); } catch {} }
  if (p.scheduleAnalyzer !== undefined) { sAnal = p.scheduleAnalyzer; saMap = null; try { sAnal ? jset('p4d-sa-v1', sAnal) : localStorage.removeItem('p4d-sa-v1'); } catch { /* */ } }
  if (p.correnteCritica) { cc = { corte: 50, metodo: '', plano: null, ...p.correnteCritica }; saveCc(); ccRes = null; }
  if (Array.isArray(p.sequenciaIgnorar)) { seqIgn = new Set(p.sequenciaIgnorar); jset('p4d-seqign-v1', [...seqIgn]); seqRes = null; }
  if (Array.isArray(p.testesInterferencia)) { ctests = p.testesInterferencia; ctSel = ctests[0]?.id || ''; clashView = null; saveCtests(); }
  if (p.riscos !== undefined) { probRes = p.riscos; probMap = null; try { p.riscos ? jset('p4d-risk-v1', p.riscos) : localStorage.removeItem('p4d-risk-v1'); } catch { /* grande demais */ } updRiskUi(); }
  if (p.posicoes) { placements = new Map(p.posicoes); jset('p4d-place-v1', p.posicoes); }
  if (p.estruturaModelos) { for (const [k, v] of p.estruturaModelos) estrutura.set(k, v); jset('p4d-estrutura-v1', [...estrutura]); }
  splits = new Map(p.divisoes || []); jset('p4d-split-v1', [...splits]);
  excl.restaurar(excl.lista.filter(r => r.el)); excl.ler(p.excluidas); exclPilha.length = 0; salvarExcl(); // vale a lista do projeto
  for (const f of files) aplicarExcl(f);
  look = { ...LOOK0, ...(p.aparencia || {}) }; profDefs = normalizeProfiles(p.perfisDef || null, look); applyLook();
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
    if (got.length) await handle(got, true);
  } else for (const r of want) if (r === p.cronograma ? loaded.schedule?.name !== r.nome : !files.includes(r.nome)) missing.push(r.nome);
  if (xer) { cpmInfo = null; runCpm(); }
  buildPrims(); relink();
  const oc = new Set(p.ocultas || []); hidden = new Set(elements.filter(e => oc.has(keyOf(e)))); isolated = null;
  paint(); showInfo();
  const v = p.vista;
  if (v && elements.length) {
    root.position.fromArray(v.origem); root.updateMatrixWorld(true);
    camera.position.fromArray(v.camera); controls.target.fromArray(v.alvo); controls.update();
    if (v.data && t1 > t0) { cur = Math.min(Math.max(v.data, t0), t1); $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint(); }
  }
  status(missing.length ? `Projeto aberto. Abra agora: ${missing.join(', ')}` : `Projeto ${file.name} aberto`);
  if (!missing.length && orphans().length) { lastReport = null; openConcil(); }
}

// ---------- vídeo ----------
let vidCancel = false;
const logoImg = new Image(); logoImg.src = logoUrl;
function openVideo() {
  if (!xer || !elements.some(e => e.start)) { status('Abra o modelo e o cronograma antes de gerar o vídeo'); return; }
  const ok = anim.keys.length >= 2;
  $('vidAnim').disabled = !ok; $('vidAnim').checked = ok;
  $('vidAnim').nextElementSibling.textContent = ok ? `Seguir o roteiro da animação (${anim.keys.length} quadros-chave, ${secTxt(animDur(anim))})` : 'Seguir o roteiro da animação (monte o roteiro na aba Animação, com 2 quadros-chave ou mais)';
  updVidUi(); $('vidDlg').showModal();
  vidPrevBuild();
}
// painéis do vídeo (src/vpanels.js): dados do projeto num formato neutro, calculados uma vez por vídeo
function vidPanelData() {
  const b = curBase(), ds = dataStatus(), lk = elements.filter(e => e.start);
  const w = t => taskCost.get(t.code) || Math.max(1, (t.durTotal ?? t.dur0 ?? t._dur ?? 480));
  const tarefas = xer.tasks.filter(t => t.start && t.end).map(t => {
    const bd = b?.datas[t.code], durH = Math.max(1, (t.durTotal || t._dur || 480) / 60);
    const rec = (t.rsrc || []).filter(a => a.plan > 0).map(a => {
      const r = xer.resources.get(a.r), un = unitOf(r);
      return { nome: (r?.name && !/^\d+$/.test(r.name) ? r.name : r?.short || r?.name) || a.r, un, taxa: a.plan / Math.max(1 / 8, durH / 8), pessoas: r?.type === 'labor' && un === 'h' ? a.plan / durH : 0 };
    });
    return { nome: t.name, codigo: t.code, s: +t.start, e: +t.end, bs: bd ? +fromMin(bd[0]) : null, be: bd ? +fromMin(bd[1]) : null, pct: t.pctEff || 0, w: w(t), marco: /Mile/i.test(t.type || ''), crit: !!t.critical, ligada: linkCount.has(t), rec };
  });
  let histo = null;
  if (hNodes()?.roots.length) {
    if (!hNodes().nodes.get(hSel)) renderHList();
    const H = histoData();
    if (H) histo = { nome: H.name, un: H.unit, tipo: H.kind, B: H.B.map(p => ({ s: +fromMin(p.s), e: +fromMin(p.e), act: p.act, rem: p.rem, base: $('hBase').checked ? p.base : 0 })) };
  }
  const fv = [];
  if (fvCustos) { const v = Object.values(fvCustos.ativ), sm = k => v.reduce((a, r) => a + (r[k] || 0), 0), ev = sm('ev'), ac = sm('ac'), pv = sm('pv'); fv.push(['CPI · FV Custos', n2(ac ? ev / ac : null)], ['SPI · FV Custos', n2(pv ? ev / pv : null)]); }
  if (probRes?.prazo) fv.push(['P80 · FV Riscos', dd(isoDate(probRes.prazo.p80))]);
  if (probRes?.capex?.p80) fv.push(['CAPEX P80 · FV Riscos', brlK(probRes.capex.p80)]);
  try { if (ccPlanoValido()) { const r = ccCalcular(); if (r?.febre) fv.push(['Pulmão consumido', Math.round(r.febre.consumo * 100) + '%']); } } catch { /* sem corrente crítica */ }
  if (sAnal) fv.push(['Schedule Analyzer', `${n1(sAnal.nota)}${sAnal.saude ? ' · ' + sAnal.saude : ''}`]);
  const construido = () => hudStats(simMode).pc / 100; // na data do quadro, pela vista da janela 1 (igual ao painel da vista 3D)
  const fim = xer.tasks.reduce((m, t) => t.end && +t.end > m ? +t.end : m, 0);
  return { titulo: xer.project || loaded.schedule?.name || '', t0, t1, status: ds ? +ds : null, tarefas, histo, fv, construido, termino: fim || null };
}
let vidUi = null, vidPrev = null;
async function vidPrevBuild() {
  if (!vidUi) vidUi = mountPanelUi($('vidPan'), () => vidPrev);
  await panelsReady();
  const W = 960, H = 540, pr = renderer.getPixelRatio(), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  try { drawComposite(cv.getContext('2d'), W, H, undefined, { previa: true }); } finally { renderer.setPixelRatio(pr); resize(); paint(); }
  let P = null; try { P = preparePanels(vidPanelData()); } catch (err) { console.error(err); }
  vidPrev = { img: cv, P, cur, fvLogo: logoImg }; vidUi.refresh();
}
function updVidUi() { const a = $('vidAnim').checked; $('vidLen').disabled = a; $('vidInfo').textContent = a ? 'O vídeo segue o roteiro: câmera, data da obra e legenda de cada quadro-chave, com transições entre eles.' : 'O vídeo usa a vista atual da câmera e vai do início ao fim das atividades com peças, com a data na tela.'; }
$('vidAnim').onchange = updVidUi;
$('vidClose').onclick = () => { vidCancel = true; $('vidDlg').close(); };
$('vidGo').onclick = async () => {
  const [w, h] = $('vidRes').value.split('x').map(Number), secs = +$('vidLen').value, fps = 30;
  const go = $('vidGo'); go.disabled = true; vidCancel = false; setPlaying(false); stopAnimPreview();
  const useAnim = $('vidAnim').checked && anim.keys.length >= 2;
  const saved = { cur, size: renderer.getSize(new THREE.Vector2()), pr: renderer.getPixelRatio(), cam: camera.position.clone(), alvo: controls.target.clone() };
  let PD = null; try { await panelsReady(); PD = preparePanels(vidPanelData()); } catch (err) { console.error(err); }
  const over = { piso: 24, /* peças com menos de ~1 px de raio não entram no vídeo */ draw: (c, W, H, u) => drawPanels(c, W, H, u, PD, cur, logoImg) };
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); gravando = true;
  try {
    const r = await exportVideo({
      width: w, height: h, fps, frames: (useAnim ? Math.max(1, Math.round(animDur(anim) * fps)) : secs * fps), isCancelled: () => vidCancel,
      onProgress: f => { $('vidProg').value = f; $('vidMsg').textContent = `Gerando… ${Math.round(f * 100)}%`; },
      drawFrame: (i, n, ctx) => {
        if (useAnim) applyAnimAt(i / fps); else cur = t0 + (t1 - t0) * i / Math.max(1, n - 1);
        drawComposite(ctx, w, h, i / Math.max(1, n - 1), over);
      }
    });
    if (r) {
      $('vidMsg').textContent = 'Salvando…';
      const path = await saveBytes(`simulacao-4d.${r.ext}`, r.bytes, 'Vídeo', [r.ext]);
      $('vidMsg').textContent = path ? `Vídeo salvo: ${path.split(/[\\/]/).pop()} (${(r.bytes.length / 1e6).toFixed(1)} MB)` : 'Cancelado';
    } else $('vidMsg').textContent = 'Cancelado';
  } catch (err) { console.error(err); $('vidMsg').textContent = 'Erro: ' + err.message; }
  gravando = false; animCap = ''; renderer.setPixelRatio(saved.pr); resize(); cur = saved.cur; $('slider').value = (cur - t0) / (t1 - t0 || 1) * 1000;
  if (useAnim) { camera.position.copy(saved.cam); controls.target.copy(saved.alvo); controls.update(); }
  paint();
  go.disabled = false;
};
$('fXer').onchange = e => handle(e.target.files);

// ---------- roteiro da animação: quadros-chave com câmera, data da obra, transição e legenda ----------
let anim = jget('p4d-anim-v1', null) || { keys: [] }, animSel = -1, animCap = '', animT = 0, animRaf = 0, aDrag = null;
const saveAnim = () => { sortKeys(anim.keys); jset('p4d-anim-v1', anim); };
const secTxt = v => v >= 60 ? `${Math.floor(v / 60)} min ${Math.round(v % 60)} s` : `${(Math.round(v * 10) / 10).toString().replace('.', ',')} s`;
const camNow = () => ({ p: camera.position.toArray(), alvo: controls.target.toArray() });
const pad2 = n => String(n).padStart(2, '0');
const dtLocal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
function applyAnimAt(s) {
  const st = animAt(anim, s); if (!st) return;
  camera.position.fromArray(st.cam.p); controls.target.fromArray(st.cam.alvo); camera.lookAt(controls.target);
  cur = st.data; animCap = st.legenda; animT = s;
  if (t1 > t0) $('slider').value = Math.min(1000, Math.max(0, (cur - t0) / (t1 - t0) * 1000));
}
function showAnimAt(s) { // mostra o momento na tela (sem gravar)
  applyAnimAt(s); controls.update(); paint();
  $('capAnim').hidden = !animCap; $('capAnim').textContent = animCap;
  drawAnimTl();
}
function animOk() { if (!xer || !(t1 > t0)) { status('Abra o modelo e o cronograma antes de montar a animação'); return false; } return true; }
function addKey() {
  if (!animOk()) return;
  const last = anim.keys[anim.keys.length - 1];
  const t = animSel >= 0 && anim.keys[animSel + 1] ? (anim.keys[animSel].t + anim.keys[animSel + 1].t) / 2 : last ? last.t + 5 : 0;
  const k = { t: Math.round(t * 10) / 10, data: cur || t0, cam: camNow(), trans: 'suave', legenda: '' };
  anim.keys.push(k); saveAnim(); animSel = anim.keys.indexOf(k); renderAnim();
  status(`Quadro-chave ${animSel + 1} gravado: ${secTxt(k.t)} do vídeo, obra em ${fmt(new Date(k.data))}`);
}
function updKey() {
  const k = anim.keys[animSel]; if (!k) { status('Escolha um quadro-chave na tabela'); return; }
  k.cam = camNow(); k.data = cur || k.data; saveAnim(); renderAnim(); status(`Quadro-chave ${animSel + 1} atualizado com a vista atual`);
}
function delKey() {
  if (!anim.keys[animSel]) { status('Escolha um quadro-chave na tabela'); return; }
  anim.keys.splice(animSel, 1); animSel = Math.min(animSel, anim.keys.length - 1); saveAnim(); renderAnim();
}
function autoAnim() {
  if (!animOk()) return;
  if (anim.keys.length && !autoAnim.armed) { autoAnim.armed = true; setTimeout(() => autoAnim.armed = false, 4000); status('Isso substitui o roteiro atual. Clique de novo em “Roteiro inicial” para confirmar.'); return; }
  autoAnim.armed = false;
  const c = camNow();
  anim.keys = [{ t: 0, data: t0, cam: c, trans: 'suave', legenda: '' }, { t: 20, data: t1, cam: c, trans: 'linear', legenda: '' }];
  animSel = 0; saveAnim(); renderAnim(); status('Roteiro inicial criado: 20 s do começo ao fim da obra. Mude a câmera, escolha a data e grave novos quadros-chave.');
}
function renderAnim() {
  const box = $('atab'), ks = anim.keys;
  $('asum').textContent = ks.length ? `${ks.length} quadro${ks.length > 1 ? 's' : ''}-chave · vídeo de ${secTxt(animDur(anim))} · na linha do tempo: magenta = obra andando, cinza = pausa` : '';
  $('aUpd').disabled = $('aDel').disabled = animSel < 0 || !ks[animSel]; $('aPlay').disabled = ks.length < 2;
  if (!ks.length) {
    box.innerHTML = '<p class="vazio">Monte o vídeo como no Synchro: posicione a câmera, leve a data da simulação até o momento desejado e clique em “+ Quadro-chave da vista atual”. Cada quadro guarda a câmera, a data da obra e uma legenda; entre dois quadros a câmera e a data andam juntas. Dois quadros com a mesma data fazem uma pausa na obra enquanto a câmera passeia. Ou comece pelo “Roteiro inicial”.</p>';
    drawAnimTl(); return;
  }
  const opt = v => Object.entries(TRANSICOES).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');
  let h = '<table><thead><tr><th class="n">#</th><th>Tempo no vídeo (s)</th><th>Data da obra</th><th>Chegada (transição)</th><th>Legenda (aparece a partir deste quadro)</th><th></th></tr></thead><tbody>';
  ks.forEach((k, i) => {
    h += `<tr data-i="${i}"${i === animSel ? ' class="sel"' : ''}><td class="n">${i + 1}</td><td><input type="number" min="0" step="0.5" value="${k.t}" data-f="t"></td><td><input type="date" value="${dtLocal(k.data)}" data-f="data"></td><td>${i ? `<select data-f="trans">${opt(k.trans)}</select>` : '<span style="color:var(--suave)">início</span>'}</td><td><input type="text" value="${esc(k.legenda || '')}" data-f="legenda" placeholder="ex.: Início das fundações"></td><td><button class="lnk" data-go="${i}">Ver</button></td></tr>`;
  });
  box.innerHTML = h + '</tbody></table>';
  drawAnimTl();
}
$('atab').addEventListener('change', e => {
  const tr = e.target.closest('tr[data-i]'); if (!tr) return;
  const k = anim.keys[+tr.dataset.i], f = e.target.dataset.f; if (!k || !f) return;
  if (f === 't') k.t = Math.max(0, +e.target.value || 0);
  else if (f === 'data') { const [y, m, d] = e.target.value.split('-').map(Number); if (y) { const o = new Date(k.data); k.data = +new Date(y, m - 1, d, o.getHours(), o.getMinutes()); } }
  else k[f] = e.target.value;
  saveAnim(); animSel = anim.keys.indexOf(k); renderAnim(); if (f !== 'legenda') showAnimAt(k.t);
});
$('atab').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-i]'); if (!tr || e.target.matches('input,select')) return;
  animSel = +tr.dataset.i; renderAnim(); stopAnimPreview(); showAnimAt(anim.keys[animSel].t);
});
// linha do tempo: régua em segundos, quadros-chave (losangos) e cursor
function drawAnimTl() {
  const cv = $('atl'); if (!cv || bottomTab !== 'anim') return;
  const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#fafafb'; g.fillRect(0, 0, W, H);
  const D = Math.max(10, animDur(anim) * 1.08, animT), L = 16, R = W - 16, x = s => L + (R - L) * s / D;
  g.font = '11px "Segoe UI", system-ui, sans-serif'; g.fillStyle = '#6D6E71'; g.strokeStyle = '#dcdce2';
  const step = [1, 2, 5, 10, 15, 30, 60, 120].find(v => (R - L) / (D / v) >= 50) || 300;
  for (let s = 0; s <= D; s += step) { g.fillRect(x(s), 0, 1, 8); g.fillText(secTxt(s), x(s) + 3, 11); }
  g.fillStyle = '#e3e3e6'; g.fillRect(L, 36, R - L, 3);
  const ks = anim.keys;
  for (let i = 1; i < ks.length; i++) { g.fillStyle = ks[i].data === ks[i - 1].data ? '#a9adb8' : '#EC008B'; g.fillRect(x(ks[i - 1].t), 36, x(ks[i].t) - x(ks[i - 1].t), 3); }
  ks.forEach((k, i) => {
    const cx = x(k.t); g.fillStyle = i === animSel ? '#EC008B' : '#4D4D4F';
    g.beginPath(); g.moveTo(cx, 28); g.lineTo(cx + 7, 37.5); g.lineTo(cx, 47); g.lineTo(cx - 7, 37.5); g.fill();
    g.fillStyle = '#6D6E71'; const lb = new Date(k.data).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }), lw = g.measureText(lb).width; g.fillText(lb, Math.min(W - lw - 2, Math.max(2, cx - lw / 2)), 60);
  });
  g.fillStyle = '#EC008B'; g.fillRect(x(animT) - 1, 14, 2, H - 14);
  cv._x = x; cv._s = px => Math.max(0, (px - L) / (R - L) * D);
}
new ResizeObserver(() => drawAnimTl()).observe($('atl'));
$('atl').addEventListener('pointerdown', e => {
  const cv = $('atl'); if (!cv._x || !anim.keys.length && !xer) return;
  const i = anim.keys.findIndex(k => Math.abs(cv._x(k.t) - e.offsetX) < 8);
  stopAnimPreview();
  if (i >= 0) { animSel = i; aDrag = { i, moved: false }; cv.setPointerCapture(e.pointerId); renderAnim(); showAnimAt(anim.keys[i].t); }
  else if (anim.keys.length) showAnimAt(cv._s(e.offsetX));
});
$('atl').addEventListener('pointermove', e => {
  if (!aDrag) return; const k = anim.keys[aDrag.i]; aDrag.moved = true;
  k.t = Math.round($('atl')._s(e.offsetX) * 2) / 2; animT = k.t; drawAnimTl();
});
$('atl').addEventListener('pointerup', () => { if (aDrag?.moved) { const k = anim.keys[aDrag.i]; saveAnim(); animSel = anim.keys.indexOf(k); renderAnim(); showAnimAt(k.t); } aDrag = null; });
// pré-visualização em tempo real na vista 3D
function stopAnimPreview() { if (animRaf) cancelAnimationFrame(animRaf); animRaf = 0; $('aPlay').textContent = '▶ Pré-visualizar'; }
function playAnim() {
  if (animRaf) { stopAnimPreview(); return; }
  if (anim.keys.length < 2) return;
  setPlaying(false);
  const D = animDur(anim), start = performance.now() - (animT < D ? animT : 0) * 1000;
  $('aPlay').textContent = '■ Parar';
  const step = () => { const s = (performance.now() - start) / 1000; showAnimAt(Math.min(s, D)); if (s >= D) { stopAnimPreview(); return; } animRaf = requestAnimationFrame(step); };
  animRaf = requestAnimationFrame(step);
}
// ao mexer na câmera ou na data fora do roteiro, a legenda some da tela
controls.addEventListener('start', () => { if (!animRaf) $('capAnim').hidden = true; });
$('aAdd').onclick = addKey; $('aUpd').onclick = updKey; $('aDel').onclick = delKey; $('aAuto').onclick = autoAnim; $('aPlay').onclick = playAnim;
view.addEventListener('dragover', e => e.preventDefault());
view.addEventListener('drop', e => { e.preventDefault(); handle(e.dataTransfer.files); });

$('slider').oninput = e => { cur = t0 + (t1 - t0) * e.target.value / 1000; paint(); };
$('ghost').onchange = paint;
$('batchOn').checked = batcher.enabled;
$('batchOn').onchange = e => { batcher.enabled = e.target.checked; jset('p4d-batch-v1', batcher.enabled); batchStale = true; dirty = true; status(batcher.enabled ? 'Desenho rápido ligado' : 'Desenho rápido desligado: cada peça é desenhada separadamente'); };
$('onlyModel').onchange = e => { onlyModel = e.target.checked; renderGantt(); paint(); };
$('q').oninput = e => { query = e.target.value.trim(); renderGantt(); paint(); };
addEventListener('keydown', e => {
  if (e.target.matches('input,select,textarea')) return;
  if (tc.object || [...selected].some(x => objGroupOf(x))) {
    const k = e.key.toLowerCase(), m = { w: 'translate', e: 'rotate', r: 'scale' }[k];
    if (m && !e.ctrlKey && !e.metaKey) { setTMode(m, true); return; }
    if (e.key === 'Escape' && tMode) { modelMove = false; $('mMove')?.classList.remove('on'); setTMode(null, true); return; }
  }
  if (e.key === 'Delete') { // peças que só estão selecionadas porque se clicou na atividade: o Delete não as tira do modelo sem querer
    if ((selTask || selWbs) && !pick3d.size && selected.size && ![...selected].some(x => x?.prim)) status('Para excluir as peças desta atividade do modelo, use o botão direito › Excluir na Vista 3D'); else excluirSel();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); desfazerExcl(); return; }
  if (e.key === 'Escape') { if (pathing) { pathing = null; view.classList.remove('measuring'); status('Caminho terminado'); } else if (placing) { placing = null; view.classList.remove('measuring'); status('Posicionamento cancelado'); } else if (measuring) setMeasuring(false); else clearSel(); }
  else if (e.key === 'h' || e.key === 'H') hideSel();
  else if (e.key === 'i' || e.key === 'I') isolateSel();
  else if (e.key === 'f' || e.key === 'F') selected.size ? fitSel() : elements.length && fit();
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
// ---------- quadro composto (imagem e vídeo): vista 3D + data, avanço, legenda, logo e medidas ----------
// desenha a cena: uma janela, ou duas lado a lado com a mesma câmera e modos diferentes
const _lodV = new THREE.Vector2();
function drawScene() { // lotes (BatchedMesh) desenham as peças em poucas chamadas; as malhas voltam logo depois
  if (capt) { drawCaptura(); return; }
  const ref = lod.refinando && batcher.enabled, esc = [];
  try {
    batcher.begin(batchStale); batchStale = false;
    lod.report(batcher.cull(camera, renderer.getSize(_lodV).y, lod.orcamento, ref ? lod.teto : 64));
    if (ref) { // passada que completa o quadro: só as peças menores, por cima do que já está na tela
      for (const o of scene.children) if (o.visible && o !== batcher.holder && !o.isLight) { o.visible = false; esc.push(o); }
      renderer.autoClear = false;
    }
    renderer.render(scene, camera);
  } finally { renderer.autoClear = true; for (const o of esc) o.visible = true; batcher.end(); }
}
// Imagem e vídeo: o quadro sai completo já na primeira vez, mas em passadas curtas (nenhuma longa o bastante
// para o Windows reiniciar a placa de vídeo num modelo pesado). capt.piso deixa de fora as peças minúsculas;
// capt.previa faz só a primeira passada. Modelo leve cabe numa passada e sai como sempre.
let capt = null; // captura em andamento
function drawCaptura() {
  const H = renderer.getSize(_lodV).y, gl = renderer.getContext();
  let teto = 64;
  for (let n = 0; ; n++) {
    const esc = [];
    let r;
    try {
      batcher.begin(batchStale); batchStale = false;
      r = batcher.cull(camera, H, lod.passada, teto, capt.piso || 0);
      if (n) {
        for (const o of scene.children) if (o.visible && o !== batcher.holder && !o.isLight) { o.visible = false; esc.push(o); }
        renderer.autoClear = false;
      }
      renderer.render(scene, camera);
    } finally { renderer.autoClear = true; for (const o of esc) o.visible = true; batcher.end(); }
    if (!(r.faltam > 0) || capt.previa || r.corte >= teto) break;
    teto = r.corte; gl.finish(); // espera a placa terminar antes da próxima passada
  }
}
function renderFrame() {
  const sz = renderer.getSize(new THREE.Vector2()), W = sz.x, H = sz.y;
  if (!split) {
    if (needApply || appliedMode !== simMode) applyMode(simMode);
    if (Math.abs(camera.aspect - W / H) > 1e-6) { camera.aspect = W / H; camera.updateProjectionMatrix(); }
    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); drawScene(); return;
  }
  const hw = Math.floor(W / 2); camera.aspect = hw / H; camera.updateProjectionMatrix();
  renderer.setScissorTest(true);
  [simMode, simMode2].forEach((m, i) => { applyMode(m); renderer.setViewport(i * hw, 0, hw, H); renderer.setScissor(i * hw, 0, hw, H); drawScene(); });
  renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); needApply = true;
}
function drawComposite(ctx, w, h, progress, over) { // over: { draw(ctx, w, h, u) } troca a logo fixa pelos painéis do vídeo
  const keep = selected; selected = new Set(); // a seleção (amarela) não entra na imagem nem no vídeo
  capt = { piso: over?.piso, previa: over?.previa };
  try { paint(); controls.update(); renderFrame(); } finally { capt = null; selected = keep; lod.limpou(); }
  { const gr = ctx.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f9fafc'); gr.addColorStop(1, '#e9ecf2'); ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(renderer.domElement, 0, 0, w, h);
  const u = Math.sqrt(w * h / (1280 * 720)), F = (px, wt = '') => `${wt} ${px * u}px "Segoe UI", system-ui, sans-serif`, lk = elements.filter(e => e.start);
  for (const m of measures) { // rótulos das medidas
    const p = m.a.clone().add(m.b).multiplyScalar(0.5).project(camera); if (p.z > 1) continue;
    const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h, t = measText(m).main;
    ctx.font = F(15, 600); const tw = ctx.measureText(t).width;
    ctx.fillStyle = '#EC008B'; ctx.fillRect(x - tw / 2 - 7 * u, y - 11 * u, tw + 14 * u, 22 * u);
    ctx.fillStyle = '#fff'; ctx.fillText(t, x - tw / 2, y + 5 * u);
  }
  if (xer && lk.length) {
    const pc = hudStats(simMode).pc, title = xer.project || loaded.schedule?.name || '';
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(24 * u, 24 * u, 430 * u, 104 * u); ctx.fillStyle = '#EC008B'; ctx.fillRect(24 * u, 24 * u, 6 * u, 104 * u);
    ctx.fillStyle = '#0b0b0f'; ctx.font = F(34, 600); ctx.fillText(fmt(new Date(cur)), 44 * u, 70 * u);
    ctx.font = F(18); ctx.fillStyle = '#5a6072';
    ctx.fillText(`${pc}% construído · ${title}`.slice(0, 48), 44 * u, 104 * u);
    let x = 24 * u; ctx.font = F(16);
    const usa = m => simMode === m || (split && simMode2 === m);
    const items = simMode === 'rtarde' && !split ? [] : legendItems().map(([n, c]) => [n.replace(' em execução', ''), c]);
    if (usa('comparar')) items.push(['Adiantado', '#06b6d4'], ['Atrasado', '#dc2626']);
    if (usa('rtarde')) items.push(...Object.values(SIT));
    for (const [nm, c] of items) { ctx.fillStyle = c; ctx.fillRect(x, h - 40 * u, 14 * u, 14 * u); ctx.fillStyle = '#0b0b0f'; ctx.fillText(nm, x + 20 * u, h - 28 * u); x += ctx.measureText(nm).width + 48 * u; }
  }
  if (split && xer && lk.length) [simMode, simMode2].forEach((m, i) => { // nome e avanço de cada janela
    const t = `${VISTAS[m]} · ${hudStats(m).pc}% construído`; ctx.font = F(15, 600);
    const tw = Math.min(ctx.measureText(t).width, w / 2 - 40 * u), x = w / 4 + i * w / 2 - tw / 2;
    ctx.fillStyle = 'rgba(38,38,42,.85)'; ctx.fillRect(x - 10 * u, h - 74 * u, tw + 20 * u, 26 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, x, h - 56 * u, tw);
  });
  if (animCap) { // legenda do roteiro da animação
    ctx.font = F(26, 600); const tw = Math.min(ctx.measureText(animCap).width, w * 0.8), bx = (w - tw) / 2 - 18 * u, by = h - 120 * u;
    ctx.fillStyle = 'rgba(38,38,42,.85)'; ctx.fillRect(bx, by, tw + 36 * u, 46 * u); ctx.fillStyle = '#EC008B'; ctx.fillRect(bx, by, 5 * u, 46 * u);
    ctx.fillStyle = '#fff'; ctx.fillText(animCap, bx + 18 * u, by + 32 * u, w * 0.8);
  }
  if (progress !== undefined) { ctx.fillStyle = '#d6dcf0'; ctx.fillRect(0, h - 8 * u, w, 8 * u); ctx.fillStyle = '#EC008B'; ctx.fillRect(0, h - 8 * u, w * progress, 8 * u); }
  if (over) { over.draw?.(ctx, w, h, u); return; }
  if (logoImg.complete && logoImg.naturalWidth) { const lh = 52 * u, lw = lh * logoImg.naturalWidth / logoImg.naturalHeight; ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(w - lw - 44 * u, 24 * u, lw + 20 * u, lh + 16 * u); ctx.drawImage(logoImg, w - lw - 34 * u, 32 * u, lw, lh); }
}
async function exportImage() {
  if (!elements.length) { status('Abra um modelo antes de exportar a imagem'); return; }
  // no mínimo 1920 px de largura, na proporção da vista
  const vw = view.clientWidth, vh = view.clientHeight, k = Math.max(1, 1920 / vw), w = Math.round(vw * k), h = Math.round(vh * k);
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  drawComposite(cv.getContext('2d'), w, h);
  renderer.setPixelRatio(pr); resize(); paint();
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const d = xer && t1 > t0 ? new Date(cur).toISOString().slice(0, 10) : 'modelo';
  try { const path = await saveBytes(`vista-4d-${d}.png`, bytes, 'Imagem PNG', ['png']); status(path ? `Imagem salva: ${path.split(/[\\/]/).pop()}` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao salvar a imagem: ' + err.message); }
}

// ---------- exportar para realidade aumentada (FV AR): GLB/USDZ do construído ou do mapa de calor ----------
const arOpt = { conteudo: 'construido', base: 'data', exec: false, semAtiv: false, cores: 'orig', calor: 'avanco', fmt: 'glb', draco: true, juntar: false, centro: true, props: false, simp: true, alvo: 2, dividir: false, ...jget('p4d-ar-v1', {}) };
const isoDia = d => { if (!d) return null; const x = new Date(d); return isNaN(x) ? null : `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const is2d = el => { let o = el.meshes[0]; while (o && o.parent !== root) o = o.parent; return !!o?.userData.flat2d; };
function openAR(calor) {
  if (!elements.length) { status('Abra um modelo antes de exportar para AR'); return; }
  $('arCalor').innerHTML = Object.entries(HEAT).map(([k, h]) => `<option value="${k}">${esc(h.nome)}</option>`).join('');
  if (calor) { arOpt.cores = 'calor'; if (cprof.on && cprof.modo === 'calor' && HEAT[cprof.calor]) arOpt.calor = cprof.calor; }
  $('arConteudo').value = arOpt.conteudo; $('arBase').value = arOpt.base; $('arExec').checked = arOpt.exec; $('arSemAtiv').checked = arOpt.semAtiv;
  $('arCores').value = arOpt.cores; $('arCalor').value = HEAT[arOpt.calor] ? arOpt.calor : 'avanco'; $('arFmt').value = arOpt.fmt;
  $('arJuntar').checked = arOpt.juntar; $('arDraco').checked = arOpt.draco; $('arCentro').checked = arOpt.centro; $('arProps').checked = arOpt.props;
  $('arSimp').checked = arOpt.simp; $('arAlvo').value = arOpt.alvo; $('arDividir').checked = arOpt.dividir;
  updAR(); $('arDlg').showModal();
}
function readAR() {
  Object.assign(arOpt, { conteudo: $('arConteudo').value, base: $('arBase').value, exec: $('arExec').checked, semAtiv: $('arSemAtiv').checked, cores: $('arCores').value, calor: $('arCalor').value, fmt: $('arFmt').value, draco: $('arDraco').checked, juntar: $('arJuntar').checked, centro: $('arCentro').checked, props: $('arProps').checked, simp: $('arSimp').checked, alvo: Math.min(50, Math.max(0.2, +$('arAlvo').value || 2)), dividir: $('arDividir').checked });
  jset('p4d-ar-v1', arOpt);
}
function updAR() {
  readAR();
  const c = arOpt.conteudo === 'construido';
  $('arBaseL').hidden = !c; $('arExecL').hidden = !c; $('arCalorL').hidden = arOpt.cores !== 'calor'; $('arDracoL').hidden = arOpt.fmt !== 'glb';
  $('arBase').options[0].text = `a simulação na data atual (${xer && t1 > t0 ? fmt(new Date(cur)) : 'sem cronograma'} · ${VISTAS[simMode]})`;
  let msg = '';
  if (c && arOpt.base === 'data' && !xer) msg = 'Abra o cronograma para saber o que já está construído na data, ou use o avanço medido peça a peça. ';
  if (c && arOpt.base === 'medido' && !medicao.size) msg = 'Nenhuma peça medida ainda (Planejamento › Avanço pelo modelo). ';
  if (arOpt.cores === 'calor') { const m = HEAT[arOpt.calor]?.precisa?.(); if (m) msg += m + '. '; }
  const sel = arPick();
  const tri = sel.reduce((a, x) => a + x.parts.reduce((b, p) => b + triOf(p.mesh.geometry), 0), 0);
  const lim = arOpt.alvo * 1e6;
  let dica = '';
  if (arOpt.dividir) { const ar = new Map(); for (const x of sel) { const k = x.el.area || x.el.file; ar.set(k, (ar.get(k) || 0) + x.parts.reduce((b, p) => b + triOf(p.mesh.geometry), 0)); } const n = [...ar.values()].reduce((a, t) => a + (arOpt.simp ? 1 : Math.max(1, Math.ceil(t / lim))), 0); dica = `. Vai gerar ${n} arquivo(s), um por área${arOpt.simp ? ', cada um com no máximo ' + arOpt.alvo.toLocaleString('pt-BR') + ' mi de triângulos' : ''}`; }
  else if (tri > lim) dica = arOpt.simp ? `. Vai ser simplificado para ${arOpt.alvo.toLocaleString('pt-BR')} mi de triângulos (as cores ficam)` : '. Acima de 2 milhões de triângulos o FV AR simplifica o modelo no celular, mantendo as cores de cada material';
  $('arInfo').textContent = msg + `${sel.length.toLocaleString('pt-BR')} peça(s) · ${Math.round(tri).toLocaleString('pt-BR')} triângulos` + dica + '.';
  $('arGo').disabled = !sel.length;
}
const triOf = g => (g.index ? g.index.count : g.getAttribute('position')?.count || 0) / 3;
// peças que entram e, de cada uma, as malhas (com a situação na data)
function arPick() {
  if (needApply || appliedMode !== simMode) applyMode(simMode);
  const keep = vm; vm = simMode;
  const out = [];
  for (const el of elements) {
    if (!el.meshes.length || is2d(el)) continue;
    const st = !el.start ? 'unlinked' : stateOf(el), med = medicao.get(keyOf(el))?.pct;
    let ok;
    if (arOpt.conteudo === 'tela') ok = el.meshes.some(m => m.visible);
    else {
      if (hidden.has(el) || fHide.has(el) || (isolated && !isolated.has(el))) continue;
      if (arOpt.conteudo === 'tudo') ok = true;
      else if (arOpt.base === 'medido') ok = med != null ? med >= 99.5 || (arOpt.exec && med > 0) : !el.start && arOpt.semAtiv;
      else ok = st === 'done' || (arOpt.exec && st === 'doing') || (st === 'unlinked' && arOpt.semAtiv);
    }
    if (!ok) continue;
    const parts = el.meshes.filter(m => arOpt.conteudo !== 'tela' || m.visible).map(m => ({ mesh: m }));
    if (parts.length) out.push({ el, st, med, parts });
  }
  vm = keep; return out;
}
// FV AR: custo (FV Custos) e risco (FV Riscos) da atividade de cada peça, nos extras da peça
const r2 = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
function arCustoRisco(t) {
  const o = {}, c = fvCustos?.ativ?.[t.code];
  if (c) Object.assign(o, { custoOrcado: r2(c.bac), custoReal: c.ac ? r2(c.ac) : null, valorAgregado: c.ac || c.ev ? r2(c.ev) : null, cpi: r2(c.cpi), spi: r2(c.spi) }); // sem custo real (ainda não começou): só o orçado
  else if (taskCost.get(t.code)) o.custoOrcado = r2(taskCost.get(t.code)); // sem FV Custos: só o orçado do orçamento importado (o app pinta de azul)
  if (probRes) {
    if (!arRiscoMap) arRiscoMap = new Map((probRes.atividades || []).map(a => [String(a.id), a]));
    const a = arRiscoMap.get(t.code), p = a?.p80 ? isoDate(a.p80[1]) : null;
    if (p) { o.riscoTerminoP80 = isoDia(p); const fim = isoDate(a.termino) || t.end; if (fim) o.riscoAtrasoP80 = Math.max(0, Math.round((+p - +fim) / DAY)); }
  }
  for (const k in o) if (o[k] == null) delete o[k];
  return o;
}
let arRiscoMap = null;
// FV AR: curvas acumuladas por semana (físico em %, financeiro em R$), previsto e real até a data de status
function arCurvas() {
  if (!xer) return null;
  arRiscoMap = null;
  const base = curBase(), ds = dataStatus(), DIA = DAY;
  const datasDe = t => { const d = base?.datas?.[t.code]; return d ? [+fromMin(d[0]), +fromMin(d[1])] : t.start && t.end ? [+t.start, +t.end] : null; };
  const ts = xer.tasks.filter(t => datasDe(t));
  if (!ts.length) return null;
  const lin = (m, a, b) => m < a ? 0 : m >= b ? 1 : b > a ? (m - a) / (b - a) : 1;
  // real de cada atividade: linha reta do início real ao término real; em andamento, chega ao % físico na data de status
  const dt = v => v ? +new Date(String(v).replace(' ', 'T')) : null, sd = ds ? +ds : null;
  const realFr = (t, m) => {
    const as = dt(t.as), ae = dt(t.ae), k = t.ae ? 1 : Math.min(100, t.pctEff || 0) / 100;
    if (!as || !k) return 0;
    if (ae) return lin(m, as, ae);
    return sd && sd > as ? lin(m, as, sd) * k : (m >= as ? k : 0);
  };
  let tA = Infinity, tB = -Infinity; for (const t of ts) { const [a, b] = datasDe(t); tA = Math.min(tA, a); tB = Math.max(tB, b, t.end ? +t.end : b); }
  const dia0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return +x; };
  const datas = []; for (let m = dia0(tA); m < tB + 7 * DIA; m += 7 * DIA) datas.push(m);
  if (sd && sd > datas[0] && sd < datas.at(-1) && !datas.some(m => Math.abs(m - dia0(sd)) < DIA / 2)) { datas.push(dia0(sd)); datas.sort((a, b) => a - b); } // a data de status entra na lista
  const fimDe = m => m + DIA - 1; // valor no fim do dia
  // físico: atividades sem marcos, peso = custo da atividade (com orçamento) ou duração (o mesmo critério da curva S do book)
  const fis = ts.filter(t => !/Mile/i.test(t.type || ''));
  const w = t => taskCost.get(t.code) || Math.max(1, (t.durTotal ?? t.dur0 ?? t._dur ?? 480));
  const W = fis.reduce((a, t) => a + w(t), 0) || 1;
  const reais = sd ? datas.filter(m => m <= dia0(sd)) : [];
  const out = { moeda: 'BRL', datas: datas.map(m => isoDia(m)), criterioFisico: taskCost.size ? 'peso = custo da atividade' : 'peso = duração da atividade', previstoPela: base ? 'linha de base ' + (base.nome || '') : 'cronograma atual' };
  out.fisicoPrevisto = datas.map(m => r2(100 * fis.reduce((a, t) => { const [s, e] = datasDe(t); return a + w(t) * lin(fimDe(m), s, e); }, 0) / W));
  const fisReal = m => 100 * fis.reduce((a, t) => a + w(t) * realFr(t, fimDe(m)), 0) / W;
  if (reais.length) { out.fisicoReal = reais.map(m => r2(fisReal(m))); out.dataStatus = isoDia(sd); }
  // financeiro: custo de cada atividade em linha reta entre início e término; itens do orçamento sem atividade, no prazo do projeto
  if (budget && taskCost.size) {
    const tot = budget.itens.filter(it => !it.grupo).reduce((a, it) => a + (itemTotal(it, qtyOfCode) || 0), 0);
    const lig = [...taskCost.values()].reduce((a, v) => a + v, 0), solto = Math.max(0, tot - lig);
    const cts = [...taskCost].map(([c, v]) => [taskByCode(c), v]).filter(([t]) => t && datasDe(t));
    out.financeiroPrevisto = datas.map(m => r2(cts.reduce((a, [t, v]) => { const [s, e] = datasDe(t); return a + v * lin(fimDe(m), s, e); }, 0) + solto * lin(fimDe(m), tA, tB)));
    if (reais.length) out.financeiroReal = reais.map(m => r2(cts.reduce((a, [t, v]) => a + v * realFr(t, fimDe(m)), 0) + solto * lin(fimDe(m), tA, tB)));
    out.criterioFinanceiro = 'previsto: custo da atividade em linha reta entre início e término' + (solto ? '; itens sem atividade distribuídos no prazo do projeto' : '') + '; real: custo orçado × avanço real' + (solto ? ' (itens sem atividade: no ritmo do prazo)' : '');
  }
  return out;
}
async function exportAR3d() {
  readAR();
  const sel = arPick(); if (!sel.length) { status('Nenhuma peça para exportar com essas opções'); return; }
  $('arGo').disabled = true; $('arInfo').textContent = 'Preparando o arquivo…'; await tick();
  // cores do mapa de calor sem mexer no que está na tela
  let heat = null, heatLeg = [];
  if (arOpt.cores === 'calor') {
    const keepP = cprof, keepM = cMap, keepL = cLegend;
    cprof = { ...cprof, on: true, modo: 'calor', calor: arOpt.calor }; computeColorMap(); heat = cMap; heatLeg = cLegend;
    cprof = keepP; cMap = keepM; cLegend = keepL;
  }
  const H = HEAT[arOpt.calor], faixaDe = cor => heatLeg.find(l => l[1] === cor)?.[0] || '';
  const SIT_COR = { 'construída': '#16a34a', 'em execução': '#f59e0b', 'não iniciada': '#94a3b8@0.3', 'sem atividade': '#c3c7d0' }; // não iniciada transparente (BLEND)
  const SIT = { done: 'construída', doing: 'em execução', before: 'não iniciada', unlinked: 'sem atividade' };
  const itens = sel.map(({ el, st, med, parts }) => {
    const ts = el.tasksAll || (el.task ? [el.task] : []), t = el.task || ts[0];
    const x = { id: keyOf(el), nome: el.info.name || '', tag: el.info.tag || '', guid: el.info.guid || '', disciplina: el.info.disc || '', tipo: el.info.type || '', arquivo: el.file || '',
      situacao: arOpt.base === 'medido' && arOpt.conteudo === 'construido' && med != null ? (med >= 99.5 ? 'construída' : med > 0 ? 'em execução' : 'não iniciada') : SIT[st] || '' };
    if (t) Object.assign(x, { atividade: t.code, atividadeNome: t.name, inicio: isoDia(el.start), termino: isoDia(el.end), inicioReal: isoDia(el.rStart), terminoReal: isoDia(el.rEnd), avancoAtividade: Math.round((t.pctEff ?? t.pct ?? 0) * 10) / 10, critica: !!t.critical });
    if (ts.length > 1) x.atividades = ts.map(a => a.code);
    if (med != null) x.avancoMedido = med;
    if (heat) {
      const c = heat.get(el), v = H.porPeca ? H.val(el) : t ? H.val(t) : null;
      x.mapaDeCalor = { indicador: H.nome, valor: v == null || !isFinite(v) ? null : Math.round(v * 100) / 100, faixa: c ? faixaDe(c) : 'sem valor', cor: c || '#c3c7d0' };
    }
    if (t) Object.assign(x, arCustoRisco(t));
    for (const k in x) if (x[k] === '' || x[k] == null) delete x[k]; // campos vazios não vão (o arquivo fica menor)
    if (arOpt.props) x.propriedades = Object.fromEntries(Object.entries(el.props || {}).filter(([k, v]) => !k.startsWith('_') && v != null && typeof v !== 'object'));
    const sc = SIT_COR[x.situacao] || SIT_COR['sem atividade'];
    const cor = m => arOpt.cores === 'calor' ? (heat.get(el) || '#c3c7d0') : arOpt.cores === 'situacao' ? sc : arOpt.cores === 'tela' ? m.material : m.userData.orig || m.material;
    const corNome = arOpt.cores === 'calor' ? (heat.get(el) ? faixaDe(heat.get(el)) : 'sem valor') : arOpt.cores === 'situacao' ? x.situacao || 'sem atividade' : '';
    return { area: el.area || el.file || 'modelo', nome: el.info.tag && el.info.name && !el.info.name.includes(el.info.tag) ? `${el.info.tag} ${el.info.name}` : el.info.name || el.info.tag || 'peça', extras: x, partes: parts.map(p => ({ mesh: p.mesh, cor: cor(p.mesh), corNome })) };
  });
  const CONT = { construido: arOpt.base === 'medido' ? 'construído (avanço medido por peça)' : 'construído na data da simulação', tudo: 'modelo inteiro', tela: 'como está na tela' };
  const extras = { programa: 'FV Planner 4D', versao: document.querySelector('.rb-title small')?.textContent || '', projeto: xer?.project || files[0] || 'Modelo', arquivos: [...files],
    gerado: new Date().toISOString(), dataSimulacao: xer && t1 > t0 ? isoDia(cur) : null, vista: VISTAS[simMode], conteudo: CONT[arOpt.conteudo] + (arOpt.conteudo === 'construido' && arOpt.exec ? ' + em execução' : ''),
    cores: arOpt.cores === 'calor' ? 'mapa de calor' : arOpt.cores === 'situacao' ? 'situação' : arOpt.cores === 'tela' ? 'como na tela' : 'originais', compressao: arOpt.fmt === 'glb' && arOpt.draco ? 'KHR_draco_mesh_compression' : 'nenhuma' };
  if (arOpt.cores === 'situacao') extras.legendaSituacao = Object.entries(SIT_COR).map(([s, c]) => ({ situacao: s, cor: c.split('@')[0], opacidade: c.includes('@') ? +c.split('@')[1] : 1, pecas: itens.filter(i => (i.extras.situacao || 'sem atividade') === s).length }));
  { const cv = arCurvas(); if (cv) extras.curvas = cv; } // curva S e curva financeira para o FV AR
  if (heat) extras.mapaDeCalor = { indicador: H.nome, legenda: heatLeg.map(([faixa, cor, pecas]) => ({ faixa, cor, pecas })) };
  if (arOpt.dividir) { try { await exportARDividido(itens, extras); } catch (err) { console.error(err); $('arInfo').textContent = 'Erro ao exportar: ' + err.message; status('Erro ao exportar para AR: ' + err.message); } finally { $('arGo').disabled = false; } return; }
  try {
    const t0x = performance.now();
    const r = await exportAR(itens, { formato: arOpt.fmt, mpu: unitRef(), centrar: arOpt.centro, juntar: arOpt.juntar, draco: arOpt.draco, extras, alvoTri: arOpt.simp ? arOpt.alvo * 1e6 : 0 });
    const mb = (r.bytes.length / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    const base = (xer?.project || files[0] || 'modelo').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);
    const nome = `${base}-${arOpt.cores === 'calor' ? 'calor-' + arOpt.calor : arOpt.conteudo + (arOpt.cores === 'situacao' ? '-situacao' : '')}${extras.dataSimulacao ? '-' + extras.dataSimulacao : ''}.${arOpt.fmt}`;
    const path = await saveBytes(nome, r.bytes, arOpt.fmt === 'usdz' ? 'Modelo USDZ' : 'Modelo glTF binário', [arOpt.fmt]);
    const txt = path ? `Modelo para AR salvo: ${path.split(/[\\/]/).pop()} · ${r.pecas.toLocaleString('pt-BR')} peças · ${r.tri.toLocaleString('pt-BR')} triângulos${r.reducao ? ` (simplificado de ${Math.round(r.reducao.antes).toLocaleString('pt-BR')}${r.reducao.omitidas ? `; ${r.reducao.omitidas.toLocaleString('pt-BR')} peças pequenas de fora` : ''})` : ''} · ${mb} MB · ${(r.dim.x).toFixed(1)} × ${(r.dim.z).toFixed(1)} × ${(r.dim.y).toFixed(1)} m (${((performance.now() - t0x) / 1000).toFixed(1)} s)` : 'Exportação cancelada';
    status(txt); $('arInfo').textContent = txt;
    if (window.__p4d) window.__p4d.lastAR = { ...r, nome };
  } catch (err) { console.error(err); $('arInfo').textContent = 'Erro ao exportar: ' + err.message; status('Erro ao exportar para AR: ' + err.message); }
  finally { $('arGo').disabled = false; }
}
['arConteudo', 'arBase', 'arExec', 'arSemAtiv', 'arCores', 'arCalor', 'arFmt', 'arDraco', 'arJuntar', 'arCentro', 'arProps', 'arSimp', 'arAlvo', 'arDividir'].forEach(id => $(id).addEventListener('change', updAR));
// modelo pesado: um arquivo por área (e mais de um se a área passar do limite sem simplificar), todos com a mesma origem
async function exportARDividido(itens, extras) {
  const mpu = unitRef(), lim = arOpt.alvo * 1e6;
  const grupos = new Map(); for (const it of itens) { const a = grupos.get(it.area) || []; a.push(it); grupos.set(it.area, a); }
  const partes = [];
  for (const [area, its] of grupos) {
    if (arOpt.simp) { partes.push({ area, its }); continue; }
    let cur = [], t = 0; const ps = [];
    for (const it of its) { const n = triItens([it]); if (cur.length && t + n > lim) { ps.push(cur); cur = []; t = 0; } cur.push(it); t += n; }
    if (cur.length) ps.push(cur);
    ps.forEach((p, i) => partes.push({ area, its: p, parte: ps.length > 1 ? `${i + 1} de ${ps.length}` : null, n: ps.length > 1 ? i + 1 : 0 }));
  }
  const bx = caixaAR(itens, mpu), c = bx.getCenter(new THREE.Vector3());
  const desloc = arOpt.centro ? new THREE.Vector3(-c.x, -bx.min.y, -c.z) : new THREE.Vector3();
  const pasta = await pickFolder('Pasta para os arquivos do FV AR');
  if (pasta === false) { $('arInfo').textContent = 'Exportação cancelada'; return; }
  const base = (xer?.project || files[0] || 'modelo').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 50);
  const limpa = s => String(s).replace(/^[\\/]+/, '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'area';
  const sep = pasta && /\\/.test(pasta) ? '\\' : '/';
  const t0x = performance.now(); let bytes = 0, tri = 0, salvos = 0;
  for (let i = 0; i < partes.length; i++) {
    const P = partes[i];
    $('arInfo').textContent = `Arquivo ${i + 1} de ${partes.length}: ${P.area}…`; status($('arInfo').textContent); await tick();
    const r = await exportAR(P.its, { formato: arOpt.fmt, mpu, centrar: arOpt.centro, desloc, juntar: arOpt.juntar, draco: arOpt.draco, alvoTri: arOpt.simp ? lim : 0,
      extras: { ...extras, area: P.area, ...(P.parte ? { parteDaArea: P.parte } : {}), arquivoDe: `${i + 1} de ${partes.length}` } });
    const nome = `${base}-${limpa(P.area)}${P.n ? '-' + P.n : ''}.${arOpt.fmt}`;
    const path = pasta ? await writePath(pasta + sep + nome, r.bytes) : await saveBytes(nome, r.bytes, arOpt.fmt === 'usdz' ? 'Modelo USDZ' : 'Modelo glTF binário', [arOpt.fmt]);
    if (!path) { $('arInfo').textContent = 'Exportação cancelada'; return; }
    salvos++; bytes += r.bytes.length; tri += r.tri;
  }
  const txt = `${salvos} arquivo(s) para AR salvos${pasta ? ' em ' + pasta : ''} · ${Math.round(tri).toLocaleString('pt-BR')} triângulos · ${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB (${((performance.now() - t0x) / 1000).toFixed(1)} s)`;
  status(txt); $('arInfo').textContent = txt;
  if (window.__p4d) window.__p4d.lastAR = { arquivos: salvos, tri, bytes };
}
$('arGo').onclick = () => exportAR3d();

// ---------- excluir partes dos modelos (excluir.js) ----------
// O arquivo do modelo não muda: a lista do que saiu fica no projeto (.p4d) e no navegador, e vale ao reabrir.
function salvarExcl() {
  const s = JSON.stringify(excl.gravar());
  try { if (s.length > 1.5e6) throw 0; localStorage.setItem('p4d-excl-v1', s); } // lista enorme tomaria o espaço dos vínculos: aí fica só no projeto
  catch { try { localStorage.removeItem('p4d-excl-v1'); } catch { /* */ } return false; }
  return true;
}
function novoSolto(m) { // malha que o arquivo trouxe sem dados: vira peça só para selecionar, ocultar e excluir
  const g = modelGroupOf({ meshes: [m] }); if (!g?.userData.mpu || g.userData.flat2d || m.userData.bg) return null;
  const nome = limpaNome(m.name || '').nome || 'Geometria sem dados', props = { _generic: true, _name: nome, 'Item - Name': nome };
  return m.userData.el = { info: elementInfo(props), meshes: [m], file: g.name, props, path: m.name || '', solto: true, no: m.userData.no ?? m };
}
function aplicarExcl(nome, soPartes) {
  const n = excl.aplicar(nome, soPartes); if (!n) return;
  batchStale = true; salvarExcl();
  farNote = (farNote ? farNote + ' · ' : '') + `${nome}: ${n.toLocaleString('pt-BR')} peça(s) excluída(s) continuam fora (Vista 3D › Peças excluídas)`;
}
function depoisDeExcluir() { // tira as referências às peças que saíram
  const vivos = new Set(elements), ok = e => e && (vivos.has(e) || (e.solto && e.meshes[0].parent));
  selected = new Set([...selected].filter(ok)); pick3d = new Set([...pick3d].filter(ok)); hidden = new Set([...hidden].filter(ok));
  if (isolated) { isolated = new Set([...isolated].filter(ok)); if (!isolated.size) isolated = null; }
  if (clashView) setClashView(null);
  malhaClicada = null; batchStale = true; relink(); showInfo();
}
function excluirItens(itens, o) {
  const lig = itens.filter(i => i.el.start).length, novos = excl.excluir(itens); if (!novos.length) return;
  exclPilha.push(novos[0].l);
  const guardou = salvarExcl(); depoisDeExcluir();
  status(`${o} do modelo${lig ? ` (${lig.toLocaleString('pt-BR')} com atividade)` : ''}. Ctrl+Z desfaz; a lista fica em Vista 3D › Peças excluídas` + (guardou ? '' : '. Salve o projeto para guardar esta lista'));
}
function excluirSel() {
  if (rev) { status('Descarte ou use a revisão em comparação antes de excluir peças'); return; }
  const els = [...selected].filter(Boolean); if (!els.length) { status('Selecione o que quer excluir: clique na peça (Shift + clique soma)'); return; }
  for (const e of els) if (e.prim) { selected = new Set([e]); delPrim(); } // objeto criado aqui: apaga de vez, como antes
  const pl = els.filter(e => !e.prim && is2d(e)), its = els.filter(e => !e.prim && !pl.includes(e)).map(el => ({ el }));
  if (its.length) excluirItens(its, `${its.length.toLocaleString('pt-BR')} peça(s) excluída(s)`);
  else if (pl.length) status('Desenho 2D: remova pela aba Desenhos 2D; excluir vale para as peças dos modelos 3D');
}
function excluirPedaco(m) {
  if (rev) { status('Descarte ou use a revisão em comparação antes de excluir peças'); return; }
  if (m.userData.el && !is2d(m.userData.el)) excluirItens([{ el: m.userData.el, ms: [m] }], 'Pedaço da peça excluído');
}
function restaurarExcl(recs) {
  if (rev) { status('Descarte ou use a revisão em comparação antes de restaurar peças'); return; }
  for (const r of recs) if (r.p && r.el) { const p = elements.find(e => e.part?.of === r.el); if (p) joinEl(p); } // peça dividida depois: junta para receber o pedaço de volta
  const v = excl.restaurar(recs), g = salvarExcl();
  for (let i = exclPilha.length - 1; i >= 0; i--) if (!excl.lote(exclPilha[i]).length) exclPilha.splice(i, 1);
  selected = new Set(v); selTask = null; selWbs = null; depoisDeExcluir();
  status(`${recs.length.toLocaleString('pt-BR')} exclusão(ões) desfeita(s)${v.length ? ': as peças voltaram selecionadas' : '; as peças aparecem quando o modelo (ou a área) for aberto'}` + (g ? '' : '. Salve o projeto para guardar esta lista'));
}
function desfazerExcl() {
  const l = exclPilha[exclPilha.length - 1]; if (l === undefined) { status(excl.lista.length ? 'Nada excluído agora para desfazer. As exclusões anteriores estão em Vista 3D › Peças excluídas' : 'Nenhuma exclusão para desfazer'); return; }
  restaurarExcl(excl.lote(l));
}
// conjunto = a pasta acima da peça na árvore do arquivo; repetir sobe mais um nível
function conjuntoDaSel() {
  const e0 = [...selected].find(e => e && e.no != null); if (!e0) return null;
  const g = modelGroupOf(e0); if (!g) return null;
  const F = g.userData.fvc, nos = F?.ix.nos, pai = F ? p => p >= 0 && nos[p][0] >= 0 ? nos[p][0] : null : p => p.parent && p.parent !== g && p !== g ? p.parent : null;
  const itens = []; for (const e of elements) if (e.file === g.name) itens.push({ x: e, no: e.no });
  g.traverse(m => { if (m.isMesh && !m.userData.bg && (!m.userData.el || m.userData.el.solto)) itens.push({ x: m.userData.el || m, no: m.userData.no ?? m }); });
  const c = conjuntoAcima(itens, selected, pai); if (!c) return null;
  const nome = F ? nos[c.no][1] : (c.no.name || '').replace(/_/g, ' '); // o leitor de FBX troca espaço por _
  return { xs: c.xs, nome: limpaNome(nome || '').nome || nome || 'grupo' };
}
function selConjunto(c = conjuntoDaSel()) {
  if (!c) { status(selected.size ? 'Não há grupo acima desta peça na árvore do arquivo' : 'Selecione uma peça antes'); return; }
  const els = c.xs.map(x => x.isMesh ? novoSolto(x) : x).filter(Boolean);
  pick3d = new Set([...selected, ...els]); select([...pick3d]);
  status(`Conjunto ${c.nome}: ${selected.size.toLocaleString('pt-BR')} peças selecionadas. Delete exclui; repetir o comando sobe mais um nível`);
}
let exclGrupos = [], exclLin = [];
const exclTab = (rs, MAX = 300) => `<table class="ctab"><tbody>${rs.slice(0, MAX).map(r => `<tr><td>${esc(r.t)}${r.p ? ' <small>(pedaço)</small>' : ''}</td><td>${esc(r.a)}${r.el ? '' : ' <small>(não aberta agora)</small>'}</td><td><button type="button" data-r="${exclLin.push(r) - 1}">Restaurar</button></td></tr>`).join('')}</tbody></table>` + (rs.length > MAX ? `<p class="vazio">Mostrando ${MAX} de ${rs.length.toLocaleString('pt-BR')}. Use a busca.</p>` : '');
function openExcl() { $('exQ').value = ''; renderExcl(); if (!$('exDlg').open) $('exDlg').showModal(); }
function renderExcl() {
  const q = $('exQ').value.trim().toLowerCase(), l = excl.lista, nf = v => v.toLocaleString('pt-BR');
  exclGrupos = []; exclLin = []; $('exTudo').disabled = !l.length;
  $('exSum').textContent = l.length ? `${nf(l.length)} item(ns) fora do projeto. Os arquivos dos modelos não foram alterados.` : '';
  if (!l.length) { $('exBody').innerHTML = '<p class="vazio">Nada excluído. Clique numa peça do modelo e aperte Delete, ou use o botão direito › Excluir.</p>'; return; }
  if (q) { const rs = l.filter(r => (r.t + ' ' + r.a + ' ' + r.k).toLowerCase().includes(q)); $('exBody').innerHTML = rs.length ? exclTab(rs) : '<p class="vazio">Nada encontrado.</p>'; return; }
  const m = new Map(); for (const r of l) { const v = m.get(r.l); v ? v.push(r) : m.set(r.l, [r]); }
  exclGrupos = [...m].sort((a, b) => b[0] - a[0]).map(x => x[1]);
  $('exBody').innerHTML = exclGrupos.map((rs, i) => { const ns = [...new Set(rs.map(r => r.t))];
    return `<details data-g="${i}"><summary><span>${new Date(rs[0].l).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · <b>${nf(rs.length)}</b> · ${esc(ns.slice(0, 3).join(', ').slice(0, 90))}${ns.length > 3 ? '…' : ''}</span><button type="button" data-l="${i}">Restaurar</button></summary><div></div></details>`; }).join('');
}
$('exBody').addEventListener('toggle', e => { const d = e.target; if (d.open && d.dataset.g && !d.lastElementChild.childElementCount) d.lastElementChild.innerHTML = exclTab(exclGrupos[+d.dataset.g]); }, true);
$('exBody').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); restaurarExcl(b.dataset.l !== undefined ? exclGrupos[+b.dataset.l] : [exclLin[+b.dataset.r]]); renderExcl(); });
$('exQ').oninput = renderExcl; $('exTudo').onclick = () => { restaurarExcl([...excl.lista]); renderExcl(); }; $('exClose').onclick = () => $('exDlg').close();

// ---------- visibilidade: ocultar, isolar, mostrar tudo ----------
function hideSel() { if (!selected.size) return; for (const e of selected) if (e) hidden.add(e); selected = new Set(); afterVis(); }
function isolateSel() { if (!selected.size) return; isolated = new Set([...selected].filter(Boolean)); for (const e of isolated) hidden.delete(e); afterVis(); }
function showAll() { hidden.clear(); isolated = null; afterVis(); }
function afterVis() { paint(); showInfo(); const n = hidden.size; status(isolated ? `${isolated.size} peça(s) isolada(s)` : n ? `${n} peça(s) oculta(s)` : 'Todas as peças visíveis'); }

// ---------- caixa de corte ----------
const clipV = { x0: 0, x1: 1, y0: 0, y1: 1, z0: 0, z1: 1 };
let clipOn = false;
const planes = Array.from({ length: 6 }, () => new THREE.Plane());
const clipHelper = new THREE.Box3Helper(new THREE.Box3(), 0xEC008B); clipHelper.visible = false; clipHelper.material.depthTest = false; clipHelper.renderOrder = 9; scene.add(clipHelper);
const clipBase = () => coreBox ? coreBox.clone().translate(root.position) : null;
function updClip() {
  dirty = true;
  const b = clipBase();
  document.querySelectorAll('[data-toggle=clip]').forEach(x => x.classList.toggle('on', clipOn));
  $('clipPanel').hidden = !clipOn;
  if (!clipOn || !b) { renderer.clippingPlanes = []; clipHelper.visible = false; return; }
  const sz = b.getSize(new THREE.Vector3());
  const lo = new THREE.Vector3(b.min.x + sz.x * clipV.x0, b.min.y + sz.y * clipV.y0, b.min.z + sz.z * clipV.z0);
  const hi = new THREE.Vector3(b.min.x + sz.x * clipV.x1, b.min.y + sz.y * clipV.y1, b.min.z + sz.z * clipV.z1);
  const N = [[1, 0, 0, -lo.x], [-1, 0, 0, hi.x], [0, 1, 0, -lo.y], [0, -1, 0, hi.y], [0, 0, 1, -lo.z], [0, 0, -1, hi.z]];
  N.forEach(([x, y, z, c], i) => planes[i].set(new THREE.Vector3(x, y, z), c));
  renderer.clippingPlanes = planes;
  const eps = sz.length() * 0.001; // a moldura fica um pouco para dentro, senão o próprio corte a esconde
  clipHelper.box.set(lo.clone().addScalar(eps), hi.clone().addScalar(-eps)); clipHelper.visible = true;
  document.querySelectorAll('[data-clip]').forEach(inp => { inp.value = Math.round(clipV[inp.dataset.clip] * 1000); });
}
const clipped = p => clipOn && renderer.clippingPlanes.length > 0 && planes.some(pl => pl.distanceToPoint(p) < -1e-6);
function toggleClip() { if (!coreBox) { status('Abra um modelo antes'); return; } clipOn = !clipOn; updClip(); }
function clipToSel() {
  const box = selBox(); const b = clipBase(); if (!box || !b) return;
  const sz = b.getSize(new THREE.Vector3()), pad = box.getSize(new THREE.Vector3()).multiplyScalar(0.05);
  box.min.sub(pad); box.max.add(pad);
  const f = (v, a) => Math.min(1, Math.max(0, (v - b.min[a]) / (sz[a] || 1)));
  for (const a of ['x', 'y', 'z']) { clipV[a + '0'] = f(box.min[a], a); clipV[a + '1'] = Math.max(clipV[a + '0'] + 0.001, f(box.max[a], a)); }
  clipOn = true; updClip(); fitSel();
}
function clipClear() { Object.assign(clipV, { x0: 0, x1: 1, y0: 0, y1: 1, z0: 0, z1: 1 }); clipOn = false; updClip(); }
document.querySelectorAll('[data-clip]').forEach(inp => inp.oninput = () => {
  const k = inp.dataset.clip, a = k[0], v = inp.value / 1000;
  clipV[k] = k[1] === '0' ? Math.min(v, clipV[a + '1'] - 0.001) : Math.max(v, clipV[a + '0'] + 0.001);
  updClip();
});

// ---------- medição de distância ----------
let measuring = false, mA = null, measures = [];
const measG = new THREE.Group(); measG.renderOrder = 10; scene.add(measG);
const mLine = new THREE.LineBasicMaterial({ color: 0xEC008B, depthTest: false, transparent: true });
const mDot = new THREE.PointsMaterial({ color: 0xEC008B, size: 9, sizeAttenuation: false, depthTest: false, transparent: true });
const nf = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const unitMul = m => $('unit').value === 'auto' ? m.mpu : +$('unit').value;
function measText(m) {
  const k = unitMul(m), d = m.a.distanceTo(m.b) * k, dv = Math.abs(m.a.y - m.b.y) * k;
  return { main: nf(d) + ' m', sub: dv > 0.005 ? '↕ ' + nf(dv) + ' m' : '' };
}
function mpuOf(o) { while (o && o.parent && o.parent !== root) o = o.parent; return o?.userData.mpu ?? 1; }
function dotAt(p) { dirty = true; const g = new THREE.BufferGeometry().setFromPoints([p]); const d = new THREE.Points(g, mDot); d.renderOrder = 11; measG.add(d); return d; }
function addMeasurePoint(hit) {
  const p = hit.point.clone();
  if (!mA) { mA = { p, mpu: mpuOf(hit.object), dot: dotAt(p) }; status('Clique no segundo ponto da medida'); return; }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([mA.p, p]), mLine); line.renderOrder = 10; measG.add(line);
  const lab = document.createElement('div'); lab.className = 'mlab'; $('marks').append(lab);
  const m = { a: mA.p, b: p, mpu: mA.mpu, objs: [mA.dot, dotAt(p), line], lab };
  measures.push(m); mA = null; dirty = true;
  status(`Distância: ${measText(m).main}${measText(m).sub ? ' · vertical ' + measText(m).sub.slice(2) : ''}`);
}
function updMarks() {
  if (!measures.length) return;
  const r = view.getBoundingClientRect();
  for (const m of measures) {
    const p = m.a.clone().add(m.b).multiplyScalar(0.5).project(camera);
    m.lab.hidden = p.z > 1;
    m.lab.style.left = (p.x + 1) / 2 * r.width / (split ? 2 : 1) + 'px'; m.lab.style.top = (1 - p.y) / 2 * r.height + 'px';
    const t = measText(m); if (m.txt !== t.main + t.sub) { m.txt = t.main + t.sub; m.lab.innerHTML = t.main + (t.sub ? ' <small>' + t.sub + '</small>' : ''); }
  }
}
function setMeasuring(on) {
  measuring = on; view.classList.toggle('measuring', on);
  document.querySelectorAll('[data-toggle=measure]').forEach(x => x.classList.toggle('on', on));
  if (!on && mA) { measG.remove(mA.dot); mA = null; dirty = true; }
  status(on ? 'Medição: clique em dois pontos do modelo (Esc termina)' : '');
}
function clearMeasures() {
  dirty = true;
  for (const m of measures) { m.objs.forEach(o => { measG.remove(o); o.geometry.dispose(); }); m.lab.remove(); }
  measures = []; if (mA) { measG.remove(mA.dot); mA = null; }
}
$('unit').onchange = () => { for (const m of measures) m.txt = null; updMarks(); };

// ---------- câmera ----------
function selBox() {
  const ms = []; for (const e of selected) if (e) ms.push(...e.meshes);
  return coreOf(ms);
}
function fitSel() {
  const box = selBox(); if (!box) return;
  const c = box.getCenter(new THREE.Vector3()), s = Math.max(box.getSize(new THREE.Vector3()).length(), camera.near * 50);
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, s * 1.4); controls.update();
}
function viewDir(x, y, z) {
  const t = controls.target, d = camera.position.distanceTo(t);
  camera.position.copy(t).add(new THREE.Vector3(x, y, z).normalize().multiplyScalar(d)); controls.update();
}

// ---------- árvore do modelo (arquivo › disciplina › tag › peça) ----------
let tree = null, treeOpen = new Set(), treeRows = [], tq = '';
const treeVisible = () => $('paneProps').classList.contains('tree') && !document.body.classList.contains('noprops');
function buildTree() {
  tree = { id: '', label: '', kids: new Map(), els: [] };
  const unl = $('tUnl').checked;
  for (const el of elements) {
    if (unl && el.start) continue;
    const i = el.info;
    const path = el.prim ? ['Objetos criados', i.type || 'Objeto', i.name] : el.arvore ? [el.file, ...el.arvore] : [el.file, i.disc ? (DISC[i.disc]?.[0] || i.disc) : (i.ifc || 'Outros'), i.tag || i.layer || '(sem tag)'];
    let n = tree; n.els.push(el);
    for (const p of path) { let k = n.kids.get(p); if (!k) n.kids.set(p, k = { id: n.id + '/' + p, label: p, kids: new Map(), els: [], own: [] }); n = k; n.els.push(el); }
    n.own.push(el); // a peça fica neste nó (na árvore do arquivo pode haver peças e pastas lado a lado)
  }
}
const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const isHid = e => hidden.has(e) || (isolated && !isolated.has(e));
function renderTree() {
  if (!treeVisible()) return;
  if (!tree) buildTree();
  const list = $('tlist'); list.textContent = ''; treeRows = [];
  const add = (row, depth, label, count, els, open, leaf) => {
    const nh = els.filter(isHid).length, ns = els.filter(e => selected.has(e)).length;
    const d = document.createElement('div'); d.className = 'tn' + (ns && ns === els.length ? ' sel' : '') + (nh === els.length ? ' off' : '');
    d.style.paddingLeft = 4 + depth * 14 + 'px'; d.draggable = true; d.dataset.i = treeRows.length; treeRows.push(row);
    d.innerHTML = `<span class="tg">${leaf ? '' : open ? '▼' : '▶'}</span><button class="eye${nh === els.length ? ' off' : nh ? ' part' : ''}" title="Mostrar/ocultar" aria-label="Mostrar ou ocultar">${EYE}</button><span class="lb"></span>${count !== undefined ? `<span class="ct">${count}</span>` : ''}`;
    d.querySelector('.lb').textContent = label;
    list.append(d);
  };
  const leafName = e => e.info.desc || e.info.name || e.info.guid || 'peça';
  if (!elements.length) { list.innerHTML = '<p class="tmore">Abra um modelo (FBX ou IFC) para ver a árvore de peças.</p>'; return; }
  if (!tree.els.length) { list.innerHTML = '<p class="tmore">Todas as peças têm atividade.</p>'; return; }
  if (tq) {
    const ql = tq.toLowerCase();
    const hits = tree.els.filter(e => [e.info.tag, e.info.name, e.info.desc, e.info.guid, e.info.type].join(' ').toLowerCase().includes(ql));
    for (const e of hits.slice(0, 300)) add({ els: [e] }, 0, (e.info.tag ? e.info.tag + ' · ' : '') + leafName(e), undefined, [e], false, true);
    const p = document.createElement('p'); p.className = 'tmore';
    p.textContent = hits.length ? (hits.length > 300 ? `Mostrando 300 de ${hits.length} peças. Refine a busca.` : `${hits.length} peça(s)`) : 'Nenhuma peça encontrada.';
    list.append(p); return;
  }
  const walk = (n, depth) => {
    for (const k of n.kids.values()) {
      const open = treeOpen.has(k.id);
      add({ node: k, els: k.els }, depth, k.label, k.els.length, k.els, open, false);
      if (!open) continue;
      if (k.kids.size) walk(k, depth + 1);
      const own = k.own || [];
      for (const e of own.slice(0, 300)) add({ els: [e] }, depth + 1, leafName(e), undefined, [e], false, true);
      if (own.length > 300) { const p = document.createElement('p'); p.className = 'tmore'; p.textContent = `e mais ${own.length - 300} peças`; list.append(p); }
    }
  };
  walk(tree, 0);
}
$('tlist').addEventListener('click', e => {
  const d = e.target.closest('.tn'); if (!d) return;
  const row = treeRows[+d.dataset.i];
  if (e.target.closest('.eye')) {
    if (isolated) { for (const x of elements) if (!isolated.has(x)) hidden.add(x); isolated = null; }
    const allHid = row.els.every(isHid);
    for (const x of row.els) allHid ? hidden.delete(x) : hidden.add(x);
    paint(); renderTree(); return;
  }
  if (e.target.closest('.tg') && row.node) { treeOpen.has(row.node.id) ? treeOpen.delete(row.node.id) : treeOpen.add(row.node.id); renderTree(); return; }
  if (e.shiftKey || e.ctrlKey || e.metaKey) { const s = new Set(selected); const all = row.els.every(x => s.has(x)); for (const x of row.els) all ? s.delete(x) : s.add(x); selected = s; }
  else { selected = new Set(row.els); selWbs = null; renderGantt(); }
  pick3d = new Set(selected); paint(); showInfo();
});
$('tlist').addEventListener('dblclick', e => { if (e.target.closest('.tn .lb')) fitSel(); });
$('tq').oninput = e => { tq = e.target.value.trim(); renderTree(); };
document.querySelectorAll('.ptabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.ptabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  $('paneProps').classList.toggle('tree', b.dataset.ptab === 'tree'); renderTree();
});

// ---------- perfis de aparência ----------
function setProfile(tasks, v) {
  for (const t of tasks) v === 'build' ? profiles.delete(t.code) : profiles.set(t.code, v);
  jset('p4d-prof-v1', [...profiles]); updLegend(); paint(); showInfo();
}
let pfSel = 'build';
function openLook() {
  document.querySelectorAll('[data-look]').forEach(i => { i.value = look[i.dataset.look]; });
  renderPfList(); renderPfForm(); $('lookDlg').showModal();
}
function pfChanged() { applyLook(); paint(); renderPfList(); }
function renderPfList() {
  const cnt = new Map(); for (const v of profiles.values()) cnt.set(v, (cnt.get(v) || 0) + 1);
  const nAll = xer ? xer.tasks.length : 0, nBuild = nAll - [...cnt].filter(([k]) => k !== 'build').reduce((a, [, v]) => a + v, 0);
  $('pfList').innerHTML = profDefs.map(p => { const c = legendColor(p, look) || look.C; const n = p.id === 'build' ? nBuild : cnt.get(p.id) || 0;
    return `<div class="pfi${p.id === pfSel ? ' sel' : ''}" data-id="${p.id}" role="option" aria-selected="${p.id === pfSel}"><i style="background:${c}"></i>${esc(p.nome)}<small>${xer ? n + ' ativ.' : ''}</small></div>`; }).join('');
  $('pfDel').disabled = !!profDef(pfSel).fixo;
  $('pfApply').disabled = !(selTask || selWbs);
  $('pfApply').textContent = selTask ? `Aplicar a ${selTask.code}` : selWbs ? `Aplicar ao grupo ${selWbs.short || selWbs.name}` : 'Aplicar à seleção do Gantt';
}
$('pfList').onclick = e => { const d = e.target.closest('.pfi'); if (!d) return; pfSel = d.dataset.id; renderPfList(); renderPfForm(); };
function renderPfForm() {
  const p = profDef(pfSel), f = $('pfForm');
  const opt = (o, v) => Object.entries(o).map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');
  const fora = (k, t) => `<fieldset><legend>${t}</legend><label>Mostrar <select data-k="${k}.modo">${opt(MODOS_FORA, p[k].modo)}</select></label>
    <label>Cor <input type="color" data-k="${k}.cor" value="${p[k].cor}" ${p[k].modo === 'cor' ? '' : 'disabled'}></label>
    <label>Transparência <b>${p[k].transp || 0}%</b><input type="range" min="0" max="95" step="5" data-k="${k}.transp" value="${p[k].transp || 0}" ${['cor', 'original'].includes(p[k].modo) ? '' : 'disabled'}></label></fieldset>`;
  const d = p.durante;
  f.innerHTML = `<label class="full">Nome <input data-k="nome" value="${esc(p.nome)}"></label>
    <label class="full">Tipo <select data-k="tipo">${opt(TIPOS, p.tipo)}</select></label>
    ${fora('antes', 'Antes da atividade')}
    <fieldset><legend>Durante a atividade</legend><label>Cor <select data-k="durante.modo">${opt(MODOS_DURANTE, d.modo)}</select></label>
      <label>Cor no início <input type="color" data-k="durante.cor" value="${d.cor}" ${d.modo === 'cor' ? '' : 'disabled'}></label>
      <label class="ck"><input type="checkbox" data-k="durante.mudar" ${d.cor2 ? 'checked' : ''} ${d.modo === 'cor' ? '' : 'disabled'}> Mudar de cor até o fim</label>
      <label>Cor no fim <input type="color" data-k="durante.cor2" value="${d.cor2 || d.cor}" ${d.modo === 'cor' && d.cor2 ? '' : 'disabled'}></label>
      <label>Transparência no início <b>${d.transpIni || 0}%</b><input type="range" min="0" max="95" step="5" data-k="durante.transpIni" value="${d.transpIni || 0}"></label>
      <label>Transparência no fim <b>${d.transpFim || 0}%</b><input type="range" min="0" max="95" step="5" data-k="durante.transpFim" value="${d.transpFim || 0}"></label>
      <label>Crescimento <select data-k="durante.crescimento">${opt(CRESC, d.crescimento)}</select></label></fieldset>
    ${fora('depois', 'Depois da atividade')}
    <div class="pfprev" title="Como a peça fica do início ao fim">${[0, .25, .5, .75, 1].map(x => `<span style="background:${d.modo === 'cor' ? mix(d.cor, d.cor2, x) : d.modo === 'disciplina' ? look.C : '#b8bcc6'};opacity:${1 - ((d.transpIni || 0) + ((d.transpFim || 0) - (d.transpIni || 0)) * x) / 100}"></span>`).join('')}<small>início → fim da atividade</small></div>`;
}
$('pfForm').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  const p = profDef(pfSel), [a, b] = k.split('.'), v = e.target.type === 'range' ? +e.target.value : e.target.value;
  if (k === 'durante.mudar') p.durante.cor2 = e.target.checked ? (p.durante.cor2 || '#ffffff') : '';
  else if (b) p[a][b] = v; else p[a] = v;
  pfChanged();
  if (e.target.type === 'range') { const lb = e.target.parentElement.querySelector('b'); if (lb) lb.textContent = v + '%'; }
  if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') renderPfForm();
});
$('pfNew').onclick = () => { const p = { ...structuredClone(defaultProfiles(look)[0]), id: 'p' + Date.now().toString(36), nome: 'Novo perfil', fixo: false }; profDefs.push(p); pfSel = p.id; pfChanged(); renderPfForm(); };
$('pfDup').onclick = () => { const p = { ...structuredClone(profDef(pfSel)), id: 'p' + Date.now().toString(36), fixo: false }; p.nome += ' (cópia)'; profDefs.push(p); pfSel = p.id; pfChanged(); renderPfForm(); };
$('pfDel').onclick = () => {
  const p = profDef(pfSel); if (p.fixo) return;
  profDefs = profDefs.filter(x => x !== p);
  for (const [k, v] of profiles) if (v === p.id) profiles.delete(k); // atividades voltam para Construção
  jset('p4d-prof-v1', [...profiles]); pfSel = 'build'; pfChanged(); renderPfForm(); showInfo();
};
$('pfApply').onclick = () => {
  const ts = selTask ? [selTask] : []; if (selWbs) { const w = x => { ts.push(...x.tasks); x.kids.forEach(w); }; w(selWbs); }
  if (ts.length) { setProfile(ts, pfSel); renderPfList(); status(`Perfil ${profDef(pfSel).nome} aplicado a ${ts.length} atividade(s)`); }
};
document.querySelectorAll('[data-look]').forEach(i => i.oninput = () => { look[i.dataset.look] = i.value; pfChanged(); });
$('lookReset').onclick = () => { look = { ...LOOK0 }; profDefs = normalizeProfiles(profDefs.filter(p => !p.fixo).map(p => ({ ...p })), look); const d = defaultProfiles(look); profDefs.splice(0, 3, ...d); openLook(); pfChanged(); };
$('lookOk').onclick = () => $('lookDlg').close();

// ---------- regras de vínculo ----------
let editing = null; // regra em edição (cópia)
const ruleDesc = r => r.builtin ? r.nome : `${esc(r.nome || "Regra sem nome")} <small>· ${esc(PSEUDO[r.prop] || r.prop)}${r.parte ? ' (parte)' : ''} → ${esc((taskFields(xer).find(f => f[0] === r.campo) || [, r.campo])[1])} ${MODOS[r.modo] || ''}</small>`;
function saveRules() { jset('p4d-rules-v1', rules); }
function renderRules() {
  const l = $('rList'); l.textContent = '';
  rules.forEach((r, i) => {
    const d = document.createElement('div'); d.className = 'rrow' + (editing && editing.id === r.id ? ' ed' : '');
    d.innerHTML = `<input type="checkbox" ${r.on ? 'checked' : ''} aria-label="Ligar regra"><span class="rd">${i + 1}. ${r.builtin ? esc(r.nome) : ruleDesc(r)}</span>` +
      `<button data-a="up" title="Subir">↑</button><button data-a="down" title="Descer">↓</button>` + (r.builtin ? '' : '<button data-a="edit">Editar</button><button data-a="del">Excluir</button>');
    d.querySelector('input').onchange = e => { r.on = e.target.checked; saveRules(); };
    d.onclick = e => {
      const a = e.target.dataset?.a; if (!a) return;
      if (a === 'up' && i > 0) [rules[i - 1], rules[i]] = [rules[i], rules[i - 1]];
      else if (a === 'down' && i < rules.length - 1) [rules[i + 1], rules[i]] = [rules[i], rules[i + 1]];
      else if (a === 'edit') return editRule({ ...r });
      else if (a === 'del') rules.splice(i, 1);
      saveRules(); renderRules();
    };
    l.append(d);
  });
  if (!rules.some(r => r.builtin)) { const d = document.createElement('div'); d.className = 'rrow'; d.innerHTML = '<span class="rd"><small>A regra pronta do PN01 foi removida.</small></span><button>Recolocar</button>'; d.querySelector('button').onclick = () => { rules.push({ ...BUILTIN }); saveRules(); renderRules(); }; l.append(d); }
}
function fillSel(sel, opts, v) { sel.textContent = ''; for (const [k, n] of opts) sel.append(new Option(n, k)); if (v !== undefined) sel.value = v; }
function editRule(r) {
  editing = r; $('rForm').hidden = false;
  const props = propNames(elements);
  fillSel($('rProp'), props.map(([k, n]) => [k, `${PSEUDO[k] || k} (${n})`]), r.prop || '@tag');
  fillSel($('rFProp'), [['', '(todas as peças)'], ...props.map(([k]) => [k, k])], r.filtroProp || '');
  fillSel($('rCampo'), taskFields(xer), r.campo || 'code');
  fillSel($('rModo'), Object.entries(MODOS), r.modo || 'igual');
  $('rNome').value = r.nome || ''; $('rParte').value = r.parte || ''; $('rFVal').value = r.filtroValor || ''; $('rNomeC').value = r.nomeContem || '';
  $('rPrev').textContent = props.length ? 'Escolha a propriedade e o campo e clique em Testar.' : 'Abra um modelo para ver as propriedades das peças.';
  renderRules();
}
function readForm() {
  return { ...editing, nome: $('rNome').value.trim(), prop: $('rProp').value, parte: $('rParte').value.trim(), filtroProp: $('rFProp').value, filtroValor: $('rFVal').value.trim(),
    campo: $('rCampo').value, modo: $('rModo').value, nomeContem: $('rNomeC').value.trim() };
}
function testRule() {
  const r = readForm(), p = $('rPrev');
  if (!xer || !elements.length) { p.textContent = 'Abra o modelo e o cronograma para testar.'; return false; }
  let res; try { res = previewRule(r, xer, elements); } catch (err) { p.textContent = 'Erro: ' + err.message; return false; }
  p.innerHTML = `<b>${res.n}</b> de ${elements.length} peças ligadas a <b>${res.tasks}</b> atividade(s). ${res.withVal} peças têm valor nessa propriedade.` +
    (res.ex.length ? '<table>' + res.ex.map(([a, b]) => `<tr><td>${esc(a)}</td><td>→ ${esc(b)}</td></tr>`).join('') + '</table>' : '');
  return true;
}
$('rNew').onclick = () => editRule({ id: 'r' + Date.now().toString(36), on: true });
$('rTest').onclick = testRule;
$('rCancel').onclick = () => { editing = null; $('rForm').hidden = true; renderRules(); };
$('rSave').onclick = () => {
  const r = readForm();
  if (!r.prop) { $('rPrev').textContent = 'Escolha a propriedade da peça.'; return; }
  if (r.parte) { try { new RegExp(r.parte); } catch { $('rPrev').textContent = 'A expressão em "Usar só parte do valor" não é válida.'; return; } }
  if (!r.nome) r.nome = `${(PSEUDO[r.prop] || r.prop).split(' - ').pop().split(' (')[0]} → ${(taskFields(xer).find(f => f[0] === r.campo) || [, r.campo])[1]}`;
  const i = rules.findIndex(x => x.id === r.id);
  i >= 0 ? rules[i] = r : rules.unshift(r); // regra nova entra no topo: vale antes da regra pronta
  saveRules(); editing = null; $('rForm').hidden = true; renderRules();
};
$('rApply').onclick = () => { applyRules(); };
$('rClose').onclick = () => $('rulesDlg').close();
function applyRules() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  try { relink(); } catch (err) { status('Erro nas regras: ' + err.message); return; }
  const n = elements.filter(e => e.start).length;
  status(`Regras aplicadas: ${n} de ${elements.length} peças com atividade`);
}
function openRules() { editing = null; $('rForm').hidden = true; renderRules(); $('rulesDlg').showModal(); }

// ---------- arrastar peças da árvore até uma atividade do Gantt ----------
let dragEls = null;
$('tlist').addEventListener('dragstart', e => {
  const d = e.target.closest('.tn'); if (!d) return;
  const row = treeRows[+d.dataset.i];
  dragEls = row.els.length === 1 && selected.has(row.els[0]) && selected.size > 1 ? [...selected] : row.els;
  e.dataTransfer.setData('text/plain', `${dragEls.length} peça(s)`); e.dataTransfer.effectAllowed = 'link';
  document.body.classList.add('dragging');
});
addEventListener('dragend', () => { dragEls = null; $('dropHint').style.display = 'none'; document.body.classList.remove('dragging'); });
const gw = $('gwrap');
gw.addEventListener('dragover', e => {
  if (!dragEls || !gantt) return;
  const hit = gantt.rowAtPoint(e.clientY), hint = $('dropHint');
  if (!hit || hit.row.kind !== 'task') { hint.style.display = 'none'; return; }
  e.preventDefault(); e.dataTransfer.dropEffect = 'link';
  const r = gw.getBoundingClientRect();
  Object.assign(hint.style, { display: 'block', left: r.left + 'px', width: r.width + 'px', top: hit.top + 'px', height: hit.h + 'px' });
  status(`Soltar para ligar ${dragEls.length} peça(s) a ${hit.row.code} ${hit.row.name}`);
});
gw.addEventListener('drop', e => {
  if (!dragEls || !gantt) return;
  const hit = gantt.rowAtPoint(e.clientY); $('dropHint').style.display = 'none';
  if (!hit || hit.row.kind !== 'task') return;
  e.preventDefault();
  const els = dragEls, t = hit.row.ref; dragEls = null;
  setManual(els, t.code); selTask = t; selWbs = null; selected = new Set(els); renderGantt(); paint(); showInfo();
  status(`${els.length} peça(s) ligada(s) a ${t.code}`);
});
$('tUnl').onchange = () => { tree = null; renderTree(); };

// ---------- revisão do modelo: substituir e conciliar vínculos ----------
let replacedFrom = new Map(), lastReport = null; // nome antigo -> nome novo; resumo da última substituição
function openReplace() {
  if (!files.length) { status('Abra um modelo antes'); return; }
  fillSel($('replModel'), files.map(f => [f, f]), files[0]); $('replMsg').textContent = ''; $('replDlg').showModal();
}
async function pickReplacement() {
  if (isDesktop) { const [f] = await pickFiles('Escolher a revisão do modelo', 'Modelos 3D', ['fbx', 'ifc'], false); if (f) replaceModel(f); }
  else $('fRepl').click();
}
$('fRepl').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) replaceModel(f); };
$('replPick').onclick = pickReplacement;
$('replClose').onclick = () => $('replDlg').close();
async function replaceModel(file) {
  const old = $('replModel').value;
  if (file.name !== old && files.includes(file.name)) { $('replMsg').textContent = `${file.name} já está aberto.`; return; }
  $('replMsg').textContent = `Lendo ${file.name}…`; await tick();
  const oldEls = elements.filter(e => e.file === old), oldKeys = new Set(oldEls.map(keyOf));
  const hidKeys = new Set([...hidden].filter(e => e.file === old).map(keyOf));
  const view0 = { root: root.position.clone(), cam: camera.position.clone(), tgt: controls.target.clone(), near: camera.near, far: camera.far };
  const g = root.children.find(c => c.name === old);
  excl.soltar(old); if (old !== file.name) excl.renomear(old, file.name); // o que foi excluído continua fora na revisão
  if (g) { root.remove(g); g.traverse(o => o.geometry?.dispose()); }
  elements = elements.filter(e => e.file !== old); files = files.filter(f => f !== old);
  selected = new Set(); hidden = new Set([...hidden].filter(e => e.file !== old)); isolated = null; selTask = null; selWbs = null;
  try { await (/\.ifc$/i.test(file.name) ? loadIfc(file) : loadModelFbx(file)); }
  catch (err) { $('replMsg').textContent = `Erro ao ler ${file.name}: ${err.message}. Abra o modelo antigo de novo.`; if (old !== file.name) excl.renomear(file.name, old); relink(); return; }
  const i = loaded.models.findIndex(m => m.name === old), ref = { name: file.name, path: file.path || null };
  i >= 0 ? loaded.models[i] = ref : loaded.models.push(ref);
  if (old !== file.name) replacedFrom.set(old, file.name);
  salvarExcl();
  // mantém a vista de antes (as revisões costumam estar nas mesmas coordenadas)
  root.position.copy(view0.root); root.updateMatrixWorld(true); camera.position.copy(view0.cam); controls.target.copy(view0.tgt);
  camera.near = view0.near; camera.far = view0.far; camera.updateProjectionMatrix(); controls.update(); updClip();
  const newEls = elements.filter(e => e.file === file.name), newKeys = new Set(newEls.map(keyOf));
  for (const e of newEls) if (hidKeys.has(keyOf(e))) hidden.add(e);
  for (const k of newKeys) if (manualInfo.has(k)) manualInfo.get(k)[2] = file.name;
  jset('p4d-manual-info-v1', [...manualInfo]);
  const keptManual = newEls.filter(e => manual.has(keyOf(e))).length;
  lastReport = { old, now: file.name, total: newEls.length, kept: newEls.filter(e => oldKeys.has(keyOf(e))).length,
    added: newEls.filter(e => !oldKeys.has(keyOf(e))), removed: [...oldKeys].filter(k => !newKeys.has(k)).length, keptManual };
  relink(); paint(); showInfo();
  $('replDlg').close(); openConcil();
  status(`${old} substituído por ${file.name}`);
}
// vínculos manuais cuja peça não existe mais nos modelos abertos, com sugestão de troca pela mesma tag e nome
function orphans() {
  const present = new Set(elements.map(keyOf)), out = [];
  for (const r of excl.lista) present.add(r.k); // excluída de propósito: o vínculo fica guardado para se ela voltar
  const isOpen = f => files.includes(f) || files.includes(replacedFrom.get(f));
  for (const [k, code] of manual) {
    if (present.has(k)) continue;
    const inf = manualInfo.get(k); if (!inf || !isOpen(inf[2])) continue; // modelo dessa peça não está aberto
    const [tag, name] = inf;
    const cands = name ? elements.filter(e => !manual.has(keyOf(e)) && e.info.name === name && (e.info.tag || '') === (tag || '')) : [];
    out.push({ k, code, tag, name, file: inf[2], sug: cands.length === 1 ? cands[0] : null, n: cands.length });
  }
  return out;
}
let concRows = [];
function openConcil() {
  concRows = orphans();
  const b = $('concBody'); b.textContent = '';
  const r = lastReport, p = document.createElement('div'); p.className = 'csum';
  p.textContent = (r ? `Revisão ${r.now} no lugar de ${r.old}: ${r.total} peças; ${r.kept} mantida(s), ${r.added.length} nova(s), ${r.removed} removida(s). ${r.keptManual} vínculo(s) manual(is) mantido(s). ` : '') +
    (concRows.length ? `${concRows.length} vínculo(s) manual(is) ficaram sem peça.` : 'Nenhum vínculo manual ficou sem peça.');
  b.append(p);
  if (concRows.length) {
    const w = document.createElement('div'); w.className = 'cwrap';
    w.innerHTML = '<table class="ctab"><thead><tr><th></th><th>Peça que sumiu</th><th>Atividade</th><th>Sugestão (mesma tag e nome)</th></tr></thead><tbody></tbody></table>';
    const tb = w.querySelector('tbody');
    concRows.forEach((o, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><input type="checkbox" data-i="${i}" ${o.sug ? 'checked' : 'disabled'} aria-label="Aplicar sugestão"></td><td>${esc(o.tag || '')} ${esc(o.name || '')}<br><small style="color:var(--suave)">${esc(o.file || '')}</small></td><td>${esc(o.code || '(desvinculada à mão)')}</td><td>${o.sug ? esc((o.sug.info.tag || '') + ' ' + (o.sug.info.name || '')) : o.n > 1 ? `${o.n} peças parecidas: ligue à mão` : 'nenhuma: ligue à mão'}</td>`;
      tb.append(tr);
    });
    b.append(w);
  }
  $('concApply').disabled = !concRows.some(o => o.sug); $('concDrop').disabled = !concRows.length;
  $('concNew').disabled = !(r && r.added.length);
  if (!$('concDlg').open) $('concDlg').showModal();
}
$('concApply').onclick = () => {
  let n = 0;
  for (const cb of $('concBody').querySelectorAll('input[data-i]:checked')) {
    const o = concRows[+cb.dataset.i]; if (!o.sug) continue;
    const k = keyOf(o.sug); manual.set(k, o.code); manualInfo.set(k, [o.sug.info.tag, o.sug.info.name, o.sug.file]);
    manual.delete(o.k); manualInfo.delete(o.k); n++;
  }
  store.set(manual); jset('p4d-manual-info-v1', [...manualInfo]); relink(); showInfo(); openConcil(); status(`${n} vínculo(s) passados para as peças da revisão`);
};
$('concDrop').onclick = () => {
  for (const o of concRows) { manual.delete(o.k); manualInfo.delete(o.k); }
  store.set(manual); jset('p4d-manual-info-v1', [...manualInfo]); relink(); showInfo(); openConcil();
};
$('concNew').onclick = () => { if (!lastReport) return; selected = new Set(lastReport.added); selTask = null; selWbs = null; renderGantt(); paint(); showInfo(); $('concDlg').close(); status(`${lastReport.added.length} peça(s) nova(s) selecionada(s)`); };
$('concClose').onclick = () => $('concDlg').close();

// ---------- planejamento: linha de base, data de status, planejado x real ----------
const isoLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
function updBaseUi() {
  const sel = $('baseSel'); sel.textContent = ''; sel.append(new Option('(nenhuma)', ''));
  for (const b of baselines) sel.append(new Option(`${b.nome} (${new Date(b.criada).toLocaleDateString('pt-BR')})`, b.id));
  sel.value = baseSel; $('delBase').disabled = !baseSel;
  $('statusDate').value = (statusDate || xer?.dataDate || '').slice(0, 10);
  if (!curBase() && (simMode === 'base' || simMode === 'comparar')) { simMode = 'atual'; $('simMode').value = 'atual'; }
  if (!curBase() && (simMode2 === 'base' || simMode2 === 'comparar')) { simMode2 = 'real'; $('simMode2').value = 'real'; }
}
function saveBaseline() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  const nome = `LB${baselines.length + 1}`, datas = {};
  for (const t of xer.tasks) if (t.start && t.end) datas[t.code] = [toMin(isoLocal(t.start)), toMin(isoLocal(t.end))];
  const b = { id: 'b' + Date.now().toString(36), nome, criada: new Date().toISOString(), datas };
  baselines.push(b); baseSel = b.id; saveProg(); updBaseUi(); relink(); showInfo();
  status(`Linha de base ${nome} gravada com ${Object.keys(datas).length} atividades`);
}
$('baseSel').onchange = e => { baseSel = e.target.value; saveProg(); updBaseUi(); relink(); showInfo(); updLegend(); };
function modeOk(v) {
  if ((v === 'base' || v === 'comparar') && !curBase()) { status('Grave ou escolha uma linha de base antes (Planejamento › Gravar linha de base)'); return false; }
  if (/^p\d+$/.test(v) && !probRes) { status('Importe antes o resultado do FV Riscos (Planejamento › Importar do FV Riscos)'); return false; }
  return true;
}
$('simMode').onchange = e => { if (!modeOk(e.target.value)) { e.target.value = simMode; return; } simMode = e.target.value; relink(); updLegend(); paint(); };
$('simMode2').onchange = e => { if (!modeOk(e.target.value)) { e.target.value = simMode2; return; } simMode2 = e.target.value; if (!split) { split = true; $('splitOn').checked = true; } paint(); };
$('splitOn').onchange = e => { split = e.target.checked; resize(); paint(); };
function applyStatus() {
  const v = $('statusDate').value; if (!v || !xer) return;
  statusDate = v + ' 00:00'; saveProg(); cpmInfo = null; runCpm(); relink(); showInfo(); status(`Data de status: ${fmt(new Date(v + 'T00:00'))}`);
}
function resetStatus() { statusDate = ''; saveProg(); if (xer) { cpmInfo = null; runCpm(); relink(); showInfo(); } updBaseUi(); }
function delBaseline() {
  const i = baselines.findIndex(b => b.id === baseSel); if (i < 0) return;
  const [b] = baselines.splice(i, 1); baseSel = ''; saveProg(); updBaseUi(); relink(); showInfo(); updLegend(); status(`Linha de base ${b.nome} excluída`);
}

// ---------- faixa de comandos ----------
const ribbon = document.querySelector('.ribbon');
let rbTimer = 0;
const selTab = b => {
  document.querySelectorAll('.rb-tabs button[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('.rb-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === b.dataset.tab));
};
const rbOpen = on => { clearTimeout(rbTimer); ribbon.classList.toggle('rbopen', !!on); };
function setRibbonCollapsed(on) {
  ribbon.classList.toggle('rbcol', on); rbOpen(false);
  localStorage.setItem('p4d-rbcol-v1', on ? '1' : '0');
  $('rbPin').title = on ? 'Fixar a faixa de comandos aberta (Ctrl+F1)' : 'Recolher a faixa de comandos (Ctrl+F1)';
  $('rbPin').querySelector('span').textContent = on ? 'Fixar' : 'Recolher';
  $('rbPin').querySelector('path').setAttribute('d', on ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6');
}
document.querySelectorAll('.rb-tabs button[data-tab]').forEach(b => {
  b.onclick = () => { const col = ribbon.classList.contains('rbcol'); if (col && ribbon.classList.contains('rbopen') && b.getAttribute('aria-selected') === 'true') rbOpen(false); else { selTab(b); if (col) rbOpen(true); } };
  b.ondblclick = () => setRibbonCollapsed(!ribbon.classList.contains('rbcol'));
  b.onmouseenter = () => { if (!ribbon.classList.contains('rbcol')) return; clearTimeout(rbTimer); rbTimer = setTimeout(() => { selTab(b); rbOpen(true); }, ribbon.classList.contains('rbopen') ? 0 : 120); };
});
$('rbPin').onclick = () => setRibbonCollapsed(!ribbon.classList.contains('rbcol'));
ribbon.addEventListener('mouseenter', () => { if (ribbon.classList.contains('rbopen')) clearTimeout(rbTimer); });
ribbon.addEventListener('mouseleave', () => {
  if (!ribbon.classList.contains('rbcol')) return;
  clearTimeout(rbTimer);
  rbTimer = setTimeout(() => { const a = document.activeElement; if (a && ribbon.contains(a) && a.matches('input,select')) return; rbOpen(false); }, 400);
});
document.querySelector('.rb-body').addEventListener('click', e => { // comando executado: a faixa recolhida fecha
  const b = e.target.closest('button.rb'); if (b && ribbon.classList.contains('rbcol')) setTimeout(() => rbOpen(false), 150);
});
document.querySelector('.rb-body').addEventListener('change', e => { if (ribbon.classList.contains('rbcol') && !ribbon.matches(':hover')) rbOpen(false); });
document.addEventListener('pointerdown', e => { if (ribbon.classList.contains('rbopen') && !ribbon.contains(e.target)) rbOpen(false); });
addEventListener('keydown', e => { if (e.key === 'F1' && e.ctrlKey) { e.preventDefault(); setRibbonCollapsed(!ribbon.classList.contains('rbcol')); } });
setRibbonCollapsed(localStorage.getItem('p4d-rbcol-v1') === '1');
const CMD = {
  openPrj: () => $('fPrj').click(), savePrj: () => saveProject(), openModels: () => $('fFbx').click(), openSched: () => $('fXer').click(),
  delObj: delPrim, extData: () => openExt(), walk: () => walk ? endWalk() : startWalk(), revTab: () => setBottom('rev'), vpSave: () => { if (!elements.length) { status('Abra um modelo antes'); return; } const v = newVp(); saveVps(); vpSel = v.id; setBottom('vp'); status(`${v.nome} salvo`); }, redline: () => redl ? endRedline() : startRedline(), vpTab: () => setBottom('vp'), cprof: () => openCprof(), cprofTgl: () => { cprof.on = !cprof.on; cpApply(); }, filtros: () => openFilters(), colunas: () => openCols(), fSel: () => selectByPieceFilter(),
  fLimpar: () => { setFilters({ ativ: '', peca: '' }); if (query) { query = ''; $('q').value = ''; renderGantt(); } }, video: () => openVideo(), animTab: () => setBottom('anim'), play: () => { if (t1 > t0) setPlaying(!playing); }, toStart: () => setCur(t0), toEnd: () => setCur(t1),
  fit: () => { if (elements.length) fit(); }, clearSel: () => clearSel(),
  crit: () => { showCrit = !showCrit; document.querySelectorAll('[data-toggle=crit]').forEach(b => b.classList.toggle('on', showCrit)); renderGantt(); },
  link: () => { const els = [...selected]; if (selTask && els.length) setManual(els, selTask.code); },
  unlink: () => setManual([...selected], ''), reset: () => setManual([...selected], undefined),
  selTag: () => { const [e] = selected; if (e?.info.tag) { selected = new Set(elements.filter(x => x.info.tag === e.info.tag)); paint(); showInfo(); } },
  selTask: () => { if (selTask) { selected = new Set(linkCount.get(selTask) || []); paint(); showInfo(); } },
  tglProps: b => { document.body.classList.toggle('noprops'); b.classList.toggle('on', !document.body.classList.contains('noprops')); },
  histo: () => setHisto(true),
  split: () => {
    const n = Math.max(2, Math.min(50, Math.round(+$('splitN').value || 2))), ax = $('splitAx').value;
    const els = [...selected].filter(e => !e.part && !objGroupOf(e)); if (!els.length) { status('Selecione peças inteiras do modelo para dividir'); return; }
    let c = 0; for (const el of els) if (splitEl(el, n, ax)) c++;
    relink(); select([...selected]); renderTree?.(); status(`${c} peça(s) dividida(s) em ${n} partes. Ligue cada parte à sua atividade (arraste para o Gantt)`);
  },
  join: () => {
    const one = new Map(); for (const e of selected) if (e.part && !one.has(e.part.of)) one.set(e.part.of, e);
    if (!one.size) { status('Selecione uma parte de peça dividida'); return; }
    const back = [...one.values()].map(joinEl); relink(); select(back); renderTree?.(); status(`${back.length} peça(s) inteira(s) de novo`);
  },
  repPdf: () => reportPdf(), repXlsx: () => reportXlsx(), expXml: () => exportMspdi(), expXer: () => exportXer(),
  pathAdd: () => { const g = objGroupOf([...selected][0]); if (!g) { status('Selecione um objeto glTF/GLB/OBJ'); return; } placing = null; pathing = g; view.classList.add('measuring'); status('Clique os pontos por onde o objeto passa durante a atividade (Esc termina)'); },
  pathClear: () => { const g = objGroupOf([...selected][0]); if (!g) return; g.userData.path = []; g.userData.giro = 0; $('giroObj').value = 0; savePlace(g, false); paint(); status(`Caminho de ${g.name} apagado`); },
  pathShow: () => { pathsOn = !pathsOn; drawPaths(); status(pathsOn ? 'Caminhos visíveis' : 'Caminhos ocultos'); },
  place: () => { const g = objGroupOf([...selected][0]); if (!g) { status('Selecione um objeto glTF/GLB/OBJ'); return; } placing = g; view.classList.add('measuring'); status('Clique no ponto da obra onde o objeto deve ficar (Esc cancela)'); },
  rotObj: () => { const g = objGroupOf([...selected][0]); if (!g) return; toBase(g); const p0 = g.position.clone(); const b = new THREE.Box3().setFromObject(g), c0 = root.worldToLocal(b.getCenter(new THREE.Vector3())); g.rotation.y += Math.PI / 2; g.updateMatrixWorld(true); const c1 = root.worldToLocal(new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3())); g.position.add(c0.sub(c1)); const d = g.position.clone().sub(p0); (g.userData.path || []).forEach(v => v.add(d)); savePlace(g); dirty = true; paint(); },
  clashTab: () => setBottom('conf'),
  qto: () => setBottom('qto'), qtoCsv: exportQto, budget: () => setBottom('orc'),
  budgetSelAll: () => { if (!budget) return; oSel = new Set(budgetList().filter(i => !i.grupo).map(i => i.id)); renderBudget(); status(`${oSel.size} itens marcados`); },
  riskOpen: openRisk, riskShow: showRisk,
  budgetOpen: openBudget, budgetLink: () => linkItems(true), budgetUnlink: () => linkItems(false),
  costCurve: () => { if (!budget) { status('Importe o orçamento antes (aba Custos 5D)'); return; } hSel = '@custo'; jset('p4d-hsel-v1', hSel); setHisto(true); },
  histoCsv: exportHisto,
  tglGantt: b => { document.body.classList.toggle('nogantt'); b.classList.toggle('on', !document.body.classList.contains('nogantt')); },
  zoomIn: () => gantt?.zoomIn(), zoomOut: () => gantt?.zoomOut(), zoomFit: () => gantt?.zoomFit(), goToday: () => gantt?.scrollToDate(cur),
  about: () => $('aboutDlg').showModal(),
  image: () => exportImage(), arExp: () => openAR(false), arExpCalor: () => openAR(true), isolate: () => isolateSel(), hide: () => hideSel(), showAll: () => showAll(),
  clip: () => toggleClip(), clipSel: () => clipToSel(), clipClear: () => clipClear(),
  measure: () => setMeasuring(!measuring), measureClear: () => clearMeasures(),
  fitSel: () => fitSel(), viewTop: () => viewDir(0, 1, 0.0001), viewFront: () => viewDir(0, 0, 1), viewIso: () => viewDir(1, 0.75, 1),
  look: () => openLook(), rules: () => openRules(), saveBase: () => saveBaseline(), delBase: () => delBaseline(),
  applyStatus: () => applyStatus(), resetStatus: () => resetStatus(), replace: () => openReplace(), concil: () => { lastReport = null; openConcil(); },
  selUnlinked: () => { const s = elements.filter(e => !e.start); selected = new Set(s); selTask = null; selWbs = null; renderGantt(); paint(); showInfo(); status(`${s.length} peça(s) sem atividade selecionada(s)`); }
};
CMD.fvcAreas = () => fvcMaisAreas();
CMD.pecasModelo = () => pecasDoModelo();
CMD.excluir = () => excluirSel(); CMD.excluidas = () => openExcl(); CMD.conjunto = () => selConjunto();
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
let pedido = false; // quadro pedido pelo próprio orçamento (vista parada), sem mudança na cena
function loop(now) {
  if (gravando) { last = now; requestAnimationFrame(loop); return; }
  lod.tick(now);
  if (playing) {
    cur += (now - last) / 1000 * (+$('speed').value) * 864e5;
    if (cur >= t1) { cur = t1; setPlaying(false); }
    $('slider').value = (cur - t0) / (t1 - t0) * 1000; paint();
  }
  last = now;
  if (walk) { walkStep(now); if (dirty) lod.moved(); } else controls.update();
  if (dirty || playing || pedido) { if (dirty || playing) lod.mudou(); dirty = pedido = false; lod.before(now, playing, !split); renderFrame(); lod.after(now); updMarks(); }
  else if (lod.idle(now)) pedido = true;
  requestAnimationFrame(loop);
}
// ---------- relatórios: PDF de situação 4D e planilha Excel ----------
const DAY = 864e5, dd = d => d ? d.toLocaleDateString('pt-BR') : '', dn = m => m == null ? null : Math.round(m / 480 * 10) / 10;
function repTasks() {
  const withEls = xer.tasks.filter(t => linkCount.get(t)?.length);
  return withEls.length ? withEls : xer.tasks.filter(t => t.start);
}
function canvasJpeg(cv, q = 0.88) { const b = atob(cv.toDataURL('image/jpeg', q).split(',')[1]); return Uint8Array.from(b, c => c.charCodeAt(0)); }
function snapJpeg(w = 1600, h = 1200) { // imagem 4:3 com a câmera atual
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; drawComposite(cv.getContext('2d'), w, h);
  renderer.setPixelRatio(pr); resize(); paint();
  return { jpg: canvasJpeg(cv), w, h };
}
function logoJpeg() {
  if (!logoImg.naturalWidth) return null;
  const cv = document.createElement('canvas'); cv.width = logoImg.naturalWidth; cv.height = logoImg.naturalHeight;
  const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(logoImg, 0, 0);
  return { jpg: canvasJpeg(cv, 0.92), w: cv.width, h: cv.height };
}
async function reportPdf() {
  if (!xer) { status('Abra o cronograma antes de gerar o relatório'); return; }
  status('Gerando relatório PDF…'); await tick();
  const P = new Pdf(842, 595), M0 = 28, R = 842 - 28, mag = '#EC008B', gr = '#4D4D4F', su = '#6D6E71';
  const now = cur && t1 > t0 ? new Date(cur) : new Date(), base = curBase(), lk = elements.filter(e => e.start);
  const title = xer.project || loaded.schedule?.name || 'Projeto', sd = statusDate || xer.dataDate;
  const logo = logoJpeg();
  const header = sub => {
    if (logo) P.image(logo.jpg, logo.w, logo.h, M0, 16, 38 * logo.w / logo.h, 38);
    const x = M0 + (logo ? 38 * logo.w / logo.h + 14 : 0);
    P.text(x, 32, 'Relatório de situação 4D' + (sub ? ' · ' + sub : ''), { size: 15, bold: true, color: gr });
    P.text(x, 48, `${title} · data da simulação ${dd(now)}${sd ? ' · data de status ' + dd(new Date(sd.replace(' ', 'T'))) : ''}${base ? ' · linha de base ' + base.nome : ''}`, { size: 9, color: su, maxW: R - x });
    P.rect(M0, 60, R - M0, 2.5, mag);
  };
  // página 1: vista 3D e indicadores
  header();
  if (lk.length) {
    const sn = snapJpeg(1600, 1200), ih = 420, iw = ih * sn.w / sn.h;
    P.image(sn.jpg, sn.w, sn.h, M0, 76, iw, ih); P.rect(M0, 76, iw, ih, null, '#e3e3e6');
  }
  const rel = repTasks(), at = +now;
  const done = rel.filter(t => t.end && +t.end < at).length, doing = rel.filter(t => t.start && +t.start <= at && +t.end >= at).length;
  const kp = [
    ['Peças construídas', lk.length ? Math.round(lk.filter(e => at > e.end).length / lk.length * 100) + '%' : '—', `${lk.filter(e => at > e.end).length} de ${lk.length} peças ligadas`],
    ['Atividades', `${done} concluída${done === 1 ? '' : 's'}`, `${doing} em andamento · ${rel.length - done - doing} a iniciar`],
    ['Término do projeto', fmt(xer.tasks.reduce((m, t) => t.end && (!m || t.end > m) ? t.end : m, null)), `${xer.tasks.filter(t => t.critical).length} atividades no caminho crítico`],
  ];
  if (base) { const late = rel.filter(t => { const b = base.datas[t.code]; return b && t.end && +t.end - +fromMin(b[1]) > DAY / 2; }).length; kp.push(['Linha de base', `${late} atrasadas`, 'término depois do previsto na linha de base']); }
  if (taskCost.size) { const tot = [...taskCost.values()].reduce((a, b) => a + b, 0), real = costAt().match(/R\$ [^ ]+ ?\w*/)?.[0] || ''; kp.push(['Custo', real || brlK(tot), `de ${brlK(tot)} orçados`]); }
  if (probRes?.prazo) { const z = probRes.prazo, cx = probRes.capex; kp.push(['Risco (FV Riscos)', 'P80 ' + fmt(isoDate(z.p80)), `P50 ${fmt(isoDate(z.p50))} · P90 ${fmt(isoDate(z.p90))}${cx?.p80 ? ' · CAPEX P80 ' + brlK(cx.p80) : ''}`]); }
  let ky = 76; const kx = lk.length ? M0 + 576 : M0, kw = R - kx;
  for (const [a, b, c] of kp) {
    P.rect(kx, ky, kw, 70, '#ffffff', '#e3e3e6'); P.rect(kx, ky, 4, 70, mag);
    P.text(kx + 14, ky + 18, a.toUpperCase(), { size: 8, bold: true, color: su });
    P.text(kx + 14, ky + 42, b, { size: 16, bold: true, color: '#111111', maxW: kw - 24 });
    P.text(kx + 14, ky + 59, c, { size: 8.5, color: su, maxW: kw - 24 }); ky += 80;
  }
  // tabelas
  const cols = [['Código', 120], ['Atividade', 300], ['Início', 62], ['Término', 62], ['Dur. (d)', 48], ['Folga (d)', 50], ['%', 36], ['Peças', 40], ['', 68]];
  let y = 0;
  const thead = (extra) => {
    P.rect(M0, y, R - M0, 16, mag); let x = M0;
    cols.forEach(([h, w], i) => { const hh = i === cols.length - 1 ? extra : h; P.text(i >= 4 ? x + w - 4 : x + 4, y + 11, hh, { size: 8, bold: true, color: '#ffffff', align: i >= 4 ? 'right' : 'left' }); x += w; });
    y += 16;
  };
  const table = (nome, nota, list, extra, extraOf) => {
    if (!list.length) return;
    if (!y || y > 595 - 110) { P.page(); header(nome); y = 76; }
    const tw = P.text(M0, y + 12, nome, { size: 12, bold: true, color: gr }); P.text(M0 + tw + 10, y + 12, nota, { size: 8.5, color: su });
    y += 20; thead(extra);
    list.forEach((t, i) => {
      if (y > 595 - 40) { P.page(); header(nome + ' (cont.)'); y = 76; thead(extra); }
      if (i % 2) P.rect(M0, y, R - M0, 14, '#f6f6f7');
      const b = base?.datas[t.code];
      const v = [t.code, t.name, dd(t.start), dd(t.end), dn(t.dur ?? t._dur), dn(t.tf), Math.round(t.pctEff || 0) + '%', linkCount.get(t)?.length || '', extraOf(t, b)];
      let x = M0;
      cols.forEach(([, w], k) => { const num = k >= 4; P.text(num ? x + w - 4 : x + 4, y + 10, v[k] == null ? '' : String(v[k]).replace('.', ','), { size: 8, color: k === 0 && t.critical ? '#c0007a' : '#222222', maxW: w - 8, align: num ? 'right' : 'left' }); x += w; });
      y += 14;
    });
    y += 14;
  };
  const by = (a, b) => a.start - b.start;
  table('Em andamento', `na data ${dd(now)}`, rel.filter(t => t.start && +t.start <= at && +t.end >= at).sort(by), 'Termina em', t => Math.max(0, Math.ceil((+t.end - at) / DAY)) + ' d');
  table('Próximos 30 dias', 'atividades que começam', rel.filter(t => t.start && +t.start > at && +t.start <= at + 30 * DAY).sort(by), 'Começa em', t => Math.ceil((+t.start - at) / DAY) + ' d');
  if (base) table('Atrasadas', 'término depois da linha de base', rel.filter(t => { const b = base.datas[t.code]; return b && t.end && +t.end - +fromMin(b[1]) > DAY / 2; }).sort((a, b) => (+b.end - +fromMin(base.datas[b.code][1])) - (+a.end - +fromMin(base.datas[a.code][1]))).slice(0, 200), 'Desvio', (t, b) => Math.round((+t.end - +fromMin(b[1])) / DAY) + ' d');
  table('Caminho crítico', 'atividades não concluídas com folga zero', xer.tasks.filter(t => t.critical && t.start).sort(by).slice(0, 200), 'Situação', t => t.active ? 'andamento' : 'a iniciar');
  // rodapé
  const n = P.pages.length, gen = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  P.pages.forEach((pg, i) => { P.cur = pg; P.line(M0, 572, R, 572, '#e3e3e6'); P.text(M0, 584, `FV Planner 4D · Future Vision Project Control · gerado em ${gen}`, { size: 7.5, color: su }); P.text(R, 584, `página ${i + 1} de ${n}`, { size: 7.5, color: su, align: 'right' }); });
  const bytes = P.output();
  try { const path = await saveBytes(`relatorio-4d-${now.toISOString().slice(0, 10)}.pdf`, bytes, 'Relatório PDF', ['pdf']); status(path ? `Relatório salvo: ${path.split(/[\\/]/).pop()} (${n} página${n > 1 ? 's' : ''})` : 'Relatório cancelado'); }
  catch (err) { status('Erro ao salvar o relatório: ' + err.message); }
}
async function exportXer() {
  if (!xer) { status('Abra o cronograma antes de exportar'); return; }
  if (!xer._raw) { status('A exportação XER parte do XER original: abra o cronograma em XER (para XML use Exportar para MS Project/P6)'); return; }
  let txt, utf8 = true;
  try { txt = new TextDecoder('utf-8', { fatal: true }).decode(xer._raw); } catch { txt = new TextDecoder('windows-1252').decode(xer._raw); utf8 = false; }
  const pad = n => String(n).padStart(2, '0'), dt = m => { const d = fromMin(m); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const tasks = xer.tasks.map(t => Object.assign(Object.create(t), { pe: progEdits.get(t.code) || null }));
  const removed = (xer._o?.tasks || []).filter(t => !xer.tasks.includes(t)).map(t => t.id);
  let out;
  try { out = patchXer(txt, { tasks, removed, dt, statusDate: statusDate ? String(statusDate).slice(0, 16) : '' }); } catch (err) { status('Erro ao exportar: ' + err.message); return; }
  const nome = (loaded.schedule?.name || 'cronograma.xer').replace(/\.[^.]+$/, '');
  try { const path = await saveBytes(`${nome.replace(/[\\/:*?"<>|]/g, '_')}-fv4d.xer`, utf8 ? new TextEncoder().encode(out) : encode1252(out), 'Primavera P6 XER', ['xer']); status(path ? `XER exportado: ${path.split(/[\\/]/).pop()} (no P6: Arquivo › Importar › XER, atualizar o projeto existente; depois F9)` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao exportar: ' + err.message); }
}
async function exportMspdi() {
  if (!xer) { status('Abra o cronograma antes de exportar'); return; }
  const nome = xer.project?.proj_short_name || (typeof xer.project === 'string' ? xer.project : '') || loaded.schedule?.name?.replace(/\.[^.]+$/, '') || 'cronograma';
  const sd = statusDate || xer.dataDate;
  const xml = writeMspdi({ nome, tasks: xer.tasks, wbs: xer.wbs, pieces: t => linkCount.get(t)?.length || 0, base: curBase(), fromMin, statusDate: sd ? new Date(String(sd).replace(' ', 'T')) : null });
  try { const path = await saveBytes(`${nome.replace(/[\\/:*?"<>|]/g, '_')}-fv4d.xml`, new TextEncoder().encode(xml), 'MS Project XML', ['xml']); status(path ? `Cronograma exportado: ${path.split(/[\\/]/).pop()} (abre no MS Project; no P6 use Importar › Microsoft Project XML)` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao exportar: ' + err.message); }
}
async function reportXlsx() {
  if (!xer && !elements.length) { status('Abra o cronograma ou o modelo antes'); return; }
  status('Gerando planilha…'); await tick();
  const base = curBase(), sheets = [];
  if (xer) {
    const wbsName = id => xer.wbs?.get(id)?.name || '';
    sheets.push({ name: 'Atividades', cols: [{ h: 'Código', w: 20 }, { h: 'Atividade', w: 50 }, { h: 'EAP', w: 28 }, { h: 'Início', w: 11, t: 'd' }, { h: 'Término', w: 11, t: 'd' }, { h: 'Duração (d)', w: 11, t: 'n' }, { h: 'Folga total (d)', w: 13, t: 'n' }, { h: '% concluído', w: 11, t: 'pct' }, { h: 'Situação', w: 13 }, { h: 'Crítica', w: 8 }, { h: 'Peças ligadas', w: 12, t: 'n' }, { h: 'Custo (R$)', w: 16, t: 'brl' }, { h: 'Início LB', w: 11, t: 'd' }, { h: 'Término LB', w: 11, t: 'd' }, { h: 'Desvio término (d)', w: 15, t: 'n' }],
      rows: xer.tasks.filter(t => t.start).sort((a, b) => a.start - b.start).map(t => { const b = base?.datas[t.code], bs = b ? fromMin(b[0]) : null, be = b ? fromMin(b[1]) : null;
        return [t.code, t.name, wbsName(t.wbs), t.start, t.end, dn(t.dur ?? t._dur), dn(t.tf), (t.pctEff || 0) / 100, t.done ? 'concluída' : t.active ? 'em andamento' : 'não iniciada', t.critical ? 'sim' : '', linkCount.get(t)?.length || 0, taskCost.get(t.code) || null, bs, be, be ? Math.round((+t.end - +be) / DAY * 10) / 10 : null]; }) });
  }
  if (elements.length) {
    sheets.push({ name: 'Peças', cols: [{ h: 'Tag', w: 16 }, { h: 'Peça', w: 40 }, { h: 'Disciplina', w: 10 }, { h: 'Tipo', w: 14 }, { h: 'GUID', w: 26 }, { h: 'Arquivo', w: 18 }, { h: 'Atividade', w: 20 }, { h: 'Nome da atividade', w: 40 }, { h: 'Vínculo', w: 10 }, { h: 'Início', w: 11, t: 'd' }, { h: 'Término', w: 11, t: 'd' }, { h: 'Volume (m³)', w: 12, t: 'n' }, { h: 'Área (m²)', w: 12, t: 'n' }],
      rows: elements.map(e => { const q = elementQty(e, elMpu(e)), t = e.task || e.tasksAll?.[0];
        return [e.info.tag, e.info.desc || e.info.name, DISC[e.info.disc]?.[0] || e.info.disc || '', e.info.type || '', e.info.guid || '', e.file, t?.code || '', t?.name || '', manual.has(keyOf(e)) ? 'manual' : t ? 'regra' : '', e.start || null, e.end || null, Math.round(q.vol * 1000) / 1000, Math.round(q.area * 100) / 100]; }) });
  }
  if (budget?.itens?.length) {
    sheets.push({ name: 'Orçamento', cols: [{ h: 'Item', w: 10 }, { h: 'Código', w: 14 }, { h: 'Descrição', w: 50 }, { h: 'Un.', w: 6 }, { h: 'Quantidade', w: 12, t: 'n' }, { h: 'Preço unitário', w: 14, t: 'brl' }, { h: 'Total (R$)', w: 16, t: 'brl' }, { h: 'Atividade', w: 20 }, { h: 'Origem da quantidade', w: 18 }],
      rows: budget.itens.filter(it => !it.grupo).map(it => [it.item || '', it.codigo || '', it.desc || '', it.un || '', itemQtd(it, qtyOfCode), it.pu || null, itemTotal(it, qtyOfCode), it.ativ || '', it.fonte || 'planilha']) });
  }
  if (probRes && xer) {
    if (!probMap) buildProbMap();
    const w = (t, k, i) => probMap.get(t.code)?.[k]?.[i] || null;
    sheets.push({ name: 'Probabilístico', cols: [{ h: 'Código', w: 20 }, { h: 'Atividade', w: 50 }, { h: 'Início', w: 11, t: 'd' }, { h: 'Término', w: 11, t: 'd' }, { h: 'Início P50', w: 11, t: 'd' }, { h: 'Término P50', w: 11, t: 'd' }, { h: 'Início P80', w: 11, t: 'd' }, { h: 'Término P80', w: 11, t: 'd' }, { h: 'Término P90', w: 11, t: 'd' }, { h: 'Desvio P80 (d)', w: 13, t: 'n' }],
      rows: xer.tasks.filter(t => probMap.has(t.code)).sort((a, b) => a.start - b.start).map(t => { const f8 = w(t, 'p80', 1); return [t.code, t.name, t.start, t.end, w(t, 'p50', 0), w(t, 'p50', 1), w(t, 'p80', 0), f8, w(t, 'p90', 1), f8 && t.end ? Math.round((f8 - t.end) / 864e5 * 10) / 10 : null]; }) });
  }
  if (probRes?.capex?.itens?.length) sheets.push({ name: 'CAPEX com contingência', cols: [{ h: 'Item', w: 10 }, { h: 'Descrição', w: 44 }, { h: 'Base (R$)', w: 16, t: 'brl' }, { h: 'Contingência P50', w: 16, t: 'brl' }, { h: 'Contingência P80', w: 16, t: 'brl' }, { h: 'Contingência P90', w: 16, t: 'brl' }, { h: 'Total P50', w: 16, t: 'brl' }, { h: 'Total P80', w: 16, t: 'brl' }, { h: 'Total P90', w: 16, t: 'brl' }],
    rows: probRes.capex.itens.map(i => [i.item, i.descricao || '', i.base || 0, ...(i.cont || [0, 0, 0]), ...(i.total || [0, 0, 0])]) });
  const bytes = writeXlsx(sheets), d = new Date().toISOString().slice(0, 10);
  try { const path = await saveBytes(`fv-planner-4d-${d}.xlsx`, bytes, 'Planilha Excel', ['xlsx']); status(path ? `Planilha salva: ${path.split(/[\\/]/).pop()} (${sheets.map(s => `${s.name} ${s.rows.length}`).join(', ')})` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao salvar a planilha: ' + err.message); }
}
if (/[?&]teste\b/.test(location.search)) window.__p4d = { renderer, renderFrame, paint, batcher, lod, pickTask: code => { selTask = xer.tasks.find(t => t.code === code); selWbs = null; renderGantt(); showInfo(); return !!selTask; }, runCpm, relink, renderGantt, expandAll: () => { for (const w of xer.wbs.values()) expanded.add(w.id); renderGantt(); }, get xer() { return xer; }, root, objWindow, tc, camera, prims: () => prims, placements: () => placements, get elements() { return elements; }, get selected() { return selected; }, get t0() { return t0; }, get t1() { return t1; }, selectEls: a => select(a), setCur: t => setCur(t), durEdit: (code, d) => { durEdits.set(code, d); runCpm(); relink(); }, ccRes: () => ccRes };
$('giroObj').addEventListener('change', e => { const g = objGroupOf([...selected][0]); if (!g) return; g.userData.giro = +e.target.value || 0; savePlace(g, false); paint(); status(`${g.name}: gira ${g.userData.giro}° durante a atividade`); });
// ---------- histograma de recursos ----------
const minOfMs = ms => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 60000; };
function setBottom(tab) {
  if (document.body.classList.contains('nogantt')) CMD.tglGantt(document.querySelector('[data-cmd=tglGantt]'));
  bottomTab = tab; histoOn = tab === 'histo';
  $('paneGantt').dataset.tab = tab;
  document.querySelectorAll('[data-btab]').forEach(b => b.setAttribute('aria-selected', b.dataset.btab === tab));
  if (tab === 'histo') { renderHList(); drawHistoNow(); } else if (tab === 'qto') renderQto(); else if (tab === 'orc') renderBudget(); else if (tab === 'conf') renderClash(); else if (tab === 'anim') renderAnim(); else if (tab === 'vp') renderVps(); else if (tab === 'rev') renderRev(); else if (tab === 'seq') renderSeq(); else if (tab === 'cc') renderCC(); else if (tab === 'ban') renderBanana(); else renderGantt();
}
const setHisto = on => setBottom(on ? 'histo' : 'gantt');
document.querySelectorAll('[data-btab]').forEach(b => b.onclick = () => setBottom(b.dataset.btab));
function hNodes() {
  if (!xer?.resources?.size) return null;
  if (hTreeOf !== xer) { hTree = resourceTree(xer.resources, xer.tasks); hTreeOf = xer; }
  return hTree;
}
function renderHList() {
  const box = $('hlist'); box.textContent = '';
  const T = hNodes();
  if (!T || !T.roots.length) { box.innerHTML = `<p class="vazio" style="padding:8px 10px">${xer ? 'Este cronograma não tem recursos atribuídos às atividades.' : 'Abra o cronograma para ver os recursos.'}</p>`; return; }
  if (!T.nodes.get(hSel)) { // escolhe um padrão: o primeiro grupo de mão de obra, senão o primeiro recurso
    const all = [...T.nodes.values()].filter(n => n.used || n.kids.length);
    const lab = all.find(n => n.kids.length && n.kids.every(k => k.type === 'labor') && leavesOf(n).units.length === 1) || all.find(n => n.used);
    hSel = lab?.id ?? null;
  }
  const row = (n, depth) => {
    const { ids, units } = leavesOf(n), ok = units.length === 1;
    const d = document.createElement('div'); d.className = 'hn' + (n.id === hSel ? ' sel' : ''); d.style.paddingLeft = 8 + depth * 14 + 'px';
    d.setAttribute('role', 'option'); d.setAttribute('aria-selected', n.id === hSel);
    d.textContent = (n.kids.length ? '▸ ' : '') + n.name;
    const u = document.createElement('span'); u.className = 'u'; u.textContent = ok ? (ids.size > 1 ? ids.size + ' rec. · ' : '') + units[0] : 'unidades diferentes'; d.append(u);
    d.title = n.short ? n.short + ' · ' + (TIPO[n.type] || '') : n.name;
    if (ok) d.onclick = () => { hSel = n.id; jset('p4d-hsel-v1', hSel); renderHList(); drawHistoNow(); }; else d.style.opacity = .6;
    box.append(d);
    n.kids.forEach(k => row(k, depth + 1));
  };
  T.roots.forEach(n => row(n, 0));
}
function histoData() {
  const T = hNodes(), node = T?.nodes.get(hSel);
  if (!node) return null;
  const { ids, units } = leavesOf(node), kind = $('hKind').value, scope = $('hScope').value, b = curBase();
  const key = [hVer, hSel, kind, scope, b?.id || '', scope === 'sel' ? (selTask ? 't' + selTask.id : selWbs ? 'w' + selWbs.id : '') : ''].join('|');
  if (hCache && hKey === key) return hCache;
  let filter = null;
  if (scope === 'model') filter = t => linkCount.has(t);
  else if (scope === 'sel') { const set = new Set(); if (selTask) set.add(selTask); else if (selWbs) { const w = x => { x.tasks.forEach(t => set.add(t)); x.kids.forEach(w); }; w(selWbs); } filter = t => set.has(t); }
  let from = Infinity, to = -Infinity;
  for (const t of xer.tasks) if (t._es != null) { from = Math.min(from, t._es); to = Math.max(to, t._ef); }
  if (b) for (const v of Object.values(b.datas)) { from = Math.min(from, v[0]); to = Math.max(to, v[1]); }
  const H = computeHisto({ tasks: xer.tasks, ids, kind, statusMin: cpmStart, base: b?.datas, filter, from, to });
  H.unit = units[0]; H.name = node.name; H.kind = kind;
  // corta meses vazios nas pontas para o gráfico não ficar espremido
  let i0 = H.B.findIndex(p => p.act + p.rem + p.base), i1 = H.B.length - 1;
  while (i1 > 0 && !(H.B[i1].act + H.B[i1].rem + H.B[i1].base)) i1--;
  if (i0 >= 0) H.B = H.B.slice(Math.max(0, i0 - 1), i1 + 2);
  hCache = H; hKey = key; return H;
}
function drawHistoNow() {
  const cv = $('hcv'); if (!histoOn || !cv.clientWidth) return;
  const H = xer ? histoData() : null, kind = $('hKind').value;
  const nf = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  const leg = $('hleg');
  if (H) {
    const tot = H.tot.act + H.tot.rem;
    leg.innerHTML = `<span><b>${esc(H.name)}</b> · total ${H.unit === 'R$' ? 'R$ ' + nf(tot) : nf(tot) + ' ' + esc(H.unit)}</span><span><i style="background:#4D4D4F"></i>Realizado ${nf(H.tot.act)} (${tot ? Math.round(H.tot.act / tot * 100) : 0}%)</span><span><i style="background:#EC008B"></i>Previsto ${nf(H.tot.rem)}</span>` +
      ($('hBase').checked && H.tot.base ? `<span><i style="background:#26262a;height:2px;vertical-align:3px;border-radius:0"></i>Linha de base ${nf(H.tot.base)}</span>` : $('hBase').checked && !curBase() ? '<span style="color:var(--suave)">Sem linha de base ativa (aba Planejamento)</span>' : '');
  } else leg.textContent = '';
  hFind = drawHisto(cv, H, { kind, unit: H?.unit || '', curMin: xer && t1 > t0 ? minOfMs(cur) : null, statusMin: cpmStart, showCum: $('hCum').checked, showBase: $('hBase').checked, hover: hHover });
}
new ResizeObserver(() => drawHistoNow()).observe($('hcv'));
['hKind', 'hScope', 'hCum', 'hBase'].forEach(id => $(id).addEventListener('change', drawHistoNow));
$('hcv').onmousemove = e => { const i = hFind(e.offsetX); if (i !== hHover) { hHover = i; drawHistoNow(); } };
$('hcv').onmouseleave = () => { hHover = -1; drawHistoNow(); };
$('hcv').onclick = e => { const i = hFind(e.offsetX), H = hCache; if (i >= 0 && H) setCur(+fromMin((H.B[i].s + H.B[i].e) / 2)); };
async function exportHisto() {
  const H = xer && hNodes() ? histoData() : null;
  if (!H) { status('Abra um cronograma com recursos e escolha um recurso no histograma'); return; }
  const bytes = new TextEncoder().encode(histoCsv(H, { kind: H.kind, unit: H.unit, name: H.name }));
  const nome = 'histograma-' + H.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase() + '.csv';
  try { const path = await saveBytes(nome, bytes, 'Planilha CSV', ['csv']); status(path ? `Histograma salvo: ${path.split(/[\\/]/).pop()}` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao exportar: ' + err.message); }
}
// ---------- custos 5D: quantitativos do modelo e orçamento ----------
let codeMap = null, codeMapOf = null;
const taskByCode = code => { if (!xer) return null; if (codeMapOf !== xer) { codeMap = new Map(xer.tasks.map(t => [t.code, t])); codeMapOf = xer; } return codeMap.get(code) || null; };
const elMpu = e => mpuOf(e.meshes[0]);
function qtyOfCode(code) { // quantitativo das peças ligadas à atividade (cache até o próximo vínculo)
  if (qtyCache.ver !== hVer) { qtyCache = new Map(); qtyCache.ver = hVer; }
  if (qtyCache.has(code)) return qtyCache.get(code);
  const t = taskByCode(code), els = t ? linkCount.get(t) || [] : [];
  const q = els.length ? sumQty(els, elMpu) : null; qtyCache.set(code, q); return q;
}
function saveBudget() { try { jset('p4d-budget-v1', budget); } catch { status('Orçamento grande demais para guardar no navegador; salve o projeto (.p4d)'); } }
function applyBudget() {
  taskCost = new Map();
  if (!xer) return;
  xer.resources ||= new Map(); for (const id of ['@custo', '@custoP50', '@custoP80', '@custoP90']) xer.resources.delete(id);
  for (const t of xer.tasks) if (t.rsrc) t.rsrc = t.rsrc.filter(a => !String(a.r).startsWith('@custo'));
  if (budget) {
    for (const it of budget.itens) if (!it.grupo && it.ativ && taskByCode(it.ativ)) taskCost.set(it.ativ, (taskCost.get(it.ativ) || 0) + itemTotal(it, qtyOfCode));
    xer.resources.set('@custo', { id: '@custo', name: 'Custo do orçamento', short: 'R$', parent: '', type: 'cost', unit: 'R$' });
    for (const [code, c] of taskCost) { const t = taskByCode(code); if (c) (t.rsrc ||= []).push({ r: '@custo', plan: c, act: 0, rem: c }); }
    const cx = probRes?.capex;
    if (cx?.base > 0) PCTS.forEach((pc, i) => { // custo com a contingência do FV Riscos (fator do item do CAPEX, ou o global)
      const id = '@custo' + pc.toUpperCase(), fac = new Map();
      for (const it of budget.itens) if (!it.grupo && it.ativ && taskByCode(it.ativ)) fac.set(it.ativ, (fac.get(it.ativ) || 0) + itemTotal(it, qtyOfCode) * contFactor(it, i));
      xer.resources.set(id, { id, name: `Custo com contingência ${pc.toUpperCase()} (FV Riscos)`, short: 'R$', parent: '', type: 'cost', unit: 'R$' });
      for (const [code, c] of fac) { const t = taskByCode(code); if (c) (t.rsrc ||= []).push({ r: id, plan: c, act: 0, rem: c }); }
    });
  }
  hTreeOf = null; hCache = null;
}
const fracAt = (t, m) => m <= t._es ? 0 : m >= t._ef ? 1 : (t._cal.work(t._es, m) / (t._cal.work(t._es, t._ef) || 1));
const brlK = v => v >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : v >= 1e4 ? 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl(v);
function costAt() {
  if (!taskCost.size || !(t1 > t0)) return '';
  const m = minOfMs(cur); let done = 0, tot = 0;
  for (const [code, c] of taskCost) { const t = taskByCode(code); if (!t || t._es == null) continue; tot += c; done += c * fracAt(t, m); }
  return tot ? ` · custo ${brlK(done)} de ${brlK(tot)} (${Math.round(done / tot * 100)}%)` : '';
}
// quantitativos
function qtoGroups() {
  const by = $('qBy').value, scope = $('qScope').value;
  let els = elements;
  if (scope === 'sel') els = [...selected].filter(Boolean);
  else if (scope === 'done') els = elements.filter(e => e.start && cur > +e.end);
  const key = e => by === 'ativ' ? (e.tasksAll?.[0] ? e.tasksAll[0].code : '') : by === 'disc' ? (DISC[e.info.disc] || [e.info.disc || ''])[0] : by === 'tipo' ? (e.info.type || e.info.ifc || '') : by === 'tag' ? (e.info.tag || '') : e.file;
  const g = new Map();
  for (const e of els) { const k = key(e); let r = g.get(k); if (!r) g.set(k, r = { k, els: [] }); r.els.push(e); }
  const rows = [...g.values()].map(r => ({ ...r, q: sumQty(r.els, elMpu), nome: by === 'ativ' ? (r.k ? (taskByCode(r.k)?.name || '') : '') : '', custo: by === 'ativ' && r.k ? taskCost.get(r.k) : undefined }));
  rows.sort((a, b) => (a.k === '') - (b.k === '') || String(a.k).localeCompare(String(b.k), 'pt-BR', { numeric: true }));
  return { rows, by };
}
function renderQto() {
  const box = $('qtab');
  if (!elements.length) { box.innerHTML = '<p class="vazio">Abra um modelo (FBX ou IFC) para tirar os quantitativos.</p>'; $('qsum').textContent = ''; return; }
  const t = performance.now(), { rows, by } = qtoGroups(), n2 = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const head = { ativ: 'Atividade', disc: 'Disciplina', tipo: 'Tipo de peça', tag: 'Tag', file: 'Arquivo' }[by];
  const vazio = { ativ: '(sem atividade)', disc: '(sem disciplina)', tipo: '(sem tipo)', tag: '(sem tag)', file: '' }[by];
  const showCost = by === 'ativ' && budget;
  let h = `<table><thead><tr><th>${head}</th>${by === 'ativ' ? '<th>Nome</th>' : ''}<th class="n">Peças</th><th class="n">Volume (m³)</th><th class="n">Área (m²)</th><th class="n">Comprimento (m)</th>${showCost ? '<th class="n">Custo orçado</th>' : ''}</tr></thead><tbody>`;
  const tot = { n: 0, vol: 0, area: 0, len: 0, c: 0 };
  rows.forEach((r, i) => {
    tot.n += r.els.length; tot.vol += r.q.vol; tot.area += r.q.area; tot.len += r.q.len; tot.c += r.custo || 0;
    h += `<tr data-i="${i}"><td title="${esc(r.k)}">${esc(r.k || vazio)}</td>${by === 'ativ' ? `<td title="${esc(r.nome)}">${esc(r.nome)}</td>` : ''}<td class="n">${r.els.length}</td><td class="n">${n2(r.q.vol)}</td><td class="n">${n2(r.q.area)}</td><td class="n">${n2(r.q.len)}</td>${showCost ? `<td class="n">${r.custo ? brl(r.custo) : ''}</td>` : ''}</tr>`;
  });
  box.innerHTML = h + '</tbody></table>';
  $('qsum').innerHTML = `<b>${tot.n}</b> peças · <b>${n2(tot.vol)}</b> m³ · <b>${n2(tot.area)}</b> m²` + (showCost && tot.c ? ` · <b>${brl(tot.c)}</b>` : '');
  box.querySelector('tbody').onclick = e => {
    const tr = e.target.closest('tr'); if (!tr) return; const r = rows[+tr.dataset.i];
    box.querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel');
    if (by === 'ativ' && r.k) { selTask = taskByCode(r.k); selWbs = null; }
    selected = new Set(r.els); paint(); showInfo();
  };
  if (performance.now() - t > 400) status(`Quantitativos de ${tot.n} peças calculados`);
}
['qBy', 'qScope'].forEach(id => $(id).addEventListener('change', renderQto));
async function exportQto() {
  if (!elements.length) { status('Abra um modelo antes'); return; }
  const { rows, by } = qtoGroups(), n = v => (Math.round(v * 1000) / 1000).toString().replace('.', ',');
  const head = { ativ: 'Atividade', disc: 'Disciplina', tipo: 'Tipo de peça', tag: 'Tag', file: 'Arquivo' }[by];
  const lines = [[head, ...(by === 'ativ' ? ['Nome'] : []), 'Peças', 'Volume (m³)', 'Área (m²)', 'Comprimento (m)', ...(by === 'ativ' && budget ? ['Custo orçado (R$)'] : [])]];
  for (const r of rows) lines.push([r.k, ...(by === 'ativ' ? [r.nome] : []), r.els.length, n(r.q.vol), n(r.q.area), n(r.q.len), ...(by === 'ativ' && budget ? [r.custo ? n(r.custo) : ''] : [])]);
  const csv = '﻿' + lines.map(l => l.map(c => /[;"\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(';')).join('\r\n');
  try { const path = await saveBytes('quantitativos.csv', new TextEncoder().encode(csv), 'Planilha CSV', ['csv']); status(path ? `Quantitativos salvos: ${path.split(/[\\/]/).pop()}` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao exportar: ' + err.message); }
}
// orçamento
async function importBudget(file) {
  try {
    const buf = await file.arrayBuffer();
    let rows;
    if (/\.xlsx$/i.test(file.name)) rows = await readXlsx(buf);
    else { let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { txt = new TextDecoder('windows-1252').decode(buf); } rows = readCsv(txt); }
    const nb = parseBudget(rows, file.name);
    if (budget) { // reimportação: mantém os vínculos dos itens que continuam iguais
      const old = new Map(budget.itens.map(i => [i.item + '|' + i.codigo + '|' + i.desc, i]));
      for (const i of nb.itens) { const o = old.get(i.item + '|' + i.codigo + '|' + i.desc); if (o && !i.ativ) { i.ativ = o.ativ; i.fonte = o.fonte; } }
    }
    budget = nb; oSel = new Set(); saveBudget(); applyBudget();
    const n = nb.itens.filter(i => !i.grupo).length, lig = nb.itens.filter(i => !i.grupo && i.ativ && taskByCode(i.ativ)).length;
    status(`Orçamento ${file.name}${nb.aba ? ' (aba ' + nb.aba.trim() + ')' : ''}: ${n} itens, ${lig} ligados a atividades`);
    setBottom('orc'); showInfo(); paint();
  } catch (err) { status(`Erro ao ler ${file.name}: ${err.message}`); }
}
async function openBudget() {
  if (isDesktop) { const [f] = await pickFiles('Importar orçamento', 'Planilha', ['xlsx', 'csv'], false); if (f) importBudget(f); }
  else $('fBudget').click();
}
$('fBudget').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importBudget(f); };
// ---------- riscos: cronograma probabilístico e CAPEX contingenciado exportados pelo FV Riscos ----------
const PCTS = ['p50', 'p80', 'p90'];
const isoDate = v => { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d; }; // "AAAA-MM-DDTHH:MM" = hora local
function buildProbMap() {
  probMap = null; if (!probRes) return;
  probMap = new Map();
  for (const a of probRes.atividades || []) { const o = {}; for (const k of PCTS) if (a[k]) o[k] = [isoDate(a[k][0]), isoDate(a[k][1])]; probMap.set(String(a.id), o); }
}
function computeProbEls() {
  if (probRes && !probMap) buildProbMap();
  for (const el of elements) {
    el.prob = null;
    if (!probMap || !el.tasksAll?.length) continue;
    const o = {};
    for (const k of PCTS) {
      let a = Infinity, b = -Infinity;
      for (const t of el.tasksAll) { const w = probMap.get(t.code)?.[k]; const s = w?.[0] || t.start, e = w?.[1] || t.end; if (s) a = Math.min(a, +s); if (e) b = Math.max(b, +e); }
      if (isFinite(a)) o[k] = [new Date(a), new Date(b)];
    }
    el.prob = o;
  }
}
function probRow(t) { // faixa P50–P90 do término para o Gantt
  const w = probMap?.get(t.code); if (!w?.p50 || !w.p90) return {};
  return { ps: w.p50[1], pe: w.p90[1] };
}
// fator (1 + contingência / base) do item do CAPEX que contém o item do orçamento; sem item, o fator global
function contFactor(it, i) {
  const cx = probRes.capex, cod = String(it.item || it.codigo || '');
  let best = null;
  for (const c of cx.itens || []) { const k = String(c.item); if (k && k !== '(sem item)' && (cod === k || cod.startsWith(k + '.')) && (!best || k.length > String(best.item).length)) best = c; }
  if (best && best.base > 0) return best.total[i] / best.base;
  return cx[PCTS[i]] / cx.base;
}
async function importRisk(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d?.formato !== 'fv-riscos-resultado') throw new Error('não é o arquivo exportado pelo FV Riscos (Relatório › Exportar para o FV Planner 4D)');
    if (!Array.isArray(d.atividades)) throw new Error('o arquivo não traz as datas das atividades');
    probRes = d; probMap = null; ccRes = null; setTimeout(() => { if (bottomTab === 'cc') renderCC(); });
    try { jset('p4d-risk-v1', d); } catch { status('Resultado grande demais para guardar no navegador; salve o projeto (.p4d)'); }
    relink(); updRiskUi();
    const n = xer ? xer.tasks.filter(t => probMap?.has(t.code)).length : 0;
    status(xer ? `Resultado do FV Riscos (${d.codigo || d.projeto || file.name}): ${n} de ${xer.tasks.length} atividades encontradas · término P80 ${fmt(isoDate(d.prazo?.p80))}` + (n < xer.tasks.length / 2 ? ' · atenção: o resultado parece ser de outro cronograma' : '') : `Resultado do FV Riscos lido. Abra o cronograma para ver o 4D probabilístico`);
    showRisk();
  } catch (err) { status(`Erro ao ler ${file.name}: ${err.message}`); }
}
async function openRisk() {
  if (isDesktop) { const [f] = await pickFiles('Importar resultado do FV Riscos', 'Resultado do FV Riscos', ['json'], false); if (f) importRisk(f); }
  else $('fRisk').click();
}
$('fRisk').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importRisk(f); };
function updRiskUi() {
  for (const id of ['simMode', 'simMode2']) for (const o of $(id).options) if (/^p\d+$/.test(o.value)) o.disabled = !probRes;
}
function showRisk() {
  const b = $('riskBody'), d = probRes;
  if (!d) { b.innerHTML = '<p class="vazio">Nenhum resultado importado. No FV Riscos, rode a simulação e use Relatório › Exportar para o FV Planner 4D; depois clique em Importar do FV Riscos.</p>'; $('riskDel').hidden = true; $('riskDlg').showModal(); return; }
  $('riskDel').hidden = false;
  const fd = v => fmt(isoDate(v)), pz = d.prazo || {}, cx = d.capex;
  const n = xer ? xer.tasks.filter(t => probMap?.has(t.code)).length : 0;
  let h = `<p style="margin:0 0 8px;color:var(--suave)">${esc(d.projeto || d.codigo || '')} · simulação de ${esc(d.simulacao?.quando || d.gerado || '')} com ${esc(d.simulacao?.iteracoes ?? '')} iterações · cronograma ${esc(d.cronograma?.arquivo || '')}${xer ? ` · ${n} de ${xer.tasks.length} atividades encontradas` : ''}</p>`;
  h += `<div class="kp"><div><span>Término determinístico</span><b>${fd(pz.deterministico)}</b></div><div><span>P50</span><b>${fd(pz.p50)}</b></div><div><span>P80</span><b>${fd(pz.p80)}</b></div><div><span>P90</span><b>${fd(pz.p90)}</b></div></div>`;
  if (cx) {
    h += `<div class="kp"><div><span>CAPEX base</span><b>${brlK(cx.base || 0)}</b></div><div><span>P50</span><b>${brlK(cx.p50 || 0)}</b></div><div><span>P80</span><b>${brlK(cx.p80 || 0)}</b></div><div><span>P90</span><b>${brlK(cx.p90 || 0)}</b></div></div>`;
    h += '<div class="tw"><table><thead><tr><th>Item</th><th>Descrição</th><th class="n">Base</th><th class="n">Conting. P50</th><th class="n">Conting. P80</th><th class="n">Total P80</th></tr></thead><tbody>';
    for (const it of cx.itens || []) h += `<tr><td>${esc(it.item)}</td><td>${esc(it.descricao)}</td><td class="n">${brl(it.base || 0)}</td><td class="n">${brl(it.cont?.[0] || 0)}</td><td class="n">${brl(it.cont?.[1] || 0)}</td><td class="n">${brl(it.total?.[1] || 0)}</td></tr>`;
    h += '</tbody></table></div>';
  }
  h += `<p style="margin:10px 0 0;font-size:12px;color:var(--suave)">Na aba Planejamento › Vistas 4D, escolha “probabilístico P50/P80/P90” em uma das janelas. No Gantt, a linha laranja à direita da barra vai do término P50 ao P90.${budget ? ' No histograma, os recursos “Custo com contingência P50/P80/P90” dão a curva S com a contingência.' : ' Com um orçamento importado (aba Custos 5D), o histograma ganha a curva S com a contingência.'}</p>`;
  b.innerHTML = h; if (!$('riskDlg').open) $('riskDlg').showModal();
}
$('riskClose').onclick = () => $('riskDlg').close();
$('riskDel').onclick = () => {
  probRes = null; probMap = null; ccRes = null; setTimeout(() => { if (bottomTab === 'cc') renderCC(); }); try { localStorage.removeItem('p4d-risk-v1'); } catch { /* */ }
  if (/^p\d+$/.test(simMode)) { simMode = 'atual'; $('simMode').value = 'atual'; }
  if (/^p\d+$/.test(simMode2)) { simMode2 = 'real'; $('simMode2').value = 'real'; }
  updRiskUi(); relink(); $('riskDlg').close(); status('Resultado do FV Riscos removido');
};
updRiskUi();
function linkItems(on) {
  if (!budget || !oSel.size) { status('Escolha itens na aba Orçamento'); return; }
  if (on && !selTask) { status('Escolha uma atividade no Gantt antes'); return; }
  for (const it of budget.itens) if (oSel.has(it.id) && !it.grupo) { it.ativ = on ? selTask.code : ''; if (!on) it.fonte = 'planilha'; }
  saveBudget(); applyBudget(); renderBudget(); showInfo(); paint();
  status(on ? `${oSel.size} item(ns) ligado(s) a ${selTask.code}` : `${oSel.size} item(ns) desligado(s)`);
}
const FONTES = [['planilha', 'da planilha'], ['vol', 'volume do modelo'], ['area', 'área do modelo'], ['len', 'comprimento do modelo'], ['n', 'contagem de peças']];
function budgetList() {
  const q = $('oq').value.trim().toLowerCase(), free = $('oFree').checked;
  return budget.itens.filter(it => (!q || (it.codigo + ' ' + it.desc + ' ' + it.item + ' ' + it.ativ).toLowerCase().includes(q)) && (!free || (!it.grupo && !(it.ativ && taskByCode(it.ativ)))));
}
function renderBudget() {
  const box = $('otab');
  $('oLink').disabled = !(oSel.size && selTask); $('oUnlink').disabled = !oSel.size;
  if (!budget) { box.innerHTML = '<p class="vazio">Importe a planilha do orçamento (Excel .xlsx ou CSV), por exemplo a do SINAPI ou a sua composição própria. Colunas reconhecidas: Item, Código, Descrição, Unidade, Quantidade, Preço unitário, Total e, se houver, Atividade (código da atividade no cronograma). Sem a coluna Atividade, ligue os itens aqui: escolha a atividade no Gantt, marque os itens e clique em “Ligar à atividade selecionada”.</p>'; $('osum').textContent = ''; return; }
  const n2 = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  let tot = 0, lig = 0, sem = 0;
  for (const it of budget.itens) if (!it.grupo) { const v = itemTotal(it, qtyOfCode); tot += v; if (it.ativ && taskByCode(it.ativ)) lig += v; else sem++; }
  const list = budgetList();
  const MAX = 3000;
  let h = '<table><thead><tr><th>Item</th><th>Código</th><th>Descrição</th><th>Un</th><th class="n">Quantidade</th><th>Origem da quantidade</th><th class="n">Preço unit.</th><th class="n">Total</th><th>Atividade</th></tr></thead><tbody>';
  for (const it of list.slice(0, MAX)) {
    if (it.grupo) { h += `<tr class="g"><td>${esc(it.item)}</td><td>${esc(it.codigo)}</td><td colspan="7" title="${esc(it.desc)}">${esc(it.desc)}</td></tr>`; continue; }
    const t = it.ativ ? taskByCode(it.ativ) : null, qm = it.ativ ? qtyOfCode(it.ativ) : null;
    const fonte = `<select data-f="${it.id}" ${t ? '' : 'disabled title="Ligue o item a uma atividade para usar a quantidade do modelo"'}>${FONTES.map(([k, n]) => `<option value="${k}" ${it.fonte === k ? 'selected' : ''} ${k !== 'planilha' && !qm ? 'disabled' : ''}>${n}</option>`).join('')}</select>`;
    h += `<tr data-id="${it.id}" class="${oSel.has(it.id) ? 'sel' : ''}"><td>${esc(it.item)}</td><td>${esc(it.codigo)}</td><td title="${esc(it.desc)}">${esc(it.desc)}</td><td>${esc(it.un)}</td><td class="n">${n2(itemQtd(it, qtyOfCode))}</td><td>${fonte}</td><td class="n">${brl(it.pu)}</td><td class="n">${brl(itemTotal(it, qtyOfCode))}</td>` +
      `<td class="${it.ativ && !t ? 'off' : ''}" title="${t ? esc(t.name) : it.ativ ? 'Não está no cronograma aberto' : ''}">${esc(it.ativ || '—')}</td></tr>`;
  }
  box.innerHTML = h + '</tbody></table>' + (list.length > MAX ? `<p class="vazio">Mostrando ${MAX} de ${list.length} linhas. Use a busca para achar o item.</p>` : '');
  $('osum').innerHTML = `Total <b>${brl(tot)}</b> · ligado a atividades <b>${tot ? Math.round(lig / tot * 100) : 0}%</b> · ${sem} itens sem atividade`;
}
$('otab').addEventListener('click', e => {
  if (e.target.closest('select')) return;
  const tr = e.target.closest('tr[data-id]'); if (!tr) return;
  const id = tr.dataset.id, it = budget.itens.find(x => x.id === id);
  if (e.ctrlKey || e.metaKey) oSel.has(id) ? oSel.delete(id) : oSel.add(id);
  else if (e.shiftKey && oSel.size) { const ids = [...$('otab').querySelectorAll('tr[data-id]')].map(r => r.dataset.id), last = [...oSel].at(-1), a = ids.indexOf(last), b = ids.indexOf(id); ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => oSel.add(x)); }
  else oSel = new Set([id]);
  const t = it?.ativ ? taskByCode(it.ativ) : null; // item ligado: mostra a atividade e as peças
  if (t && oSel.size === 1) { selTask = t; selWbs = null; selected = new Set(linkCount.get(t) || []); paint(); showInfo(); }
  renderBudget();
});
$('otab').addEventListener('change', e => {
  const s = e.target.closest('select[data-f]'); if (!s) return;
  const it = budget.itens.find(x => x.id === s.dataset.f); if (!it) return;
  it.fonte = s.value; saveBudget(); applyBudget(); renderBudget(); showInfo(); paint();
});
$('oq').addEventListener('input', renderBudget); $('oFree').addEventListener('change', renderBudget);
// ---------- Clash Detective: testes de interferência (rígido, folga) e conflitos espaço-tempo ----------
const CT_TIPOS = { rigido: 'Interferência física (as peças se cruzam)', folga: 'Folga mínima (peças mais perto que a distância)', temp: 'Espaço-tempo: temporários × peças presentes', frentes: 'Espaço-tempo: frentes de trabalho no mesmo lugar' };
const CT_ST = { novo: 'Novo', ativo: 'Ativo', revisado: 'Revisado', aprovado: 'Aprovado', resolvido: 'Resolvido' };
const CT_COR = { novo: '#dc2626', ativo: '#ea580c', revisado: '#ca8a04', aprovado: '#16a34a', resolvido: '#2563eb' };
let ctests = jget('p4d-ctests-v1', null) || [];
let ctSel = jget('p4d-ctsel-v1', '') || '', ctRow = -1, clashView = null, ctBusy = false;
const saveCtests = () => { try { jset('p4d-ctests-v1', ctests); jset('p4d-ctsel-v1', ctSel); } catch { /* grande demais */ } };
const ctCur = () => ctests.find(t => t.id === ctSel) || null;
const elByKey = () => { const m = new Map(); for (const e of elements) m.set(keyOf(e), e); return m; };
// conjunto de peças: 'todas', 'arq:<arquivo>' ou id de um filtro 3D
function ctSetLabel(v) { if (!v || v === 'todas') return 'Todas as peças'; if (v.startsWith('arq:')) return 'Arquivo ' + v.slice(4); return filterById(v)?.nome || '(filtro removido)'; }
function ctSetEls(v) {
  if (!v || v === 'todas') return elements.filter(e => !hidden.has(e));
  if (v.startsWith('arq:')) return elements.filter(e => e.file === v.slice(4));
  const f = filterById(v); if (!f) return [];
  fctxCache = null; const t = compileFilter(f, pieceFields(), fctx()); return elements.filter(t);
}
function ctSetOptions(sel) {
  const files = [...new Set(elements.map(e => e.file))];
  return `<option value="todas">Todas as peças visíveis</option>` +
    (files.length ? `<optgroup label="Arquivos">${files.map(f => `<option value="arq:${esc(f)}" ${sel === 'arq:' + f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</optgroup>` : '') +
    `<optgroup label="Filtros 3D">${allFilters().filter(f => f.alvo === 'peca').map(f => `<option value="${esc(f.id)}" ${sel === f.id ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}</optgroup>`;
}
function fillCtSel() {
  $('ctSel').innerHTML = ctests.length ? ctests.map(t => `<option value="${esc(t.id)}" ${t.id === ctSel ? 'selected' : ''}>${esc(t.nome)}</option>`).join('') : '<option value="">(nenhum teste)</option>';
  if (!ctCur() && ctests.length) { ctSel = ctests[0].id; $('ctSel').value = ctSel; }
  ['ctEdit', 'ctDel', 'ctRun', 'ctPdf', 'ctXls'].forEach(id => $(id).disabled = !ctCur());
  $('ctRunAll').disabled = !ctests.length;
}
$('ctSel').onchange = e => { ctSel = e.target.value; ctRow = -1; setClashView(null); saveCtests(); fillCtSel(); renderClash(); };
// editor do teste
let ctEditing = null;
function openCtest(t) {
  ctEditing = t;
  $('ctNome').value = t?.nome || `Teste ${ctests.length + 1}`;
  $('ctTipo').innerHTML = Object.entries(CT_TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $('ctTipo').value = t?.tipo || 'rigido';
  $('ctA').innerHTML = ctSetOptions(t?.a || 'todas'); $('ctA').value = t?.a || 'todas';
  $('ctB').innerHTML = ctSetOptions(t?.b || 'todas'); $('ctB').value = t?.b || 'todas';
  $('ctTol').value = t?.tol ?? 0; $('ctTag').checked = !!t?.ignTag; $('ctGrpObj').checked = t?.ignObj ?? true; $('ctArq').checked = !!t?.ignArq; $('ctAtv').checked = !!t?.ignAtv;
  updCtForm(); $('ctDlg').showModal();
}
function updCtForm() {
  const ty = $('ctTipo').value, geo = ty === 'rigido' || ty === 'folga';
  $('ctSets').hidden = !geo; $('ctRules').hidden = !geo;
  $('ctTolL').firstChild.textContent = ty === 'folga' ? 'Distância mínima (m) ' : ty === 'rigido' ? 'Tolerância (m): ignora cruzamentos menores que ' : 'Folga em volta das peças (m) ';
}
$('ctTipo').onchange = updCtForm;
$('ctOk').onclick = () => {
  const o = { nome: $('ctNome').value.trim() || 'Teste', tipo: $('ctTipo').value, a: $('ctA').value, b: $('ctB').value, tol: Math.max(0, +$('ctTol').value || 0), ignTag: $('ctTag').checked, ignObj: $('ctGrpObj').checked, ignArq: $('ctArq').checked, ignAtv: $('ctAtv').checked };
  if (ctEditing) { const changed = ['tipo', 'a', 'b', 'tol', 'ignTag', 'ignObj', 'ignArq', 'ignAtv'].some(k => ctEditing[k] !== o[k]); Object.assign(ctEditing, o); if (changed) ctEditing.stale = true; }
  else { const t = { id: 'ct' + Date.now().toString(36), ...o, res: [], quando: null }; ctests.push(t); ctSel = t.id; }
  saveCtests(); fillCtSel(); renderClash(); $('ctDlg').close();
};
$('ctCancel').onclick = () => $('ctDlg').close();
$('ctNew').onclick = () => openCtest(null);
$('ctEdit').onclick = () => { const t = ctCur(); if (t) openCtest(t); };
$('ctDel').onclick = () => {
  const t = ctCur(); if (!t) return;
  if (!$('ctDel').dataset.ok) { $('ctDel').dataset.ok = 1; $('ctDel').textContent = 'Confirmar exclusão'; setTimeout(() => { delete $('ctDel').dataset.ok; $('ctDel').textContent = 'Excluir'; }, 3000); return; }
  delete $('ctDel').dataset.ok; $('ctDel').textContent = 'Excluir';
  ctests = ctests.filter(x => x !== t); ctSel = ctests[0]?.id || ''; setClashView(null); saveCtests(); fillCtSel(); renderClash();
};
// executa um teste e atualiza os status (novo, ativo, resolvido), mantendo revisado/aprovado e os comentários
async function runCtest(t) {
  if (!elements.length) { status('Abra o modelo antes'); return false; }
  const prev = new Map((t.res || []).map(r => [r.k, r])), found = [];
  const b = new THREE.Box3();
  if (t.tipo === 'temp' || t.tipo === 'frentes') {
    if (!xer) { status('Abra o cronograma antes'); return false; }
    const items = [];
    for (const el of elements) {
      if (hidden.has(el)) continue;
      worldBox(el, b); if (b.isEmpty()) continue;
      b.expandByScalar(t.tol / elMpu(el));
      const code = el.task?.code || el.tasksAll?.[0]?.code || '', pf = el.start ? profDef(profOf(el)) : null;
      items.push({ el, box: { min: b.min.clone(), max: b.max.clone() }, s: el.start ? +el.start : null, e: el.end ? +el.end : null, act: code, temp: !!pf && (pf.tipo === 'temporario' || pf.id === 'temp') });
    }
    if (t.tipo === 'temp' && !items.some(i => i.temp)) { status('Nenhuma peça com perfil Temporária: ligue o andaime, o guindaste ou o escoramento a uma atividade e dê a ela um perfil do tipo Temporário'); }
    for (const g of findClashes(items, t.tipo)) {
      const els = [...g.els], ka = els.filter(e => (e.task?.code || e.tasksAll?.[0]?.code || '') === (g.a || '')), kb = els.filter(e => !ka.includes(e));
      found.push({ k: (g.a || '-') + '|' + (g.b || '-'), atA: g.a || '', atB: g.b || '', s: g.s, e: g.e, pares: g.pares, ea: ka.map(keyOf), eb: kb.map(keyOf) });
    }
  } else {
    const same = (t.a || 'todas') === (t.b || 'todas');
    const mk = el => { worldBox(el, b); return b.isEmpty() ? null : { el, key: keyOf(el), box: b.clone(), mpu: elMpu(el) }; };
    const A = ctSetEls(t.a).map(mk).filter(Boolean), B = same ? [] : ctSetEls(t.b).map(mk).filter(Boolean);
    if (!A.length || (!same && !B.length)) { status('Um dos conjuntos do teste está vazio'); }
    const atv = e => e.task?.code || e.tasksAll?.[0]?.code || '';
    const par = e => (e.path || '').replace(/#\d+$/, '').split('/').slice(0, -1).join('/');
    const skip = (x, y) => (t.ignObj && !x.el.info?.guid && !y.el.info?.guid && x.el.file === y.el.file && par(x.el) && par(x.el) === par(y.el)) || (t.ignTag && x.el.info?.tag && x.el.info.tag === y.el.info?.tag) || (t.ignArq && x.el.file === y.el.file) || (t.ignAtv && atv(x.el) && atv(x.el) === atv(y.el));
    const r = await clashGeometry(A, B, { tipo: t.tipo, tol: t.tol, skip, sameSets: same, onProgress: (i, n) => status(`Teste "${t.nome}": ${i} de ${n} pares de peças conferidos…`) });
    for (const c of r.res) found.push({ k: c.k, ea: [c.a], eb: [c.b], d: c.d, p: c.p });
    t.info = `${r.pares} pares de peças conferidos em ${(r.ms / 1000).toFixed(1)} s` + (r.cortado ? ' (parou em 5000 interferências)' : '');
  }
  const res = [], now = new Date().toISOString();
  for (const f of found) {
    const o = prev.get(f.k); prev.delete(f.k);
    res.push({ ...f, st: !o ? 'novo' : o.st === 'revisado' || o.st === 'aprovado' ? o.st : 'ativo', com: o?.com || '', desde: o?.desde || now });
  }
  for (const o of prev.values()) res.push({ ...o, st: 'resolvido' });
  t.res = res; t.quando = now; t.stale = false;
  return true;
}
async function runCtests(list) {
  if (ctBusy) return; ctBusy = true; setClashView(null);
  try { for (const t of list) { ctSel = t.id; fillCtSel(); if (!await runCtest(t)) break; } }
  finally { ctBusy = false; }
  saveCtests(); fillCtSel(); ctRow = -1; renderClash();
  const t = ctCur(); if (t) { const c = ctCount(t); status(`Teste "${t.nome}": ${c.novo} novo(s), ${c.ativo} ativo(s), ${c.resolvido} resolvido(s)` + (t.info ? ' · ' + t.info : '')); }
}
const ctCount = t => { const c = { novo: 0, ativo: 0, revisado: 0, aprovado: 0, resolvido: 0 }; for (const r of t.res || []) c[r.st]++; return c; };
$('ctRun').onclick = () => { const t = ctCur(); if (t) runCtests([t]); };
$('ctRunAll').onclick = () => runCtests([...ctests]);
$('ctStF').onchange = () => { ctRow = -1; renderClash(); };
$('ctGrp').onchange = () => renderClash();
// linhas que aparecem (com o filtro de status)
function ctRows(t) {
  const f = $('ctStF').value;
  return (t.res || []).map((r, i) => ({ r, i })).filter(({ r }) => f === 'todos' || (f === 'abertos' ? ['novo', 'ativo', 'revisado'].includes(r.st) : r.st === f));
}
const geoTest = t => t.tipo === 'rigido' || t.tipo === 'folga';
function ctLabel(e) { if (!e) return '(peça fora do modelo aberto)'; const g = (e.path || '').split('/').slice(-2, -1)[0] || ''; return (e.info.tag ? e.info.tag + ' · ' : '') + (e.info.name || '') + (!e.info.tag && g ? ' (' + g.replace(/\$0\$/g, ' ').slice(0, 60) + ')' : ''); }
function ctAtv(e) { const t = e?.task || e?.tasksAll?.[0]; return t ? t.code : ''; }
function ctDate(r, m) { // quando o conflito aparece na obra (as duas peças já existem)
  if (r.s) return new Date(r.s);
  const a = m.get(r.ea[0]), b = m.get(r.eb[0]); if (!a?.start || !b?.start) return null;
  return new Date(Math.max(+a.start, +b.start));
}
function renderClash() {
  const box = $('ctab2'), t = ctCur();
  fillCtSel();
  if (!t) { box.innerHTML = '<p class="vazio">Crie um teste em “Novo teste”: escolha o tipo (interferência física, folga mínima ou conflitos espaço-tempo) e os conjuntos A e B (todas as peças, um arquivo ou um filtro 3D). Depois clique em Executar. Cada interferência ganha um status (novo, ativo, revisado, aprovado, resolvido) que é mantido quando o teste roda de novo.</p>'; $('csum2').textContent = ''; return; }
  const c = ctCount(t), m = elByKey();
  $('csum2').innerHTML = `${esc(CT_TIPOS[t.tipo])}${geoTest(t) ? ` · A: ${esc(ctSetLabel(t.a))} · B: ${esc(ctSetLabel(t.b))}` : ''}${t.tol ? ` · ${String(t.tol).replace('.', ',')} m` : ''} · ` +
    (t.quando ? Object.entries(CT_ST).map(([k, v]) => `<span class="ctb" style="--c:${CT_COR[k]}">${v} ${c[k]}</span>`).join(' ') + ` · executado em ${new Date(t.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'ainda não executado') + (t.stale ? ' · <b>o teste mudou: execute de novo</b>' : '');
  if (!t.quando) { box.innerHTML = '<p class="vazio">Clique em Executar para rodar este teste.</p>'; return; }
  const rows = ctRows(t);
  if (!rows.length) { box.innerHTML = `<p class="vazio">${t.res.length ? 'Nenhuma interferência com esse status.' : 'Nenhuma interferência encontrada.'}</p>`; return; }
  const stSel = (r, i) => `<select data-st="${i}" style="--c:${CT_COR[r.st]}">${Object.entries(CT_ST).map(([k, v]) => `<option value="${k}" ${k === r.st ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
  const com = (r, i) => `<input data-com="${i}" value="${esc(r.com || '')}" placeholder="comentário">`;
  const MAX = 1500;
  let h;
  if (geoTest(t)) {
    h = '<table class="ct"><thead><tr><th>#</th><th>Status</th><th>Peça A</th><th>Peça B</th><th class="n">Distância (m)</th><th>Atividade A</th><th>Atividade B</th><th>Aparece em</th><th>Comentário</th></tr></thead><tbody>';
    let list = rows;
    if ($('ctGrp').checked) list = [...rows].sort((x, y) => (ctAtv(m.get(x.r.ea[0])) + '|' + ctAtv(m.get(x.r.eb[0]))).localeCompare(ctAtv(m.get(y.r.ea[0])) + '|' + ctAtv(m.get(y.r.eb[0]))));
    let grp = null;
    for (const { r, i } of list.slice(0, MAX)) {
      const a = m.get(r.ea[0]), b = m.get(r.eb[0]);
      if ($('ctGrp').checked) { const g = (ctAtv(a) || 'sem atividade') + ' × ' + (ctAtv(b) || 'sem atividade'); if (g !== grp) { grp = g; h += `<tr class="grp"><td colspan="9">${esc(g)}</td></tr>`; } }
      const dt = ctDate(r, m);
      h += `<tr data-i="${i}" class="${i === ctRow ? 'sel' : ''} st-${r.st}"><td>${i + 1}</td><td>${stSel(r, i)}</td><td title="${esc(ctLabel(a))}">${esc(ctLabel(a))}</td><td title="${esc(ctLabel(b))}">${esc(ctLabel(b))}</td><td class="n">${r.d < 0 ? 'cruzam' : (Math.round(r.d * 1000) / 1000).toLocaleString('pt-BR')}</td><td>${esc(ctAtv(a))}</td><td>${esc(ctAtv(b))}</td><td>${dt ? fmt(dt) : ''}</td><td>${com(r, i)}</td></tr>`;
    }
  } else {
    const nm = c => { const tk = c ? taskByCode(c) : null; return tk ? `<b>${esc(c)}</b> ${esc(tk.name)}` : '<i>peça sem atividade (existente)</i>'; };
    h = '<table class="ct"><thead><tr><th>#</th><th>Status</th><th>Atividade A</th><th>Atividade B</th><th>De</th><th>Até</th><th class="n">Pares de peças</th><th>Comentário</th></tr></thead><tbody>';
    for (const { r, i } of rows.slice(0, MAX)) h += `<tr data-i="${i}" class="${i === ctRow ? 'sel' : ''} st-${r.st}"><td>${i + 1}</td><td>${stSel(r, i)}</td><td>${nm(r.atA)}</td><td>${nm(r.atB)}</td><td>${fmt(new Date(r.s))}</td><td>${fmt(new Date(r.e))}</td><td class="n">${r.pares}</td><td>${com(r, i)}</td></tr>`;
  }
  box.innerHTML = h + '</tbody></table>' + (rows.length > MAX ? `<p class="vazio">Mostrando ${MAX} de ${rows.length}. Use o filtro de status.</p>` : '');
}
$('ctab2').addEventListener('change', e => {
  const t = ctCur(); if (!t) return;
  const s = e.target.closest('[data-st]'); if (s) { t.res[+s.dataset.st].st = s.value; saveCtests(); renderClash(); }
});
$('ctab2').addEventListener('input', e => { const t = ctCur(), c = e.target.closest('[data-com]'); if (t && c) { t.res[+c.dataset.com].com = c.value; saveCtests(); } });
$('ctab2').addEventListener('click', e => {
  if (e.target.closest('select,input')) return;
  const tr = e.target.closest('tr[data-i]'), t = ctCur(); if (!tr || !t) return;
  showClash(t, ctRow = +tr.dataset.i); renderClash();
});
// mostra a interferência: A em vermelho, B em verde, o resto esmaecido; câmera nas duas peças
function showClash(t, i) {
  const r = t.res[i]; if (!r) return;
  const m = elByKey(), A = r.ea.map(k => m.get(k)).filter(Boolean), B = r.eb.map(k => m.get(k)).filter(Boolean);
  if (!A.length && !B.length) { status('As peças desta interferência não estão no modelo aberto'); return; }
  setClashView({ a: new Set(A), b: new Set(B), p: r.p });
  selected = new Set([...A, ...B]); fitClash(r.p);
  const tk = taskByCode(ctAtv(A[0]) || r.atA || '') || taskByCode(ctAtv(B[0]) || r.atB || '');
  if (tk) { selTask = tk; selWbs = null; }
  paint(); showInfo();
}
function fitClash(p) { // enquadra as duas peças, mirando o ponto da interferência
  const box = selBox(); if (!box) return;
  const c = p ? new THREE.Vector3().fromArray(p) : box.getCenter(new THREE.Vector3()), s = Math.max(box.getSize(new THREE.Vector3()).length(), camera.near * 50);
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, s * 1.1); controls.update();
}
function setClashView(v) { clashView = v; $('ctExit').hidden = !v; updLegend(); paint(); }
$('ctExit').onclick = () => { setClashView(null); ctRow = -1; renderClash(); };
const ctName = t => (t.nome || 'teste').replace(/[\\/:*?"<>|]+/g, '-');
async function clashXlsx() {
  const t = ctCur(); if (!t?.quando) { status('Execute o teste antes'); return; }
  const m = elByKey(), rows = ctRows(t);
  const sheet = geoTest(t)
    ? { name: 'Interferências', cols: [{ h: '#', w: 6, t: 'n' }, { h: 'Status', w: 11 }, { h: 'Peça A', w: 36 }, { h: 'Arquivo A', w: 14 }, { h: 'Peça B', w: 36 }, { h: 'Arquivo B', w: 14 }, { h: 'Distância (m)', w: 12, t: 'n2' }, { h: 'Atividade A', w: 18 }, { h: 'Atividade B', w: 18 }, { h: 'Aparece em', w: 12, t: 'd' }, { h: 'Comentário', w: 40 }],
      rows: rows.map(({ r, i }) => { const a = m.get(r.ea[0]), b = m.get(r.eb[0]); return [i + 1, CT_ST[r.st], ctLabel(a), a?.file || '', ctLabel(b), b?.file || '', r.d < 0 ? 0 : r.d, ctAtv(a), ctAtv(b), ctDate(r, m), r.com || '']; }) }
    : { name: 'Conflitos espaço-tempo', cols: [{ h: '#', w: 6, t: 'n' }, { h: 'Status', w: 11 }, { h: 'Atividade A', w: 18 }, { h: 'Nome A', w: 40 }, { h: 'Atividade B', w: 18 }, { h: 'Nome B', w: 40 }, { h: 'De', w: 12, t: 'd' }, { h: 'Até', w: 12, t: 'd' }, { h: 'Pares', w: 8, t: 'n' }, { h: 'Comentário', w: 40 }],
      rows: rows.map(({ r, i }) => [i + 1, CT_ST[r.st], r.atA, taskByCode(r.atA)?.name || 'peça existente', r.atB, taskByCode(r.atB)?.name || 'peça existente', new Date(r.s), new Date(r.e), r.pares, r.com || '']) };
  const resumo = { name: 'Teste', cols: [{ h: 'Campo', w: 22 }, { h: 'Valor', w: 60 }], rows: [['Teste', t.nome], ['Tipo', CT_TIPOS[t.tipo]], ['Conjunto A', ctSetLabel(t.a)], ['Conjunto B', ctSetLabel(t.b)], ['Tolerância / distância (m)', t.tol], ['Executado em', new Date(t.quando).toLocaleString('pt-BR')], ...Object.entries(ctCount(t)).map(([k, v]) => [CT_ST[k], v])] };
  try { const path = await saveBytes(`interferencias-${ctName(t)}.xlsx`, writeXlsx([resumo, sheet]), 'Planilha Excel', ['xlsx']); status(path ? 'Planilha salva: ' + path.split(/[\\/]/).pop() : 'Cancelado'); } catch (err) { status('Erro ao salvar: ' + err.message); }
}
async function clashPdf() {
  const t = ctCur(); if (!t?.quando) { status('Execute o teste antes'); return; }
  const m = elByKey(), rows = ctRows(t).slice(0, 80);
  status('Gerando relatório de interferências…'); await tick();
  const P = new Pdf(842, 595), M0 = 28, R = 842 - 28, mag = '#EC008B', gr = '#4D4D4F', su = '#6D6E71', logo = logoJpeg();
  const cam = { p: camera.position.clone(), t: controls.target.clone() }, keepSel = selected, keepView = clashView, keepRow = ctRow;
  const header = sub => {
    if (logo) P.image(logo.jpg, logo.w, logo.h, M0, 16, 38 * logo.w / logo.h, 38);
    const x = M0 + (logo ? 38 * logo.w / logo.h + 14 : 0);
    P.text(x, 32, 'Relatório de interferências' + (sub ? ' · ' + sub : ''), { size: 15, bold: true, color: gr });
    P.text(x, 48, `${t.nome} · ${CT_TIPOS[t.tipo]}${geoTest(t) ? ' · A: ' + ctSetLabel(t.a) + ' · B: ' + ctSetLabel(t.b) : ''}${t.tol ? ' · ' + t.tol + ' m' : ''}`, { size: 9, color: su, maxW: R - x });
    P.rect(M0, 60, R - M0, 2.5, mag);
  };
  header();
  const c = ctCount(t); let x = M0;
  for (const [k, v] of Object.entries(CT_ST)) { P.rect(x, 76, 140, 54, '#ffffff', '#e3e3e6'); P.rect(x, 76, 4, 54, CT_COR[k]); P.text(x + 14, 94, v.toUpperCase(), { size: 8, bold: true, color: su }); P.text(x + 14, 120, String(c[k]), { size: 18, bold: true, color: '#111111' }); x += 152; }
  P.text(M0, 150, `Executado em ${new Date(t.quando).toLocaleString('pt-BR')}${t.info ? ' · ' + t.info : ''} · ${rows.length} interferência(s) neste relatório (filtro de status: ${$('ctStF').selectedOptions[0].text})`, { size: 9, color: su, maxW: R - M0 });
  for (const { r, i } of rows) {
    P.page(); header(`#${i + 1}`);
    const A = r.ea.map(k => m.get(k)).filter(Boolean), B = r.eb.map(k => m.get(k)).filter(Boolean);
    if (A.length || B.length) {
      clashView = { a: new Set(A), b: new Set(B), p: r.p }; selected = new Set([...A, ...B]); fitClash(r.p); selected = new Set(); controls.update(); paint();
      const sn = snapJpeg(1200, 900), ih = 400, iw = ih * sn.w / sn.h; P.image(sn.jpg, sn.w, sn.h, M0, 76, iw, ih); P.rect(M0, 76, iw, ih, null, '#e3e3e6');
    }
    const a = A[0], b = B[0], kx = M0 + 548, dt = ctDate(r, m);
    const lin = geoTest(t)
      ? [['Status', CT_ST[r.st]], ['Peça A (vermelho)', ctLabel(a)], ['Arquivo A', a?.file || ''], ['Atividade A', ctAtv(a) + ' ' + (taskByCode(ctAtv(a))?.name || '')], ['Peça B (verde)', ctLabel(b)], ['Arquivo B', b?.file || ''], ['Atividade B', ctAtv(b) + ' ' + (taskByCode(ctAtv(b))?.name || '')], ['Distância', r.d < 0 ? 'as peças se cruzam' : r.d.toFixed(3).replace('.', ',') + ' m'], ['Aparece na obra em', dt ? fmt(dt) : '—'], ['Comentário', r.com || '—']]
      : [['Status', CT_ST[r.st]], ['Atividade A', (r.atA || '') + ' ' + (taskByCode(r.atA)?.name || 'peça existente')], ['Atividade B', (r.atB || '') + ' ' + (taskByCode(r.atB)?.name || 'peça existente')], ['Período', fmt(new Date(r.s)) + ' a ' + fmt(new Date(r.e))], ['Pares de peças', String(r.pares)], ['Comentário', r.com || '—']];
    let y = 84;
    for (const [h, v] of lin) { P.text(kx, y, h.toUpperCase(), { size: 7.5, bold: true, color: su }); P.text(kx, y + 13, v, { size: 9.5, color: '#111111', maxW: R - kx }); y += 34; }
    P.rect(kx - 10, 80, 3, y - 84, CT_COR[r.st]);
  }
  clashView = keepView; selected = keepSel; ctRow = keepRow; camera.position.copy(cam.p); controls.target.copy(cam.t); controls.update(); paint();
  const n = P.pages.length, gen = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  P.pages.forEach((pg, i) => { P.cur = pg; P.line(M0, 572, R, 572, '#e3e3e6'); P.text(M0, 584, `FV Planner 4D · Future Vision Project Control · gerado em ${gen}`, { size: 7.5, color: su }); P.text(R, 584, `página ${i + 1} de ${n}`, { size: 7.5, color: su, align: 'right' }); });
  try { const path = await saveBytes(`interferencias-${ctName(t)}.pdf`, P.output(), 'Relatório PDF', ['pdf']); status(path ? `Relatório salvo: ${path.split(/[\\/]/).pop()} (${n} páginas)` : 'Cancelado'); } catch (err) { status('Erro ao salvar: ' + err.message); }
}
$('ctPdf').onclick = clashPdf; $('ctXls').onclick = clashXlsx;
fillCtSel();
// ---------- pontos de vista com marcação e comentários (como os Viewpoints/Redlines do Navisworks) ----------
let vps = jget('p4d-vps-v1', []), vpSel = null, vpShown = null, redl = null; // redl: { tool, marks, drawing }
const saveVps = () => { try { jset('p4d-vps-v1', vps); } catch { status('Pontos de vista grandes demais para guardar no navegador: salve o projeto (.p4d)'); } };
const vpById = id => vps.find(v => v.id === id);
// desenha as marcas (coordenadas de 0 a 1 na vista) num contexto de w × h
function drawMarks(c, w, h, marks) {
  const u = Math.sqrt(w * h / (1280 * 720));
  c.lineCap = c.lineJoin = 'round';
  for (const m of marks) {
    const P = m.pts.map(([x, y]) => [x * w, y * h]);
    c.strokeStyle = c.fillStyle = m.cor; c.lineWidth = 3 * u;
    if (m.tipo === 'livre') { c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
    else if (m.tipo === 'seta' && P.length > 1) {
      const [[x0, y0], [x1, y1]] = [P[0], P.at(-1)], a = Math.atan2(y1 - y0, x1 - x0), L = 16 * u;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - L * Math.cos(a - 0.45), y1 - L * Math.sin(a - 0.45)); c.lineTo(x1 - L * Math.cos(a + 0.45), y1 - L * Math.sin(a + 0.45)); c.closePath(); c.fill();
    } else if ((m.tipo === 'ret' || m.tipo === 'nuvem') && P.length > 1) {
      const x0 = Math.min(P[0][0], P.at(-1)[0]), y0 = Math.min(P[0][1], P.at(-1)[1]), x1 = Math.max(P[0][0], P.at(-1)[0]), y1 = Math.max(P[0][1], P.at(-1)[1]);
      if (m.tipo === 'ret') c.strokeRect(x0, y0, x1 - x0, y1 - y0);
      else { // nuvem de revisão: arcos ao longo do retângulo
        const r = Math.max(6 * u, Math.min(14 * u, (x1 - x0) / 6, (y1 - y0) / 6)); c.beginPath();
        const edge = (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / (2 * r))), a = Math.atan2(by - ay, bx - ax); for (let i = 0; i < n; i++) { const cx = ax + (bx - ax) * (i + 0.5) / n, cy = ay + (by - ay) * (i + 0.5) / n; c.moveTo(cx - Math.cos(a) * L / n / 2, cy - Math.sin(a) * L / n / 2); c.arc(cx, cy, L / n / 2, a + Math.PI, a + 2 * Math.PI); } };
        edge(x0, y0, x1, y0); edge(x1, y0, x1, y1); edge(x1, y1, x0, y1); edge(x0, y1, x0, y0); c.stroke();
      }
    } else if (m.tipo === 'texto') {
      c.font = `600 ${16 * u}px "Segoe UI", system-ui, sans-serif`; const tw = c.measureText(m.texto).width, [x, y] = P[0];
      c.fillStyle = 'rgba(255,255,255,.88)'; c.fillRect(x - 4 * u, y - 18 * u, tw + 8 * u, 24 * u); c.strokeRect(x - 4 * u, y - 18 * u, tw + 8 * u, 24 * u);
      c.fillStyle = m.cor; c.fillText(m.texto, x, y);
    }
  }
}
function redraw2d() {
  const cv = $('redl'), r = view.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height);
  const marks = redl ? redl.marks : vpShown ? vpById(vpShown)?.marcas || [] : [];
  drawMarks(c, r.width, r.height, redl?.drawing ? [...marks, redl.drawing] : marks);
}
new ResizeObserver(() => { if (redl || vpShown) redraw2d(); }).observe(view);
controls.addEventListener('start', () => { if (vpShown && !redl) { vpShown = null; redraw2d(); } }); // câmera mexeu: a marcação sai (ela vale para aquele enquadramento)
function startRedline() {
  if (!elements.length) { status('Abra um modelo antes'); return; }
  const base = vpShown ? vpById(vpShown) : null;
  redl = { tool: 'livre', marks: base ? JSON.parse(JSON.stringify(base.marcas || [])) : [], drawing: null, vp: base?.id || null };
  view.classList.add('redlining'); $('redTools').hidden = false; controls.enabled = false; redraw2d();
  status(base ? `Marcação do ponto de vista "${base.nome}"` : 'Marcação: desenhe sobre a vista e salve como ponto de vista');
}
function endRedline() { redl = null; view.classList.remove('redlining'); $('redTools').hidden = true; $('redTxt').hidden = true; controls.enabled = true; redraw2d(); }
document.querySelectorAll('[data-rt]').forEach(b => b.onclick = () => { if (!redl) return; redl.tool = b.dataset.rt; document.querySelectorAll('[data-rt]').forEach(x => x.classList.toggle('on', x === b)); });
const relPt = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
$('redl').addEventListener('pointerdown', e => {
  if (!redl) return; e.preventDefault();
  const p = relPt(e), cor = $('redCor').value;
  if (redl.tool === 'texto') {
    const r = view.getBoundingClientRect(), t = $('redTxt');
    t.hidden = false; t.value = ''; t.style.left = (e.clientX - r.left) + 'px'; t.style.top = (e.clientY - r.top - 16) + 'px'; t.dataset.p = JSON.stringify(p); t.style.color = cor; t.focus(); setTimeout(() => t.focus(), 0); return;
  }
  redl.drawing = { tipo: redl.tool, cor, pts: [p] }; $('redl').setPointerCapture(e.pointerId);
});
$('redl').addEventListener('pointermove', e => {
  if (!redl?.drawing) return; const p = relPt(e);
  if (redl.drawing.tipo === 'livre') redl.drawing.pts.push(p); else redl.drawing.pts[1] = p;
  redraw2d();
});
$('redl').addEventListener('pointerup', () => { if (!redl?.drawing) return; if (redl.drawing.pts.length > 1) redl.marks.push(redl.drawing); redl.drawing = null; redraw2d(); });
function commitTxt() {
  const t = $('redTxt'); if (t.hidden) return;
  const v = t.value.trim(); t.hidden = true;
  if (v && redl) { redl.marks.push({ tipo: 'texto', cor: $('redCor').value, pts: [JSON.parse(t.dataset.p)], texto: v }); redraw2d(); }
}
$('redTxt').addEventListener('keydown', e => { if (e.key === 'Escape') { $('redTxt').value = ''; $('redTxt').hidden = true; } else if (e.key === 'Enter') commitTxt(); });
$('redTxt').addEventListener('blur', commitTxt);
$('redUndo').onclick = () => { if (redl?.marks.length) { redl.marks.pop(); redraw2d(); } };
$('redClear').onclick = () => { if (redl) { redl.marks = []; redraw2d(); } };
$('redExit').onclick = endRedline;
$('redSave').onclick = () => {
  if (!redl) return;
  let v = redl.vp && vpById(redl.vp);
  if (v) { v.marcas = redl.marks; v.thumb = vpThumb(v.marcas); v.alterado = new Date().toISOString(); }
  else v = newVp(redl.marks);
  saveVps(); vpSel = vpShown = v.id; endRedline(); renderVps(); status(`Ponto de vista "${v.nome}" salvo com ${v.marcas.length} marca(s)`);
};
// imagem do ponto de vista (render + marcas)
function vpImage(marks, w, h, q = 0.85) {
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
  drawComposite(c, w, h); drawMarks(c, w, h, marks || []);
  renderer.setPixelRatio(pr); resize(); paint();
  return cv;
}
function vpThumb(marks) {
  const r = view.getBoundingClientRect(), w = 320, h = Math.round(320 * r.height / Math.max(1, r.width));
  return vpImage(marks, w, h).toDataURL('image/jpeg', 0.72);
}
function newVp(marks = []) {
  const r = view.getBoundingClientRect();
  const v = {
    id: 'vp' + Date.now().toString(36), nome: `Ponto de vista ${vps.length + 1}`, criado: new Date().toISOString(),
    cam: { p: camera.position.toArray(), alvo: controls.target.toArray() }, aspecto: r.width / Math.max(1, r.height),
    data: cur || null, modo: simMode, ocultas: [...hidden].map(keyOf), isoladas: isolated ? [...isolated].map(keyOf) : null,
    marcas: marks, comentarios: []
  };
  v.thumb = vpThumb(marks); vps.push(v); return v;
}
function goVp(id) {
  const v = vpById(id); if (!v) return;
  if (v.modo && v.modo !== simMode && VISTAS[v.modo] && modeOk(v.modo)) { simMode = v.modo; $('simMode').value = v.modo; relink(); updLegend(); }
  if (v.data && t1 > t0) setCur(v.data);
  if (v.ocultas) { const m = elByKey(); hidden = new Set(v.ocultas.map(k => m.get(k)).filter(Boolean)); isolated = v.isoladas ? new Set(v.isoladas.map(k => m.get(k)).filter(Boolean)) : null; }
  camera.position.fromArray(v.cam.p); controls.target.fromArray(v.cam.alvo); controls.update();
  vpSel = vpShown = id; paint(); redraw2d(); renderVps();
}
function renderVps() {
  if (bottomTab !== 'vp') return;
  $('vsum').textContent = vps.length ? `${vps.length} ponto(s) de vista · ${vps.reduce((a, v) => a + (v.comentarios?.length || 0), 0)} comentário(s)` : '';
  $('vpList').innerHTML = vps.length ? vps.map(v => `<button class="vpc ${v.id === vpSel ? 'sel' : ''}" data-vp="${v.id}"><img src="${v.thumb || ''}" alt=""><div><b>${esc(v.nome)}</b><small>${v.data ? fmt(new Date(v.data)) + ' · ' : ''}${v.marcas?.length || 0} marca(s) · ${v.comentarios?.length || 0} coment.</small></div></button>`).join('')
    : '<p class="vazio" style="grid-column:1/-1">Enquadre a vista e clique em “Salvar a vista atual”. O ponto de vista guarda a câmera, a data da simulação e as peças ocultas. Use Marcação para desenhar setas, nuvens e textos por cima, e escreva comentários ao lado.</p>';
  const v = vpById(vpSel);
  if (!v) { $('vpDet').innerHTML = '<p class="vazio">Escolha um ponto de vista.</p>'; return; }
  $('vpDet').innerHTML = `<label>Nome <input id="vpNome" value="${esc(v.nome)}"></label>
    <p style="margin:6px 0;color:var(--suave);font-size:12px">${v.data ? 'Data da simulação ' + fmt(new Date(v.data)) + ' · ' : ''}${esc(VISTAS[v.modo] || '')} · criado em ${new Date(v.criado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
    <div class="acts"><button class="pri" data-va="ir">Ir para</button><button data-va="marcar">Marcação</button><button data-va="atual">Atualizar com a vista atual</button><button data-va="del">Excluir</button></div>
    <h4 style="margin:12px 0 4px;color:var(--grafite)">Comentários</h4>
    ${(v.comentarios || []).map((c, i) => `<div class="vpcom"><button data-vcd="${i}" title="Excluir comentário">×</button>${esc(c.texto)}<small>${esc(c.autor || '')} · ${new Date(c.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></div>`).join('') || '<p class="vazio" style="margin:4px 0">Nenhum comentário.</p>'}
    <label>Seu nome <input id="vpAutor" value="${esc(localStorage.getItem('p4d-autor') || '')}"></label>
    <label>Comentário <textarea id="vpCom" rows="3" placeholder="ex.: confirmar com a montagem o acesso do guindaste"></textarea></label>
    <div class="acts"><button class="pri" data-va="com">Adicionar comentário</button></div>`;
}
$('vpList').addEventListener('click', e => { const b = e.target.closest('[data-vp]'); if (b) goVp(b.dataset.vp); });
$('vpDet').addEventListener('input', e => { const v = vpById(vpSel); if (v && e.target.id === 'vpNome') { v.nome = e.target.value || 'Sem nome'; saveVps(); const c = $('vpList').querySelector(`[data-vp="${v.id}"] b`); if (c) c.textContent = v.nome; } });
$('vpDet').addEventListener('click', e => {
  const v = vpById(vpSel); if (!v) return;
  const d = e.target.closest('[data-vcd]'); if (d) { v.comentarios.splice(+d.dataset.vcd, 1); saveVps(); renderVps(); return; }
  const a = e.target.closest('[data-va]')?.dataset.va; if (!a) return;
  if (a === 'ir') goVp(v.id);
  else if (a === 'marcar') { goVp(v.id); startRedline(); }
  else if (a === 'atual') { const r = view.getBoundingClientRect(); Object.assign(v, { cam: { p: camera.position.toArray(), alvo: controls.target.toArray() }, aspecto: r.width / Math.max(1, r.height), data: cur || null, modo: simMode, ocultas: [...hidden].map(keyOf), isoladas: isolated ? [...isolated].map(keyOf) : null, marcas: [] }); v.thumb = vpThumb([]); saveVps(); vpShown = v.id; redraw2d(); renderVps(); status('Ponto de vista atualizado (as marcas antigas saíram, pois o enquadramento mudou)'); }
  else if (a === 'del') {
    const b = e.target.closest('button'); if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Confirmar exclusão'; return; }
    vps = vps.filter(x => x !== v); vpSel = vps[0]?.id || null; if (vpShown === v.id) vpShown = null; saveVps(); redraw2d(); renderVps();
  } else if (a === 'com') {
    const t = $('vpCom').value.trim(); if (!t) return; const autor = $('vpAutor').value.trim(); localStorage.setItem('p4d-autor', autor);
    (v.comentarios ||= []).push({ texto: t, autor, quando: new Date().toISOString() }); saveVps(); renderVps();
  }
});
async function vpPdf() {
  if (!vps.length) { status('Nenhum ponto de vista salvo'); return; }
  status('Gerando relatório dos pontos de vista…'); await tick();
  const P = new Pdf(842, 595), M0 = 28, R = 842 - 28, mag = '#EC008B', gr = '#4D4D4F', su = '#6D6E71', logo = logoJpeg();
  const keep = { p: camera.position.clone(), t: controls.target.clone(), cur, hidden, isolated, simMode, vpShown };
  vps.forEach((v, i) => {
    if (i) P.page();
    if (logo) P.image(logo.jpg, logo.w, logo.h, M0, 16, 38 * logo.w / logo.h, 38);
    const x = M0 + (logo ? 38 * logo.w / logo.h + 14 : 0);
    P.text(x, 32, `Pontos de vista · ${v.nome}`, { size: 15, bold: true, color: gr, maxW: R - x });
    P.text(x, 48, `${xer?.project || loaded.schedule?.name || ''}${v.data ? ' · data da simulação ' + dd(new Date(v.data)) : ''} · ${VISTAS[v.modo] || ''}`, { size: 9, color: su, maxW: R - x });
    P.rect(M0, 60, R - M0, 2.5, mag);
    goVp(v.id);
    const asp = v.aspecto || 4 / 3, wide = asp > 1.6; // vista larga: imagem na largura da página e comentários embaixo
    const iw = wide ? Math.min(R - M0, 330 * asp) : Math.min(540, 440 * asp), ih = iw / asp;
    const cv = vpImage(v.marcas, Math.round(iw * 2.4), Math.round(ih * 2.4)), jp = canvasJpeg(cv);
    P.image(jp, cv.width, cv.height, M0, 76, iw, ih); P.rect(M0, 76, iw, ih, null, '#e3e3e6');
    const kx = wide ? M0 + 8 : M0 + iw + 22; let y = wide ? 76 + ih + 22 : 84;
    P.text(kx, y, 'COMENTÁRIOS', { size: 8, bold: true, color: su }); y += 16;
    if (!v.comentarios?.length) P.text(kx, y, 'Nenhum comentário.', { size: 9.5, color: su });
    for (const c of v.comentarios || []) {
      if (y > 552) break;
      P.rect(kx - 8, y - 10, 3, 30, mag);
      // quebra o texto em linhas
      const words = c.texto.split(/\s+/); let line = '', lines = [];
      for (const w of words) { const t = line ? line + ' ' + w : w; if (textWidth(t, 9.5) > R - kx) { lines.push(line); line = w; } else line = t; }
      if (line) lines.push(line);
      for (const l of lines.slice(0, 8)) { P.text(kx, y, l, { size: 9.5, color: '#111111' }); y += 12; }
      P.text(kx, y, `${c.autor || ''} · ${new Date(c.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`, { size: 7.5, color: su }); y += 18;
    }
  });
  camera.position.copy(keep.p); controls.target.copy(keep.t); controls.update(); hidden = keep.hidden; isolated = keep.isolated; if (simMode !== keep.simMode) { simMode = keep.simMode; $('simMode').value = simMode; relink(); updLegend(); } if (keep.cur && t1 > t0) setCur(keep.cur); vpShown = keep.vpShown; paint(); redraw2d();
  const n = P.pages.length, gen = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  P.pages.forEach((pg, i) => { P.cur = pg; P.line(M0, 572, R, 572, '#e3e3e6'); P.text(M0, 584, `FV Planner 4D · Future Vision Project Control · gerado em ${gen}`, { size: 7.5, color: su }); P.text(R, 584, `página ${i + 1} de ${n}`, { size: 7.5, color: su, align: 'right' }); });
  try { const path = await saveBytes('pontos-de-vista.pdf', P.output(), 'Relatório PDF', ['pdf']); status(path ? `Relatório salvo: ${path.split(/[\\/]/).pop()} (${n} páginas)` : 'Cancelado'); } catch (err) { status('Erro ao salvar: ' + err.message); }
}
$('vpPdf').onclick = vpPdf;
// ---------- comparar revisões do modelo (como o Compare do Navisworks) ----------
const REV_CAT = { novo: ['Nova na revisão', '#16a34a'], removido: ['Removida', '#dc2626'], geo: ['Geometria mudou', '#f59e0b'], prop: ['Só propriedades mudaram', '#2563eb'], igual: ['Igual', '#9aa3b5'] };
const revMats = Object.fromEntries(Object.entries(REV_CAT).map(([k, [, c]]) => [k, k === 'igual' ? M.ghost : new THREE.MeshLambertMaterial({ color: c, transparent: k === 'removido', opacity: k === 'removido' ? 0.75 : 1 })]));
let rev = null, revShow = new Set(['novo', 'removido', 'geo', 'prop']), revRow = -1; // rev: { old, novo (nome do grupo), real (nome do arquivo), cat: Map el->cat, rows }
function revSig(e) { // assinatura da geometria: caixa no mundo (cm) e número de vértices
  const b = worldBox(e), m = elMpu(e) * 100, r = v => Math.round(v * m);
  let nv = 0; for (const x of e.meshes) nv += x.geometry?.attributes?.position?.count || 0;
  return { box: b, k: [r(b.min.x), r(b.min.y), r(b.min.z), r(b.max.x), r(b.max.y), r(b.max.z)].join(','), nv };
}
const propDiff = (a, b) => { const out = [], ks = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]); for (const k of ks) if (!k.startsWith('_') && String(a?.[k] ?? '') !== String(b?.[k] ?? '')) out.push(k); return out; };
async function startCompare(file) {
  const old = $('revOld').value; if (!old) { status('Abra um modelo antes'); return; }
  if (rev) dropRevision(true);
  const tag = file.name === old ? `${file.name} (revisão)` : file.name;
  if (files.includes(tag)) { status(`${file.name} já está aberto`); return; }
  const view0 = { root: root.position.clone(), cam: camera.position.clone(), tgt: controls.target.clone(), near: camera.near, far: camera.far };
  const f2 = { name: tag, path: file.path || null, size: file.size || 0, arrayBuffer: () => file.arrayBuffer() };
  excl.copiar(old, tag); // o que foi excluído do modelo atual não aparece como novidade na revisão
  try { await (/\.ifc$/i.test(file.name) ? loadIfc(f2) : loadModelFbx(f2)); }
  catch (err) { excl.esquecer(tag); status(`Erro ao ler ${file.name}: ${err.message}`); return; }
  root.position.copy(view0.root); root.updateMatrixWorld(true); camera.position.copy(view0.cam); controls.target.copy(view0.tgt);
  camera.near = view0.near; camera.far = view0.far; camera.updateProjectionMatrix(); controls.update();
  status('Comparando…'); await tick();
  const A = elements.filter(e => e.file === old), B = elements.filter(e => e.file === tag);
  const keyed = L => { const n = new Map(); return new Map(L.map(e => { const k = keyOf(e), i = n.get(k) || 0; n.set(k, i + 1); return [i ? k + '#' + i : k, e]; })); }; // peças repetidas (mesmo nome e caminho) casam pela ordem
  const mA = keyed(A), mB = keyed(B);
  const cat = new Map(), rows = [];
  for (const [k, b] of mB) {
    const a = mA.get(k);
    if (!a) { cat.set(b, 'novo'); rows.push({ cat: 'novo', el: b, k }); continue; }
    const sa = revSig(a), sb = revSig(b), pd = propDiff(a.props, b.props);
    if (sa.k !== sb.k || sa.nv !== sb.nv) {
      const ca = sa.box.getCenter(new THREE.Vector3()), cb = sb.box.getCenter(new THREE.Vector3()), d = ca.distanceTo(cb) * elMpu(b);
      cat.set(b, 'geo'); cat.set(a, 'old'); rows.push({ cat: 'geo', el: b, a, k, txt: (d > 0.005 ? `deslocou ${d.toFixed(2).replace('.', ',')} m` : 'forma ou tamanho mudou') + (pd.length ? ` · ${pd.length} propriedade(s): ${pd.slice(0, 4).join(', ')}` : '') });
    } else if (pd.length) { cat.set(b, 'prop'); cat.set(a, 'old'); rows.push({ cat: 'prop', el: b, a, k, txt: pd.slice(0, 6).map(p => `${p}: ${a.props?.[p] ?? '—'} → ${b.props?.[p] ?? '—'}`).join(' · ') }); }
    else { cat.set(b, 'igual'); cat.set(a, 'old'); rows.push({ cat: 'igual', el: b, a, k }); }
  }
  for (const [k, a] of mA) if (!mB.has(k)) { cat.set(a, 'removido'); rows.push({ cat: 'removido', el: a, k }); }
  rev = { old, novo: tag, real: file.name, path: file.path || null, cat, rows };
  revRow = -1; selected = new Set(); relink(); paint(); renderRev(); updLegend();
  const n = c => rows.filter(r => r.cat === c).length;
  status(`${old} × ${file.name}: ${n('novo')} nova(s), ${n('removido')} removida(s), ${n('geo')} com geometria alterada, ${n('prop')} só com propriedades alteradas, ${n('igual')} iguais`);
}
function dropRevision(silent) {
  if (!rev) return;
  excl.soltar(rev.novo); excl.esquecer(rev.novo); salvarExcl();
  const g = root.children.find(c => c.name === rev.novo); if (g) { root.remove(g); g.traverse(o => o.geometry?.dispose()); }
  elements = elements.filter(e => e.file !== rev.novo); files = files.filter(f => f !== rev.novo);
  selected = new Set(); rev = null; relink(); paint(); updLegend(); if (!silent) { renderRev(); status('Revisão descartada'); }
}
function useRevision() { // a revisão passa a ser o modelo: tira o antigo e segue como no Substituir modelo
  if (!rev) return;
  const { old, novo, real, path } = rev, oldEls = elements.filter(e => e.file === old), oldKeys = new Set(oldEls.map(keyOf));
  const hidKeys = new Set([...hidden].filter(e => e.file === old).map(keyOf));
  const g = root.children.find(c => c.name === old); if (g) { root.remove(g); g.traverse(o => o.geometry?.dispose()); }
  elements = elements.filter(e => e.file !== old); files = files.filter(f => f !== old);
  const gn = root.children.find(c => c.name === novo); if (gn) gn.name = real;
  for (const e of elements) if (e.file === novo) e.file = real;
  files = files.map(f => f === novo ? real : f);
  excl.soltar(old); excl.esquecer(old); excl.renomear(novo, real); salvarExcl();
  const i = loaded.models.findIndex(m => m.name === old), ref = { name: real, path };
  i >= 0 ? loaded.models[i] = ref : loaded.models.push(ref);
  if (old !== real) replacedFrom.set(old, real);
  hidden = new Set([...hidden].filter(e => e.file !== old)); isolated = null; selected = new Set();
  const newEls = elements.filter(e => e.file === real), newKeys = new Set(newEls.map(keyOf));
  for (const e of newEls) if (hidKeys.has(keyOf(e))) hidden.add(e);
  for (const k of newKeys) if (manualInfo.has(k)) manualInfo.get(k)[2] = real;
  jset('p4d-manual-info-v1', [...manualInfo]);
  lastReport = { old, now: real, total: newEls.length, kept: newEls.filter(e => oldKeys.has(keyOf(e))).length, added: newEls.filter(e => !oldKeys.has(keyOf(e))), removed: [...oldKeys].filter(k => !newKeys.has(k)).length, keptManual: newEls.filter(e => manual.has(keyOf(e))).length };
  rev = null; relink(); paint(); showInfo(); updLegend(); renderRev(); openConcil();
  status(`${old} substituído por ${real}`);
}
function renderRev() {
  if (bottomTab !== 'rev') return;
  const cur0 = $('revOld').value;
  $('revOld').innerHTML = files.filter(f => f !== rev?.novo && !root.children.find(c => c.name === f)?.userData.obj && !f.startsWith('obj:')).map(f => `<option ${f === (rev?.old || cur0) ? 'selected' : ''}>${esc(f)}</option>`).join('') || '<option value="">(nenhum modelo aberto)</option>';
  $('revOld').disabled = !!rev; $('revUse').disabled = $('revDrop').disabled = $('revXls').disabled = !rev;
  const n = c => rev ? rev.rows.filter(r => r.cat === c).length : 0;
  $('revCats').innerHTML = Object.entries(REV_CAT).map(([k, [t, c]]) => `<label><input type="checkbox" data-rc="${k}" ${revShow.has(k) ? 'checked' : ''}><i style="background:${c}"></i>${t}${rev ? ' ' + n(k) : ''}</label>`).join('');
  if (!rev) { $('rtab').innerHTML = '<p class="vazio">Escolha o modelo aberto e clique em “Comparar com a revisão…” para abrir a nova versão do FBX ou IFC ao lado. As peças são casadas pelo GUID (ou tag, nome e caminho) e pintadas: verde = nova, vermelho = removida, laranja = geometria mudou, azul = só propriedades mudaram. Depois você usa a revisão (substitui o modelo mantendo os vínculos) ou descarta.</p>'; $('rsum').textContent = ''; return; }
  $('rsum').textContent = `${rev.old} × ${rev.real}`;
  const list = rev.rows.map((r, i) => ({ r, i })).filter(({ r }) => revShow.has(r.cat)), MAX = 2000;
  $('rtab').innerHTML = '<table><thead><tr><th>Situação</th><th>Tag</th><th>Peça</th><th>O que mudou</th><th>Atividade</th></tr></thead><tbody>' +
    list.slice(0, MAX).map(({ r, i }) => `<tr data-i="${i}" class="${i === revRow ? 'sel' : ''}"><td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${REV_CAT[r.cat][1]}"></i> ${REV_CAT[r.cat][0]}</td><td>${esc(r.el.info.tag || '')}</td><td>${esc(r.el.info.name || '')}</td><td>${esc(r.txt || '')}</td><td>${esc((r.el.task || r.a?.task)?.code || '')}</td></tr>`).join('') + '</tbody></table>' +
    (list.length > MAX ? `<p class="vazio">Mostrando ${MAX} de ${list.length}.</p>` : '');
}
$('revCats').addEventListener('change', e => { const k = e.target.dataset.rc; if (!k) return; e.target.checked ? revShow.add(k) : revShow.delete(k); paint(); renderRev(); });
$('rtab').addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (!tr || !rev) return; const r = rev.rows[revRow = +tr.dataset.i]; selected = new Set([r.el]); fitSel(); selected = new Set(); highlightRev = r.el; paint(); renderRev(); });
let highlightRev = null;
$('revPick').onclick = async () => { if (isDesktop) { const [f] = await pickFiles('Escolher a revisão do modelo', 'Modelos 3D', ['fbx', 'ifc'], false); if (f) startCompare(f); } else $('fRev').click(); };
$('fRev').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) startCompare(f); };
$('revUse').onclick = useRevision; $('revDrop').onclick = () => dropRevision();
$('revXls').onclick = async () => {
  if (!rev) return;
  const sheet = { name: 'Comparação', cols: [{ h: 'Situação', w: 22 }, { h: 'Tag', w: 16 }, { h: 'Peça', w: 40 }, { h: 'GUID', w: 26 }, { h: 'O que mudou', w: 60 }, { h: 'Atividade', w: 18 }], rows: rev.rows.map(r => [REV_CAT[r.cat][0], r.el.info.tag || '', r.el.info.name || '', r.el.info.guid || '', r.txt || '', (r.el.task || r.a?.task)?.code || '']) };
  try { const path = await saveBytes(`comparacao-${rev.old.replace(/\.[^.]+$/, '')}.xlsx`, writeXlsx([sheet]), 'Planilha Excel', ['xlsx']); status(path ? 'Planilha salva: ' + path.split(/[\\/]/).pop() : 'Cancelado'); } catch (err) { status('Erro ao salvar: ' + err.message); }
};
// material da comparação (chamado na pintura): null = não mexe
function revMat(el) {
  const c = rev.cat.get(el);
  if (c === 'old') return [null, false]; // versão antiga de peça que continua: some (a nova aparece)
  if (!c) return null;
  if (el === highlightRev) return [M.sel, true];
  if (!revShow.has(c)) return c === 'removido' ? [null, false] : [M.ghost, true];
  return [revMats[c], true];
}
// ---------- caminhar pelo modelo (como o Walk do Navisworks): gravidade, colisão e boneco ----------
THREE.Mesh.prototype.raycast = acceleratedRaycast; // raios rápidos com BVH (as malhas ganham BVH ao caminhar ou nas interferências)
let walk = null; // { yaw, pitch, pos (olho), vy, keys, last, mpu }
const wRay = new THREE.Raycaster(), _wv = new THREE.Vector3(), _wd = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
let avatar = null;
function makeAvatar(u) { // boneco de 1,75 m (u = unidades do mundo por metro)
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: 0xEC008B }), mat2 = new THREE.MeshLambertMaterial({ color: 0x4D4D4F });
  const add = (geo, m, y, x = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x * u, y * u, 0); o.raycast = () => {}; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.17 * u, 0.15 * u, 0.62 * u, 16), mat, 1.12); // tronco
  add(new THREE.SphereGeometry(0.12 * u, 16, 12), mat2, 1.62); // cabeça
  add(new THREE.CylinderGeometry(0.2 * u, 0.2 * u, 0.06 * u, 16), new THREE.MeshLambertMaterial({ color: 0xffd400 }), 1.74); // capacete
  add(new THREE.CylinderGeometry(0.07 * u, 0.06 * u, 0.82 * u, 10), mat2, 0.41, -0.09); add(new THREE.CylinderGeometry(0.07 * u, 0.06 * u, 0.82 * u, 10), mat2, 0.41, 0.09); // pernas
  add(new THREE.CylinderGeometry(0.05 * u, 0.045 * u, 0.6 * u, 10), mat, 1.12, -0.23); add(new THREE.CylinderGeometry(0.05 * u, 0.045 * u, 0.6 * u, 10), mat, 1.12, 0.23); // braços
  g.traverse(o => { o.renderOrder = 2; });
  return g;
}
function walkTargets() { const out = []; for (const g of root.children) g.traverse(o => { if (o.isMesh && o.visible && o.material !== M.ghost && o.material?.opacity !== 0) out.push(o); }); return out; }
async function startWalk() {
  if (!elements.length) { status('Abra um modelo antes'); return; }
  status('Preparando a caminhada (índice espacial das peças)…'); await tick();
  let n = 0; for (const g of root.children) g.traverse(o => { if (o.isMesh && o.geometry?.attributes?.position && !o.geometry.boundsTree) { o.geometry.boundsTree = new MeshBVH(o.geometry, { indirect: true }); n++; } });
  const mpu = elMpu(elements[0]) || 1, u = 1 / mpu, dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const yaw = Math.atan2(-dir.x, -dir.z);
  // começa no ponto que a câmera está mirando, no chão
  const tg = controls.target.clone(); root.updateMatrixWorld(true); let floor = coreBox ? root.localToWorld(coreBox.min.clone()).y : tg.y;
  wRay.set(new THREE.Vector3(tg.x, floor + 1.2 * u, tg.z), DOWN); wRay.far = 3 * u; // no nível do chão da obra
  const h = wRay.intersectObjects(walkTargets(), false)[0]; if (h) floor = h.point.y;
  walk = { yaw, pitch: 0, pos: new THREE.Vector3(tg.x, floor + 1.7 * u, tg.z), vy: 0, keys: new Set(), last: performance.now(), u, keep: { p: camera.position.clone(), t: controls.target.clone(), near: camera.near } };
  controls.enabled = false; camera.near = Math.max(0.05 * u, 1e-3); camera.updateProjectionMatrix();
  view.classList.add('walking'); $('walkBar').hidden = false; $('walkBtn').classList.add('on');
  if (!avatar) { avatar = makeAvatar(u); scene.add(avatar); } avatar.visible = $('wAv').checked;
  status(`Caminhando · ${n} malhas preparadas`); dirty = true;
}
function endWalk() {
  if (!walk) return;
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  controls.target.copy(camera.position).addScaledVector(d, 5 * walk.u);
  camera.near = walk.keep.near; camera.updateProjectionMatrix();
  walk = null; controls.enabled = true; controls.update();
  view.classList.remove('walking'); $('walkBar').hidden = true; $('walkBtn').classList.remove('on'); if (avatar) avatar.visible = false; dirty = true; status('Caminhada encerrada');
}
// um passo da caminhada (chamado no laço de desenho)
function walkStep(now) {
  const w = walk, dt = Math.min(0.1, (now - w.last) / 1000); w.last = now;
  const u = w.u, k = w.keys, run = k.has('shift') ? 2.5 : 1, sp = +$('wVel').value * run * u * dt;
  const fw = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
  const sd = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
  const grav = $('wGrav').checked, col = $('wCol').checked;
  const targets = (fw || sd || grav) ? walkTargets() : null;
  if (fw || sd) {
    _wd.set(-Math.sin(w.yaw) * fw + Math.cos(w.yaw) * sd, 0, -Math.cos(w.yaw) * fw - Math.sin(w.yaw) * sd).normalize();
    let step = sp;
    if (col) { // colisão: raios na altura do joelho e do peito
      for (const hgt of [0.5, 1.3]) {
        wRay.set(_wv.copy(w.pos).setY(w.pos.y - (1.7 - hgt) * u), _wd); wRay.far = step + 0.3 * u;
        const h = wRay.intersectObjects(targets, false)[0]; if (h) step = Math.min(step, Math.max(0, h.distance - 0.3 * u));
      }
    }
    w.pos.addScaledVector(_wd, step);
  }
  if (!grav) { const up = (k.has('e') || k.has('pageup') ? 1 : 0) - (k.has('q') || k.has('pagedown') ? 1 : 0); w.pos.y += up * sp; w.vy = 0; }
  else { // gravidade: cai até o piso; sobe degraus de até 0,45 m
    wRay.set(_wv.copy(w.pos).setY(w.pos.y - 1.25 * u), DOWN); wRay.far = 200 * u;
    const h = targets.length ? wRay.intersectObjects(targets, false)[0] : null;
    const gnd = coreBox ? coreBox.min.y + root.position.y : -Infinity, floor = h ? h.point.y : Math.max(gnd, w.pos.y - 1.7 * u - 50 * u), eye = floor + 1.7 * u;
    if (w.pos.y > eye + 0.01 * u) { w.vy -= 9.8 * u * dt; w.pos.y = Math.max(eye, w.pos.y + w.vy * dt); } else { w.pos.y = eye; w.vy = 0; }
  }
  // câmera: primeira pessoa no olho, ou atrás do boneco
  const look = new THREE.Vector3(-Math.sin(w.yaw) * Math.cos(w.pitch), Math.sin(w.pitch), -Math.cos(w.yaw) * Math.cos(w.pitch));
  if ($('wAv').checked && avatar) {
    avatar.visible = true; avatar.position.set(w.pos.x, w.pos.y - 1.7 * u, w.pos.z); avatar.rotation.y = w.yaw;
    camera.position.copy(w.pos).addScaledVector(look, -3.2 * u).add(new THREE.Vector3(0, 0.6 * u, 0));
    camera.lookAt(_wv.copy(w.pos).addScaledVector(look, 2 * u));
  } else { if (avatar) avatar.visible = false; camera.position.copy(w.pos); camera.lookAt(_wv.copy(w.pos).add(look)); }
  dirty = true;
}
addEventListener('keydown', e => {
  if (!walk || e.target.matches('input,select,textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { endWalk(); e.stopImmediatePropagation(); return; }
  if (['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'pageup', 'pagedown'].includes(k)) { walk.keys.add(k); e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
addEventListener('keyup', e => { if (walk) walk.keys.delete(e.key.toLowerCase()); }, true);
addEventListener('blur', () => walk?.keys.clear());
let wDrag = null;
view.addEventListener('pointerdown', e => { if (!walk || e.button !== 0 || e.target.closest('#walkBar')) return; wDrag = { x: e.clientX, y: e.clientY, yaw: walk.yaw, pitch: walk.pitch }; view.setPointerCapture(e.pointerId); e.stopImmediatePropagation(); }, true);
view.addEventListener('pointermove', e => { if (!walk || !wDrag) return; walk.yaw = wDrag.yaw - (e.clientX - wDrag.x) * 0.005; walk.pitch = Math.max(-1.4, Math.min(1.4, wDrag.pitch - (e.clientY - wDrag.y) * 0.005)); dirty = true; });
view.addEventListener('pointerup', () => { wDrag = null; });
$('walkExit').onclick = endWalk;
$('wAv').onchange = () => { dirty = true; };
// ---------- dados externos do Excel ligados às peças (como o Data Tools do Navisworks) ----------
let extData = jget('p4d-ext-v1', []), extVer = 0, extTmp = null; // [{ id, nome, arquivo, campo, cols, linhas: { chave: [valores] }, chaveCol }]
const saveExt = () => { try { jset('p4d-ext-v1', extData); } catch { status('Dados externos grandes demais para guardar no navegador: salve o projeto (.p4d)'); } };
const extNorm = v => String(v ?? '').trim().toLowerCase();
const extKeyOf = (e, campo) => campo === '@tag' ? e.info?.tag : campo === '@guid' ? e.info?.guid : campo === '@name' ? e.info?.name : e.props?.[campo.replace(/^p:/, '')];
function applyExt() { // põe (ou tira) as colunas das planilhas nas propriedades das peças
  for (const e of elements) {
    if (e._extKeys) { for (const k of e._extKeys) delete e.props[k]; e._extKeys = null; }
    for (const src of extData) {
      const row = src.linhas[extNorm(extKeyOf(e, src.campo))]; if (!row) continue;
      e.props ||= {}; e._extKeys ||= [];
      src.cols.forEach((c, j) => { if (j === src.chaveCol || !c) return; const k = `${src.nome} - ${c}`; e.props[k] = row[j]; e._extKeys.push(k); });
    }
  }
  extVer++;
}
function extCount(src) { let n = 0; for (const e of elements) if (src.linhas[extNorm(extKeyOf(e, src.campo))]) n++; return n; }
function openExt() { extTmp = null; $('extForm').hidden = true; renderExt(); if (!$('extDlg').open) $('extDlg').showModal(); }
function renderExt() {
  $('extList').innerHTML = extData.length ? extData.map((s, i) => `<div class="cpv"><span title="${esc(s.arquivo)}"><b>${esc(s.nome)}</b> · ${esc(s.arquivo)} · ${Object.keys(s.linhas).length} linhas · chave ${esc(s.cols[s.chaveCol] || '')} = ${esc(s.campo === '@tag' ? 'Tag' : s.campo === '@guid' ? 'GUID' : s.campo === '@name' ? 'Nome' : s.campo.replace(/^p:/, ''))}</span><small>${extCount(s)} peças</small><button type="button" data-xd="${i}" title="Desligar">×</button></div>`).join('') : '<p class="vazio">Nenhuma planilha ligada.</p>';
}
$('extList').addEventListener('click', e => { const i = e.target.dataset.xd; if (i == null) return; extData.splice(+i, 1); saveExt(); applyExt(); renderExt(); showInfo(); paint(); });
$('extPick').onclick = async () => { if (isDesktop) { const [f] = await pickFiles('Ligar planilha', 'Planilha', ['xlsx', 'csv'], false); if (f) readExt(f); } else $('fExt').click(); };
$('fExt').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readExt(f); };
async function readExt(file) {
  try {
    const buf = await file.arrayBuffer();
    let sheets;
    if (/\.xlsx$/i.test(file.name)) sheets = await readXlsx(buf);
    else { let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { txt = new TextDecoder('windows-1252').decode(buf); } sheets = [{ name: 'CSV', rows: readCsv(txt) }]; }
    extTmp = { arquivo: file.name, sheets };
    $('extAba').innerHTML = sheets.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('');
    $('extNome').value = file.name.replace(/\.[^.]+$/, '');
    const fl = [['@tag', 'Tag'], ['@guid', 'GUID'], ['@name', 'Nome da peça'], ...propNames(elements).filter(([k]) => !k.startsWith('@')).slice(0, 200).map(([k]) => ['p:' + k, k])];
    $('extCampo').innerHTML = fl.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    extSheet(); $('extForm').hidden = false;
  } catch (err) { status(`Erro ao ler ${file.name}: ${err.message}`); }
}
function extSheet() { // acha a linha do título (a primeira com 2 ou mais células) e sugere a coluna chave
  const rows = extTmp.sheets[+$('extAba').value].rows, hi = Math.max(0, rows.findIndex(r => r.filter(c => String(c).trim()).length >= 2));
  $('extHead').value = hi + 1; extHeadCols();
}
function extHeadCols() {
  const rows = extTmp.sheets[+$('extAba').value].rows, head = rows[(+$('extHead').value || 1) - 1] || [];
  $('extKey').innerHTML = head.map((c, i) => `<option value="${i}">${esc(String(c).trim() || 'coluna ' + (i + 1))}</option>`).join('');
  const k = head.findIndex(c => /tag|guid|c[oó]d|chave|id\b/i.test(String(c))); if (k >= 0) $('extKey').value = k;
  if (/guid/i.test(String(head[k] ?? ''))) $('extCampo').value = '@guid'; else if (/tag/i.test(String(head[k] ?? ''))) $('extCampo').value = '@tag';
  extPreview();
}
function extBuild() {
  const rows = extTmp.sheets[+$('extAba').value].rows, hi = (+$('extHead').value || 1) - 1, kc = +$('extKey').value;
  const cols = (rows[hi] || []).map((c, i) => String(c).trim() || `coluna ${i + 1}`), linhas = {};
  for (const r of rows.slice(hi + 1)) { const k = extNorm(r[kc]); if (k && !linhas[k]) linhas[k] = cols.map((_, j) => r[j] ?? ''); }
  return { id: 'x' + Date.now().toString(36), nome: $('extNome').value.trim() || extTmp.arquivo, arquivo: extTmp.arquivo, campo: $('extCampo').value, chaveCol: kc, cols, linhas };
}
function extPreview() {
  if (!extTmp) return; const src = extBuild(), keys = Object.keys(src.linhas), hit = new Set();
  let n = 0; for (const e of elements) { const k = extNorm(extKeyOf(e, src.campo)); if (src.linhas[k]) { n++; hit.add(k); } }
  $('extPrev').textContent = `${keys.length} linhas na planilha · ${hit.size} acharam peça · ${n} peças recebem ${src.cols.length - 1} propriedade(s)`;
}
$('extAba').onchange = extSheet; $('extHead').oninput = extHeadCols; $('extKey').onchange = extPreview; $('extCampo').onchange = extPreview;
$('extOk').onclick = () => { if (!extTmp) return; const s = extBuild(); extData.push(s); extTmp = null; saveExt(); applyExt(); $('extForm').hidden = true; renderExt(); showInfo(); paint(); status(`Planilha ${s.arquivo} ligada: ${extCount(s)} peças receberam os dados`); };
$('extCancel').onclick = () => { extTmp = null; $('extForm').hidden = true; };
$('extClose').onclick = () => $('extDlg').close();
// ---------- desenhos 2D (DXF, PDF, imagem): o "quase 4D" ----------
let plans2d = new Map(jget('p4d-2d-v1', [])); // arquivo -> { k: fator de escala, areas: [{ id, nome, pts: [[x, y]] }], escala }
const save2d = () => jset('p4d-2d-v1', [...plans2d]);
const M2D = {
  line: new THREE.MeshBasicMaterial({ color: 0x4d4d4f }), fill: new THREE.MeshBasicMaterial({ color: 0xe1e4ea }), hatch: new THREE.MeshBasicMaterial({ color: 0xc9ced8 }),
  area: new THREE.MeshBasicMaterial({ color: 0xec008b, transparent: true, opacity: 0.22, depthWrite: false }), areaLine: new THREE.MeshBasicMaterial({ color: 0xec008b })
};
const groups2d = () => root.children.filter(g => g.userData.flat2d);
const plan2dOf = g => { let p = plans2d.get(g.name); if (!p) { p = { k: 1, areas: [] }; plans2d.set(g.name, p); } return p; };
const innerScale = g => g.userData.plan.inner.scale.x; // metros por unidade do desenho
function decodeText(buf) { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); } }
async function rasterOf(file, buf) { // PDF (1ª página) ou imagem -> canvas + tamanho no papel
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import('pdfjs-dist');
    if (!pdfjs.GlobalWorkerOptions.workerPort) { const W = (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker&inline')).default; pdfjs.GlobalWorkerOptions.workerPort = new W(); }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise, page = await doc.getPage(1);
    const v1 = page.getViewport({ scale: 1 }), sc = Math.min(4096 / Math.max(v1.width, v1.height), 6), vp = page.getViewport({ scale: sc });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
    return { cv, wPaper: v1.width / 72 * 0.0254, hPaper: v1.height / 72 * 0.0254, pdf: true };
  }
  const img = await createImageBitmap(new Blob([buf]));
  const sc = Math.min(1, 4096 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return { cv, wPaper: img.width / 150 * 0.0254, hPaper: img.height / 150 * 0.0254, pdf: false }; // imagem: 150 dpi
}
function addPiece2d(g, nome, guid, props, meshes, a2 = 0) {
  const el = { info: null, meshes, file: g.name, props: { _generic: true, _name: nome, 'Item - Name': nome, 'Item - GUID': guid, 'Item - Source File': g.name, ...props }, path: guid, _a2: a2 };
  el.info = elementInfo(el.props);
  const bb = new THREE.Box3(); for (const m of meshes) { m.userData.orig = m.material; m.userData.el = el; m.name = nome; g.userData.plan.inner.add(m); if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox); }
  const sz = bb.getSize(new THREE.Vector3()); el._len2 = Math.max(sz.x, sz.y);
  qty2d(g, el); elements.push(el); return el;
}
function qty2d(g, el) { // quantidade de peça plana: área (m²) e maior dimensão (m) na escala atual
  const s = innerScale(g), a = Math.round(el._a2 * s * s * 100) / 100;
  if (el._a2) el.props['Área (m²)'] = a;
  el.qty = { vol: 0, area: el._a2 ? a : 0, len: el._len2 * s, h: 0, n: 1 };
}
function buildArea(g, a) {
  const P = g.userData.plan, z = P.zArea, loops = [a.pts], ms = [];
  const f = fillGeometry(loops, z, 0, 0); if (f) ms.push(new THREE.Mesh(f, M2D.area));
  const l = lineGeometry([{ pts: a.pts, closed: true }], P.lineW, z + P.lineW * 0.05, 0, 0); if (l) ms.push(new THREE.Mesh(l, M2D.areaLine));
  return addPiece2d(g, a.nome, `fv-area:${a.id}`, { 'AutoCAD - ElementType': 'ÁREA', 'Item - Layer': 'Áreas' }, ms, polyArea(a.pts));
}
function rescale2d(g) { for (const e of elements) if (e.file === g.name && e._len2 !== undefined) qty2d(g, e); qtyCache?.clear?.(); }
function rebuildAreas(g) {
  for (let i = elements.length - 1; i >= 0; i--) { const e = elements[i]; if (e.file === g.name && /^fv-area:/.test(e.path)) { for (const m of e.meshes) { m.removeFromParent(); m.geometry.dispose(); } elements.splice(i, 1); selected.delete(e); } }
  for (const a of plan2dOf(g).areas) buildArea(g, a);
}
async function load2d(file) {
  status(`Lendo ${file.name}…`); await tick();
  const buf = await file.arrayBuffer(), ref = unitRef(), stem = file.name.replace(/\.[^.]+$/, '');
  const G = new THREE.Group(); G.name = file.name; Object.assign(G.userData, { obj: true, flat2d: true, mpu: ref }); G.scale.setScalar(1 / ref);
  const I = new THREE.Group(); I.rotation.x = -Math.PI / 2; G.add(I);
  const st = plan2dOf(G); let P, n = 0;
  if (/\.dxf$/i.test(file.name)) {
    const d = parseDxf(decodeText(buf)), pieces = dxfPieces(d, stem);
    if (!pieces.length) throw new Error('nenhuma entidade desenhável no espaço do modelo');
    const ce = coreExtent(pieces), ox = (ce[0] + ce[2]) / 2, oy = (ce[1] + ce[3]) / 2, diag = Math.hypot(ce[2] - ce[0], ce[3] - ce[1]) || 1;
    const mpu = d.mpu || (diag > 3000 ? 0.001 : 1); // sem unidade no arquivo: desenho grande = milímetros
    P = { tipo: 'dxf', inner: I, lineW: diag * 0.002, zArea: diag * 4e-4, mpu, unidades: d.mpu ? '' : (mpu === 0.001 ? 'mm (estimado)' : 'm (estimado)') };
    G.userData.plan = P; I.scale.setScalar(mpu * (st.k || 1));
    const eps = diag * 1e-7, zl = diag * 2e-4;
    pieces.forEach((pc, i) => {
      const ms = [], z = Math.min(i, 1000) * eps;
      const fills = pc.geo.filter(gg => gg.fill);
      const hatch = fills.filter(gg => gg.hatch), solo = fills.filter(gg => !gg.hatch);
      const fg = [hatch.length && fillGeometry(hatch.map(gg => gg.pts), z, ox, oy), ...solo.map(gg => fillGeometry([gg.pts], z, ox, oy))].filter(Boolean);
      if (fg.length) ms.push(new THREE.Mesh(fg.length > 1 ? mergeGeometries(fg) : fg[0], hatch.length && !solo.length ? M2D.hatch : M2D.fill));
      const lg = lineGeometry(pc.geo, P.lineW, zl, ox, oy); if (lg) ms.push(new THREE.Mesh(lg, M2D.line));
      if (!ms.length) return;
      addPiece2d(G, pc.nome, pc.guid, { ...pc.props }, ms, pc.area || 0); n++;
    });
  } else {
    const r = await rasterOf(file, buf);
    if (st.escala == null) st.escala = 100; // 1:100 até calibrar
    const w = r.wPaper, h = r.hPaper; // em metros no papel; a escala 1:N fica no grupo interno
    const tex = new THREE.CanvasTexture(r.cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    bg.userData.bg = true; bg.name = file.name; I.add(bg);
    const diag = Math.hypot(w, h);
    P = { tipo: r.pdf ? 'pdf' : 'imagem', inner: I, lineW: diag * 0.0012, zArea: diag * 2e-4, w, h, bg };
    G.userData.plan = P; I.scale.setScalar(st.escala);
  }
  root.add(G); files.push(file.name);
  for (const a of st.areas) buildArea(G, a);
  const pl = placements.get(file.name);
  if (pl) applyPlace(G, pl);
  else if (coreBox) { const c = coreBox.getCenter(new THREE.Vector3()); G.position.set(c.x, coreBox.min.y - (coreBox.max.y - coreBox.min.y) * 0.002, c.z); savePlace(G); }
  if (!coreBox) fit(); else dirty = true;
  baseOf(G); save2d(); relink();
  status(`${file.name}: ${n ? n + ' peça(s) do desenho' : 'desenho de fundo'}${st.areas.length ? ', ' + st.areas.length + ' área(s)' : ''}${P.unidades ? ' · unidade ' + P.unidades : ''}`);
}
// clique no plano do desenho (também onde não há linha)
function planHit(g, ndc) {
  const I = g.userData.plan.inner; I.updateMatrixWorld(true);
  const n = new THREE.Vector3(0, 0, 1).transformDirection(I.matrixWorld), o = new THREE.Vector3().setFromMatrixPosition(I.matrixWorld);
  ray.setFromCamera(ndc, camera); const p = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new THREE.Vector3());
  if (!p) return null; const l = I.worldToLocal(p.clone()); return [l.x, l.y];
}
let draw2d = null; // { g, modo: 'area'|'escala', pts, line }
const d2dMat = new THREE.LineBasicMaterial({ color: 0xec008b, depthTest: false });
function pick2dGroup() {
  const gs = groups2d(); if (!gs.length) return null;
  const sel = [...selected][0]; const g = sel && objGroupOf(sel); return g?.userData.flat2d ? g : gs[gs.length - 1];
}
function start2d(modo) {
  const g = pick2dGroup(); if (!g) { status('Abra um desenho 2D antes (Arquivo › Desenho 2D)'); return; }
  end2d(); draw2d = { g, modo, pts: [], line: null }; view.classList.add('measuring');
  status(modo === 'area' ? `Desenhar área em ${g.name}: clique os cantos, duplo clique ou Enter fecha, Backspace desfaz, Esc cancela` : `Calibrar ${g.name}: clique dois pontos de distância conhecida`);
}
function end2d() { if (draw2d?.line) { scene.remove(draw2d.line); draw2d.line.geometry.dispose(); } draw2d = null; view.classList.remove('measuring'); dirty = true; }
function preview2d() {
  const D = draw2d; if (D.line) { scene.remove(D.line); D.line.geometry.dispose(); }
  const I = D.g.userData.plan.inner, z = D.g.userData.plan.zArea * 2;
  const pts = D.pts.map(([x, y]) => I.localToWorld(new THREE.Vector3(x, y, z)));
  if (D.modo === 'area' && pts.length > 2) pts.push(pts[0]);
  D.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), d2dMat); D.line.renderOrder = 10; scene.add(D.line); dirty = true;
}
function click2d(ndc) {
  const D = draw2d, p = planHit(D.g, ndc); if (!p) return;
  D.pts.push(p); preview2d();
  if (D.modo === 'escala' && D.pts.length === 2) {
    const s = innerScale(D.g), dm = Math.hypot(D.pts[1][0] - D.pts[0][0], D.pts[1][1] - D.pts[0][1]) * s;
    $('calInfo').textContent = `Distância medida no desenho com a escala atual: ${dm.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m.`;
    $('calVal').value = ''; $('calDlg').showModal(); $('calVal').focus(); $('calDlg').dataset.dm = dm;
  }
}
function finishArea() {
  const D = draw2d; if (!D || D.modo !== 'area') return;
  if (D.pts.length < 3) { status('A área precisa de pelo menos 3 pontos'); return; }
  const st = plan2dOf(D.g), id = Math.random().toString(36).slice(2, 9), a = { id, nome: `Área ${st.areas.length + 1}`, pts: D.pts.map(q => q.map(v => Math.round(v * 1e6) / 1e6)) };
  st.areas.push(a); save2d(); const g = D.g; end2d();
  const el = buildArea(g, a); relink(); select([el]);
  status(`${a.nome} criada (${el.props['Área (m²)'].toLocaleString('pt-BR')} m²). Ligue-a a uma atividade na aba Vínculo 4D ou renomeie em Áreas e desenhos`);
}
$('calOk').onclick = () => {
  const v = parseFloat(String($('calVal').value).replace(',', '.')), dm = +$('calDlg').dataset.dm; const g = draw2d?.g;
  $('calDlg').close(); if (!g || !(v > 0) || !(dm > 0)) { end2d(); return; }
  const st = plan2dOf(g), f = v / dm;
  if (g.userData.plan.tipo === 'dxf') st.k = (st.k || 1) * f; else st.escala = Math.round(st.escala * f * 1000) / 1000;
  g.userData.plan.inner.scale.multiplyScalar(f);
  rescale2d(g); save2d(); end2d(); relink();
  status(`${g.name}: escala corrigida (fator ${f.toLocaleString('pt-BR', { maximumFractionDigits: 4 })})`);
};
$('calCancel').onclick = () => { $('calDlg').close(); end2d(); };
$('calVal').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('calOk').click(); } });
renderer.domElement.addEventListener('dblclick', e => { if (draw2d?.modo === 'area') { e.stopPropagation(); draw2d.pts.pop(); finishArea(); } }, true);
window.addEventListener('keydown', e => {
  if (!draw2d || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'Enter') { e.preventDefault(); finishArea(); }
  else if (e.key === 'Backspace') { e.preventDefault(); draw2d.pts.pop(); preview2d(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end2d(); status('Desenho cancelado'); }
}, true);
function view2dTop() {
  const g = pick2dGroup(); if (!g) { status('Abra um desenho 2D antes (Arquivo › Desenho 2D)'); return; }
  g.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), s = Math.max(box.getSize(new THREE.Vector3()).length(), camera.near * 50);
  controls.target.copy(c); camera.position.set(c.x, c.y + s * 1.1, c.z + s * 0.001); controls.update(); dirty = true;
}
function render2dList() {
  const gs = groups2d(), box = $('p2dList');
  if (!gs.length) { box.innerHTML = '<p class="fprev">Nenhum desenho 2D aberto. Use Arquivo › Desenho 2D (DXF, PDF, PNG ou JPG).</p>'; return; }
  box.innerHTML = gs.map(g => {
    const P = g.userData.plan, st = plan2dOf(g), ne = elements.filter(e => e.file === g.name && !/^fv-area:/.test(e.path)).length;
    const esc2 = P.tipo === 'dxf' ? `unidade: ${P.mpu === 1 ? 'm' : P.mpu === 0.001 ? 'mm' : P.mpu === 0.01 ? 'cm' : P.mpu + ' m'}${P.unidades ? ' (estimada)' : ''}` : `escala 1:<input type="number" min="1" step="any" value="${st.escala}" data-esc="${esc(g.name)}" style="width:80px">`;
    return `<div class="cpi" style="display:block"><b>${esc(g.name)}</b> <span class="fprev">· ${P.tipo.toUpperCase()} · ${esc2}${ne ? ' · ' + ne + ' peça(s) do desenho' : ''}</span>
      ${st.areas.map(a => `<div class="inl2" style="align-items:center;margin-top:4px"><input value="${esc(a.nome)}" data-ren="${esc(g.name)}|${a.id}"><span class="fprev">${(polyArea(a.pts) * innerScale(g) ** 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m² <button data-delarea="${esc(g.name)}|${a.id}">Excluir</button></span></div>`).join('') || '<p class="fprev">Sem áreas desenhadas.</p>'}</div>`;
  }).join('');
}
$('p2dList').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.ren) { const [f, id] = t.dataset.ren.split('|'), st = plans2d.get(f), a = st?.areas.find(x => x.id === id); if (!a) return; a.nome = t.value.trim() || a.nome; save2d(); const g = root.children.find(x => x.name === f); if (g) { rebuildAreas(g); relink(); } }
  if (t.dataset.esc) { const st = plans2d.get(t.dataset.esc), v = +t.value; if (!st || !(v > 0)) return; const g = root.children.find(x => x.name === t.dataset.esc); st.escala = v; if (g) { g.userData.plan.inner.scale.setScalar(v); rescale2d(g); relink(); } save2d(); render2dList(); }
});
$('p2dList').addEventListener('click', e => {
  const d = e.target.dataset.delarea; if (!d) return; const [f, id] = d.split('|'), st = plans2d.get(f); if (!st) return;
  st.areas = st.areas.filter(a => a.id !== id); save2d(); const g = root.children.find(x => x.name === f); if (g) { rebuildAreas(g); relink(); } render2dList();
});
$('p2dClose').onclick = () => $('p2dDlg').close();
$('f2d').onchange = e => { handle(e.target.files); e.target.value = ''; };
if (isDesktop) $('f2d').onclick = async e => { e.preventDefault(); handle(await pickFiles('Abrir desenho 2D', 'Desenho 2D', ['dxf', 'pdf', 'png', 'jpg', 'jpeg'], true)); };
Object.assign(CMD, { open2d: () => $('f2d').click(), view2d: view2dTop, area2d: () => start2d('area'), scale2d: () => start2d('escala'), areas2d: () => { render2dList(); $('p2dDlg').showModal(); } });
// ---------- edição da lógica do cronograma (como no Synchro): atividades novas, excluídas, nomes, calendários e vínculos ----------
// As edições ficam por cima do arquivo (XER/XML): reabrir o cronograma reaplica tudo. Ficam no navegador e no projeto (.p4d "logica").
const LOGIC0 = () => ({ projeto: '', novas: [], removidas: [], nomes: {}, cals: {}, predAdd: [], predDel: [] });
let logic = { ...LOGIC0(), ...jget('p4d-logic-v1', {}) };
const saveLogic = () => jset('p4d-logic-v1', logic);
const newTaskObjs = new Map(); // código -> objeto da atividade nova (o mesmo objeto entre recálculos)
const logicEmpty = () => !logic.novas.length && !logic.removidas.length && !Object.keys(logic.nomes).length && !Object.keys(logic.cals).length && !logic.predAdd.length && !logic.predDel.length;
function applyLogic() {
  if (!xer) return;
  if (!xer._o) xer._o = { tasks: xer.tasks.slice(), preds: new Map(xer.tasks.map(t => [t.id, t.preds.slice()])), names: new Map(xer.tasks.map(t => [t.id, t.name])), cals: new Map(xer.tasks.map(t => [t.id, t.clndr])), wbsTasks: new Map([...xer.wbs.values()].map(w => [w.id, w.tasks.slice()])) };
  const O = xer._o, proj = xer.project || '';
  if (logic.projeto && logic.projeto !== proj) { if (!logicEmpty()) status(`As edições de lógica guardadas são do projeto ${logic.projeto}: não foram aplicadas`); return; }
  const rem = new Set(logic.removidas);
  const tasks = O.tasks.filter(t => !rem.has(t.code));
  for (const n of logic.novas) {
    if (rem.has(n.code)) continue;
    let t = newTaskObjs.get(n.code);
    if (!t) { t = { id: 'new:' + n.code, code: n.code, start: null, end: null, pct: 0, as: null, ae: null, status: 'TK_NotStart', preds: [], isNew: true }; newTaskObjs.set(n.code, t); }
    Object.assign(t, { name: n.name, wbs: n.wbs, type: n.type || 'TT_Task', clndr: n.clndr || xer.defaultCal, dur0: n.type === 'TT_Mile' || n.type === 'TT_FinMile' ? 0 : n.dur, durTotal: n.dur });
    tasks.push(t);
  }
  const byCode = new Map(tasks.map(t => [t.code, t])), byId = new Map(tasks.map(t => [t.id, t]));
  const del = new Set(logic.predDel.map(d => d.de + '>' + d.para));
  for (const t of tasks) {
    if (!t.isNew) { t.name = logic.nomes[t.code] ?? O.names.get(t.id); t.clndr = logic.cals[t.code] ?? O.cals.get(t.id); }
    else if (logic.nomes[t.code]) t.name = logic.nomes[t.code];
    if (t.isNew && logic.cals[t.code]) t.clndr = logic.cals[t.code];
    t.preds = (O.preds.get(t.id) || []).filter(p => { const pt = byId.get(p.id); return pt && !del.has(pt.code + '>' + t.code); });
  }
  for (const a of logic.predAdd) {
    const s = byCode.get(a.para), p = byCode.get(a.de); if (!s || !p) continue;
    s.preds = s.preds.filter(q => q.id !== p.id); s.preds.push({ id: p.id, type: a.tipo, lag: a.lag || 0, added: true });
  }
  xer.tasks = tasks;
  for (const w of xer.wbs.values()) w.tasks = (O.wbsTasks.get(w.id) || []).filter(t => !rem.has(t.code)).concat(tasks.filter(t => t.isNew && t.wbs === w.id));
}
function logicChanged(msg) {
  logic.projeto = xer?.project || ''; saveLogic(); applyLogic();
  try { runCpm(); } catch (err) { console.error(err); }
  relink(); renderGantt(); showInfo();
  if (msg) status(msg + (cpmInfo?.loops ? ` · atenção: ${cpmInfo.loops} atividade(s) num ciclo de vínculos` : ''));
}
const succsOf = t => xer.tasks.filter(s => s.preds.some(p => p.id === t.id));
function addPred(de, para, tipo = 'FS', lag = 0) {
  logic.predDel = logic.predDel.filter(d => !(d.de === de && d.para === para));
  logic.predAdd = logic.predAdd.filter(a => !(a.de === de && a.para === para));
  logic.predAdd.push({ de, para, tipo, lag });
}
function delPred(de, para) {
  const wasAdded = logic.predAdd.some(a => a.de === de && a.para === para);
  logic.predAdd = logic.predAdd.filter(a => !(a.de === de && a.para === para));
  const t = xer._o?.tasks.find(x => x.code === para), p = xer._o?.tasks.find(x => x.code === de);
  if (t && p && (xer._o.preds.get(t.id) || []).some(q => q.id === p.id)) logic.predDel.push({ de, para });
  return wasAdded;
}
function nextCode(base) { // código novo a partir do código vizinho: PN01-A1000 -> PN01-A1010, senão "<base>-N1"
  const have = new Set(xer.tasks.map(t => t.code).concat(logic.novas.map(n => n.code)));
  const m = /^(.*?)(\d+)$/.exec(base || '');
  if (m) { const w = m[2].length; for (let n = +m[2] + 10, i = 0; i < 1000; n += 10, i++) { const c = m[1] + String(n).padStart(w, '0'); if (!have.has(c)) return c; } }
  for (let i = 1; ; i++) { const c = (base || 'NOVA') + '-N' + i; if (!have.has(c)) return c; }
}
function newTask(wbsId, after) {
  const code = nextCode(after?.code || (xer.wbs.get(wbsId)?.short ? xer.wbs.get(wbsId).short + '-A1000' : 'A1000'));
  logic.novas.push({ code, name: 'Nova atividade', wbs: wbsId, dur: 5 * 480, clndr: after?.clndr || xer.defaultCal, type: 'TT_Task' });
  if (after) addPred(after.code, code, 'FS', 0);
  expanded.add(wbsId);
  logicChanged(`Atividade ${code} criada${after ? ' depois de ' + after.code : ''}`);
  const t = xer.tasks.find(x => x.code === code); selTask = t; selWbs = null; selected = new Set(); renderGantt(); showInfo();
  gantt?.scrollToKey('t:' + t.id);
}
function delTask(t) {
  if (t.isNew) logic.novas = logic.novas.filter(n => n.code !== t.code); else logic.removidas.push(t.code);
  logic.predAdd = logic.predAdd.filter(a => a.de !== t.code && a.para !== t.code);
  durEdits.delete(t.code); durStore.set(durEdits);
  selTask = null; logicChanged(`Atividade ${t.code} excluída`);
}
function logicPanel(t, info, el, btn) {
  const dias = m => (m / 480).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  info.append(el('h3', '', 'Lógica'));
  const row = el('div', 'durrow');
  const ln = el('label', '', 'Nome'), inN = el('input'); inN.value = t.name; inN.id = 'lgName'; inN.style.width = '100%'; ln.style.flex = '1 1 100%'; ln.append(inN); row.append(ln);
  inN.onchange = () => { const v = inN.value.trim(); if (!v || v === t.name) return; if (t.isNew) { const n = logic.novas.find(x => x.code === t.code); if (n) n.name = v; } else logic.nomes[t.code] = v; logicChanged(`Nome de ${t.code} alterado`); };
  const ld = el('label', '', 'Duração (d)'), inD = el('input'); inD.type = 'number'; inD.min = '0'; inD.step = 'any'; inD.value = dias(t.dur || 0).replace(',', '.'); inD.id = 'lgDur'; inD.style.width = '80px'; ld.append(inD); row.append(ld);
  inD.onchange = () => { const v = parseFloat(inD.value); if (!(v >= 0)) return; setDur(t, Math.round(v * 480) === t.dur0 ? null : Math.round(v * 480)); };
  const lc = el('label', '', 'Calendário'), sc = el('select'); sc.id = 'lgCal';
  for (const [id, c] of xer.calendars || []) sc.append(new Option(c.clndr_name || c.name || id, id));
  sc.value = t.clndr || xer.defaultCal || ''; lc.append(sc); row.append(lc);
  sc.onchange = () => { logic.cals[t.code] = sc.value; logicChanged(`Calendário de ${t.code} alterado`); };
  const lt = el('label', '', 'Tipo'), st = el('select'); st.id = 'lgType';
  [['TT_Task', 'Atividade'], ['TT_Mile', 'Marco de início'], ['TT_FinMile', 'Marco de término']].forEach(([v, n]) => st.append(new Option(n, v)));
  st.value = /Mile/.test(t.type || '') ? t.type : 'TT_Task'; st.disabled = !t.isNew; st.title = t.isNew ? '' : 'O tipo das atividades do arquivo muda no P6';
  st.onchange = () => { const n = logic.novas.find(x => x.code === t.code); if (n) { n.type = st.value; logicChanged(`Tipo de ${t.code} alterado`); } };
  lt.append(st); row.append(lt);
  info.append(row);
  const byId = new Map(xer.tasks.map(x => [x.id, x]));
  const list = (titulo, rows, isPred) => {
    info.append(el('h3', '', titulo));
    const tb = el('table', 'rs lgt'); tb.innerHTML = '<tr><th>Atividade</th><th>Tipo</th><th class="n">Defasagem (d)</th><th></th></tr>';
    for (const { other, p } of rows) {
      const tr = tb.insertRow(); const c0 = tr.insertCell(); c0.textContent = other.code + ' ' + other.name; c0.title = other.name; c0.style.cursor = 'pointer';
      c0.onclick = () => { selTask = other; selected = new Set(linkCount.get(other) || []); renderGantt(); gantt?.scrollToKey('t:' + other.id); paint(); showInfo(); };
      const ts = el('select'); ['FS', 'SS', 'FF', 'SF'].forEach(k => ts.append(new Option(k === 'FS' ? 'TI (FS)' : k === 'SS' ? 'II (SS)' : k === 'FF' ? 'TT (FF)' : 'IT (SF)', k))); ts.value = p.type || 'FS';
      const lg = el('input'); lg.type = 'number'; lg.step = 'any'; lg.value = String((p.lag || 0) / 480); lg.style.width = '64px';
      const de = isPred ? other.code : t.code, para = isPred ? t.code : other.code;
      const upd = () => { addPred(de, para, ts.value, Math.round((parseFloat(lg.value) || 0) * 480)); logicChanged(`Vínculo ${de} → ${para} alterado`); };
      ts.onchange = upd; lg.onchange = upd;
      tr.insertCell().append(ts); const c2 = tr.insertCell(); c2.className = 'n'; c2.append(lg);
      const x = el('button', '', '×'); x.title = 'Excluir vínculo'; x.onclick = () => { delPred(de, para); logicChanged(`Vínculo ${de} → ${para} excluído`); };
      tr.insertCell().append(x);
    }
    if (!rows.length) { const tr = tb.insertRow(), c = tr.insertCell(); c.colSpan = 4; c.textContent = 'nenhuma'; c.className = 'fprev'; }
    info.append(tb);
    const add = el('div', 'durrow'), lab = el('label', '', isPred ? 'Adicionar predecessora (código)' : 'Adicionar sucessora (código)'), inp = el('input');
    inp.setAttribute('list', 'lgCodes'); inp.id = isPred ? 'lgAddPred' : 'lgAddSucc'; lab.append(inp); add.append(lab);
    add.append(btn('Adicionar', () => {
      const o = xer.tasks.find(x => x.code.toLowerCase() === inp.value.trim().toLowerCase());
      if (!o) { status(`Atividade ${inp.value} não encontrada`); return; } if (o === t) { status('A atividade não pode depender dela mesma'); return; }
      isPred ? addPred(o.code, t.code) : addPred(t.code, o.code); logicChanged(isPred ? `${o.code} agora é predecessora de ${t.code}` : `${o.code} agora é sucessora de ${t.code}`);
    }));
    info.append(add);
  };
  list('Predecessoras', t.preds.map(p => ({ other: byId.get(p.id), p })).filter(r => r.other), true);
  list('Sucessoras', succsOf(t).map(s => ({ other: s, p: s.preds.find(p => p.id === t.id) })), false);
  let dl = $('lgCodes'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'lgCodes'; document.body.append(dl); }
  if (dl._n !== xer.tasks.length || dl._x !== xer) { dl.innerHTML = ''; const frag = document.createDocumentFragment(); for (const x of xer.tasks.slice(0, 40000)) { const o = document.createElement('option'); o.value = x.code; o.label = x.name; frag.append(o); } dl.append(frag); dl._n = xer.tasks.length; dl._x = xer; }
  const acts = el('div', 'durrow');
  acts.append(btn('Nova atividade depois desta', () => newTask(t.wbs, t)));
  acts.append(btn('Excluir atividade', () => { const b = acts.querySelector('.danger'); if (b.dataset.ok) delTask(t); else { b.dataset.ok = 1; b.textContent = 'Clique de novo para excluir'; } }));
  acts.lastChild.className = 'danger';
  info.append(acts);
  if (!logicEmpty()) { const r = el('div', 'durrow'); r.append(btn('Desfazer todas as edições de lógica', () => { logic = LOGIC0(); newTaskObjs.clear(); logicChanged('Lógica do arquivo restaurada'); })); info.append(r); }
}
function wbsLogicPanel(w, info, el, btn) {
  const r = el('div', 'durrow'); r.append(btn('Nova atividade nesta EAP', () => newTask(w.id, null))); info.append(r);
}
// ---------- cenários (como no Synchro): cópias do plano com lógica e durações próprias, para comparar alternativas ----------
let scen = jget('p4d-scen-v1', null) || { ativo: 'principal', lista: [{ id: 'principal', nome: 'Principal', criado: new Date().toISOString() }] };
const saveScen = () => jset('p4d-scen-v1', scen);
const scOf = id => scen.lista.find(s => s.id === id);
function scStore() { const s = scOf(scen.ativo); if (s) { s.logica = JSON.parse(JSON.stringify(logic)); s.duracoes = [...durEdits]; } }
function scLoad(s) { logic = { ...LOGIC0(), ...(s.logica || {}) }; newTaskObjs.clear(); durEdits = new Map(s.duracoes || []); durStore.set(durEdits); }
function fillScen() {
  const sel = $('scSel'); sel.innerHTML = '';
  for (const s of scen.lista) sel.append(new Option(s.nome, s.id));
  sel.value = scen.ativo; $('scDel').disabled = scen.ativo === 'principal';
}
function scSwitch(id) {
  if (id === scen.ativo || !scOf(id)) return;
  scStore(); scen.ativo = id; scLoad(scOf(id)); saveScen(); fillScen();
  logicChanged(`Cenário ativo: ${scOf(id).nome}`);
}
function scNew() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  scStore();
  const n = scen.lista.length, s = { id: 's' + Date.now().toString(36), nome: `Cenário ${n}`, criado: new Date().toISOString(), logica: JSON.parse(JSON.stringify(logic)), duracoes: [...durEdits] };
  scen.lista.push(s); scen.ativo = s.id; saveScen(); fillScen();
  status(`${s.nome} criado como cópia do plano atual: as mudanças de lógica e duração agora ficam só nele (renomeie em Cenários › Comparar)`);
}
function scDel() {
  if (scen.ativo === 'principal') return;
  const s = scOf(scen.ativo); scen.lista = scen.lista.filter(x => x !== s); scen.ativo = 'principal'; scLoad(scOf('principal')); saveScen(); fillScen();
  logicChanged(`${s.nome} excluído; voltou ao Principal`);
}
function scDates(s) { // datas de um cenário sem mexer no plano atual
  const keepL = logic, keepD = durEdits, keepObjs = new Map(newTaskObjs), keepInfo = cpmInfo;
  logic = { ...LOGIC0(), ...(s.logica || {}) }; durEdits = new Map(s.duracoes || []); newTaskObjs.clear();
  applyLogic(); runCpm();
  const r = { finish: cpmInfo.finish, datas: {}, crit: 0, n: xer.tasks.length };
  for (const t of xer.tasks) { if (t._es != null) r.datas[t.code] = [t._es, t._ef]; if (t.critical) r.crit++; }
  logic = keepL; durEdits = keepD; newTaskObjs.clear(); for (const [k, v] of keepObjs) newTaskObjs.set(k, v); cpmInfo = keepInfo;
  applyLogic(); runCpm();
  return r;
}
function scCompare() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  scStore(); saveScen();
  const res = scen.lista.map(s => ({ s, r: scDates(s) }));
  relink(); renderGantt();
  const cur = res.find(x => x.s.id === scen.ativo), fd = m => fmt(fromMin(m)), dd = m => Math.round(m / 1440);
  const box = $('scBody');
  box.innerHTML = `<table class="rs"><tr><th>Cenário</th><th>Término</th><th class="n">Diferença</th><th class="n">Atividades</th><th class="n">Críticas</th><th></th></tr>${res.map(({ s, r }) => `<tr${s.id === scen.ativo ? ' style="font-weight:600"' : ''}><td><input value="${esc(s.nome)}" data-scren="${s.id}" style="width:140px"></td><td>${fd(r.finish)}</td><td class="n">${s.id === scen.ativo ? 'ativo' : (dd(r.finish - cur.r.finish) > 0 ? '+' : '') + dd(r.finish - cur.r.finish) + ' d'}</td><td class="n">${r.n}</td><td class="n">${r.crit}</td><td>${s.id === scen.ativo ? '' : `<button data-scbase="${s.id}">Comparar no 4D</button>`}</td></tr>`).join('')}</table>`;
  const others = res.filter(x => x.s.id !== scen.ativo);
  for (const { s, r } of others) {
    const ch = Object.keys(cur.r.datas).concat(Object.keys(r.datas).filter(k => !cur.r.datas[k])).map(k => ({ k, a: cur.r.datas[k], b: r.datas[k] })).filter(x => !x.a || !x.b || x.a[1] !== x.b[1]);
    ch.sort((x, y) => Math.abs((y.b?.[1] ?? 0) - (y.a?.[1] ?? 0)) - Math.abs((x.b?.[1] ?? 0) - (x.a?.[1] ?? 0)));
    const nm = k => xer.tasks.find(t => t.code === k)?.name || '';
    box.insertAdjacentHTML('beforeend', `<h3 style="margin:12px 0 4px">${esc(s.nome)} × ${esc(cur.s.nome)}: ${ch.length} atividade(s) com término diferente</h3>` + (ch.length ? `<table class="rs"><tr><th>Atividade</th><th>Término (${esc(cur.s.nome)})</th><th>Término (${esc(s.nome)})</th><th class="n">Diferença</th></tr>${ch.slice(0, 30).map(x => `<tr><td title="${esc(nm(x.k))}">${esc(x.k)} ${esc(nm(x.k)).slice(0, 40)}</td><td>${x.a ? fd(x.a[1]) : 'não existe'}</td><td>${x.b ? fd(x.b[1]) : 'não existe'}</td><td class="n">${x.a && x.b ? (dd(x.b[1] - x.a[1]) > 0 ? '+' : '') + dd(x.b[1] - x.a[1]) + ' d' : ''}</td></tr>`).join('')}</table>${ch.length > 30 ? `<p class="fprev">… e mais ${ch.length - 30}</p>` : ''}` : ''));
  }
  box._res = res; $('scDlg').showModal();
}
$('scBody').addEventListener('change', e => { const id = e.target.dataset.scren; if (!id) return; const s = scOf(id); if (s) { s.nome = e.target.value.trim() || s.nome; saveScen(); fillScen(); } });
$('scBody').addEventListener('click', e => {
  const id = e.target.dataset.scbase; if (!id) return;
  const it = $('scBody')._res.find(x => x.s.id === id); if (!it) return;
  const nome = `Cenário: ${it.s.nome}`; let b = baselines.find(x => x.nome === nome);
  if (!b) { b = { id: 'b' + Date.now().toString(36), nome, criada: new Date().toISOString(), datas: {} }; baselines.push(b); }
  b.datas = it.r.datas; baseSel = b.id; saveProg(); updBaseUi();
  simMode = 'comparar'; $('simMode').value = 'comparar'; split = true; $('splitOn').checked = true; simMode2 = 'base'; $('simMode2').value = 'base';
  $('splitOn').dispatchEvent(new Event('change'));
  relink(); updLegend(); paint(); $('scDlg').close();
  status(`${nome} virou a linha de base ativa: janela 1 = plano atual x cenário (vermelho = o atual termina depois), janela 2 = o cenário`);
});
$('scSel').onchange = e => scSwitch(e.target.value);
$('scClose').onclick = () => $('scDlg').close();
Object.assign(CMD, { scNew, scDel, scCompare });
fillScen();
// ---------- nivelamento de recursos ----------
function levRows() {
  const items = xer.tasks.filter(t => t._es != null).map(t => ({ done: t.done, active: t.active, es: t._es, ef: t._ef, cal: t._cal, ref: t }));
  const prof = resourceProfile(items, i => (i.ref.rsrc || []).map(a => ({ r: a.r, qty: a.plan * (1 - Math.min(100, i.ref.pctEff || 0) / 100) })), cpmStart);
  const rows = [];
  for (const [rid, m] of prof) { const r = xer.resources.get(rid); let pk = 0, pd = 0; for (const [d, q] of m) if (q > pk) { pk = q; pd = d; } rows.push({ rid, nome: r?.name || rid, un: unitOf(r), pico: pk, dia: pd }); }
  return rows.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
function openLev() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  if (!xer.resources?.size) { status('O cronograma não tem recursos (no P6, atribua recursos às atividades e exporte o XER de novo)'); return; }
  const rows = levRows(), nf = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  $('levOn').checked = lev.on;
  $('levBody').innerHTML = `<table class="rs"><tr><th>Recurso</th><th>Unidade</th><th class="n">Pico por dia${lev.on && levInfo ? ' (nivelado)' : ''}</th><th>Dia do pico</th><th class="n">Limite por dia</th></tr>${rows.map(r => `<tr><td>${esc(r.nome)}</td><td>${esc(r.un)}</td><td class="n"${lev.limites[r.rid] && r.pico > lev.limites[r.rid] + 1e-6 ? ' style="color:#b91c1c;font-weight:600"' : ''}>${nf(r.pico)}</td><td>${fmt(new Date(r.dia * 864e5 + new Date(r.dia * 864e5).getTimezoneOffset() * 6e4))}</td><td class="n"><input type="number" min="0" step="any" data-lim="${esc(r.rid)}" value="${lev.limites[r.rid] ?? ''}" placeholder="sem limite" style="width:100px"></td></tr>`).join('')}</table>`;
  $('levRes').textContent = levInfo ? `Nivelado: ${levInfo.atrasadas} atividade(s) com início adiado; término ${fmt(fromMin(cpmInfo.finish))} (sem nivelar: ${fmt(fromMin(levInfo.finish0))})${levInfo.overload ? `; ${levInfo.overload} atividade(s) sozinhas já passam do limite` : ''}.` : 'Sem nivelamento: as datas seguem só a lógica.';
  $('levDlg').showModal();
}
function applyLev(on) {
  const lim = {}; for (const i of $('levBody').querySelectorAll('[data-lim]')) { const v = parseFloat(i.value); if (v > 0) lim[i.dataset.lim] = v; }
  lev = { on, limites: lim }; jset('p4d-lev-v1', lev);
  runCpm(); relink(); renderGantt(); showInfo(); openLev();
  status(levInfo ? `Recursos nivelados: ${levInfo.atrasadas} atividade(s) adiadas, término ${fmt(fromMin(cpmInfo.finish))}` : 'Nivelamento desligado');
}
$('levOk').onclick = () => applyLev($('levOn').checked || true);
$('levOff').onclick = () => applyLev(false);
$('levClose').onclick = () => $('levDlg').close();
Object.assign(CMD, { level: openLev });
// ---------- modelo inteiro: enquadrar, mover, alinhar (modelos em outra coordenada) ----------
function boxOfGroup(g) { g.updateMatrixWorld(true); const ms = []; g.traverse(o => { if (o.isMesh) ms.push(o); }); return coreOf(ms) || new THREE.Box3().setFromObject(g); }
function fitBoxView(box) {
  if (!box || box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3()), s = Math.max(box.getSize(new THREE.Vector3()).length(), 1e-3);
  const dir = camera.position.clone().sub(controls.target).normalize(); if (!isFinite(dir.x) || dir.lengthSq() < 0.5) dir.set(0.6, 0.45, 0.6).normalize();
  camera.far = Math.max(camera.far, s * 200, camera.position.distanceTo(c) * 4); camera.near = Math.min(camera.near, s / 2000); camera.updateProjectionMatrix();
  controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, s * 1.3); controls.update(); dirty = true;
}
function sceneDiag() { root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(root); return b.isEmpty() ? 0 : b.getSize(new THREE.Vector3()).length(); }
function afterModelLoad(g) { // modelo longe dos outros: mostra ele e explica como trazer para junto
  const d = sceneDiag(); if (d) { camera.far = Math.max(camera.far, d * 4); camera.updateProjectionMatrix(); }
  const others = root.children.filter(x => x !== g && !x.userData.obj && x.userData.mpu && x.children.length);
  if (!others.length) return;
  const bg = boxOfGroup(g), ms = []; for (const o of others) o.traverse(m => { if (m.isMesh) ms.push(m); });
  const bo = coreOf(ms); if (!bo) return;
  const gap = bg.distanceToPoint(bo.getCenter(new THREE.Vector3())), sz = Math.max(bo.getSize(new THREE.Vector3()).length(), bg.getSize(new THREE.Vector3()).length());
  if (gap > sz * 1.5) {
    fitBoxView(bg);
    farNote = `${g.name} está longe dos outros modelos (${Math.round(gap * (g.userData.mpu || 1)).toLocaleString('pt-BR')} m): clique numa peça dele e use Objetos › Alinhar aos outros ou Mover modelo`;
  }
}
let farNote = '';
function alignModel() {
  const el = [...selected][0], g = modelGroupOf(el); if (!g) { status('Selecione uma peça do modelo a alinhar'); return; }
  const others = root.children.filter(x => x !== g && x.userData.mpu && !x.userData.prim && !x.userData.flat2d && x.children.length);
  const ms = []; for (const o of others) o.traverse(m => { if (m.isMesh) ms.push(m); });
  const bo = coreOf(ms); if (!bo) { status('Não há outro modelo para alinhar'); return; }
  const bg = boxOfGroup(g), co = root.worldToLocal(bo.getCenter(new THREE.Vector3())), cg = root.worldToLocal(bg.getCenter(new THREE.Vector3()));
  const dy = root.worldToLocal(bo.min.clone()).y - root.worldToLocal(bg.min.clone()).y;
  g.position.add(new THREE.Vector3(co.x - cg.x, dy, co.z - cg.z)); g.updateMatrixWorld(true);
  savePlace(g); for (const x of elements) if (x.file === g.name) x.qty = null; hVer++;
  fit(); paint(); status(`${g.name} alinhado ao centro dos outros modelos (no nível do chão deles). Ajuste fino: Mover modelo`);
}
function moveModel() {
  const el = [...selected][0], g = modelGroupOf(el); if (!g) { status('Selecione uma peça do modelo a mover'); return; }
  modelMove = !modelMove; if (!modelMove) { setTMode(null, true); return; }
  setTMode('translate', true); $('mMove').classList.add('on');
  status(`Mover ${g.name}: arraste as setas; E gira, W volta a mover, Esc termina. A posição fica salva no projeto`);
}
function resetModelPos() {
  const g = modelGroupOf([...selected][0]); if (!g) return;
  g.position.set(0, 0, 0); if (g.userData.rot0) g.rotation.copy(g.userData.rot0); placements.delete(g.name); jset('p4d-place-v1', [...placements]);
  fit(); paint(); status(`${g.name} voltou à coordenada original do arquivo`);
}
$('unlLook').value = unlinkedLook;
$('montSeq').value = montagem;
$('montSeq').onchange = e => { montagem = e.target.value; jset('p4d-mont-v1', montagem); computeSeqRank(); paint();
  const n = elements.filter(x => x.seqFr).length; status(montagem === 'juntas' ? 'Montagem: todas as peças da atividade aparecem juntas' : `Montagem peça a peça: ${n} peças em sequência dentro das suas atividades`); };
$('unlLook').onchange = e => { unlinkedLook = e.target.value; jset('p4d-unl-v1', unlinkedLook); updLegend?.(); paint(); };
Object.assign(CMD, { alignModel, moveModel, resetModelPos, fitModel: () => { const g = modelGroupOf([...selected][0]); if (g) fitBoxView(boxOfGroup(g)); } });


// mapa de calor: escolha na faixa (Filtros › Mapa de calor)
$('heatSel').innerHTML = '<option value="">(desligado)</option>' + Object.entries(HEAT).map(([k, h]) => `<option value="${k}">${h.nome}</option>`).join('');
const heatUi = () => { $('heatSel').value = cprof.on && cprof.modo === 'calor' ? cprof.calor || '' : ''; };
$('heatSel').onchange = e => {
  const v = e.target.value;
  if (v) { if (cprof.modo !== 'calor') cprof.modoAntes = cprof.modo; cprof.modo = 'calor'; cprof.calor = v; cprof.on = true; if (!cprof.outros || cprof.outros === 'manter') cprof.outros = 'cinza'; }
  else { cprof.on = false; if (cprof.modo === 'calor') cprof.modo = cprof.modoAntes || 'prop'; }
  cpApply(); heatUi();
};
heatUi();


// ---------- avanço físico medido no modelo: peça a peça, vira % da atividade (peso = volume) ----------
let medicao = new Map(jget('p4d-med-v1', [])); // chave da peça -> { pct, data: 'AAAA-MM-DD' }
const saveMed = () => jset('p4d-med-v1', [...medicao]);
const medData = () => isoD(dataStatus() || new Date());
function medMarcar(pct) {
  const els = [...selected].filter(e => e && !e.prim && !e.solto); if (!els.length) { status('Selecione as peças no modelo (Ctrl+clique soma)'); return; }
  const d = medData();
  for (const e of els) pct == null ? medicao.delete(keyOf(e)) : medicao.set(keyOf(e), { pct: Math.max(0, Math.min(100, pct)), data: d });
  saveMed(); paint();
  const ts = new Set(els.map(e => e.task).filter(Boolean));
  status(pct == null ? `${els.length} peça(s) sem medição` : `${els.length} peça(s) medidas com ${pct}% em ${dd(new Date(d + 'T00:00'))} · ${ts.size} atividade(s). Clique em “Aplicar ao cronograma” para levar ao % físico`);
}
function medPorAtividade() { // código -> { pct, n, nMed, ini, fim }
  const r = new Map();
  for (const e of elements) {
    const t = e.task; if (!t) continue;
    let o = r.get(t.code); if (!o) r.set(t.code, o = { t, soma: 0, peso: 0, n: 0, nMed: 0, ini: '', fim: '' });
    const q = elementQty(e, elMpu(e)), w = q.vol > 1e-6 ? q.vol : q.area > 1e-6 ? q.area * 0.01 : 0.001;
    const m = medicao.get(keyOf(e)); o.peso += w; o.n++;
    if (m) { o.soma += w * m.pct; o.nMed++; if (m.pct > 0 && (!o.ini || m.data < o.ini)) o.ini = m.data; if (!o.fim || m.data > o.fim) o.fim = m.data; }
  }
  for (const o of r.values()) o.pct = o.peso ? o.soma / o.peso : 0;
  return r;
}
function medAplicar() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  const r = [...medPorAtividade().values()].filter(o => o.nMed);
  if (!r.length) { status('Nenhuma peça medida ainda. Selecione peças e use “Marcar construídas”'); return; }
  const f0 = cpmInfo?.finish; let n = 0;
  for (const o of r) {
    const t = o.t, pct = Math.round(o.pct * 10) / 10;
    const as = t._as != null ? isoD(fromMin(t._as)) : pct > 0 ? o.ini : '';
    const ae = pct >= 99.95 ? (o.fim || medData()) : '';
    progEdits.set(t.code, { pct: pct >= 99.95 ? 100 : pct, as: as || '', ae: ae || '' }); n++;
  }
  saveProg(); runCpm(); relink(); renderGantt(); showInfo(); paint();
  const f1 = cpmInfo?.finish;
  status(`% físico de ${n} atividade(s) atualizado pelo modelo (peso = volume das peças).${f0 != null && f1 != null && f0 !== f1 ? ` Término: ${fmt(fromMin(f0))} → ${fmt(fromMin(f1))}` : ''} Exporte o XER (Arquivo) ou o avanço para o FV Custos (Suíte FV)`);
}
function medResumo() {
  const r = [...medPorAtividade().values()].filter(o => o.nMed).sort((a, b) => b.pct - a.pct);
  const b = $('medBody');
  if (!r.length) { b.innerHTML = '<p class="vazio">Nenhuma peça medida. Selecione as peças construídas no modelo e clique em “Marcar construídas” (ou informe o %). A data da medição é a data de status.</p>'; return; }
  b.innerHTML = '<table class="rs"><thead><tr><th>Atividade</th><th>Peças medidas</th><th>% pelo modelo</th><th>% no cronograma</th></tr></thead><tbody>' +
    r.map(o => `<tr><td><b>${esc(o.t.code)}</b> ${esc(String(o.t.name || '').slice(0, 50))}</td><td>${o.nMed} de ${o.n}</td><td><b>${(Math.round(o.pct * 10) / 10).toLocaleString('pt-BR')}%</b></td><td>${Math.round(o.t.pctEff || 0)}%</td></tr>`).join('') + '</tbody></table>';
}
Object.assign(CMD, {
  med100: () => medMarcar(100), medPct: () => medMarcar(Math.max(0, Math.min(100, +$('medPct').value || 0))), med0: () => medMarcar(null), medAplicar,
  medVer: () => { medResumo(); $('medDlg').showModal(); },
});
$('medAplicar2').onclick = () => { medAplicar(); medResumo(); };
// ---------- Suíte FV: troca de dados com FV Riscos, FV Custos, FV CAPEX e Schedule Analyzer ----------
let fvCustos = jget('p4d-fvc-v1', null); // { arquivo, data, ativ: { código: { bac, pv, ev, ac, pct, cv, sv, cpi, spi } } }
const n2 = v => v == null || !isFinite(v) ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fvcTxt(t) { const r = fvCustos?.ativ?.[t.code]; if (!r) return ''; return `CPI ${n2(r.cpi)} · SPI ${n2(r.spi)} · ${Math.round(r.pct || 0)}% · AC ${brlK(r.ac || 0)} de BAC ${brlK(r.bac || 0)}`; }
const isoD = d => d ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : '';
const slug = s => String(s || 'projeto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
async function saveOut(nome, bytes, tipo, ext, msg) {
  try { const path = await saveBytes(nome, bytes, tipo, [ext]); status(path ? `${msg}: ${path.split(/[\\/]/).pop()}` : 'Exportação cancelada'); return !!path; }
  catch (err) { status('Erro ao exportar: ' + err.message); return false; }
}
const tasksReais = () => (xer?.tasks || []).filter(t => !/Mile/i.test(t.type || '') && t.start && t.end);
async function expCustosBase() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  const b = curBase(), comCusto = taskCost.size > 0;
  const ts = tasksReais().filter(t => !comCusto || taskCost.get(t.code));
  const dt = t => { const d = b?.datas?.[t.code]; return d ? [fromMin(d[0]), fromMin(d[1])] : [t.start, t.end]; };
  const sheet = { name: 'Linha de base', cols: [{ h: 'id', w: 20 }, { h: 'grupo', w: 34 }, { h: 'nome', w: 50 }, { h: 'orcamento', w: 16 }, { h: 'inicio', w: 12 }, { h: 'termino', w: 12 }],
    rows: ts.map(t => { const [a, z] = dt(t); return [t.code, xer.wbs.get(t.wbs)?.name || '', t.name || '', Math.round((taskCost.get(t.code) || 0) * 100) / 100, isoD(a), isoD(z)]; }) };
  await saveOut(`fv-custos-linha-de-base-${slug(xer.project)}.xlsx`, writeXlsx([sheet]), 'Planilha Excel', 'xlsx', `Linha de base para o FV Custos (${ts.length} atividades${b ? ', datas da linha de base ' + b.nome : ''}${comCusto ? '' : ', sem orçamento: importe o CAPEX para levar o custo'}) salva`);
}
async function expCustosAvanco() {
  if (!xer) { status('Abra o cronograma antes'); return; }
  const ds = dataStatus(), ts = tasksReais();
  const csv = '﻿id;%\r\n' + ts.map(t => `${t.code};${String(Math.round((t.pctEff || 0) * 100) / 100).replace('.', ',')}`).join('\r\n');
  await saveOut(`avanco-${slug(xer.project)}-${isoD(ds)}.csv`, new TextEncoder().encode(csv), 'Planilha CSV', 'csv', `Avanço de ${ts.length} atividades na data ${dd(ds)} para o FV Custos (Importar e lançar status › 1 · Importar avanço) salvo`);
}
async function impCustos(file) {
  try {
    const rows = readCsv(await file.text()).filter(r => r.some(c => String(c).trim()));
    const h = (rows.shift() || []).map(c => semAc(c).trim());
    const ci = k => h.indexOf(k);
    if (ci('id') < 0 || (ci('cpi') < 0 && ci('ev') < 0)) throw new Error('não é o “resultado por atividade” do FV Custos (Dados e importação › Exportar resultado por atividade)');
    const ativ = {}; let n = 0, achou = 0;
    for (const r of rows) {
      const g = k => { const i = ci(k); if (i < 0) return null; const v = toNum(r[i]); return isFinite(v) ? v : null; };
      const code = String(r[ci('id')] || '').trim(); if (!code) continue;
      ativ[code] = { bac: g('bac'), pv: g('pv'), ev: g('ev'), ac: g('ac'), pct: g('pct'), cv: g('cv'), sv: g('sv'), cpi: g('cpi'), spi: g('spi') }; n++;
      if (taskByCode(code)) achou++;
    }
    const m = file.name.match(/(\d{4}-\d{2}-\d{2})/);
    fvCustos = { arquivo: file.name, data: m ? m[1] : '', importado: new Date().toISOString(), ativ };
    try { jset('p4d-fvc-v1', fvCustos); } catch { /* grande */ }
    showInfo(); paint(); renderSuite();
    status(`FV Custos: ${n} atividades importadas${xer ? `, ${achou} encontradas no cronograma` : ''}${fvCustos.data ? ' · data ' + dd(new Date(fvCustos.data + 'T00:00')) : ''}. Veja CPI/SPI nas Propriedades e em Filtros › Mapa de calor`);
  } catch (err) { status('Não foi possível importar: ' + err.message); }
}
const semAc = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
async function openCustos() {
  if (isDesktop) { const [f] = await pickFiles('Importar resultado do FV Custos', 'Resultado do FV Custos', ['csv'], false); if (f) impCustos(f); }
  else { const i = document.createElement('input'); i.type = 'file'; i.accept = '.csv'; i.onchange = () => { const f = i.files[0]; if (f) impCustos(f); }; i.click(); }
}
async function expCapexDesembolso() {
  if (!budget || !xer) { status('Importe o CAPEX (Custos 5D › Importar orçamento) e o cronograma antes'); return; }
  const itens = budget.itens.filter(it => !it.grupo && it.ativ && taskByCode(it.ativ)?.start);
  if (!itens.length) { status('Nenhum item do CAPEX está ligado a atividades com datas'); return; }
  const ts = itens.map(it => taskByCode(it.ativ));
  const ini = new Date(Math.min(...ts.map(t => +t.start))), fim = new Date(Math.max(...ts.map(t => +t.end)));
  const meses = []; for (let d = new Date(ini.getFullYear(), ini.getMonth(), 1); d <= fim; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) meses.push(d);
  const fimMes = d => minOfMs(+new Date(d.getFullYear(), d.getMonth() + 1, 1));
  const rows = itens.map((it, i) => {
    const t = ts[i], tot = itemTotal(it, qtyOfCode); let ant = 0;
    const porMes = meses.map(d => { const f = fracAt(t, fimMes(d)), v = tot * (f - ant); ant = f; return Math.round(v * 100) / 100; });
    return [it.item || '', it.codigo || '', it.desc || '', it.ativ, isoD(t.start), isoD(t.end), Math.round(tot * 100) / 100, ...porMes];
  });
  const tot = meses.map((_, j) => rows.reduce((a, r) => a + r[7 + j], 0));
  const sheet = { name: 'Desembolso por item', cols: [{ h: 'Item', w: 10 }, { h: 'Código', w: 12 }, { h: 'Descrição', w: 44 }, { h: 'Atividade', w: 18 }, { h: 'Início', w: 11 }, { h: 'Término', w: 11 }, { h: 'Total (R$)', w: 15 }, ...meses.map(d => ({ h: `${pad2(d.getMonth() + 1)}/${d.getFullYear()}`, w: 13 }))],
    rows: [...rows, ['TOTAL', '', '', '', '', '', Math.round(rows.reduce((a, r) => a + r[6], 0) * 100) / 100, ...tot.map(v => Math.round(v * 100) / 100)]] };
  await saveOut(`fv-capex-desembolso-${slug(xer.project)}.xlsx`, writeXlsx([sheet]), 'Planilha Excel', 'xlsx', `Desembolso mensal de ${rows.length} itens do CAPEX pelo cronograma (para alinhar as datas dos pacotes no FV CAPEX) salvo`);
}
function renderSuite() {
  const st = [];
  st.push(`<b>FV Riscos</b> ${probRes ? '✓ resultado importado' + (probRes.projeto ? ' (' + esc(probRes.projeto) + ')' : '') : '— sem resultado'}`);
  st.push(`<b>FV Custos</b> ${fvCustos ? `✓ ${Object.keys(fvCustos.ativ).length} atividades${fvCustos.data ? ' · ' + dd(new Date(fvCustos.data + 'T00:00')) : ''}` : '— sem resultado'}`);
  st.push(`<b>Schedule Analyzer</b> ${sAnal ? `✓ nota ${n1(sAnal.nota)} (${esc(sAnal.saude || '')}) · ${sAnal.regras.filter(r => /Não atende/.test(r.resultado)).length} regra(s) não atendida(s)` : '— sem avaliação'}`);
  st.push(`<b>FV CAPEX</b> ${budget ? `✓ ${budget.itens.filter(i => !i.grupo).length} itens${taskCost.size ? ' · ' + brlK([...taskCost.values()].reduce((a, v) => a + v, 0)) + ' ligados' : ''}` : '— sem CAPEX'}`);
  $('suiteInfo').innerHTML = st.join('<br>');
}
Object.assign(CMD, { fvcBase: expCustosBase, fvcAvanco: expCustosAvanco, fvcImp: openCustos, fvcDel: () => { fvCustos = null; localStorage.removeItem('p4d-fvc-v1'); showInfo(); paint(); renderSuite(); status('Resultado do FV Custos removido'); }, capexDes: expCapexDesembolso });
document.querySelector('.rb-tabs button[data-tab="suite"]')?.addEventListener('click', renderSuite);
renderSuite();

// ---------- book de avanço mensal (PDF executivo) ----------
let bookHist = jget('p4d-book-v1', []); // [{ data, termino, fisPlan, fisReal, custoReal, atrasadas, criticas, seq }]
async function bookPdf() {
  if (!xer) { status('Abra o cronograma antes de gerar o book'); return; }
  status('Gerando o book de avanço…'); await tick();
  const ds = dataStatus() || new Date(), at = +ds, base = curBase(), title = xer.project || loaded.schedule?.name || 'Projeto';
  const P = new Pdf(842, 595), M0 = 28, R = 842 - 28, mag = '#EC008B', gr = '#4D4D4F', su = '#6D6E71', logo = logoJpeg();
  const mesTxt = ds.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const header = sub => {
    if (logo) P.image(logo.jpg, logo.w, logo.h, M0, 16, 38 * logo.w / logo.h, 38);
    const x = M0 + (logo ? 38 * logo.w / logo.h + 14 : 0);
    P.text(x, 32, 'Book de avanço · ' + mesTxt + (sub ? ' · ' + sub : ''), { size: 15, bold: true, color: gr });
    P.text(x, 48, `${title} · data de status ${dd(ds)}${base ? ' · linha de base ' + base.nome : ''}`, { size: 9, color: su, maxW: R - x });
    P.rect(M0, 60, R - M0, 2.5, mag);
  };
  // pesos: custo da atividade, senão duração
  const ts = xer.tasks.filter(t => t.start && t.end && !/Mile/i.test(t.type || ''));
  const w = t => taskCost.get(t.code) || Math.max(1, (t.durTotal ?? t.dur0 ?? t._dur ?? 480));
  const W = ts.reduce((a, t) => a + w(t), 0) || 1;
  const lin = (m, a, b) => m <= a ? 0 : m >= b ? 1 : (m - a) / Math.max(1, b - a);
  const planAt = m => base ? ts.reduce((a, t) => { const d = base.datas[t.code]; return a + w(t) * (d ? lin(m, +fromMin(d[0]), +fromMin(d[1])) : lin(m, +t.start, +t.end)); }, 0) / W : null;
  const realNow = ts.reduce((a, t) => a + w(t) * Math.min(100, t.pctEff || 0) / 100, 0) / W;
  const prevAt = m => ts.reduce((a, t) => { const p = Math.min(100, t.pctEff || 0) / 100; if (p >= 1) return a + w(t); const s0 = Math.max(+t.start, at); return a + w(t) * (p + (1 - p) * lin(m, s0, +t.end)); }, 0) / W;
  const fim = xer.tasks.reduce((m, t) => t.end && (!m || t.end > m) ? t.end : m, null);
  const late = base ? ts.filter(t => { const b = base.datas[t.code]; return b && +t.end - +fromMin(b[1]) > DAY / 2; }) : [];
  const custoReal = taskCost.size ? [...taskCost].reduce((a, [c, v]) => { const t = taskByCode(c); return a + (t ? v * Math.min(100, t.pctEff || 0) / 100 : 0); }, 0) : null;
  const seqAb = seqRes ? seqRes.grupos.filter(g => !seqIgn.has(g.k)).length : null;
  const atual = { data: isoD(ds), termino: fim ? isoD(fim) : '', fisPlan: planAt(at), fisReal: realNow, custoReal, atrasadas: base ? late.length : null, criticas: xer.tasks.filter(t => t.critical).length, seq: seqAb };
  const ant = [...bookHist].filter(h => h.data < atual.data).sort((a, b) => a.data < b.data ? 1 : -1)[0] || null;
  // imagens: planejado (linha de base) x realizado na data de status, e o próximo mês
  const keep = { simMode, split, cur, sel: selected };
  const shot = async (modo, t) => { simMode = modo; split = false; relink(); cur = t; updLegend(); paint(); await tick(); return snapJpeg(1200, 900); };
  let imgs = [], prox = null;
  if (elements.some(e => e.start)) {
    try {
      imgs.push([base ? 'Planejado na linha de base' : 'Planejado (cronograma atual)', await shot(base ? 'base' : 'atual', at)]);
      imgs.push(['Realizado (avanço até a data de status)', await shot('real', at)]);
      const lkS = elements.filter(e => e.start).map(e => +e.start), ini3d = lkS.length ? Math.min(...lkS) : at;
      prox = at + 30 * DAY < ini3d ? { t: ini3d + 30 * DAY, inicio: true } : { t: at + 30 * DAY, inicio: false };
      imgs.push([(prox.inicio ? 'Primeiro mês de montagem: ' : 'Próximo mês: planejado para ') + dd(new Date(prox.t)), await shot('atual', prox.t)]);
    } finally { simMode = keep.simMode; split = keep.split; cur = keep.cur; selected = keep.sel; relink(); updLegend(); paint(); }
  }
  // página 1: indicadores e comparação com o mês anterior
  header();
  const pctT = v => v == null ? '—' : (Math.round(v * 1000) / 10).toLocaleString('pt-BR') + '%';
  const delta = (v, a, fmtD) => a == null || v == null ? '' : fmtD(v, a);
  const kp = [
    ['Avanço físico', pctT(atual.fisReal), `${base ? 'planejado ' + pctT(atual.fisPlan) + ' · desvio ' + pctT(atual.fisReal - atual.fisPlan) : 'sem linha de base'}${ant ? ' · no mês: +' + pctT(atual.fisReal - ant.fisReal) : ''}`],
    ['Término previsto', fmt(fim), ant?.termino && fim ? (() => { const d = Math.round((+fim - +new Date(ant.termino + 'T00:00')) / DAY); return d ? `${d > 0 ? '+' : ''}${d} dias em relação ao mês anterior` : 'igual ao mês anterior'; })() : `${atual.criticas} atividades no caminho crítico`],
  ];
  if (base) kp.push(['Atividades atrasadas', String(late.length), delta(late.length, ant?.atrasadas, (v, a) => `${v - a >= 0 ? '+' : ''}${v - a} no mês`) || 'término depois da linha de base']);
  if (custoReal != null) kp.push(['Custo realizado', brlK(custoReal), `de ${brlK([...taskCost.values()].reduce((a, v) => a + v, 0))} orçados${ant?.custoReal != null ? ' · no mês ' + brlK(custoReal - ant.custoReal) : ''}`]);
  if (fvCustos) { const v = Object.values(fvCustos.ativ), sm = k => v.reduce((a, r) => a + (r[k] || 0), 0), ev = sm('ev'), ac = sm('ac'), pv = sm('pv'); kp.push(['FV Custos', `CPI ${n2(ac ? ev / ac : null)} · SPI ${n2(pv ? ev / pv : null)}`, `EV ${brlK(ev)} · AC ${brlK(ac)}${fvCustos.data ? ' · ' + dd(new Date(fvCustos.data + 'T00:00')) : ''}`]); }
  if (probRes?.prazo) kp.push(['Risco (FV Riscos)', 'P80 ' + fmt(isoDate(probRes.prazo.p80)), `P50 ${fmt(isoDate(probRes.prazo.p50))} · P90 ${fmt(isoDate(probRes.prazo.p90))}`]);
  if (sAnal) kp.push(['Qualidade (Schedule Analyzer)', `${n1(sAnal.nota)} · ${sAnal.saude || ''}`, `perfil ${sAnal.perfil || '—'} · ${sAnal.regras.filter(g => /Não atende/.test(g.resultado)).length} regra(s) não atendida(s)`]);
  if (ccPlanoValido()) { const r = ccCalcular(); if (r?.febre) { const f = r.febre; kp.push(['Corrente crítica', `pulmão ${Math.round(f.consumo * 100)}% consumido`, `${zonaFebre(f.pctCadeia, f.consumo)} · corrente ${Math.round(f.pctCadeia * 100)}% feita · prometido ${cc.plano.prometido.split('-').reverse().join('/')}`]); } }
  if (seqAb != null) kp.push(['Sequência construtiva', `${seqAb} problema(s)`, 'peças que começam antes do apoio terminar']);
  const kw = (R - M0 - 3 * 12) / 4;
  kp.slice(0, 8).forEach(([a, b, c], i) => {
    const x = M0 + (i % 4) * (kw + 12), y = 76 + Math.floor(i / 4) * 82;
    P.rect(x, y, kw, 72, '#ffffff', '#e3e3e6'); P.rect(x, y, 4, 72, mag);
    P.text(x + 14, y + 18, a.toUpperCase(), { size: 8, bold: true, color: su });
    P.text(x + 14, y + 42, b, { size: 15, bold: true, color: '#111111', maxW: kw - 22 });
    P.text(x + 14, y + 60, c, { size: 8, color: su, maxW: kw - 22 });
  });
  // curva S física
  const cy = 76 + Math.ceil(Math.min(8, kp.length) / 4) * 82 + 10, ch = 572 - cy - 24, cx0 = M0 + 34, cx1 = R - 120;
  const tA = Math.min(...ts.map(t => +t.start), base ? Math.min(...Object.values(base.datas).map(d => +fromMin(d[0]))) : Infinity), tB = Math.max(+fim, base ? Math.max(...Object.values(base.datas).map(d => +fromMin(d[1]))) : 0);
  const X = m => cx0 + (m - tA) / Math.max(1, tB - tA) * (cx1 - cx0), Y = v => cy + ch - v * ch;
  P.text(M0, cy - 2, 'Curva S de avanço físico' + (taskCost.size ? ' (peso = custo)' : ' (peso = duração)'), { size: 11, bold: true, color: gr });
  for (let k = 0; k <= 4; k++) { P.line(cx0, Y(k / 4), cx1, Y(k / 4), '#ececef'); P.text(cx0 - 4, Y(k / 4) + 3, k * 25 + '%', { size: 7, color: su, align: 'right' }); }
  for (let y = new Date(tA).getFullYear() + 1; y <= new Date(tB).getFullYear(); y++) { const m = +new Date(y, 0, 1); P.line(X(m), cy + 8, X(m), cy + ch, '#ececef'); P.text(X(m), cy + ch + 10, String(y), { size: 7, color: su, align: 'center' }); }
  const serie = (f, a, b, cor, lw) => { let p0 = null; const n = 80; for (let i = 0; i <= n; i++) { const m = a + (b - a) * i / n, v = f(m); if (v == null) continue; const p = [X(m), Y(v)]; if (p0) P.line(p0[0], p0[1], p[0], p[1], cor, lw); p0 = p; } };
  if (base) serie(planAt, tA, tB, '#2563eb', 1.4);
  serie(prevAt, at, +fim, '#EC008B', 1.4);
  const reais = [...bookHist.filter(h => h.data < atual.data), atual].sort((a, b) => a.data < b.data ? -1 : 1);
  let rp = null; for (const h of reais) { const p = [X(+new Date(h.data + 'T00:00')), Y(h.fisReal)]; if (rp) P.line(rp[0], rp[1], p[0], p[1], '#16a34a', 1.8); P.rect(p[0] - 2, p[1] - 2, 4, 4, '#16a34a'); rp = p; }
  P.line(X(at), cy + 8, X(at), cy + ch, '#c81e1e', 0.8); P.text(X(at) + 3, cy + 16, 'data de status', { size: 7, color: '#c81e1e' });
  const leg = [[base ? 'Planejado (linha de base)' : null, '#2563eb'], ['Previsto (cronograma atual)', '#EC008B'], ['Realizado (books)', '#16a34a']].filter(l => l[0]);
  leg.forEach(([t, c], i) => { P.rect(cx1 + 14, cy + 20 + i * 16, 10, 3, c); P.text(cx1 + 28, cy + 24 + i * 16, t, { size: 7.5, color: gr, maxW: 90 }); });
  // página 2: imagens 4D
  if (imgs.length) {
    P.page(); header('4D');
    const iw = (R - M0 - 2 * 10) / 3, ih = iw * 0.75;
    imgs.forEach(([t, sn], i) => { const x = M0 + i * (iw + 10); P.text(x, 84, t, { size: 9.5, bold: true, color: gr, maxW: iw }); P.image(sn.jpg, sn.w, sn.h, x, 92, iw, ih); P.rect(x, 92, iw, ih, null, '#e3e3e6'); });
    let y = 92 + ih + 24;
    P.text(M0, y, 'Leitura das imagens', { size: 11, bold: true, color: gr }); y += 16;
    const lk = elements.filter(e => e.start), feitasPlan = lk.filter(e => +e.end < at).length;
    const medidas = [...medicao.values()].filter(m => m.pct >= 99.95).length;
    for (const l of [`Planejado até ${dd(ds)}: ${feitasPlan} de ${lk.length} peças ligadas deveriam estar prontas.`, `Realizado: as cores mostram o avanço informado no cronograma${medicao.size ? `; ${medidas} peça(s) marcadas como construídas no modelo` : ''}.`, prox?.inicio ? `A montagem do modelo só começa em ${dd(new Date(prox.t - 30 * DAY))}; a 3ª imagem mostra o primeiro mês de montagem (${lk.filter(e => +e.start < prox.t).length} peças começam até ${dd(new Date(prox.t))}).` : `Próximo mês: ${lk.filter(e => +e.start >= at && +e.start < at + 30 * DAY).length} peças começam até ${dd(new Date(at + 30 * DAY))}.`, ...(elements.length > lk.length ? [`${elements.length - lk.length} peça(s) sem atividade aparecem na cor original do modelo.`] : [])]) { P.text(M0, y, '• ' + l, { size: 9, color: '#222222', maxW: R - M0 }); y += 14; }
  }
  // página 3: listas
  P.page(); header('Pontos de atenção'); let y = 80;
  const lista = (nome, itens) => {
    if (!itens.length) return;
    if (y > 520) { P.page(); header('Pontos de atenção'); y = 80; }
    P.text(M0, y, nome, { size: 11, bold: true, color: gr }); y += 6;
    itens.forEach((l, i) => { if (y > 560) { P.page(); header('Pontos de atenção (cont.)'); y = 80; } if (i % 2) P.rect(M0, y + 3, R - M0, 13, '#f6f6f7'); P.text(M0 + 4, y + 13, l, { size: 8, color: '#222222', maxW: R - M0 - 8 }); y += 13; });
    y += 18;
  };
  if (base) lista(`Maiores atrasos em relação à linha de base (${late.length})`, late.map(t => [t, +t.end - +fromMin(base.datas[t.code][1])]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t, d]) => `${t.code} · ${t.name} · termina ${dd(t.end)} · +${Math.round(d / DAY)} dias`));
  lista('Caminho crítico (próximas atividades)', xer.tasks.filter(t => t.critical && t.start).sort((a, b) => a.start - b.start).slice(0, 10).map(t => `${t.code} · ${t.name} · ${dd(t.start)} a ${dd(t.end)}`));
  lista('Começam nos próximos 30 dias', ts.filter(t => +t.start > at && +t.start <= at + 30 * DAY).sort((a, b) => a.start - b.start).slice(0, 12).map(t => `${t.code} · ${t.name} · ${dd(t.start)}${linkCount.get(t)?.length ? ' · ' + linkCount.get(t).length + ' peças' : ''}`));
  if (seqRes) lista('Sequência construtiva em aberto', seqRes.grupos.filter(g => !seqIgn.has(g.k)).slice(0, 8).map(g => `${g.cima} começa ${Math.round(g.dias)} dias antes de ${g.apoio} terminar (${g.pecasCima.size} peças sobre ${g.pecasApoio.size})`));
  if (fvCustos) lista('Piores CPI (FV Custos)', Object.entries(fvCustos.ativ).filter(([, r]) => r.cpi != null && (r.ac || 0) > 0).sort((a, b) => a[1].cpi - b[1].cpi).slice(0, 8).map(([c, r]) => `${c} · ${taskByCode(c)?.name || ''} · CPI ${n2(r.cpi)} · SPI ${n2(r.spi)} · AC ${brlK(r.ac || 0)}`));
  // rodapé e histórico
  const n = P.pages.length, gen = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  P.pages.forEach((pg, i) => { P.cur = pg; P.line(M0, 572, R, 572, '#e3e3e6'); P.text(M0, 584, `FV Planner 4D · Future Vision Project Control · gerado em ${gen}`, { size: 7.5, color: su }); P.text(R, 584, `página ${i + 1} de ${n}`, { size: 7.5, color: su, align: 'right' }); });
  bookHist = [...bookHist.filter(h => h.data !== atual.data), atual].sort((a, b) => a.data < b.data ? -1 : 1); jset('p4d-book-v1', bookHist);
  await saveOut(`book-de-avanco-${slug(title)}-${atual.data}.pdf`, P.output(), 'PDF', 'pdf', `Book de avanço (${n} páginas; ${bookHist.length} mês(es) no histórico, guardado no projeto .p4d)`);
}
CMD.book = bookPdf;
// ---------- Schedule Analyzer: avaliação de qualidade do cronograma (PDF) ----------
function saRegras(code) {
  if (!sAnal) return [];
  if (!saMap) { saMap = new Map(); for (const r of sAnal.regras) if (/Não atende/.test(r.resultado)) for (const a of r.atividades || []) { let l = saMap.get(a); if (!l) saMap.set(a, l = []); if (!l.includes(r)) l.push(r); } }
  return saMap.get(code) || [];
}
function saTxt(t) { const l = saRegras(t.code); return l.length ? l.map(r => `${r.codigo} ${r.regra}`).join(' · ') : sAnal ? 'nenhuma regra apontou esta atividade' : ''; }
async function impSA(file) {
  try {
    status(`Lendo ${file.name}…`); await tick();
    const pdfjs = await import('pdfjs-dist');
    if (!pdfjs.GlobalWorkerOptions.workerPort) { const W = (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker&inline')).default; pdfjs.GlobalWorkerOptions.workerPort = new W(); }
    const r = lerQualidade(await pdfLinhas(pdfjs, new Uint8Array(await file.arrayBuffer())));
    for (const g of r.regras) g.atividades = [...new Set(g.atividades)];
    r.lido = isoD(new Date()); r.arquivoPdf = file.name;
    const cods = new Set(r.regras.flatMap(g => g.atividades)), achadas = xer ? [...cods].filter(c => taskByCode(c)).length : null;
    sAnal = r; saMap = null; try { jset('p4d-sa-v1', r); } catch { /* */ }
    renderSuite(); showInfo(); if (cprof.on && cprof.modo === 'calor') paint();
    const nao = r.regras.filter(g => /Não atende/.test(g.resultado)).length;
    status(`Schedule Analyzer: nota ${n1(r.nota)} (${r.saude}), ${nao} de ${r.regras.length} regra(s) não atendida(s), ${cods.size} atividade(s) apontada(s)` + (achadas == null ? '' : achadas === cods.size ? ', todas encontradas no cronograma' : achadas ? `, ${achadas} encontradas no cronograma aberto` : `. Nenhuma existe no cronograma aberto: o relatório é de ${r.projeto || 'outro projeto'}`));
    saVer();
  } catch (err) { status('Não foi possível ler a avaliação: ' + err.message); }
}
async function openSA() {
  if (isDesktop) { const [f] = await pickFiles('Importar avaliação do Schedule Analyzer', 'Avaliação de qualidade (PDF)', ['pdf'], false); if (f) impSA(f); }
  else { const i = document.createElement('input'); i.type = 'file'; i.accept = '.pdf'; i.onchange = () => { const f = i.files[0]; if (f) impSA(f); }; i.click(); }
}
function saVer() {
  const b = $('saBody'), r = sAnal;
  if (!r) { b.innerHTML = '<p class="vazio">Nenhuma avaliação importada. No Schedule Analyzer, gere o relatório “Avaliação de qualidade” em PDF e importe aqui (Suíte FV › Importar avaliação).</p>'; $('saDlg').showModal(); return; }
  const cor = /Saud/.test(r.saude) ? '#16a34a' : /Crít/.test(r.saude) ? '#dc2626' : '#d97706';
  b.innerHTML = `<div style="display:flex;gap:16px;align-items:center;margin-bottom:8px"><div style="font-size:34px;font-weight:700;color:${cor}">${n1(r.nota)}</div><div><b style="color:${cor}">${esc(r.saude || '')}</b><br><small>${esc(r.projeto)}<br>${esc(r.origem)} · perfil ${esc(r.perfil)} · versão ${esc(r.versao)}${r.corte ? ' · corte ' + esc(r.corte) : ''} · ${esc(r.arquivo || '')}</small></div></div>`
    + (r.categorias.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${r.categorias.map(c => `<span style="border:1px solid var(--linha);border-radius:8px;padding:3px 8px;font-size:12px">${esc(c.nome)} <b>${n1(c.nota)}</b></span>`).join('')}</div>` : '')
    + '<table class="rs"><thead><tr><th>Regra</th><th>Resultado</th><th>Nota</th><th>Pontos</th><th>Atividades</th></tr></thead><tbody>'
    + r.regras.map((g, i) => { const nao = /Não atende/.test(g.resultado), ach = g.atividades.filter(c => taskByCode(c)).length;
      return `<tr${nao ? '' : ' style="color:#9a9aa2"'}><td><b>${esc(g.codigo)}</b> ${esc(g.regra)}${g.severidade ? ` <small>(${esc(g.severidade)})</small>` : ''}${nao && g.recomendacao ? `<br><small>${esc(g.recomendacao)}</small>` : ''}</td><td>${esc(g.resultado)}</td><td>${n1(g.nota)}</td><td>${g.pontos ? n1(g.pontos) : '0'}</td><td>${g.atividades.length ? `<button data-sa="${i}" title="Seleciona essas atividades e as peças delas">${g.atividades.length}${g.parcial ? ` de ${g.ocorrencias}` : ''} · ver</button>${xer && ach < g.atividades.length ? `<br><small>${ach} no cronograma</small>` : ''}` : g.ocorrencias ? String(g.ocorrencias) : '—'}</td></tr>`; }).join('')
    + '</tbody></table>' + (r.regras.some(g => g.parcial) ? '<p style="font-size:12px;color:var(--suave)">O PDF mostra no máximo 50 atividades por regra; as demais estão no relatório em Excel do Schedule Analyzer.</p>' : '');
  $('saDlg').showModal();
}
$('saBody').addEventListener('click', e => {
  const bt = e.target.closest('[data-sa]'); if (!bt || !sAnal) return;
  const g = sAnal.regras[+bt.dataset.sa], ts = g.atividades.map(taskByCode).filter(Boolean);
  if (!ts.length) { status('Nenhuma dessas atividades existe no cronograma aberto'); return; }
  const els = new Set(); for (const t of ts) for (const e2 of linkCount.get(t) || []) els.add(e2);
  pick3d = new Set(); selTask = ts[0]; selWbs = null; selected = els; query = ''; 
  $('saDlg').close(); if (els.size) fitSel(); renderGantt(); paint(); showInfo();
  status(`${g.codigo} ${g.regra}: ${ts.length} atividade(s), ${els.size} peça(s) selecionada(s). Para ver no 3D: Filtros › Mapa de calor › Qualidade do cronograma`);
});
Object.assign(CMD, { saImp: openSA, saVer, saDel: () => { sAnal = null; saMap = null; localStorage.removeItem('p4d-sa-v1'); renderSuite(); showInfo(); paint(); status('Avaliação do Schedule Analyzer removida'); } });
// ---------- corrente crítica (CCPM) ----------
const saveCc = () => { try { jset('p4d-cc-v1', cc); } catch { /* */ } };
const ccMetodo = () => { const m = cc.metodo || (probRes ? 'riscos' : 'corte'); return m === 'riscos' && !probRes ? 'corte' : m; };
function ccFatorBase(metodo) {
  if (metodo === 'riscos' && !probMap) buildProbMap();
  const corte = Math.min(90, Math.max(0, +cc.corte || 0)) / 100;
  return i => {
    const t = i.ref;
    if (metodo === 'riscos') {
      const D = t.durTotal || t.dur0 || 0, w = probMap?.get(t.code);
      if (w?.p50 && w.p90 && D > 0) {
        const d50 = i.cal.work(minOfMs(+w.p50[0]), minOfMs(+w.p50[1])), d90 = i.cal.work(minOfMs(+w.p90[0]), minOfMs(+w.p90[1]));
        if (d50 > 0) return { f50: d50 / D, f90: Math.max(d50, d90) / D };
      }
      return { f50: 1, f90: 1 };
    }
    return { f50: 1 - corte, f90: 1 };
  };
}
const ccNivelar = () => lev.on && xer?.resources && Object.values(lev.limites).some(v => v > 0)
  ? { limits: lev.limites, dem: i => (i.ref.rsrc || []).map(a => ({ r: a.r, qty: a.plan * (1 - Math.min(100, i.ref.pctEff || 0) / 100) })) } : null;
const ccP90 = () => { const d = probRes?.prazo?.p90 ? isoDate(probRes.prazo.p90) : null; return d ? minOfMs(+d) : null; };
const ccPlanoValido = () => cc.plano && xer && (!cc.plano.projeto || cc.plano.projeto === (xer.project || ''));
function ccCalcular() {
  if (!xer || !cpmItems) { status('Abra o cronograma primeiro'); return null; }
  const ms0 = performance.now();
  let metodo = ccMetodo(), fat = ccFatorBase(metodo);
  if (ccPlanoValido()) { // acompanhamento: as durações agressivas são as do plano gravado
    const F = cc.plano.fatores || {}, base = fat; metodo = cc.plano.metodo;
    fat = i => { const f = F[i.ref.code]; return f ? { f50: f[0], f90: f[1] } : base(i); };
  }
  const r = calcCC(cpmItems, fat, { start: cpmStart, lagCal: xer.lagCal, metodo, nivelar: ccNivelar(), pbAte: ccP90() });
  r.metodo = metodo; r.ms = Math.round(performance.now() - ms0);
  if (ccPlanoValido()) {
    const P = cc.plano, fimIt = r.itens.find(i => i.ref.code === P.fimCode);
    r.febre = febre(P, r, i => i.ref.code, code => taskByCode(code)?.pctEff || 0, fimIt?.cal);
  }
  return r;
}
const ccMpd = new Map();
const ccDias = (min, cal) => { if (!cal) return min / 480; let m = ccMpd.get(cal); if (!m) ccMpd.set(cal, m = minPorDia(cal, cpmStart)); return min / m; };
const d1 = x => (Math.round(x * 10) / 10).toLocaleString('pt-BR');
function runCC() {
  ccRes = ccCalcular(); if (!ccRes) return;
  if (!ccRes.cadeia.length) status('Não há atividades a fazer: a corrente crítica fica vazia');
  else status(`Corrente crítica: ${ccRes.cadeia.length} atividade(s), pulmão do projeto ${d1(ccDias(ccRes.pb, ccRes.calFim))} dias úteis, ${ccRes.alim.length} pulmão(ões) de alimentação (${ccRes.ms} ms)`);
  if (cprof.on && cprof.modo === 'calor' && cprof.calor === 'corrente') paint();
  renderCC();
}
function ccGravarPlano() {
  const r = ccRes || ccCalcular(); if (!r || !r.cadeia.length) return;
  cc.plano = null; const metodo = ccMetodo(), fat = ccFatorBase(metodo);
  const n = calcCC(cpmItems, fat, { start: cpmStart, lagCal: xer.lagCal, metodo, nivelar: ccNivelar(), pbAte: ccP90() });
  const F = {}; for (const i of n.itens) if (!i.done) F[i.ref.code] = [Math.round(i.f50 * 1e4) / 1e4, Math.round(i.f90 * 1e4) / 1e4];
  const fim = n.byId.get(n.fimId);
  cc.plano = { projeto: xer.project || '', criado: isoD(dataStatus() || new Date()), metodo, corte: +cc.corte, pb: n.pb, ccFim: n.ccFim, fimCode: fim?.ref.code,
    prometido: isoD(fromMin(n.fimPrometido)), cadeia: n.cadeia.map(id => { const i = n.byId.get(id); return { code: i.ref.code, agg: i.dur }; }), fatores: F, hist: [] };
  ccRes = ccCalcular(); ccPonto(); saveCc(); renderCC();
  status(`Plano de corrente crítica gravado: término prometido ${dd(fromMin(n.fimPrometido))} (corrente ${dd(fromMin(n.ccFim))} + pulmão ${d1(ccDias(n.pb, fim?.cal))} dias úteis)`);
}
function ccPonto() { // registra (ou troca) o ponto da data de status no gráfico de febre
  if (!ccPlanoValido()) { status('Grave o plano da corrente crítica antes'); return; }
  const r = ccRes = ccCalcular(); if (!r?.febre) return;
  const data = isoD(dataStatus() || new Date()), h = cc.plano.hist.filter(p => p.data !== data);
  h.push({ data, x: Math.round(r.febre.pctCadeia * 1000) / 1000, y: Math.round(r.febre.consumo * 1000) / 1000 });
  h.sort((a, b) => a.data < b.data ? -1 : 1); cc.plano.hist = h; saveCc(); renderCC();
  status(`Gráfico de febre: ${data.split('-').reverse().join('/')} · corrente ${Math.round(r.febre.pctCadeia * 100)}% concluída · pulmão ${Math.round(r.febre.consumo * 100)}% consumido (${zonaFebre(r.febre.pctCadeia, r.febre.consumo)})`);
}
const ZONA_COR = { verde: '#16a34a', amarelo: '#eab308', vermelho: '#dc2626' };
function drawFebre(cv, plano, atual) {
  const W = cv.width = cv.clientWidth * devicePixelRatio, H = cv.height = cv.clientHeight * devicePixelRatio, g = cv.getContext('2d'), k = devicePixelRatio;
  g.clearRect(0, 0, W, H); g.font = `${11 * k}px Segoe UI, system-ui, sans-serif`;
  const L = 56 * k, R = W - 12 * k, T = 14 * k, B = H - 34 * k, YM = 1.2;
  const X = x => L + (R - L) * x, Y = y => B - (B - T) * Math.min(YM, Math.max(0, y)) / YM;
  const zona = (f, cor) => { g.fillStyle = cor; g.beginPath(); g.moveTo(X(0), Y(0)); for (let i = 0; i <= 20; i++) g.lineTo(X(i / 20), Y(f(i / 20))); g.lineTo(X(1), Y(0)); g.closePath(); g.fill(); };
  g.fillStyle = '#fde2e2'; g.fillRect(X(0), Y(YM), X(1) - X(0), Y(0) - Y(YM));
  zona(x => Math.min(YM, 0.35 + 0.65 * x), '#fef3c7'); zona(x => 0.15 + 0.55 * x, '#dcfce7');
  g.strokeStyle = '#d4d4d8'; g.lineWidth = k; g.fillStyle = '#6d6e71'; g.textAlign = 'right'; g.textBaseline = 'middle';
  for (const y of [0, 0.25, 0.5, 0.75, 1]) { g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(1), Y(y)); g.stroke(); g.fillText(Math.round(y * 100) + '%', L - 4 * k, Y(y)); }
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (const x of [0, 0.25, 0.5, 0.75, 1]) g.fillText(Math.round(x * 100) + '%', X(x), B + 4 * k);
  g.fillText('corrente crítica concluída', (L + R) / 2, B + 18 * k);
  g.save(); g.translate(4 * k, (T + B) / 2); g.rotate(-Math.PI / 2); g.textBaseline = 'top'; g.fillText('pulmão do projeto consumido', 0, 0); g.restore();
  if (!plano) { g.fillStyle = '#4d4d4f'; g.textBaseline = 'middle'; g.fillText('Grave o plano para acompanhar o pulmão', (L + R) / 2, (T + B) / 2); return; }
  const pts = [...plano.hist];
  if (atual?.febre && !pts.some(p => p.data === isoD(dataStatus() || new Date()))) pts.push({ x: atual.febre.pctCadeia, y: atual.febre.consumo, hoje: true });
  g.strokeStyle = '#4d4d4f'; g.lineWidth = 1.5 * k; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p.x), Y(p.y)) : g.moveTo(X(p.x), Y(p.y))); g.stroke();
  pts.forEach((p, i) => { g.fillStyle = ZONA_COR[zonaFebre(p.x, p.y)]; g.beginPath(); g.arc(X(p.x), Y(p.y), (i === pts.length - 1 ? 6 : 4) * k, 0, 7); g.fill(); g.strokeStyle = p.hoje ? '#4d4d4f' : '#fff'; g.lineWidth = k; if (p.hoje) g.setLineDash([2 * k, 2 * k]); g.stroke(); g.setLineDash([]);
    if (p.data && (i === pts.length - 1 || pts.length <= 6)) { g.fillStyle = '#4d4d4f'; g.textAlign = 'left'; g.textBaseline = 'bottom'; g.fillText(p.data.slice(5, 7) + '/' + p.data.slice(2, 4), X(p.x) + 6 * k, Y(p.y) - 3 * k); } });
}
function renderCC() {
  if (bottomTab !== 'cc') return;
  $('ccCorte').value = cc.corte; $('ccMet').value = ccMetodo(); $('ccMet').options[0].disabled = !probRes;
  $('ccCorte').disabled = ccMetodo() === 'riscos';
  const temPlano = ccPlanoValido();
  $('ccPonto').disabled = $('ccDel').disabled = !temPlano; $('ccXls').disabled = !ccRes;
  drawFebre($('ccCv'), temPlano ? cc.plano : null, ccRes);
  const box = $('cctab');
  if (!ccRes) { box.innerHTML = '<p class="vazio">Clique em “Calcular”. A corrente crítica é a sequência de atividades que comanda o término levando em conta a lógica <b>e os recursos</b> (com o nivelamento ligado). As durações são reduzidas para a estimativa agressiva (P50 do FV Riscos, ou o corte informado) e a segurança tirada de cada atividade vai para pulmões: um no fim do projeto e um em cada cadeia que alimenta a corrente. Depois grave o plano e, a cada data de status, registre o ponto no gráfico de febre.</p>'; $('ccsum').textContent = ''; return; }
  const r = ccRes, it = id => r.byId.get(id), T = id => it(id).ref;
  const nm = t => `<b>${esc(t.code)}</b> ${esc(String(t.name || '').slice(0, 54))}`;
  const pbD = ccDias(r.pb, r.calFim), cpmFim = cpmInfo?.finish;
  const nRec = r.tipos.filter(x => x === 'recurso').length;
  let resumo = `<div class="ccres"><div><b>Corrente crítica:</b> ${r.cadeia.length} atividade(s)${nRec ? `, ${nRec} ligação(ões) por recurso` : ''} · durações ${r.metodo === 'riscos' ? 'P50 do FV Riscos' : `com corte de ${cc.corte}%`}</div>`;
  resumo += temPlano ? `<div>Término pelo CPM: <b>${cpmFim != null ? dd(fromMin(cpmFim)) : '—'}</b> · corrente agressiva hoje termina <b>${dd(fromMin(r.febre?.fimHoje ?? r.ccFim))}</b> (no plano: ${dd(fromMin(cc.plano.ccFim))}, pulmão de ${d1(ccDias(cc.plano.pb, r.calFim))} dias úteis)`
    : `<div>Término pelo CPM: <b>${cpmFim != null ? dd(fromMin(cpmFim)) : '—'}</b> · corrente agressiva termina <b>${dd(fromMin(r.ccFim))}</b> + pulmão do projeto <b>${d1(pbD)} dias úteis</b> = término prometido <b>${dd(fromMin(r.fimPrometido))}</b>`;
  if (probRes?.prazo?.p90) resumo += ` · FV Riscos P90: <b>${dd(isoDate(probRes.prazo.p90))}</b>`;
  if (!temPlano && r.metodo === 'riscos' && r.pb > r.pbSsq) resumo += `<br><small>O pulmão do projeto vai até o P90 do FV Riscos, que inclui os eventos de risco e o atraso das junções; só a variação das durações da corrente daria ${d1(ccDias(r.pbSsq, r.calFim))} dias úteis.</small>`;
  resumo += '</div>';
  if (r.cadeia.length) { const a = it(r.cadeia[0]), trab = r.cadeia.reduce((s, id) => s + it(id).dur, 0), vao = r.calFim.work(a.es, r.ccFim);
    if (vao > 0 && trab / vao < 0.5) resumo += `<div class="ccnota">${Math.round((1 - trab / vao) * 100)}% do tempo da corrente são defasagens (lags) e esperas entre atividades, que não são reduzidas nem protegidas pelo pulmão. Se elas representam trabalho, troque-as por atividades com duração no cronograma.</div>`; }
  if (r.febre && temPlano) {
    const f = r.febre, z = zonaFebre(f.pctCadeia, f.consumo);
    resumo += `<div>Plano gravado em ${cc.plano.criado.split('-').reverse().join('/')}: prometido <b>${cc.plano.prometido.split('-').reverse().join('/')}</b> · hoje a corrente está <b>${Math.round(f.pctCadeia * 100)}%</b> concluída e o pulmão <b style="color:${ZONA_COR[z]}">${Math.round(f.consumo * 100)}% consumido (${z})</b>${f.atraso > 0 ? ` · ${d1(ccDias(f.atraso, r.calFim))} dias úteis usados` : f.atraso < 0 ? ` · ${d1(ccDias(-f.atraso, r.calFim))} dias úteis adiantado` : ''}</div>`;
  }
  resumo += '</div>';
  const ruins = r.alim.filter(a => a.fb > 0 && a.folga < a.fb);
  $('ccsum').textContent = `${r.cadeia.length} na corrente · ${r.alim.length} pulmões de alimentação${ruins.length ? ` · ${ruins.length} sem folga suficiente` : ''} · ${r.ms} ms`;
  const linhaC = (id, k) => { const i = it(id), t = i.ref; return `<tr data-t="${esc(t.code)}"><td>${k + 1}</td><td>${nm(t)}</td><td class="num">${d1(ccDias(i.full, i.cal))} → <b>${d1(ccDias(i.dur, i.cal))}</b></td><td>${dd(fromMin(i.es))}</td><td>${dd(fromMin(i.ef))}</td><td>${k ? (r.tipos[k - 1] === 'recurso' ? '<span class="ccrec">recurso</span>' : 'lógica') : (i.active ? 'em andamento' : 'início')}</td><td class="num">${Math.round(t.pctEff || 0)}%</td></tr>`; };
  const linhaA = a => { const fimT = T(a.fimId), j = T(a.junta), falta = a.fb - a.folga, cal = it(a.fimId).cal;
    return `<tr data-t="${esc(fimT.code)}" class="${falta > 0 && a.fb > 0 ? 'ccruim' : ''}"><td>${nm(j)}</td><td>${nm(fimT)}${a.tarefas.length > 1 ? `<br><small>cadeia de ${a.tarefas.length} atividades desde ${esc(T(a.tarefas[0]).code)}</small>` : ''}</td><td class="num">${d1(ccDias(a.fb, cal))}</td><td class="num">${d1(ccDias(Math.max(0, a.folga), cal))}</td><td>${a.fb <= 0 ? '<small>sem segurança a proteger</small>' : falta > 0 ? `antecipe ${d1(ccDias(falta, cal))} dias úteis` : 'protegida'}</td></tr>`; };
  box.innerHTML = resumo + '<h4>Corrente crítica (na ordem)</h4><table><thead><tr><th>#</th><th>Atividade</th><th>Duração (dias úteis)</th><th>Início</th><th>Término</th><th>Ligada por</th><th>%</th></tr></thead><tbody>' + r.cadeia.map(linhaC).join('') + '</tbody></table>'
    + (r.alim.length ? '<h4>Pulmões de alimentação (onde outra cadeia entra na corrente)</h4><table><thead><tr><th>Entra na atividade da corrente</th><th>Última atividade da cadeia</th><th>Pulmão</th><th>Folga hoje</th><th>Situação</th></tr></thead><tbody>' + r.alim.slice(0, 300).map(linhaA).join('') + '</tbody></table>' : '');
}
$('cctab').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-t]'); if (!tr) return;
  const t = taskByCode(tr.dataset.t); if (!t) return;
  pick3d = new Set(); selTask = t; selWbs = null; selected = new Set(linkCount.get(t) || []);
  if (selected.size) fitSel(); renderGantt(); paint(); showInfo();
  status(`${t.code} ${t.name || ''}: ${selected.size} peça(s) ligada(s)`);
});
$('ccRun').onclick = runCC;
$('ccCorte').onchange = e => { cc.corte = Math.min(90, Math.max(0, +e.target.value || 0)); saveCc(); if (ccRes) runCC(); };
$('ccMet').onchange = e => { cc.metodo = e.target.value; saveCc(); if (xer) runCC(); else renderCC(); };
$('ccPlan').onclick = ccGravarPlano;
$('ccPonto').onclick = ccPonto;
let ccDelArm = 0;
$('ccDel').onclick = () => { if (!cc.plano) return; if (Date.now() - ccDelArm > 4000) { ccDelArm = Date.now(); status('Clique de novo em “Apagar plano” para confirmar: o plano e o histórico do gráfico de febre serão apagados'); return; } ccDelArm = 0; cc.plano = null; saveCc(); ccRes = ccCalcular(); renderCC(); status('Plano da corrente crítica apagado'); };
$('ccXls').onclick = async () => {
  if (!ccRes) return;
  const r = ccRes, it = id => r.byId.get(id);
  const s1 = { name: 'Corrente crítica', cols: [{ h: '#', w: 5 }, { h: 'Atividade', w: 18 }, { h: 'Nome', w: 46 }, { h: 'Duração original (d)', w: 12 }, { h: 'Duração agressiva (d)', w: 12 }, { h: 'Início', w: 12 }, { h: 'Término', w: 12 }, { h: 'Ligada por', w: 10 }, { h: '% concluído', w: 10 }],
    rows: r.cadeia.map((id, k) => { const i = it(id); return [k + 1, i.ref.code, i.ref.name || '', Math.round(ccDias(i.full, i.cal) * 10) / 10, Math.round(ccDias(i.dur, i.cal) * 10) / 10, fromMin(i.es), fromMin(i.ef), k ? r.tipos[k - 1] : '', Math.round(i.ref.pctEff || 0)]; }) };
  s1.rows.push([], ['', 'Pulmão do projeto (dias úteis)', '', '', Math.round(ccDias(r.pb, r.calFim) * 10) / 10], ['', 'Término prometido', '', '', '', '', fromMin(r.fimPrometido)]);
  const s2 = { name: 'Pulmões de alimentação', cols: [{ h: 'Entra em', w: 18 }, { h: 'Nome', w: 40 }, { h: 'Fim da cadeia', w: 18 }, { h: 'Nome', w: 40 }, { h: 'Atividades na cadeia', w: 10 }, { h: 'Pulmão (d)', w: 10 }, { h: 'Folga hoje (d)', w: 10 }, { h: 'Antecipar (d)', w: 10 }],
    rows: r.alim.map(a => { const j = it(a.junta).ref, f = it(a.fimId), c = f.cal; return [j.code, j.name || '', f.ref.code, f.ref.name || '', a.tarefas.length, Math.round(ccDias(a.fb, c) * 10) / 10, Math.round(ccDias(Math.max(0, a.folga), c) * 10) / 10, a.fb > a.folga ? Math.round(ccDias(a.fb - a.folga, c) * 10) / 10 : 0]; }) };
  const sh = [s1, s2];
  if (ccPlanoValido() && cc.plano.hist.length) sh.push({ name: 'Gráfico de febre', cols: [{ h: 'Data', w: 12 }, { h: 'Corrente concluída (%)', w: 14 }, { h: 'Pulmão consumido (%)', w: 14 }, { h: 'Zona', w: 10 }], rows: cc.plano.hist.map(p => [p.data.split('-').reverse().join('/'), Math.round(p.x * 1000) / 10, Math.round(p.y * 1000) / 10, zonaFebre(p.x, p.y)]) });
  try { const path = await saveBytes('corrente-critica.xlsx', writeXlsx(sh), 'Planilha Excel', ['xlsx']); status(path ? 'Planilha salva: ' + path.split(/[\\/]/).pop() : 'Cancelado'); } catch (err) { status('Erro ao salvar: ' + err.message); }
};
new ResizeObserver(() => { if (bottomTab === 'cc') drawFebre($('ccCv'), ccPlanoValido() ? cc.plano : null, ccRes); }).observe($('ccCv'));
// ---------- verificação de construtibilidade (sequência física x cronograma) ----------
const DISC_ORD = { C: 0, S: 1, E: 1, M: 2 }; // C civil, S/E estrutura, M mecânica
let seqRes = null, seqRow = -1, seqIgn = new Set(jget('p4d-seqign-v1', []));
const saveSeqIgn = () => jset('p4d-seqign-v1', [...seqIgn]);
function runSeq() {
  if (!xer || !elements.length) { status('Abra o cronograma e os modelos antes de verificar a sequência'); seqRes = null; renderSeq(); return; }
  for (const o of root.children) o.updateMatrixWorld(true);
  const mpu = unitRef(), tol = Math.max(0, +$('seqTol').value || 0) / 100 / mpu, folgaDias = Math.max(0, +$('seqDias').value || 0) + 0.5;
  const bx = new THREE.Box3(), itens = [];
  elements.forEach((el, i) => {
    if (!el.task || !el.start || isHid(el)) return; // peça com várias atividades (faixa) fica fora
    const pd = profDef(profOf(el)); if (pd && pd.tipo && pd.tipo !== 'instalar') return; // só construção
    worldBox(el, bx); if (bx.isEmpty()) return;
    itens.push({ b: [bx.min.x, bx.min.y, bx.min.z, bx.max.x, bx.max.y, bx.max.z], s: +el.start, e: +el.end, t: el.task.code, ref: i, r: DISC_ORD[String(el.info.disc || '').toUpperCase()[0]] });
  });
  const rb = new THREE.Box3(), inv = new THREE.Matrix4(), cache = new Map();
  const toca = (el, reg) => el.meshes.some(m => {
    const g = m.geometry; if (!g?.attributes?.position) return false;
    if (!g.boundsTree) g.boundsTree = new MeshBVH(g, { indirect: true });
    rb.min.set(reg[0], reg[1], reg[2]); rb.max.set(reg[3], reg[4], reg[5]);
    return g.boundsTree.intersectsBox(rb, inv.copy(m.matrixWorld).invert());
  });
  const confirma = (a, b, reg) => { const k = a.ref + '|' + b.ref; if (!cache.has(k)) cache.set(k, toca(elements[b.ref], reg) && toca(elements[a.ref], reg)); return cache.get(k); };
  const t0 = performance.now(), r = checkSequence(itens, { tol, folgaDias, confirma });
  const byCode = c => taskByCode(c);
  for (const g of r.grupos) {
    g.k = g.cima + '>' + g.apoio;
    const tc = byCode(g.cima), ta = byCode(g.apoio);
    g.lig = (tc?.preds || []).find(p => p.id === ta?.id) || null;
  }
  const ks = new Set(r.grupos.map(g => g.k)); for (const g of r.grupos) g.mutuo = ks.has(g.apoio + '>' + g.cima);
  seqRes = { ...r, ms: Math.round(performance.now() - t0), quando: Date.now() };
  seqRow = -1; renderSeq();
  const n = seqRes.grupos.filter(g => !seqIgn.has(g.k)).length;
  status(n ? `Sequência construtiva: ${n} problema(s) entre atividades (${seqRes.pares} pares de peças) em ${seqRes.pecas} peças verificadas` : `Sequência construtiva: nenhum problema em ${seqRes.pecas} peças verificadas`);
}
const TIPO_TXT = { FS: 'TI', SS: 'II', FF: 'TT', SF: 'IT', PR_FS: 'TI', PR_SS: 'II', PR_FF: 'TT', PR_SF: 'IT' };
function renderSeq() {
  if (bottomTab !== 'seq') return;
  const showIgn = $('seqIgn').checked;
  if (!seqRes) { $('stab').innerHTML = '<p class="vazio">Clique em “Verificar sequência”. O programa procura peças apoiadas sobre outras (pela geometria) e confere se a atividade da peça de cima só começa depois que a da peça de apoio termina. Ex.: estrutura metálica sobre a fundação, equipamento sobre o suporte.</p>'; $('ssum').textContent = ''; $('seqFixAll').disabled = $('seqXls').disabled = true; return; }
  const list = seqRes.grupos.map((g, i) => ({ g, i })).filter(({ g }) => showIgn || !seqIgn.has(g.k));
  const abertos = seqRes.grupos.filter(g => !seqIgn.has(g.k));
  $('ssum').textContent = `${abertos.length} problema(s) · ${seqRes.pecas} peças verificadas · ${seqRes.ms} ms`;
  $('seqFixAll').disabled = !abertos.some(g => !g.mutuo); $('seqXls').disabled = !seqRes.grupos.length;
  if (!list.length) { $('stab').innerHTML = '<p class="vazio">Nenhum problema de sequência: toda peça apoiada começa depois que a peça de apoio termina.</p>'; return; }
  const nm = c => { const t = taskByCode(c); return `<b>${esc(c)}</b> ${esc(String(t?.name || '').slice(0, 46))}`; };
  $('stab').innerHTML = '<table><thead><tr><th>Dias</th><th>Atividade da peça de cima (começa)</th><th>Atividade da peça de apoio (termina)</th><th>Peças</th><th>Ligação hoje</th><th>Ação</th></tr></thead><tbody>' +
    list.map(({ g, i }) => `<tr data-i="${i}" class="${i === seqRow ? 'sel' : ''}${seqIgn.has(g.k) ? ' ign' : ''}"><td class="dias">${Math.round(g.dias)}</td><td>${nm(g.cima)}<br><small>começa ${dd(new Date(g.sCima))}</small></td><td>${nm(g.apoio)}<br><small>termina ${dd(new Date(g.eApoio))}</small></td><td>${g.pecasCima.size} sobre ${g.pecasApoio.size}${g.antes ? '<br><small style="color:var(--crit)">termina antes do apoio começar</small>' : ''}</td><td>${g.lig ? `${TIPO_TXT[g.lig.type] || g.lig.type}${g.lig.lag ? ' ' + dn(g.lig.lag) + 'd' : ''}` : '<small>nenhuma</small>'}</td><td class="acao">${g.mutuo ? '<small title="As duas atividades têm peças apoiadas uma na outra (montagem intercalada, ex.: concreto e aço por andar). Uma ligação término-início criaria um ciclo: divida as peças em partes (Vínculo 4D › Dividir em partes) e ligue cada parte à sua etapa, ou ignore.">intercaladas: dividir em partes</small> ' : `<button data-fix="${i}" title="Cria a ligação término-início ${esc(g.apoio)} → ${esc(g.cima)} e recalcula o cronograma">Criar ligação TI</button>`}<button data-ign="${i}">${seqIgn.has(g.k) ? 'Reativar' : 'Ignorar'}</button></td></tr>`).join('') + '</tbody></table>';
}
function seqFix(gs) {
  const novos = gs.filter(g => !g.mutuo && taskByCode(g.cima) && taskByCode(g.apoio));
  if (!novos.length) return;
  for (const g of novos) addPred(g.apoio, g.cima, 'FS', 0);
  const f0 = cpmInfo?.finish;
  logicChanged(`${novos.length} ligação(ões) término-início criada(s) pela verificação de sequência`);
  if (cpmInfo?.loops) { for (const g of novos) delPred(g.apoio, g.cima); logicChanged(); runSeq(); status('As ligações criariam um ciclo no cronograma e foram desfeitas. Confira a lógica dessas atividades'); return; }
  const f1 = cpmInfo?.finish;
  runSeq();
  status(`${novos.length} ligação(ões) TI criada(s) (Propriedades › Lógica mostra e desfaz).${f0 != null && f1 != null && f1 !== f0 ? ` Término do projeto: ${fmt(fromMin(f0))} → ${fmt(fromMin(f1))}` : ' O término do projeto não mudou'}`);
}
$('seqRun').onclick = runSeq;
$('seqIgn').onchange = renderSeq;
$('seqFixAll').onclick = () => seqFix(seqRes.grupos.filter(g => !seqIgn.has(g.k)));
$('stab').addEventListener('click', e => {
  if (!seqRes) return;
  const f = e.target.closest('[data-fix]'); if (f) { seqFix([seqRes.grupos[+f.dataset.fix]]); return; }
  const ig = e.target.closest('[data-ign]'); if (ig) { const g = seqRes.grupos[+ig.dataset.ign]; seqIgn.has(g.k) ? seqIgn.delete(g.k) : seqIgn.add(g.k); saveSeqIgn(); renderSeq(); return; }
  const tr = e.target.closest('tr[data-i]'); if (!tr) return;
  const g = seqRes.grupos[seqRow = +tr.dataset.i];
  const els = [...g.pecasCima, ...g.pecasApoio].map(i => elements[i]).filter(Boolean);
  pick3d = new Set(); selTask = taskByCode(g.cima); selWbs = null; selected = new Set(els);
  cur = Math.min(Math.max(g.sCima + DAY, t0), t1); $('slider').value = (cur - t0) / (t1 - t0) * 1000;
  fitSel(); paint(); showInfo(); renderSeq();
  status(`${g.pecasCima.size} peça(s) de ${g.cima} sobre ${g.pecasApoio.size} de ${g.apoio}; a simulação foi para ${dd(new Date(cur))}, quando a de cima começa e a de apoio ainda não terminou`);
});
$('seqXls').onclick = async () => {
  if (!seqRes) return;
  const nmT = c => taskByCode(c)?.name || '';
  const sheet = { name: 'Sequência construtiva', cols: [{ h: 'Dias', w: 8 }, { h: 'Atividade de cima', w: 18 }, { h: 'Nome', w: 40 }, { h: 'Começa', w: 12 }, { h: 'Atividade de apoio', w: 18 }, { h: 'Nome', w: 40 }, { h: 'Termina', w: 12 }, { h: 'Peças de cima', w: 10 }, { h: 'Peças de apoio', w: 10 }, { h: 'Ligação hoje', w: 12 }, { h: 'Situação', w: 12 }],
    rows: seqRes.grupos.map(g => [Math.round(g.dias), g.cima, nmT(g.cima), dd(new Date(g.sCima)), g.apoio, nmT(g.apoio), dd(new Date(g.eApoio)), g.pecasCima.size, g.pecasApoio.size, g.lig ? (TIPO_TXT[g.lig.type] || g.lig.type) : '', seqIgn.has(g.k) ? 'ignorado' : 'aberto']) };
  try { const path = await saveBytes('sequencia-construtiva.xlsx', writeXlsx([sheet]), 'Planilha Excel', ['xlsx']); status(path ? 'Planilha salva: ' + path.split(/[\\/]/).pop() : 'Cancelado'); } catch (err) { status('Erro ao salvar: ' + err.message); }
};
CMD.ccTab = () => { setBottom('cc'); if (!ccRes && xer) runCC(); };
CMD.seqTab = () => { setBottom('seq'); if (!seqRes && xer && elements.length) runSeq(); };
// ---------- assistente (base de respostas local, como no FV Riscos / FV Custos / FV Change) ----------
const asLink = (aba, cmd, txt) => `<a href="#" class="asIr" data-ir="${aba}"${cmd ? ` data-alvo="${cmd}"` : ''}>${txt} ›</a>`;
function asGo(aba, cmd) {
  const b = document.querySelector(`.rb-tabs button[data-tab="${aba}"]`); if (!b) return;
  selTab(b); if (ribbon.classList.contains('rbcol')) rbOpen(true);
  if (!cmd) return;
  const t = document.querySelector(`.rb-pane[data-pane="${aba}"] [data-cmd="${cmd}"]`); if (!t) return;
  t.classList.remove('asFlash'); void t.offsetWidth; t.classList.add('asFlash'); setTimeout(() => t.classList.remove('asFlash'), 2600);
}
const asCtx = {
  link: asLink, xer: () => xer, els: () => elements, linkCount: () => linkCount, selTask: () => selTask, selected: () => selected,
  cur: () => cur, cpmInfo: () => cpmInfo, base: () => curBase(), fromMin, fmt, brlK, taskCost: () => taskCost, costAt: () => (elements.length || xer) ? costAt() : '',
  probRes: () => probRes, probMap: () => { if (probRes && !probMap) buildProbMap(); return probMap; }, ctests: () => ctests, levInfo: () => levInfo, sAnal: () => sAnal, ccInfo: () => { if (!ccRes && xer && cpmItems) ccRes = ccCalcular(); if (!ccRes) return null; const P = ccPlanoValido() ? cc.plano : null; return { n: ccRes.cadeia.length, rec: ccRes.tipos.filter(x => x === 'recurso').length, metodo: ccRes.metodo, corte: cc.corte, pbDias: ccDias(ccRes.pb, ccRes.calFim), ccFim: fromMin(ccRes.ccFim), prometido: fromMin(ccRes.fimPrometido), alim: ccRes.alim.length, ruins: ccRes.alim.filter(a => a.fb > 0 && a.folga < a.fb).length, plano: P ? { prometido: P.prometido, pts: P.hist.length } : null, febre: P && ccRes.febre ? { x: ccRes.febre.pctCadeia, y: ccRes.febre.consumo, zona: zonaFebre(ccRes.febre.pctCadeia, ccRes.febre.consumo) } : null }; },
  dataStatus, loaded: () => loaded, stAt, seqRes: () => seqRes, seqIgn: () => seqIgn, isManual: e => manual.has(keyOf(e)),
  taskById: () => new Map((xer?.tasks || []).map(t => [t.id, t])),
};
const assistant = createAssistant({ base: buildKb(asCtx), ir: asGo, ola: {
  texto: '<p>Olá! Sou o assistente do FV Planner 4D. Pergunte como fazer algo no programa ou peça para eu explicar um resultado: término, caminho crítico, atrasos, cores do 4D, custos e riscos. Selecione uma atividade ou peça e pergunte “explique”.</p>',
  sugestoes: ['comecar', 'status', 'atividade', 'q_lista'] } });
CMD.assist = () => assistant.abre(!assistant.aberto);
// ---------- menu do botão direito (vista 3D, Gantt, árvore do modelo) ----------
const cmEl = document.createElement('div'); cmEl.id = 'ctxMenu'; cmEl.setAttribute('role', 'menu'); cmEl.hidden = true; document.body.appendChild(cmEl);
let cmAcoes = [];
function ctxMenu(x, y) {
  const tot = selected.size, els = [...selected].filter(e => !e.solto), n = els.length, t = selTask, nm = t ? `${t.code} ${String(t.name || '').slice(0, 38)}` : '';
  const pecas = `${n} peça${n === 1 ? '' : 's'}`;
  const it = [];
  it.push({ txt: t && n ? `Associar ${n === 1 ? 'a peça selecionada' : `as ${pecas} selecionadas`} à atividade <b>${esc(nm)}</b>` : t ? 'Associar à atividade: selecione também peças no modelo' : n ? 'Associar à atividade: selecione também uma atividade no Gantt' : 'Associar: selecione uma atividade e peças do modelo',
    ok: !!(t && n), principal: true, fn: () => { setManual(els, t.code); pick3d = new Set(); selected = new Set(els); renderGantt(); paint(); showInfo(); status(`${pecas} ligada(s) à atividade ${t.code}`); } });
  it.push({ txt: 'Desvincular as peças selecionadas', ok: n > 0, fn: () => { setManual(els, ''); status(`${pecas} sem atividade`); } });
  it.push({ txt: 'Voltar à regra de vínculo', ok: n > 0 && els.some(e => manual.has(keyOf(e))), fn: () => { setManual(els, undefined); status('Vínculo manual desfeito; vale a regra'); } });
  it.push({ txt: 'Marcar como construída (100% na data de status)', ok: n > 0, fn: () => medMarcar(100) }, { txt: 'Tirar a medição de avanço', ok: els.some(e => medicao.has(keyOf(e))), fn: () => medMarcar(null) });
  it.push({ txt: 'Selecionar as peças da atividade', ok: !!t, fn: () => { pick3d = new Set(); selected = new Set(linkCount.get(t) || []); paint(); showInfo(); } });
  it.push(null);
  const cj = tot ? conjuntoDaSel() : null, m1 = tot === 1 && malhaClicada?.userData.el === [...selected][0] ? malhaClicada : null;
  it.push({ txt: cj ? `Selecionar o conjunto <b>${esc(cj.nome.slice(0, 38))}</b> (${cj.xs.length.toLocaleString('pt-BR')} peças)` : 'Selecionar o conjunto: não há grupo acima', ok: !!cj, fn: () => selConjunto(cj) });
  it.push({ txt: `Excluir ${tot === 1 ? 'a peça' : `as ${tot.toLocaleString('pt-BR')} peças`} do modelo <small>Delete</small>`, ok: tot > 0, fn: () => excluirSel() });
  if (m1 && m1.userData.el.meshes.length > 1) it.push({ txt: 'Excluir só o pedaço clicado desta peça', ok: true, fn: () => excluirPedaco(m1) });
  it.push(null);
  it.push({ txt: 'Isolar', ok: tot > 0, fn: () => isolateSel() }, { txt: 'Ocultar', ok: tot > 0, fn: () => hideSel() }, { txt: 'Mostrar tudo', ok: true, fn: () => showAll() }, { txt: 'Enquadrar seleção', ok: tot > 0, fn: () => fitSel() });
  it.push(null);
  it.push({ txt: n ? 'Explicar esta peça (assistente)' : 'Explicar esta atividade (assistente)', ok: !!(n || t), fn: () => { assistant.abre(true); assistant.pergunta(n ? 'Explique a peça selecionada' : 'Explique a atividade selecionada'); } });
  it.push({ txt: 'Limpar seleção', ok: !!(tot || t), fn: () => clearSel() });
  cmAcoes = it;
  cmEl.innerHTML = it.map((a, i) => a ? `<button type="button" role="menuitem" data-i="${i}"${a.ok ? '' : ' disabled'}${a.principal ? ' class="cmPri"' : ''}>${a.txt}</button>` : '<hr>').join('');
  cmEl.hidden = false;
  const w = cmEl.offsetWidth, h = cmEl.offsetHeight;
  cmEl.style.left = Math.max(4, Math.min(x, innerWidth - w - 6)) + 'px'; cmEl.style.top = Math.max(4, Math.min(y, innerHeight - h - 6)) + 'px';
}
const cmClose = () => { cmEl.hidden = true; };
cmEl.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b || b.disabled) return; cmClose(); cmAcoes[+b.dataset.i].fn(); });
cmEl.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerdown', e => { if (!cmEl.hidden && !cmEl.contains(e.target)) cmClose(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !cmEl.hidden) { cmClose(); e.stopImmediatePropagation(); } }, true);
addEventListener('blur', cmClose); addEventListener('resize', cmClose);
$('tlist').addEventListener('contextmenu', e => {
  e.preventDefault();
  const d = e.target.closest('.tn'); const row = d && treeRows[+d.dataset.i];
  if (row && !row.els.every(x => selected.has(x))) { selected = new Set(row.els); pick3d = new Set(selected); paint(); showInfo(); }
  ctxMenu(e.clientX, e.clientY);
});
requestAnimationFrame(loop);
renderGantt();
showInfo();
applyLook(); updBaseUi();

// ---------- curva banana (mais cedo x mais tarde possível) e o mais tarde no modelo ----------
let banCost = null;
function banCalc(pieces) {
  if (!xer || !cpmItems) { if (banRes) { banRes = null; banKey = ''; datasDasPecas(elements, null); } return null; }
  const sd = dataStatus(), key = `${cpmVer}|${ban.base}|${sd ? +sd : ''}`;
  if (key !== banKey || banCost !== taskCost) {
    banKey = key; banCost = taskCost; pieces = true;
    const weight = t => taskCost.get(t.code) || Math.max(0, t.durTotal || t.dur0 || t._dur || 0);
    try { banRes = calcBanana(cpmItems, { base: ban.base, lagCal: xer.lagCal, statusMs: sd ? +sd : Date.now(), weight }); } catch (err) { console.error(err); banRes = null; }
  }
  if (pieces) datasDasPecas(elements, banRes);
  return banRes;
}
function drawBananaNow() { if (bottomTab === 'ban') drawBanana($('banCv'), banCalc(), { cur: xer && t1 > t0 ? cur : null, hover: banHover }); }
// atividades que já passaram das datas mais tarde na data de status (são as que empurram o término)
function banAtrasadas(r) {
  if (!r || r.ind?.antes) return [];
  const sd = r.sd, out = [];
  for (const x of r.rows) {
    const t = x.t; if (x.p >= 1) continue;
    let dias = 0, o = '';
    if (x.as == null && x.l0 < sd) { dias = (sd - x.l0) / 864e5; o = 'não iniciou até o início mais tarde'; }
    if (x.l1 < sd) { const d = (sd - x.l1) / 864e5; if (d >= dias) { dias = d; o = 'não terminou até o término mais tarde'; } }
    if (dias >= 1) out.push({ t, dias: Math.floor(dias), o, lim: o.startsWith('não iniciou') ? x.l0 : x.l1, l0: x.l0, l1: x.l1, p: x.p, w: x.w });
  }
  return out.sort((a, b) => b.dias - a.dias || b.w - a.w);
}
function renderBanana() {
  if (bottomTab !== 'ban') return;
  $('banBase').value = ban.base;
  const r = banCalc(); drawBananaNow();
  const box = $('bantab'), dd = ms => fmt(new Date(ms));
  $('banXls').disabled = !r?.pts?.length; $('ban3d').disabled = $('banSplit').disabled = !r;
  if (!r) { box.innerHTML = '<p class="vazio">Abra um cronograma (XER, XML do P6 ou do MS Project). A curva banana mostra o avanço acumulado se todas as atividades começassem o <b>mais cedo possível</b> e o <b>mais tarde possível</b> sem atrasar o término. O realizado deve ficar entre as duas curvas: abaixo da curva do mais tarde, o término já está em risco.</p>'; $('bansum').textContent = ''; return; }
  const i = r.ind, peso = taskCost.size ? 'custo' : 'duração';
  $('bansum').textContent = `${r.rows.length} atividades · peso = ${peso} · término ${dd(+fromMin(r.finish))}`;
  let h = '';
  if (i && !i.antes) {
    h += `<div class="kp"><div><span>Mais cedo</span><b style="color:#2563eb">${banPct(i.cedo)}</b></div><div><span>Mais tarde</span><b style="color:#d9480f">${banPct(i.tarde)}</b></div><div><span>Realizado</span><b>${banPct(i.real)}</b></div></div>`;
    h += `<p class="banres">Na data de status (${dd(i.data)}): ${banResumo(i)}</p>`;
  } else h += `<p class="banres">${banResumo(i)}</p>`;
  h += `<p class="bannota">${ban.base === 'plano' ? 'Curvas do plano: caminho crítico recalculado com as durações totais desde o início do projeto, sem o avanço.' : 'Curvas do cronograma atual: antes da data de status as três curvas são o realizado; depois, o que falta pelo mais cedo e pelo mais tarde.'} Clique no gráfico para levar a simulação 3D àquela data.</p>`;
  const at = banAtrasadas(r);
  if (at.length) h += `<h4>Já passaram do mais tarde (${at.length})</h4><table><thead><tr><th>Atividade</th><th title="Dias além da data mais tarde">Dias</th><th title="Início mais tarde (se não começou) ou término mais tarde">Limite</th><th>%</th></tr></thead><tbody>` +
    at.slice(0, 200).map(a => `<tr data-t="${esc(a.t.code)}" title="${esc(a.t.name || '')}: ${esc(a.o)}"><td><b>${esc(a.t.code)}</b> ${esc(String(a.t.name || '').slice(0, 30))}</td><td class="num bz-atras">${a.dias}</td><td class="num">${new Date(a.lim).toLocaleDateString('pt-BR')}</td><td class="num">${Math.round(a.p * 100)}</td></tr>`).join('') + '</tbody></table>';
  else if (i && !i.antes) h += '<p class="bannota">Nenhuma atividade passou das datas mais tarde na data de status.</p>';
  box.innerHTML = h;
}
$('banBase').onchange = e => { ban.base = e.target.value; jset('p4d-ban-v1', ban); banCalc(); relink(); renderBanana(); };
$('banCv').addEventListener('mousemove', e => { const b = e.currentTarget.getBoundingClientRect(); banHover = e.clientX - b.left; drawBananaNow(); });
$('banCv').addEventListener('mouseleave', () => { banHover = null; drawBananaNow(); });
$('banCv').addEventListener('click', e => {
  const g = e.currentTarget._geo; if (!g) return; const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left;
  if (x < g.L || x > g.R) return; setCur(g.t0 + (g.t1 - g.t0) * (x - g.L) / (g.R - g.L));
});
new ResizeObserver(() => drawBananaNow()).observe($('banCv'));
$('bantab').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-t]'); if (!tr) return;
  const t = taskByCode(tr.dataset.t); if (!t) return;
  pick3d = new Set(); selTask = t; selWbs = null; selected = new Set(linkCount.get(t) || []);
  if (selected.size) fitSel(); renderGantt(); paint(); showInfo();
  status(`${t.code} ${t.name || ''}: ${selected.size} peça(s) ligada(s)`);
});
const banSetMode = (m1, m2) => {
  simMode = m1; $('simMode').value = m1; split = !!m2; $('splitOn').checked = split; if (m2) { simMode2 = m2; $('simMode2').value = m2; }
  const sd = dataStatus(); relink(); if (sd) setCur(+sd); resize(); updLegend(); paint();
};
$('ban3d').onclick = () => { banSetMode('rtarde'); status('Modelo na data de status: vermelho = atrás do mais tarde (empurra o término), amarelo = atrás do mais cedo mas dentro da folga, verde = em dia com o mais cedo'); };
$('banSplit').onclick = () => { banSetMode('real', 'tarde'); status('Janela 1: realizado · janela 2: mais tarde possível. Mova a data para comparar'); };
$('banXls').onclick = async () => {
  const r = banCalc(); if (!r?.pts?.length) return;
  const at = banAtrasadas(r), sheets = [bananaSheet(r)];
  sheets.push({ name: 'Datas mais tarde', cols: [{ h: 'Código', w: 20 }, { h: 'Atividade', w: 50 }, { h: 'Início mais cedo', w: 13, t: 'd' }, { h: 'Término mais cedo', w: 13, t: 'd' }, { h: 'Início mais tarde', w: 13, t: 'd' }, { h: 'Término mais tarde', w: 13, t: 'd' }, { h: 'Avanço', w: 9, t: 'pct' }, { h: 'Dias além do mais tarde', w: 12, t: 'n' }],
    rows: r.rows.slice().sort((a, b) => a.e0 - b.e0).map(x => { const a = at.find(y => y.t === x.t); return [x.t.code, x.t.name || '', new Date(x.e0), new Date(x.e1), new Date(x.l0), new Date(x.l1), x.p, a ? a.dias : null]; }) });
  try { const path = await saveBytes(`curva-banana-${new Date().toISOString().slice(0, 10)}.xlsx`, writeXlsx(sheets), 'Planilha Excel', ['xlsx']); status(path ? `Planilha salva: ${path.split(/[\\/]/).pop()}` : 'Exportação cancelada'); }
  catch (err) { status('Erro ao salvar a planilha: ' + err.message); }
};
CMD.banana = () => setBottom('ban');

}
