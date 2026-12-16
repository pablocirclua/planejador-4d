// Exportação do modelo para realidade aumentada (FV AR e outros apps): glTF binário (.glb) ou USDZ.
// Recebe as peças já escolhidas (com a cor de cada malha) e monta uma cena leve só para exportar:
// em metros, Y para cima, centrada na origem com a base no chão, materiais simples (PBR) e
// os dados de cada peça (atividade, datas, avanço, mapa de calor) em "extras" do nó do glTF.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CINZA = '#c3c7d0';

// material PBR simples a partir do material da tela (Phong/Lambert/Standard) ou de uma cor '#rrggbb'
function matFactory() {
  const cache = new Map();
  return (src, nome) => {
    const key = typeof src === 'string' ? 'c:' + src.toLowerCase() + '|' + (nome || '') : 'm:' + src.uuid;
    let m = cache.get(key); if (m) return m;
    m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    if (typeof src === 'string') { // '#rrggbb' ou '#rrggbb@opacidade' (transparente: alphaMode BLEND no glTF)
      const [c, op] = src.split('@'); m.color.set(c); m.name = nome || c;
      if (op && +op < 0.999) { m.transparent = true; m.opacity = +op; m.depthWrite = false; }
    }
    else {
      m.color.copy(src.color || new THREE.Color(CINZA)); m.name = src.name || '#' + m.color.getHexString();
      const op = src.opacity ?? 1;
      if (src.transparent && op < 0.999) { m.transparent = true; m.opacity = op; m.depthWrite = false; }
    }
    cache.set(key, m); return m;
  };
}

// geometria enxuta (só posição, normal e índice), uma vez por geometria/grupo original, e
// recentrada quando os vértices estão longe da origem (coordenadas de projeto: evita tremor no celular)
function geoFactory(compact) {
  const cache = new Map();
  return (src, gi) => {
    const key = src.uuid + '#' + gi;
    let r = cache.get(key); if (r) return r;
    let g = new THREE.BufferGeometry();
    const pos = src.getAttribute('position'); if (!pos) { cache.set(key, null); return null; }
    let idx = src.index ? Array.from(src.index.array) : null;
    const grp = gi >= 0 ? src.groups[gi] : null;
    if (grp) { // só os triângulos do grupo
      const n = Math.min(grp.count, (idx ? idx.length : pos.count) - grp.start);
      idx = idx ? idx.slice(grp.start, grp.start + n) : Array.from({ length: n }, (_, i) => grp.start + i);
    }
    g.setAttribute('position', pos.isInterleavedBufferAttribute ? pos.clone() : pos);
    const nor = src.getAttribute('normal'); if (nor) g.setAttribute('normal', nor.isInterleavedBufferAttribute ? nor.clone() : nor);
    if (idx) g.setIndex(idx);
    if (grp) g = compactUsed(g); // o grupo usa só parte dos vértices
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (compact && !g.index) g = mergeVertices(g, 1e-6); // vértices repetidos viram índice (FBX vem sem índice)
    g.computeBoundingBox();
    const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3()).length();
    let off = null;
    if (c.length() > Math.max(10 * size, 1e-9)) { // longe da origem: move a geometria para perto de 0 e guarda o deslocamento
      if (g === src || g.getAttribute('position') === pos) g = g.clone();
      g.translate(-c.x, -c.y, -c.z); off = c;
    }
    r = { g, off, tri: (g.index ? g.index.count : g.getAttribute('position').count) / 3 };
    cache.set(key, r); return r;
  };
}
// mantém só os vértices usados pelo índice
function compactUsed(g) {
  const idx = g.index.array, map = new Map(), pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const P = [], N = [], I = new Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let j = map.get(idx[i]);
    if (j === undefined) { j = map.size; map.set(idx[i], j); P.push(pos.getX(idx[i]), pos.getY(idx[i]), pos.getZ(idx[i])); if (nor) N.push(nor.getX(idx[i]), nor.getY(idx[i]), nor.getZ(idx[i])); }
    I[i] = j;
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  if (nor) o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  o.setIndex(I); return o;
}

