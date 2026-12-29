// Excluir partes dos modelos importados (caminhões, entorno, pedaços de outro modelo que vieram juntos).
// O arquivo do modelo nunca é alterado: o projeto guarda a lista do que foi excluído e aplica de novo ao abrir.
// Cada peça excluída é reconhecida pela geometria (posição do centro dentro do modelo + número de vértices de cada
// malha), porque nome e caminho se repetem (dez caminhões iguais) e o GUID pode existir em dois modelos.
// Se a geometria não bater (modelo reexportado), vale a chave da peça, só quando ela é única no modelo.
//
// As malhas excluídas saem da cena, mas ficam na memória para desfazer. No lugar de cada uma fica um nó vazio,
// que segura os filhos dela (no FBX, uma malha pode ter outras peças como filhas).
import * as THREE from 'three';

function hash(s) { // cyrb53: 53 bits bastam para centenas de milhares de malhas
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export function createExcl({ root, keyOf, getEls, setEls, novoSolto }) {
  let recs = []; // { a: modelo, k: chave, t: nome, l: lote (hora em ms), u: chave única, p: só parte da peça, s: assinaturas } + { el, ms } enquanto o modelo está aberto
  const grupo = nome => root.children.find(g => g.name === nome);
  const topo = m => { let o = m; while (o && o.parent && o.parent !== root) o = o.parent; return o; };
  const _p = new THREE.Vector3();

  // posição do centro da malha em relação ao modelo (não muda se o modelo for movido na obra)
  function assinatura(m, g, esc) {
    const geo = m.geometry; if (!geo.boundingBox) geo.computeBoundingBox();
    geo.boundingBox.getCenter(_p);
    for (let o = m; o && o !== g; o = o.parent) { if (o.matrixAutoUpdate) o.updateMatrix(); _p.applyMatrix4(o.matrix); }
    const pt = m.userData.el?.part;
    return hash(`${Math.round(_p.x * esc)},${Math.round(_p.y * esc)},${Math.round(_p.z * esc)},${geo.attributes.position.count}${pt ? '#' + pt.k : ''}`);
  }
  const escala = g => g.userData.obj ? 1000 : (g.userData.mpu || 1) * 1000; // milímetros

  function trocar(pares) { // [sai, entra]: troca no lugar, um percurso por pai
    const porPai = new Map();
    for (const [s, e] of pares) { let m = porPai.get(s.parent); if (!m) porPai.set(s.parent, m = new Map()); m.set(s, e); }
    for (const [pai, m] of porPai) {
      const c = pai.children;
      for (let i = 0; i < c.length; i++) { const e = m.get(c[i]); if (e) { c[i].parent = null; c[i] = e; e.parent = pai; } }
    }
    for (const [s, e] of pares) { for (const f of s.children) { f.parent = e; e.children.push(f); } s.children.length = 0; }
  }
  function tirar(ms) {
    const pares = [];
    for (const m of ms) {
      const ph = new THREE.Object3D(); ph.name = m.name;
      ph.position.copy(m.position); ph.quaternion.copy(m.quaternion); ph.scale.copy(m.scale); ph.matrix.copy(m.matrix); ph.matrixAutoUpdate = m.matrixAutoUpdate;
      const g = topo(m); g.userData.nExcl = (g.userData.nExcl || 0) + 1;
      m.userData.lugar = ph; pares.push([m, ph]);
    }
    trocar(pares);
  }
  function devolver(ms) {
    const pares = [];
    for (const m of ms) { const ph = m.userData.lugar; if (!ph?.parent) continue; const g = topo(ph); g.userData.nExcl--; delete m.userData.lugar; m.visible = true; pares.push([ph, m]); }
    trocar(pares);
  }

  const titulo = el => el.info.desc || el.info.name || el.info.tag || el.info.guid || 'peça';
  function chaves(nome) { const n = new Map(); for (const e of getEls()) if (e.file === nome) { const k = keyOf(e); n.set(k, (n.get(k) || 0) + 1); } return n; }

  // itens: [{ el, ms? }]; ms = só essas malhas da peça. Uma chamada = um lote (desfeito de uma vez).
  function excluir(itens, lote = Date.now()) {
    const cont = new Map(), fora = new Set(), sair = [], novos = [];
    for (const { el, ms: so, l } of itens) {
      const ms = (so && so.length < el.meshes.length ? so : el.meshes).filter(m => m.parent); if (!ms.length) continue;
      const g = topo(ms[0]), a = g.name, esc = escala(g), p = ms.length < el.meshes.length;
      if (!cont.has(a)) cont.set(a, chaves(a));
      const k = keyOf(el);
      novos.push({ a, k, t: titulo(el), l: l ?? lote, u: !el.solto && cont.get(a).get(k) === 1, p, s: ms.map(m => assinatura(m, g, esc)), el, ms: [...ms] });
      if (p) { const x = new Set(ms); el.meshes = el.meshes.filter(m => !x.has(m)); el.qty = null; } else fora.add(el);
      for (const m of ms) sair.push(m);
    }
    tirar(sair);
    if (fora.size) setEls(getEls().filter(e => !fora.has(e)));
    for (const r of novos) recs.push(r);
    return novos;
  }

  function restaurar(lista) { // devolve as peças que voltaram
    const quem = new Set(lista), volta = [], ms = [], cheias = new Map();
    recs = recs.filter(r => !quem.has(r));
    for (const r of recs) if (r.el && !r.p) cheias.set(r.el, r);
    for (const r of quem) {
      if (!r.el) continue; // modelo fechado ou peça não encontrada: só sai da lista
      if (r.p) {
        const c = cheias.get(r.el);
        if (c) { c.ms.push(...r.ms); c.s.push(...r.s); c.el.meshes.push(...r.ms); continue; } // o resto da peça também está excluído: volta junto com ela
        r.el.meshes.push(...r.ms); r.el.qty = null;
      }
      ms.push(...r.ms); volta.push([r.el, r.p]);
    }
    devolver(ms);
    const els = getEls(), tem = new Set(els);
    for (const [el, p] of volta) if (!p && !el.solto && !tem.has(el)) { els.push(el); tem.add(el); }
    return [...new Set(volta.map(v => v[0]))];
  }

  // Ao abrir um modelo: tira de novo o que está na lista. Devolve quantas peças saíram.
  function aplicar(nome, soPartes = false) {
    const g = grupo(nome); if (!g) return 0;
    // outra área aberta depois trouxe mais malhas para uma peça já excluída: ela volta só com as malhas novas
    if (!soPartes) for (const r of recs) if (r.a === nome && r.el && !r.p && !r.el.solto) {
      const x = new Set(r.ms), novas = r.el.meshes.filter(m => !x.has(m));
      if (novas.length) { r.el.meshes = novas; r.el.qty = null; r.p = true; getEls().push(r.el); }
    }
    const pend = recs.filter(r => r.a === nome && !r.el && (!soPartes || /#\d+$/.test(r.k)));
    if (!pend.length) return 0;
    const esc = escala(g), porSig = new Map(), chs = new Set(pend.map(r => r.k)), usadas = new Map();
    for (const r of pend) for (const s of r.s) { const v = porSig.get(s); v ? v.push(r) : porSig.set(s, [r]); }
    let els = getEls().filter(e => e.file === nome && (!soPartes || e.part));
    const ks = new Map(els.map(e => [e, keyOf(e)]));
    if (!soPartes) { const sem = []; g.traverse(m => { if (m.isMesh && !m.userData.bg && !m.userData.el) sem.push(m); }); els = els.concat(sem.map(m => ({ meshes: [m], sem: m }))); }
    els = [...els.filter(e => chs.has(ks.get(e))), ...els.filter(e => !chs.has(ks.get(e)))]; // geometria repetida no mesmo lugar: primeiro a peça da mesma chave
    const itens = [], dentro = new Set();
    for (const e of els) {
      const ms = []; let r0 = null;
      for (const m of e.meshes) {
        const s = assinatura(m, g, esc), v = porSig.get(s); if (!v?.length) continue;
        const i = Math.max(0, v.findIndex(r => r.k === ks.get(e))), r = v.splice(i, 1)[0];
        r0 ||= r; ms.push(m); const u = usadas.get(r) || []; u.push(s); usadas.set(r, u);
      }
      if (ms.length) { const el = e.sem ? novoSolto(e.sem) : e; dentro.add(el); itens.push({ el, ms, l: r0.l }); }
    }
    // reexportado: a geometria mudou, mas a chave é única dos dois lados (só com todas as áreas abertas)
    const F = g.userData.fvc, completo = !F || F.ix.areas.every(a => !(a.malhas > 0) || F.areas.has(a.i));
    if (completo) {
      const uma = new Map(); for (const [e, k] of ks) uma.set(k, uma.has(k) ? null : e);
      for (const r of pend) if (r.u && !r.p && !usadas.has(r)) { const e = uma.get(r.k); if (e && !dentro.has(e)) { itens.push({ el: e, l: r.l }); dentro.add(e); usadas.set(r, [...r.s]); } }
    }
    for (const [r, u] of usadas) for (const s of u) { const i = r.s.indexOf(s); if (i >= 0) r.s.splice(i, 1); }
    recs = recs.filter(r => r.el || r.s.length);
    return excluir(itens).length;
  }

  return {
    excluir, restaurar, aplicar,
    get lista() { return recs; },
    lote: l => recs.filter(r => r.l === l),
    // o modelo saiu da cena (remontado, substituído): a lista fica, sem apontar para as malhas antigas
    soltar(nome) { for (const r of recs) if (r.a === nome && r.el) { for (const m of r.ms) m.geometry?.dispose(); r.el = r.ms = null; } },
    esquecer(nome) { recs = recs.filter(r => r.a !== nome); },
    renomear(de, para) { for (const r of recs) if (r.a === de) { r.a = para; if (r.el) r.el.file = para; } },
    copiar(de, para) { recs = recs.concat(recs.filter(r => r.a === de).map(r => ({ ...r, a: para, s: [...r.s], el: null, ms: null }))); },
    gravar: () => recs.map(r => [r.a, r.k, r.t, r.l, (r.u ? 1 : 0) + (r.p ? 2 : 0), r.s.join(' ')]),
    ler(v) { recs = (Array.isArray(v) ? v : []).filter(Array.isArray).map(([a, k, t, l, f, s]) => ({ a, k, t, l: +l || 0, u: !!(f & 1), p: !!(f & 2), s: String(s || '').split(' ').filter(Boolean), el: null, ms: null })); }
  };
}

// Selecionar o conjunto: a pasta acima da peça na árvore do arquivo (um caminhão feito de 40 peças).
// A pasta é achada pelo nó, não pelo nome, para não juntar caminhões iguais.
// itens: [{ x, no }] do mesmo modelo; pai(no) devolve o nó de cima (null no topo). Devolve { no, xs } ou null.
export function conjuntoAcima(itens, sel, pai) {
  const ini = itens.find(i => sel.has(i.x) && i.no != null); if (!ini) return null;
  const nivel = new Map(); let n = 0;
  for (let p = ini.no; p != null; p = pai(p)) nivel.set(p, n++);
  const nos = [...nivel.keys()], por = nos.map(() => []);
  for (const i of itens) for (let p = i.no; p != null; p = pai(p)) { const l = nivel.get(p); if (l !== undefined) { por[l].push(i.x); break; } }
  const xs = [];
  for (let l = 0; l < por.length; l++) { for (const x of por[l]) xs.push(x); if (l && por[l].some(x => !sel.has(x))) return { no: nos[l], xs }; }
  return null;
}
