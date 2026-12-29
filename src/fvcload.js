// Modelos pesados: leitura do cache compacto (.fvc) que o programa desktop gera a partir do FBX grande.
// O cache é lido em blocos (cada bloco ~2 milhões de triângulos), nunca o arquivo inteiro de uma vez,
// e só as áreas escolhidas entram na memória. As peças e os caminhos na árvore saem iguais aos do
// carregador de FBX (mesmo GUID, tag, nome e caminho), então vínculos e projetos antigos continuam valendo.
import * as THREE from 'three';
import { pecaPorNomes, limpaNome } from './nomes.js';
import { pecaPelaEstrutura, contarNiveis } from './estrutura.js';

const dec = new TextDecoder('utf-8');

// fonte de bytes: { nome, trecho(inicio, tamanho) -> Promise<ArrayBuffer|Uint8Array> }
export function fonteArquivo(file) { // File do navegador (ou do arrastar e soltar)
  return { nome: file.name, trecho: (o, n) => file.slice(o, o + n).arrayBuffer() };
}

async function inflar(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const u8 = b => b instanceof Uint8Array ? b : new Uint8Array(b);

export async function abrirIndice(fonte) {
  const h = u8(await fonte.trecho(0, 24));
  if (dec.decode(h.subarray(0, 4)) !== 'FVC1') throw new Error('não é um cache do FV Planner 4D (.fvc)');
  const dv = new DataView(h.buffer, h.byteOffset, 24);
  const pos = Number(dv.getBigUint64(8, true)), len = Number(dv.getBigUint64(16, true));
  const ix = JSON.parse(dec.decode(await inflar(await fonte.trecho(pos, len))));
  if (ix.formato !== 1) throw new Error('cache de uma versão mais nova do programa');
  // áreas sem nenhuma peça (ex.: "Outros" vazio) não aparecem
  ix.areas.forEach((a, i) => { a.i = i; });
  return ix;
}

// geometrias de um bloco -> BufferGeometry (posições em torno do centro; o centro vai na matriz da malha)
function lerBloco(buf, n) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), out = [];
  let p = 0;
  const al = () => { p = (p + 3) & ~3; };
  for (let k = 0; k < n; k++) {
    const nv = dv.getUint32(p, true), ni = dv.getUint32(p + 4, true), fl = dv.getUint32(p + 8, true);
    const c = [dv.getFloat32(p + 12, true), dv.getFloat32(p + 16, true), dv.getFloat32(p + 20, true)];
    const s = [dv.getFloat32(p + 24, true), dv.getFloat32(p + 28, true), dv.getFloat32(p + 32, true)];
    p += 36;
    const pos = new Float32Array(nv * 3);
    if (!isFinite(c[0] + c[1] + c[2])) c[0] = c[1] = c[2] = NaN; // a malha sai (montarAreas)
    for (let j = 0; j < 3; j++) if (!isFinite(s[j])) s[j] = 0;
    // vértice NaN/infinito (arquivo com geometria ruim) vira 0: um só estragaria caixa, enquadramento e zoom
    if (fl & 1) { for (let i = 0; i < nv * 3; i++) { const x = dv.getFloat32(p + i * 4, true); pos[i] = isFinite(x) ? x : 0; } p += nv * 12; }
    else { for (let i = 0; i < nv * 3; i++) pos[i] = dv.getInt16(p + i * 2, true) * s[i % 3]; p += nv * 6; }
    al();
    const nor = new Float32Array(nv * 3);
    for (let i = 0; i < nv * 3; i++) nor[i] = Math.max(dv.getInt8(p + i) / 127, -1);
    p += nv * 3; al();
    let idx;
    if (fl & 2) { idx = new Uint32Array(ni); for (let i = 0; i < ni; i++) idx[i] = dv.getUint32(p + i * 4, true); p += ni * 4; }
    else { idx = new Uint16Array(ni); for (let i = 0; i < ni; i++) idx[i] = dv.getUint16(p + i * 2, true); p += ni * 2; }
    al();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.userData.centro = c;
    out.push(g);
  }
  return out;
}

