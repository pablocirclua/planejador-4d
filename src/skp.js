// Leitura de modelos SketchUp (.skp) com o OpenSKP (MIT, sem o SDK da Trimble): SketchUp 2013 até as versões atuais.
// Cada grupo/componente de primeiro nível vira uma peça (THREE.Group) com nome, definição, camada (tag) e atributos.
import * as THREE from 'three';
import { buildScene } from 'openskp';

const PROP = [ // atributos do SketchUp que ganham o nome usado pelas regras de vínculo
  [/^(tag|tagnumber|tag_number|codigo|código)$/i, 'Element - Tag'],
  [/^(disciplina|disciplinecode|discipline)$/i, 'AutoCAD - DisciplineCode'],
  [/^(tipo|elementtype|type)$/i, 'AutoCAD - ElementType'],
];
const lin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

export function skpToThree(buf, nome) {
  const s = buildScene(new Uint8Array(buf), { includeCurveSets: false });
  const prims = s.surfacePrimitives?.length ? s.surfacePrimitives : s.glbPrimitives.filter(p => !p.unpaintedBack);
  const mats = (s.gltfMaterials || []).map(m => {
    const f = m?.pbrMetallicRoughness?.baseColorFactor || [0.8, 0.8, 0.8, 1];
    const mt = new THREE.MeshLambertMaterial({ color: new THREE.Color(lin(f[0]), lin(f[1]), lin(f[2])), side: THREE.DoubleSide });
    if (f[3] < 0.999) { mt.transparent = true; mt.opacity = f[3]; mt.depthWrite = false; }
    mt.name = m?.name || ''; return mt;
  });
  const segs = p => String(p || '').split(' / ').slice(1); // "ROOT / Grupo / Sub" -> [Grupo, Sub]
  // nível das peças: o primeiro; se o modelo inteiro estiver num único grupo, desce um nível
  const meta = id => s.meshIndex[id] || {};
  const tops = new Set(prims.map(p => segs(meta(p.geomName).path)[0] || ''));
  const nivel = tops.size === 1 && [...tops][0] && new Set(prims.map(p => segs(meta(p.geomName).path)[1] || '')).size > 1 ? 2 : 1;
  const root = new THREE.Group(); root.name = nome;
  const pecas = new Map();
  for (const p of prims) {
    const m = meta(p.geomName), sg = segs(m.path), k = sg.slice(0, nivel).join(' / ') || '(geometria solta)';
    let g = pecas.get(k);
    if (!g) {
      g = new THREE.Group(); g.name = sg[nivel - 1] || (sg.length ? sg[sg.length - 1] : nome.replace(/\.[^.]+$/, ''));
      const u = { 'Item - Name': g.name, 'Item - Definition': m.definitionName || '', 'Item - Type': m.definitionName || '', 'Item - Layer': m.layer || '', 'Item - Path': sg.slice(0, nivel).join(' / ') };
      if (sg.length < nivel || !sg.length) { u['Item - Name'] = g.name; u['Item - Layer'] = m.layer || ''; }
      const dicts = { ...(m.attributeDictionaries || {}) }; if (m.properties && Object.keys(m.properties).length) dicts.dynamic_attributes = m.properties;
      for (const [dn, d] of Object.entries(dicts)) for (const [kk, v] of Object.entries(d || {})) {
        if (v == null || typeof v === 'object' || String(kk).startsWith('_')) continue;
        u[`${dn} - ${kk}`] = String(v);
        const al = PROP.find(([re]) => re.test(kk)); if (al && !u[al[1]]) u[al[1]] = String(v);
      }
      Object.assign(g.userData, u); pecas.set(k, g); root.add(g);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
    if (p.normals?.length) geo.setAttribute('normal', new THREE.BufferAttribute(p.normals, 3)); else geo.computeVertexNormals();
    geo.setIndex(new THREE.BufferAttribute(p.indices, 1));
    const mesh = new THREE.Mesh(geo, mats[p.materialIndex] || mats[0] || new THREE.MeshLambertMaterial({ color: 0xcccccc, side: THREE.DoubleSide }));
    mesh.name = m.name || g.name; g.add(mesh);
  }
  return { scene: root, pecas: pecas.size, triangulos: prims.reduce((a, p) => a + p.indices.length / 3, 0), ocultas: s.unreadRootEntities || 0 };
}
