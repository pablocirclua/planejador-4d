// Leitura de IFC (2x3 / 4 / 4.3) com web-ifc (MPL-2.0): geometria + propriedades por elemento.
// As propriedades saem achatadas como "Pset - Propriedade", no mesmo formato do FBX do Navisworks,
// para que as mesmas regras de vínculo funcionem nos dois formatos.
import * as THREE from 'three';
import * as W from 'web-ifc';
import wasmUrl from 'web-ifc/web-ifc.wasm?url';

let api = null;
async function getApi() {
  if (api) return api;
  const a = new W.IfcAPI();
  await a.Init(() => wasmUrl, true);
  return (api = a);
}

const val = v => v == null ? '' : typeof v === 'object' ? ('value' in v ? val(v.value) : '') : String(v);

function readProps(a, id, products) {
  const props = new Map(); // expressID -> {chave: valor}
  const get = e => { let p = props.get(e); if (!p) props.set(e, p = {}); return p; };
  // atributos diretos
  for (const e of products) {
    let l; try { l = a.GetLine(id, e); } catch { continue; }
    const p = get(e);
    p['Element - IfcGUID'] = val(l.GlobalId);
    p['Element - IfcClass'] = a.GetNameFromTypeCode(l.type) || '';
    p['Item - Name'] = val(l.Name);
    p['Element - Tag'] = val(l.Tag);
    p['Element - ObjectType'] = val(l.ObjectType);
    p._name = val(l.Name) || p['Element - IfcClass'];
  }
  // conjuntos de propriedades e quantidades (uma passada só pelas relações)
  const defCache = new Map();
  const readDef = did => {
    if (defCache.has(did)) return defCache.get(did);
    const out = [];
    try {
      const d = a.GetLine(id, did);
      const ps = val(d.Name);
      for (const r of d.HasProperties || d.Quantities || []) {
        const q = a.GetLine(id, r.value);
        const v = q.NominalValue ?? q.LengthValue ?? q.AreaValue ?? q.VolumeValue ?? q.CountValue ?? q.WeightValue ?? q.TimeValue;
        if (q.Name) out.push([ps + ' - ' + val(q.Name), val(v)]);
      }
    } catch { /* definição não suportada: ignora */ }
    defCache.set(did, out);
    return out;
  };
  const rels = a.GetLineIDsWithType(id, W.IFCRELDEFINESBYPROPERTIES);
  for (let i = 0; i < rels.size(); i++) {
    const r = a.GetLine(id, rels.get(i));
    const defs = readDef(r.RelatingPropertyDefinition?.value);
    if (!defs.length) continue;
    for (const o of r.RelatedObjects || []) if (props.has(o.value)) { const p = props.get(o.value); for (const [k, v] of defs) p[k] = v; }
  }
  return props;
}

export async function loadIfc(buf, name, onProgress) {
  const a = await getApi();
  const id = a.OpenModel(new Uint8Array(buf), { COORDINATE_TO_ORIGIN: false });
  if (id < 0) throw new Error('arquivo IFC inválido');
  const group = new THREE.Group(); group.name = name;
  const mats = new Map(), byEl = new Map();
  const mat = c => {
    const k = [c.x, c.y, c.z, c.w].map(n => n.toFixed(3)).join();
    let m = mats.get(k);
    if (!m) mats.set(k, m = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.x, c.y, c.z), transparent: c.w < 1, opacity: c.w, side: THREE.DoubleSide }));
    return m;
  };
  a.StreamAllMeshes(id, (mesh, i, n) => {
    const list = byEl.get(mesh.expressID) || [];
    const gs = mesh.geometries;
    for (let j = 0; j < gs.size(); j++) {
      const pg = gs.get(j);
      const g = a.GetGeometry(id, pg.geometryExpressID);
      const v = a.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
      const ix = a.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
      g.delete();
      if (!ix.length) continue;
      const geo = new THREE.BufferGeometry();
      const ib = new THREE.InterleavedBuffer(new Float32Array(v), 6);
      geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
      geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1));
      const m = new THREE.Mesh(geo, mat(pg.color));
      m.matrixAutoUpdate = false;
      m.matrix.fromArray(pg.flatTransformation);
      group.add(m); list.push(m);
    }
    if (list.length) byEl.set(mesh.expressID, list);
    if (onProgress && i % 500 === 0) onProgress(i, n);
  });
  const props = readProps(a, id, [...byEl.keys()]);
  a.CloseModel(id);
  const items = [...byEl].map(([e, meshes]) => ({ props: { ...props.get(e), _ifc: true }, meshes }));
  return { group, items };
}