// material como o carregador de FBX do three.js monta (Phong/Lambert, cores em sRGB, transparência)
function material(m) {
  if (!m) return new THREE.MeshPhongMaterial({ name: THREE.Loader.DEFAULT_MATERIAL_NAME, color: 0xcccccc });
  const cor = v => THREE.ColorManagement.colorSpaceToWorking(new THREE.Color().fromArray(v), THREE.SRGBColorSpace);
  const p = {};
  if (m.Diffuse) p.color = cor(m.Diffuse);
  else if (m.DiffuseColor && /^(Color|ColorRGB)$/.test(m.DiffuseColor[3])) p.color = cor(m.DiffuseColor);
  if (m.Emissive) p.emissive = cor(m.Emissive);
  else if (m.EmissiveColor && /^(Color|ColorRGB)$/.test(m.EmissiveColor[3])) p.emissive = cor(m.EmissiveColor);
  if (m.EmissiveFactor != null) p.emissiveIntensity = +m.EmissiveFactor;
  p.opacity = 1 - (m.TransparencyFactor != null ? +m.TransparencyFactor : 0);
  if (p.opacity === 1 || p.opacity === 0) p.opacity = m.Opacity != null ? +m.Opacity : 1;
  if (p.opacity < 1) p.transparent = true;
  if (m.ReflectionFactor != null) p.reflectivity = m.ReflectionFactor;
  if (m.Shininess != null) p.shininess = m.Shininess;
  if (m.Specular) p.specular = cor(m.Specular);
  else if (m.SpecularColor && m.SpecularColor[3] === 'Color') p.specular = cor(m.SpecularColor);
  const mat = String(m.tipo || 'phong').toLowerCase() === 'lambert' ? new THREE.MeshLambertMaterial() : new THREE.MeshPhongMaterial();
  if (mat.isMeshLambertMaterial) { delete p.shininess; delete p.specular; }
  mat.setValues(p); mat.name = m.nome || '';
  return mat;
}

// modelo vazio (grupo) com unidade e eixo como o carregador de FBX deixaria
export function grupoDoModelo(ix, nome) {
  const g = new THREE.Group(); g.name = nome;
  g.userData.mpu = (ix.unidade || 1) / 100; // FBX guarda centímetros por unidade
  if (ix.eixoVertical === 2) g.rotation.set(-Math.PI / 2, 0, 0); // Z para cima -> Y para cima
  else if (ix.raiz?.local) new THREE.Matrix4().fromArray(ix.raiz.local).decompose(g.position, g.quaternion, g.scale);
  return g;
}

