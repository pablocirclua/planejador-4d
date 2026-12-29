// Giro em torno do ponto do modelo que está sob a seta do mouse (como no Navisworks e no Synchro).
// O OrbitControls continua cuidando dos botões, do arrasto e do zoom; só o giro dele é trocado: câmera e
// alvo giram juntos em torno do ponto, que por isso fica parado na tela, com o eixo vertical sempre em pé.
import * as THREE from 'three';

const LIM = 1e-4; // não passa do topo nem do fundo (a vista viraria de cabeça para baixo)
const _o = new THREE.Vector3(), _s = new THREE.Spherical(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

export function giraEmTorno(camera, alvo, pivo, dTheta, dPhi) {
  _s.setFromVector3(_o.copy(camera.position).sub(alvo));
  const phi = Math.max(LIM, Math.min(Math.PI - LIM, _s.phi + dPhi));
  _q.setFromAxisAngle(Y, _s.theta + dTheta).multiply(_q2.setFromAxisAngle(X, phi - _s.phi)).multiply(_q2.setFromAxisAngle(Y, -_s.theta));
  camera.position.sub(pivo).applyQuaternion(_q).add(pivo);
  alvo.sub(pivo).applyQuaternion(_q).add(pivo);
  camera.lookAt(alvo);
}

// Ponto do modelo sob o raio. aceita(hit): false = ignora; 'fantasma' = só serve se não houver outra peça.
// As peças são testadas da mais próxima para a mais distante e a busca para no primeiro acerto, para não
// percorrer todos os triângulos de um modelo pesado. No vazio, devolve o ponto do raio na profundidade da
// peça que passa mais perto da seta.
const _e = new THREE.Sphere(), _c = new THREE.Vector3();
export function pontoSobRaio(ray, root, aceita) {
  const { origin: o, direction: d } = ray.ray, lista = [];
  let perto = null;
  root.updateMatrixWorld();
  root.traverseVisible(m => {
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    if (m.isInstancedMesh) { if (!m.boundingSphere) m.computeBoundingSphere(); _e.copy(m.boundingSphere); }
    else { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); _e.copy(m.geometry.boundingSphere); }
    _e.applyMatrix4(m.matrixWorld);
    const t = _c.copy(_e.center).sub(o).dot(d), fora = Math.sqrt(Math.max(0, _c.lengthSq() - t * t)) - _e.radius;
    if (!isFinite(t) || !isFinite(fora)) return; // geometria ruim
    if (fora <= 0 && t > -_e.radius) lista.push({ m, ini: Math.max(0, t - _e.radius) });
    if (t > 0) { const ang = Math.max(0, fora) / t; if (!perto || ang < perto.ang || (ang === perto.ang && t < perto.t)) perto = { ang, t }; }
  });
  lista.sort((a, b) => a.ini - b.ini);
  let melhor = null, fantasma = null;
  for (const { m, ini } of lista) {
    if (melhor && ini > melhor.distance) break;
    for (const h of ray.intersectObject(m, false)) {
      const r = aceita(h); if (!r) continue;
      if (r === 'fantasma') { if (!fantasma || h.distance < fantasma.distance) fantasma = h; continue; }
      if (!melhor || h.distance < melhor.distance) melhor = h;
      break;
    }
  }
  const h = melhor || fantasma;
  return h ? h.point.clone() : perto ? ray.ray.at(perto.t, new THREE.Vector3()) : null;
}
