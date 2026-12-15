// Verificação de interferências pela geometria (como o Clash Detective): conjunto A × conjunto B.
// Tipos: 'rigido' (as malhas se cruzam) e 'folga' (ficam mais perto que a distância pedida).
// Fase larga: caixas no mundo, varridas no eixo X. Fase fina: triângulos, com BVH (three-mesh-bvh, MIT).
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const bvhOf = g => g.boundsTree || (g.boundsTree = new MeshBVH(g, { indirect: true })); // indirect: não reordena o índice (grupos de materiais ficam intactos)
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _t1 = {}, _t2 = {}, _p = new THREE.Vector3(), _q = new THREE.Vector3(), _s = new THREE.Vector3();

// distância (no mundo) entre duas malhas, ou -1 quando se cruzam; null quando passam de maxW
function meshGap(ma, mb, maxW, wantGap) {
  const ga = ma.geometry, gb = mb.geometry;
  if (!ga?.attributes?.position || !gb?.attributes?.position) return null;
  const bvh = bvhOf(ga); bvhOf(gb);
  _inv.copy(ma.matrixWorld).invert(); _m.multiplyMatrices(_inv, mb.matrixWorld);
  if (bvh.intersectsGeometry(gb, _m)) return { d: -1 };
  if (!wantGap) return null;
  const sc = _s.setFromMatrixScale(ma.matrixWorld), k = Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z)) || 1;
  const r = bvh.closestPointToGeometry(gb, _m, _t1, _t2, 0, maxW / k);
  if (!r) return null;
  _p.copy(_t1.point).applyMatrix4(ma.matrixWorld); _q.copy(_t2.point).applyMatrix4(ma.matrixWorld);
  return { d: r.distance * k, p: _p.clone().add(_q).multiplyScalar(0.5) };
}

// A, B: [{ el, key, box (Box3 no mundo), mpu (metros por unidade do mundo) }]
// opts: { tipo, tol (m), skip(a, b) -> true para ignorar o par, onProgress(feito, total), max }
export async function clashGeometry(A, B, opts) {
  const { tipo, tol = 0, skip = () => false, onProgress = () => {}, max = 5000 } = opts;
  const all = [];
  for (const a of A) all.push({ ...a, side: 0 });
  for (const b of B) all.push({ ...b, side: 1 });
  // margem da fase larga, no mundo
  const marg = it => (tipo === 'folga' ? tol : 0) / (it.mpu || 1);
  all.sort((p, q) => p.box.min.x - q.box.min.x);
  const pairs = [], open = [];
  for (const it of all) {
    const m = marg(it), x0 = it.box.min.x - m;
    for (let j = open.length - 1; j >= 0; j--) if (open[j].box.max.x + marg(open[j]) < x0) open.splice(j, 1);
    for (const o of open) {
      if (o.side === it.side && !(opts.sameSets)) continue; // A×A só quando os conjuntos são os mesmos
      if (o.el === it.el) continue;
      const mm = Math.max(m, marg(o));
      if (o.box.min.y - mm > it.box.max.y || o.box.max.y + mm < it.box.min.y || o.box.min.z - mm > it.box.max.z || o.box.max.z + mm < it.box.min.z || o.box.min.x - mm > it.box.max.x) continue;
      const [a, b] = o.side <= it.side ? [o, it] : [it, o];
      if (skip(a, b)) continue;
      pairs.push([a, b]);
    }
    open.push(it);
  }
  // pares repetidos (quando A e B têm as mesmas peças)
  const seen = new Set(), uniq = [];
  for (const [a, b] of pairs) { const k = a.key < b.key ? a.key + '|' + b.key : b.key + '|' + a.key; if (!seen.has(k)) { seen.add(k); uniq.push([a, b, k]); } }
  const out = [], t0 = performance.now();
  let last = t0;
  for (let i = 0; i < uniq.length && out.length < max; i++) {
    const [a, b, k] = uniq[i];
    const tolW = tol / (a.mpu || 1);
    let best = null;
    for (const ma of a.el.meshes) {
      for (const mb of b.el.meshes) {
        const g = meshGap(ma, mb, tipo === 'folga' ? tolW : 0, tipo === 'folga');
        if (g && (!best || g.d < best.d)) best = g;
        if (best?.d === -1) break;
      }
      if (best?.d === -1) break;
    }
    if (best) {
      const ov = new THREE.Box3().copy(a.box).intersect(b.box);
      if (tipo === 'rigido' && tol > 0 && best.d === -1) { // tolerância do rígido: ignora cruzamentos rasos (pela menor espessura da sobreposição das caixas)
        const sz = ov.getSize(new THREE.Vector3()); if (Math.min(sz.x, sz.y, sz.z) * (a.mpu || 1) < tol) continue;
      }
      const p = best.p || (ov.isEmpty() ? a.box.getCenter(new THREE.Vector3()) : ov.getCenter(new THREE.Vector3()));
      out.push({ k, a: a.key, b: b.key, d: best.d < 0 ? -1 : best.d * (a.mpu || 1), p: p.toArray() });
    }
    const now = performance.now();
    if (now - last > 120) { last = now; onProgress(i + 1, uniq.length); await new Promise(r => setTimeout(r, 0)); }
  }
  onProgress(uniq.length, uniq.length);
  return { res: out, pares: uniq.length, ms: Math.round(performance.now() - t0), cortado: out.length >= max };
}