// Monta as peças das áreas pedidas. estado (guardado no grupo) lembra o que já foi lido, para abrir
// outras áreas depois sem repetir. op: { areas: Set de índices, arquivo, elementInfo, shareMat, progresso(feito, total, info) }
export async function montarAreas(ix, fonte, grupo, op) {
  const st = grupo.userData.fvc || (grupo.userData.fvc = { ix, fonte, areas: new Set(), geos: new Map(), nos: null, byNode: new Map(), byGen: new Map() });
  const novas = [...op.areas].filter(a => !st.areas.has(a));
  if (!novas.length) return [];
  const nos = ix.nos, N = nos.length;
  if (!st.nos) { // área de cada nó (pela árvore) e caminho como o carregador de FBX gera
    const area = new Int32Array(N).fill(-1);
    ix.areas.forEach((a, i) => { if (a.no >= 0) area[a.no] = i; });
    const outros = ix.areas.findIndex(a => a.no < 0);
    for (let i = 0; i < N; i++) if (area[i] < 0) area[i] = nos[i][0] >= 0 ? area[nos[i][0]] : outros; // pais vêm antes dos filhos
    st.nos = { area, nome: nos.map(n => n[1] ? THREE.PropertyBinding.sanitizeNodeName(n[1]) : '') };
  }
  const { area, nome } = st.nos;
  const quer = new Set(novas);
  // malhas das áreas novas e blocos que elas usam (geometria repetida pode estar no bloco de outra área)
  const malhas = ix.malhas.filter(m => quer.has(area[m[0]]));
  const blocoDe = gid => { let lo = 0, hi = ix.blocos.length - 1; while (lo < hi) { const md = (lo + hi + 1) >> 1; if (ix.blocos[md].g0 <= gid) lo = md; else hi = md - 1; } return lo; };
  const precisa = new Set();
  for (const m of malhas) if (!st.geos.has(m[1])) precisa.add(blocoDe(m[1]));
  const blocos = [...precisa].sort((a, b) => a - b);
  const total = blocos.reduce((s, b) => s + ix.blocos[b].tri, 0);
  let feito = 0;
  op.progresso?.(0, total, { blocos: blocos.length });
  for (const b of blocos) {
    const B = ix.blocos[b];
    const raw = await inflar(await fonte.trecho(B.o, B.c));
    lerBloco(raw, B.n).forEach((g, k) => st.geos.set(B.g0 + k, g));
    feito += B.tri;
    op.progresso?.(feito, total, { bloco: b });
  }
  // materiais
  if (!st.mats) st.mats = ix.materiais.map(m => op.shareMat(material(m)));
  const matPadrao = st.matPadrao || (st.matPadrao = op.shareMat(material(null)));
  // peças: a peça é o nó mais próximo (subindo a árvore) com tag; sem tag, o mais próximo com propriedades
  const chaves = ix.chaves, recs = new Map();
  const recDe = i => {
    let r = recs.get(i); if (r) return r;
    const kv = nos[i][3]; r = { _name: nos[i][1] || '' };
    for (let k = 0; k < kv.length; k += 2) r[chaves[kv[k]]] = kv[k + 1];
    recs.set(i, r); return r;
  };
  const caminho = i => { const a = []; while (i >= 0) { a.unshift(nome[i]); i = nos[i][0]; } return a.join('/'); };
  const novosEls = [];
  const M = new THREE.Matrix4(), T = new THREE.Matrix4();
  const semProps = !ix.chaves.length; // FBX só com nomes: a peça sai da árvore de nomes (nomes.js)
  if (op.estrutura !== undefined && !st.areas.size) st.est = op.estrutura && op.estrutura.modo !== 'auto' ? op.estrutura : null; // vale para as áreas abertas depois
  const est = st.est || null;
  for (const [no, gid, mid, mm] of malhas) {
    const g = st.geos.get(gid); if (!g) continue;
    const c = g.userData.centro;
    if (!isFinite(c[0]) || (mm && !mm.every(Number.isFinite))) continue; // geometria/matriz ruim no arquivo: a malha não entra
    let n = semProps ? -1 : no, el = null, gen = null;
    if (est) { // peças pela árvore do arquivo (nível escolhido na importação), ou o arquivo inteiro numa peça
      const cadeia = [], idx = []; for (let x = no; x >= 0 && cadeia.length < 64; x = nos[x][0]) { cadeia.push(nos[x][1]); idx.push(x); }
      const p = pecaPelaEstrutura(est, cadeia, op.arquivo, ix.areas[area[no]]?.nome);
      const en = p.i < 0 ? -1 : idx[p.i];
      el = st.byNode.get(en);
      if (!el) {
        const props = en >= 0 && !semProps ? { ...recDe(en), ...p.rec } : p.rec;
        el = { info: op.elementInfo(props), meshes: [], file: op.arquivo, props, path: en >= 0 ? caminho(en) : op.arquivo, arvore: p.arvore, area: en >= 0 ? limpaNome(ix.areas[area[en]]?.nome).nome : undefined };
        el.no = en; st.byNode.set(en, el); novosEls.push(el);
      }
      n = -1;
    } else if (semProps) {
      const cadeia = [], idx = []; for (let x = no; x >= 0 && cadeia.length < 64; x = nos[x][0]) { cadeia.push(nos[x][1]); idx.push(x); }
      const p = pecaPorNomes(cadeia, ix.areas[area[no]]?.nome);
      if (p) {
        const en = idx[p.i];
        el = st.byNode.get(en);
        if (!el) { el = { info: op.elementInfo(p.rec), meshes: [], file: op.arquivo, props: p.rec, path: caminho(en), area: limpaNome(ix.areas[area[en]]?.nome).nome, no: en }; st.byNode.set(en, el); novosEls.push(el); }
      }
    }
    while (n >= 0) {
      if (st.byNode.has(n)) { el = st.byNode.get(n); break; }
      const rec = recDe(n), info = op.elementInfo(rec);
      if (info) { el = { info, meshes: [], file: op.arquivo, props: rec, path: caminho(n), area: ix.areas[area[n]]?.nome, no: n }; st.byNode.set(n, el); novosEls.push(el); break; }
      if (gen == null && Object.keys(rec).length > 1) gen = n;
      n = nos[n][0];
    }
    if (!el && gen != null) {
      el = st.byGen.get(gen);
      if (!el) { const rec = recDe(gen); el = { info: op.elementInfo({ ...rec, _generic: true }), meshes: [], file: op.arquivo, props: rec, path: caminho(gen), area: ix.areas[area[gen]]?.nome, no: gen }; st.byGen.set(gen, el); novosEls.push(el); }
    }
    const mat = mid >= 0 ? st.mats[mid] : matPadrao;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = nome[no];
    if (mm) M.set(mm[0], mm[3], mm[6], mm[9], mm[1], mm[4], mm[7], mm[10], mm[2], mm[5], mm[8], mm[11], 0, 0, 0, 1); else M.identity();
    M.multiply(T.makeTranslation(c[0], c[1], c[2]));
    M.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.userData.orig = mat; mesh.userData.el = el;
    if (el) el.meshes.push(mesh); else mesh.userData.no = no; // geometria sem dados: o nó serve para achar o conjunto dela
    grupo.add(mesh);
  }
  for (const a of novas) st.areas.add(a);
  return novosEls;
}