// itens: [{ nome, extras, partes: [{ mesh, cor: Material | Material[] | '#rrggbb', corNome }] }]
// op: { formato: 'glb'|'usdz', mpu (metros por unidade da cena), centrar, juntar, compactar, extras (da cena) }
export async function exportAR(itens, op) {
  const mat = matFactory(), geo = geoFactory(op.compactar !== false);
  const S = new THREE.Matrix4().makeScale(op.mpu, op.mpu, op.mpu), tmp = new THREE.Matrix4();
  // 1) cada parte: [geometria enxuta, material, matriz em metros]
  const pecas = [], box = new THREE.Box3(), pb = new THREE.Box3();
  let tri = 0;
  for (const it of itens) {
    const ps = [];
    for (const p of it.partes) {
      const m = p.mesh, mats = Array.isArray(p.cor) ? p.cor : null;
      m.updateWorldMatrix(true, false);
      const gs = mats && m.geometry.groups.length ? m.geometry.groups.map((gr, i) => [i, mats[gr.materialIndex ?? 0] || mats[0]]) : [[-1, mats ? mats[0] : p.cor]];
      for (const [gi, cor] of gs) {
        const r = geo(m.geometry, gi); if (!r) continue;
        const M = new THREE.Matrix4().multiplyMatrices(S, m.matrixWorld);
        if (r.off) M.multiply(tmp.makeTranslation(r.off.x, r.off.y, r.off.z));
        if (!r.g.boundingBox) r.g.computeBoundingBox();
        pb.copy(r.g.boundingBox).applyMatrix4(M); box.union(pb);
        ps.push({ g: r.g, m: mat(cor, p.corNome), M }); tri += r.tri;
      }
    }
    if (ps.length) pecas.push({ it, ps });
  }
  if (!pecas.length) throw new Error('nenhuma peça para exportar');
  // 2) origem: centro da planta no chão (y mínimo); a posição original fica nos extras da cena
  const c = box.getCenter(new THREE.Vector3());
  const off = op.centrar !== false ? new THREE.Vector3(-c.x, -box.min.y, -c.z) : new THREE.Vector3();
  const T = new THREE.Matrix4().makeTranslation(off.x, off.y, off.z);
  const scene = new THREE.Scene(); scene.name = op.extras?.projeto || 'FV Planner 4D';
  const size = box.getSize(new THREE.Vector3());
  scene.userData = { ...op.extras, unidade: 'm', eixoVertical: 'Y', triangulos: Math.round(tri), pecas: pecas.length,
    dimensoes: { x: +size.x.toFixed(3), y: +size.y.toFixed(3), z: +size.z.toFixed(3) },
    origemOriginal: { x: +(-off.x).toFixed(3), y: +(-off.y).toFixed(3), z: +(-off.z).toFixed(3) } };
  if (op.juntar) {
    // uma malha por material: bem mais leve no celular, mas o app não separa as peças
    const porMat = new Map();
    for (const { ps } of pecas) for (const p of ps) { const a = porMat.get(p.m) || []; const g = p.g.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(T, p.M)); a.push(g); porMat.set(p.m, a); }
    for (const [m, gs] of porMat) {
      for (const g of gs) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()]); }
      const me = new THREE.Mesh(mergeGeometries(gs, false), m); me.name = m.name; scene.add(me);
    }
    scene.userData.listaDePecas = pecas.map(({ it }) => it.extras);
  } else {
    for (const { it, ps } of pecas) {
      // peça de uma malha só: o próprio nó da malha leva os dados; senão um grupo com as malhas
      const node = ps.length === 1 ? null : new THREE.Group();
      for (const p of ps) {
        const me = new THREE.Mesh(p.g, p.m); me.name = it.nome;
        new THREE.Matrix4().multiplyMatrices(T, p.M).decompose(me.position, me.quaternion, me.scale);
        if (node) node.add(me); else { me.userData = it.extras; scene.add(me); }
      }
      if (node) { node.name = it.nome; node.userData = it.extras; scene.add(node); }
    }
  }
  scene.updateMatrixWorld(true);
  let bytes;
  if (op.formato === 'usdz') {
    const { USDZExporter } = await import('three/examples/jsm/exporters/USDZExporter.js');
    bytes = await new USDZExporter().parseAsync(scene, { quickLookCompatible: true });
  } else {
    const buf = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: false });
    bytes = new Uint8Array(buf);
    if (op.draco) bytes = await dracoGlb(bytes);
  }
  return { bytes, pecas: pecas.length, tri: Math.round(tri), dim: size };
}

// compressão Draco (KHR_draco_mesh_compression), a que o FV AR leu no celular: o glTF Transform
// reescreve o GLB e o codificador Draco (wasm, Apache-2.0) vai dentro do programa, sem internet
let dracoEnc = null;
async function dracoGlb(bytes) {
  const [{ WebIO }, { KHRDracoMeshCompression }, { draco }, mod, wasm] = await Promise.all([
    import('@gltf-transform/core'), import('@gltf-transform/extensions'), import('@gltf-transform/functions'),
    import('draco3dgltf/draco_encoder_gltf_nodejs.js'), import('draco3dgltf/draco_encoder.wasm?url')]);
  if (!dracoEnc) {
    const wasmBinary = new Uint8Array(await (await fetch(wasm.default)).arrayBuffer());
    const create = mod.default || mod;
    dracoEnc = await create({ wasmBinary });
  }
  const io = new WebIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({ 'draco3d.encoder': dracoEnc });
  const doc = await io.readBinary(bytes);
  await doc.transform(draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10 }));
  return io.writeBinary(doc);
}
