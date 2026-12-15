// Desenho agrupado (BatchedMesh): milhares de peças em poucas chamadas de desenho.
// As malhas originais continuam na cena para seleção, regras, medições, BVH etc.;
// só na hora de desenhar elas são escondidas e o lote desenha no lugar delas.
// Cada modelo (grupo de primeiro nível do root) vira um ou mais lotes com a geometria copiada uma vez;
// cada "classe" de material (tipo, transparência, lados...) é uma cópia leve do lote que divide a mesma geometria.
import * as THREE from 'three';

const MAX_V = 8e6; // vértices por lote
const TYPES = { MeshLambertMaterial: 1, MeshPhongMaterial: 1, MeshBasicMaterial: 1, MeshStandardMaterial: 1 };

export function createBatcher(scene, root) {
  const holder = new THREE.Group(); holder.name = '__lotes'; holder.matrixAutoUpdate = false; scene.add(holder);
  const groups = new Map(); // grupo do modelo -> { chunks, mw, n }
  const classes = []; const classIdx = new Map(); const matCls = new WeakMap();
  const hidden = []; const tmpC = new THREE.Vector4();
  let enabled = true, lastKids = -1;
  const stats = { lotes: 0, instancias: 0, agrupadas: 0, avulsas: 0, buildMs: 0 };

  function classOf(m) {
    const c = matCls.get(m);
    if (c && c.v === m.version) return c.c;
    let k = -1;
    if (TYPES[m.type] && m.visible && !m.map && !m.alphaMap && !m.vertexColors && !m.wireframe && !m.polygonOffset && !(m.clippingPlanes && m.clippingPlanes.length) &&
        !(m.emissive && m.emissive.getHex() !== 0) && !m.emissiveMap && !m.normalMap && !m.bumpMap && !m.envMap) {
      const extra = m.type === 'MeshPhongMaterial' ? `${m.specular.getHex()}|${m.shininess}` : m.type === 'MeshStandardMaterial' ? `${m.roughness}|${m.metalness}` : '';
      const key = [m.type, m.transparent, m.depthWrite, m.depthTest, m.side, m.blending, m.alphaTest, extra].join('|');
      k = classIdx.get(key);
      if (k === undefined) {
        const p = { color: 0xffffff, transparent: m.transparent, depthWrite: m.depthWrite, depthTest: m.depthTest, side: m.side, blending: m.blending, alphaTest: m.alphaTest };
        if (m.type === 'MeshPhongMaterial') Object.assign(p, { specular: m.specular.clone(), shininess: m.shininess });
        if (m.type === 'MeshStandardMaterial') Object.assign(p, { roughness: m.roughness, metalness: m.metalness });
        k = classes.length; classes.push(new THREE[m.type](p)); classIdx.set(key, k);
      }
    }
    matCls.set(m, { v: m.version, c: k });
    return k;
  }

  const eligibleGroup = g => (!g.userData.obj || g.userData.flat2d) && !g.userData.prim && g.userData.mpu;
  const meshOk = o => o.isMesh && !o.isBatchedMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) &&
    o.geometry && o.geometry.attributes.position && o.geometry.attributes.normal && !o.geometry.attributes.position.isInterleavedBufferAttribute &&
    !o.geometry.attributes.normal.isInterleavedBufferAttribute && o.geometry.attributes.position.itemSize === 3;

  function build(g) {
    const t = performance.now();
    g.updateMatrixWorld(true);
    const meshes = []; let n = 0;
    g.traverse(o => { if (o.isMesh) { n++; if (meshOk(o)) meshes.push(o); } });
    const geo = new Map(); // geometria original -> entrada
    const plan = []; // lotes planejados
    const open = { true: null, false: null };
    for (const m of meshes) {
      let e = geo.get(m.geometry);
      if (!e) {
        const src = m.geometry, ix = !!src.index, vc = src.attributes.position.count, ic = ix ? src.index.count : 0;
        let ch = open[ix];
        if (!ch || ch.vc + vc > MAX_V) { ch = { ix, vc: 0, ic: 0, geos: [], meshes: [] }; plan.push(ch); open[ix] = ch; }
        const v = new THREE.BufferGeometry(); v.setAttribute('position', src.attributes.position); v.setAttribute('normal', src.attributes.normal); if (ix) v.setIndex(src.index);
        e = { v, ch, id: -1 }; ch.vc += vc; ch.ic += ic; ch.geos.push(e); geo.set(src, e);
      }
      e.ch.meshes.push(m);
    }
    const chunks = [];
    for (const p of plan) {
      if (!p.meshes.length) continue;
      const base = new THREE.BatchedMesh(p.meshes.length, Math.max(3, p.vc), p.ix ? Math.max(3, p.ic) : 0, classes[0] || new THREE.MeshLambertMaterial());
      for (const e of p.geos) e.id = base.addGeometry(e.v);
      const white = new THREE.Vector4(1, 1, 1, 1);
      const ids = new Int32Array(p.meshes.length);
      p.meshes.forEach((m, i) => {
        const id = base.addInstance(geo.get(m.geometry).id); ids[i] = id;
        base.setMatrixAt(id, m.matrixWorld); base.setVisibleAt(id, false); base.setColorAt(id, white);
      });
      for (const a of Object.values(base.geometry.attributes)) a.clearUpdateRanges();
      base.geometry.index?.clearUpdateRanges();
      chunks.push({ base, meshes: p.meshes, ids, views: [], vcount: [], cls: new Int16Array(p.meshes.length).fill(-1), col: new Float32Array(p.meshes.length * 4) });
    }
    stats.buildMs = Math.round(performance.now() - t);
    return { chunks, mw: g.matrixWorld.clone(), n };
  }

  function view(ch, k) {
    let v = ch.views[k];
    if (v) return v;
    const b = ch.base, g0 = b.geometry;
    b.geometry = new THREE.BufferGeometry();
    v = new THREE.BatchedMesh(1, 3, 0, classes[k]);
    v.copy(b);
    v.geometry.dispose(); b.geometry.dispose();
    b.geometry = g0; v.geometry = g0; v.material = classes[k];
    v.frustumCulled = false; v.matrixAutoUpdate = false; v.raycast = () => {};
    v.visible = false;
    holder.add(v); ch.views[k] = v; ch.vcount[k] = 0;
    return v;
  }

  function dispose(gs) {
    for (const ch of gs.chunks) {
      for (const v of ch.views) if (v) { holder.remove(v); v._matricesTexture?.dispose(); v._colorsTexture?.dispose(); v._indirectTexture?.dispose(); }
      ch.base.dispose();
    }
  }

  function chainVisible(m, g) {
    for (let o = m; o; o = o.parent) { if (!o.visible) return false; if (o === g) return true; }
    return false;
  }

  // Antes de desenhar: atualiza os lotes e esconde as malhas que eles desenham.
  function begin(full = true) {
    if (!full && enabled && hidden.length && root.children.length === lastKids && ![...groups].some(([g, gs]) => { if (g.userData.obj) g.updateMatrixWorld(); return !gs.mw.equals(g.matrixWorld); })) { for (const m of hidden) m.visible = false; return; }
    lastKids = root.children.length;
    hidden.length = 0;
    for (const [g, gs] of groups) if (g.parent !== root || !enabled) { dispose(gs); groups.delete(g); }
    if (!enabled) return;
    root.updateMatrixWorld();
    let agr = 0, avu = 0, inst = 0, lotes = 0;
    for (const g of root.children) {
      if (!eligibleGroup(g)) continue;
      let gs = groups.get(g);
      if (gs) { let n = 0; g.traverse(o => { if (o.isMesh) n++; }); if (n !== gs.n) { dispose(gs); groups.delete(g); gs = null; } }
      if (!gs) { gs = build(g); groups.set(g, gs); }
      const moved = !gs.mw.equals(g.matrixWorld);
      if (moved) gs.mw.copy(g.matrixWorld);
      const gv = root.visible && g.visible;
      for (const ch of gs.chunks) {
        lotes++; inst += ch.meshes.length;
        const { meshes, ids, cls, col } = ch;
        for (let i = 0; i < meshes.length; i++) {
          const m = meshes[i], id = ids[i];
          if (moved) { ch.base.setMatrixAt(id, m.matrixWorld); for (const v of ch.views) if (v) v.setMatrixAt(id, m.matrixWorld); }
          const vis = gv && chainVisible(m, g);
          const k = vis ? classOf(m.material) : -1;
          if (vis && k < 0) avu++;
          const cur = cls[i];
          if (k !== cur) {
            if (cur >= 0) { ch.views[cur].setVisibleAt(id, false); ch.vcount[cur]--; }
            if (k >= 0) { view(ch, k).setVisibleAt(id, true); ch.vcount[k]++; col[i * 4] = -1; }
            cls[i] = k;
          }
          if (k >= 0) {
            const c = m.material.color, a = m.material.transparent ? m.material.opacity : 1, o = i * 4;
            if (col[o] !== c.r || col[o + 1] !== c.g || col[o + 2] !== c.b || col[o + 3] !== a) {
              col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b; col[o + 3] = a;
              ch.views[k].setColorAt(id, tmpC.set(c.r, c.g, c.b, a));
            }
            m.visible = false; hidden.push(m); agr++;
          }
        }
        ch.views.forEach((v, k) => { if (v) v.visible = ch.vcount[k] > 0; });
      }
    }
    Object.assign(stats, { lotes, instancias: inst, agrupadas: agr, avulsas: avu });
  }
  // Depois de desenhar: as malhas voltam a ficar visíveis (seleção, medição e raios dependem disso).
  function end() { for (const m of hidden) m.visible = true; }

  return {
    begin, end, stats,
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; holder.visible = enabled; hidden.length = 0; if (!enabled) begin(); },
  };
}
