// Leitura de modelos SketchUp (.skp) com o OpenSKP (MIT, sem o SDK da Trimble): SketchUp 2013 até as versões atuais.
// Usamos a cena com instâncias: cada definição (componente) é triangulada uma vez e as cópias compartilham a geometria.
// Cada grupo/componente de primeiro nível vira uma peça (THREE.Group) com nome, definição, camada (tag) e atributos.
import * as THREE from 'three';
import { buildInstancedScene } from 'openskp';

const PROP = [ // atributos do SketchUp que ganham o nome usado pelas regras de vínculo
  [/^(tag|tagnumber|tag_number|codigo|código)$/i, 'Element - Tag'],
  [/^(disciplina|disciplinecode|discipline)$/i, 'AutoCAD - DisciplineCode'],
  [/^(tipo|elementtype|type)$/i, 'AutoCAD - ElementType'],
];
const lin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

function props(n, caminho) {
  const u = { 'Item - Name': n.name, 'Item - Definition': n.definitionName || '', 'Item - Type': n.definitionName || '', 'Item - Layer': n.ownLayer || n.layer || '', 'Item - Path': caminho };
  if (n.guid) u['Item - GUID'] = n.guid;
  const dicts = { ...(n.attributeDictionaries || {}) }; if (n.properties && Object.keys(n.properties).length) dicts.dynamic_attributes = n.properties;
  for (const [dn, d] of Object.entries(dicts)) for (const [k, v] of Object.entries(d || {})) {
    if (v == null || typeof v === 'object' || String(k).startsWith('_')) continue;
    u[`${dn} - ${k}`] = String(v);
    const al = PROP.find(([re]) => re.test(k)); if (al && !u[al[1]]) u[al[1]] = String(v);
  }
  return u;
}

export function skpToThree(buf, nome) {
  const s = buildInstancedScene(new Uint8Array(buf), { includeCurveSets: false });
  const mats = (s.gltfMaterials || []).map(m => {
    const f = m?.pbrMetallicRoughness?.baseColorFactor || [0.8, 0.8, 0.8, 1];
    const mt = new THREE.MeshLambertMaterial({ color: new THREE.Color(lin(f[0]), lin(f[1]), lin(f[2])), side: THREE.DoubleSide });
    if (f[3] < 0.999) { mt.transparent = true; mt.opacity = f[3]; mt.depthWrite = false; }
    mt.name = m?.name || ''; return mt;
  });
  const padrao = new THREE.MeshLambertMaterial({ color: 0xcccccc, side: THREE.DoubleSide });
  const res = new Map(s.meshResources.map(r => [r.id, r])), geos = new Map();
  let tri = 0, nMesh = 0;
  const geosDe = id => { // [geometria, material] de cada primitiva do recurso, criadas uma vez
    let g = geos.get(id); if (g) return g;
    g = (res.get(id)?.primitives || []).filter(p => !p.unpaintedBack && p.indices.length).map(p => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      if (p.normals?.length) geo.setAttribute('normal', new THREE.BufferAttribute(p.normals, 3)); else geo.computeVertexNormals();
      geo.setIndex(new THREE.BufferAttribute(p.indices, 1));
      return [geo, mats[p.materialIndex] || padrao, p.indices.length / 3];
    });
    geos.set(id, g); return g;
  };
  const monta = (n, mat) => { // grupo do nó com a sua matriz (relativa ao pai) e os filhos
    const g = new THREE.Group(); g.name = n.name || n.definitionName || '';
    if (mat) { new THREE.Matrix4().fromArray(mat).decompose(g.position, g.quaternion, g.scale); }
    if (n.meshResourceId) for (const [geo, m, t] of geosDe(n.meshResourceId)) { const me = new THREE.Mesh(geo, m); me.name = g.name; g.add(me); tri += t; nMesh++; }
    for (const c of n.children || []) if (!c.hidden) g.add(monta(c, c.matrix));
    return g;
  };
  const root = new THREE.Group(); root.name = nome;
  const R = s.sceneHierarchy;
  let pecas = (R.children || []).filter(c => !c.hidden).map(c => ({ n: c, m: new THREE.Matrix4().fromArray(c.matrix), cam: c.name }));
  // modelo inteiro dentro de um único grupo: as peças são os filhos dele
  if (pecas.length === 1 && !R.meshResourceId && !pecas[0].n.meshResourceId && pecas[0].n.children?.length > 1) {
    const w = pecas[0]; pecas = w.n.children.filter(c => !c.hidden).map(c => ({ n: c, m: w.m.clone().multiply(new THREE.Matrix4().fromArray(c.matrix)), cam: w.cam + ' / ' + c.name }));
  }
  for (const { n, m, cam } of pecas) {
    const g = monta(n, null); m.decompose(g.position, g.quaternion, g.scale);
    Object.assign(g.userData, props(n, cam)); root.add(g);
  }
  if (R.meshResourceId) { // geometria solta no modelo
    const g = new THREE.Group(); g.name = nome.replace(/\.[^.]+$/, '') + ' (geometria solta)';
    for (const [geo, m, t] of geosDe(R.meshResourceId)) { g.add(new THREE.Mesh(geo, m)); tri += t; nMesh++; }
    Object.assign(g.userData, { 'Item - Name': g.name, 'Item - Layer': R.layer || '' }); root.add(g);
  }
  return { scene: root, pecas: root.children.length, triangulos: tri, malhas: nMesh, definicoes: geos.size };
}