// contagem de peças por nível da árvore (janela "Como montar as peças"), com todas as malhas do arquivo
export function niveisFvc(ix) {
  const nos = ix.nos;
  function* cadeias() { for (const m of ix.malhas) { const c = []; for (let x = m[0]; x >= 0 && c.length < 64; x = nos[x][0]) c.push(x); yield c; } }
  return contarNiveis(cadeias(), id => nos[id][1]);
}

// ---------- janela de escolha das áreas (modelo grande) ----------
const fmtN = v => Math.round(v).toLocaleString('pt-BR');
const mb = v => (v / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
// memória aproximada na janela (medida no THYSSEN: 6,1 mi triângulos ≈ 710 MB, com o desenho rápido e as peças)
export const memDe = tri => tri * 120;

// devolve Set de índices das áreas escolhidas (ou null se cancelar)
export function escolherAreas(ix, nomeArquivo, marcadas, jaAbertas = new Set()) {
  const areas = ix.areas.filter(a => a.malhas > 0);
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.style.maxWidth = 'min(620px,94vw)';
    d.innerHTML = `<h2>Modelo grande: escolha as áreas</h2>
      <p style="margin:0;color:var(--grafite);font-size:13px">${esc(nomeArquivo)} tem ${fmtN(ix.triangulos)} triângulos em ${areas.length} área(s). Abra só o que precisa agora; as outras áreas podem ser abertas depois em Arquivo › Áreas do modelo.</p>
      <div class="acts" style="margin:10px 0 6px"><button type="button" data-a="todas">Marcar todas</button><button type="button" data-a="nenhuma">Desmarcar todas</button></div>
      <div class="fvc-lista" style="max-height:46vh;overflow:auto;border:1px solid var(--linha);border-radius:6px;padding:4px 8px">${areas.map(a => `
        <label style="display:flex;gap:8px;align-items:center;margin:4px 0;color:var(--texto)"><input type="checkbox" value="${a.i}" style="flex:none" ${jaAbertas.has(a.i) ? 'checked disabled' : marcadas.has(a.i) ? 'checked' : ''}>
        <span style="flex:1">${esc(limpaNome(a.nome).nome || a.nome)}</span><span style="color:var(--suave);font-size:12px;white-space:nowrap">${fmtN(a.tri)} triângulos${jaAbertas.has(a.i) ? ' · aberta' : ''}</span></label>`).join('')}</div>
      <p class="fvc-info" role="status" style="font-size:12.5px;color:var(--suave)"></p>
      <div class="acts"><button type="button" class="pri" data-a="ok">Abrir</button><button type="button" data-a="cancelar">Cancelar</button></div>`;
    document.body.append(d);
    const caixas = [...d.querySelectorAll('input[type=checkbox]')];
    const upd = () => {
      const tri = caixas.filter(c => c.checked && !c.disabled).reduce((s, c) => s + ix.areas[+c.value].tri, 0);
      d.querySelector('.fvc-info').textContent = `Selecionado: ${fmtN(tri)} triângulos · cerca de ${mb(memDe(tri))} MB de memória na janela` + (tri > 25e6 ? '. Muito acima disso o computador pode ficar lento; prefira abrir por partes.' : '');
      d.querySelector('[data-a=ok]').disabled = !caixas.some(c => c.checked && !c.disabled);
    };
    d.addEventListener('change', upd);
    d.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'todas' || a === 'nenhuma') { caixas.forEach(c => { if (!c.disabled) c.checked = a === 'todas'; }); upd(); return; }
      const r = a === 'ok' ? new Set(caixas.filter(c => c.checked && !c.disabled).map(c => +c.value)) : null;
      d.close(); d.remove(); resolve(r);
    });
    d.addEventListener('cancel', () => { d.remove(); resolve(null); });
    upd(); d.showModal();
  });
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// pergunta simples com botões; devolve o índice do botão (ou -1 se fechar)
export function perguntar(titulo, texto, botoes) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<h2>${esc(titulo)}</h2><p style="margin:0;color:var(--grafite);font-size:13px;line-height:1.45">${esc(texto)}</p>
      <div class="acts">${botoes.map((b, i) => `<button type="button" data-i="${i}" ${i === 0 ? 'class="pri"' : ''}>${esc(b)}</button>`).join('')}</div>`;
    document.body.append(d);
    d.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; d.close(); d.remove(); resolve(+b.dataset.i); });
    d.addEventListener('cancel', () => { d.remove(); resolve(-1); });
    d.showModal();
  });
}
