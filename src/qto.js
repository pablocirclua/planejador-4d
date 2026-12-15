// Quantitativos tirados da geometria do modelo: volume (sólidos fechados), área de superfície,
// maior dimensão (comprimento) e altura, em metros. Calculados uma vez por peça e guardados.
import * as THREE from 'three';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
function meshQty(m) {
  const g = m.geometry, pos = g.attributes.position; if (!pos) return { vol: 0, area: 0 };
  const idx = g.index, n = idx ? idx.count : pos.count, M = m.matrixWorld;
  let vol = 0, area = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(M); b.fromBufferAttribute(pos, i1).applyMatrix4(M); c.fromBufferAttribute(pos, i2).applyMatrix4(M);
    vol += a.dot(ab.copy(b).cross(c)) / 6;
    area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
  }
  return { vol, area };
}
// el.meshes: malhas da peça; mpu: metros por unidade do arquivo
export function elementQty(el, mpu) {
  if (el.qty) return el.qty;
  let vol = 0, area = 0; const box = new THREE.Box3(), bb = new THREE.Box3();
  for (const m of el.meshes) {
    const q = meshQty(m); vol += q.vol; area += q.area;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    bb.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); box.union(bb);
  }
  const s = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  el.qty = { vol: Math.abs(vol) * mpu ** 3, area: area * mpu ** 2, len: Math.max(s.x, s.z, s.y) * mpu, h: s.y * mpu, n: 1 };
  return el.qty;
}
export const QTY = { vol: ['Volume', 'm³'], area: ['Área', 'm²'], len: ['Comprimento', 'm'], n: ['Contagem', 'un'] };
export function sumQty(els, mpuOf) {
  const t = { vol: 0, area: 0, len: 0, n: 0 };
  for (const e of els) { const q = elementQty(e, mpuOf(e)); t.vol += q.vol; t.area += q.area; t.len += q.len; t.n++; }
  return t;
}
