// Desenhos 2D para o "quase 4D": leitor de DXF (ASCII) próprio e montagem das peças planas.
// Cada bloco (INSERT), contorno fechado (polilinha fechada, círculo, hachura, sólido) e polilinha aberta vira uma peça;
// linhas e arcos soltos ficam juntos por layer. Os atributos dos blocos (ATTRIB) viram propriedades (TAG vira a tag da peça).
import * as THREE from 'three';

const INSUNITS_M = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 8: 0.0000254, 9: 0.0000254, 10: 0.9144, 14: 0.1 };

function pairsOf(text) {
  const L = text.split(/\r?\n/), out = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) { i--; continue; } out.push([c, L[i + 1].trim()]); }
  return out;
}

// junta os pares em entidades: [{type, p:[[code,value]...]}]; POLYLINE junta os VERTEX; INSERT junta os ATTRIB
function entitiesOf(P, i0, i1) {
  const ents = []; let cur = null;
  for (let i = i0; i < i1; i++) {
    const [c, v] = P[i];
    if (c === 0) {
      if (v === 'VERTEX' && cur && cur.type === 'POLYLINE') { cur.verts.push([]); continue; }
      if (v === 'ATTRIB' && cur && cur.type === 'INSERT') { cur.attribs.push([]); continue; }
      if (v === 'SEQEND') { cur = cur && (cur.type === 'POLYLINE' || cur.type === 'INSERT') ? { type: '_seq', p: [] } : cur; continue; }
      cur = { type: v, p: [] };
      if (v === 'POLYLINE') cur.verts = [];
      if (v === 'INSERT') cur.attribs = [];
      ents.push(cur); continue;
    }
    if (!cur) continue;
    if (cur.type === 'POLYLINE' && cur.verts.length) cur.verts[cur.verts.length - 1].push([c, v]);
    else if (cur.type === 'INSERT' && cur.attribs.length) cur.attribs[cur.attribs.length - 1].push([c, v]);
    else cur.p.push([c, v]);
  }
  return ents.filter(e => e.type !== '_seq');
}
const g1 = (p, c, d) => { const x = p.find(a => a[0] === c); return x ? x[1] : d; };
const gn = (p, c, d = 0) => { const x = p.find(a => a[0] === c); return x ? parseFloat(x[1]) : d; };

export function parseDxf(text) {
  if (text.startsWith('AutoCAD Binary DXF')) throw new Error('DXF binário: no AutoCAD salve como DXF ASCII');
  const P = pairsOf(text), sections = {};
  for (let i = 0; i < P.length; i++) {
    if (P[i][0] === 0 && P[i][1] === 'SECTION' && P[i + 1]?.[0] === 2) {
      const name = P[i + 1][1]; let j = i + 2;
      while (j < P.length && !(P[j][0] === 0 && P[j][1] === 'ENDSEC')) j++;
      sections[name] = [i + 2, j]; i = j;
    }
  }
  let units = 0;
  if (sections.HEADER) { const [a, b] = sections.HEADER; for (let i = a; i < b; i++) if (P[i][0] === 9 && P[i][1] === '$INSUNITS') { units = parseInt(P[i + 1][1], 10); break; } }
  const layers = new Map();
  if (sections.TABLES) {
    const [a, b] = sections.TABLES;
    for (let i = a; i < b; i++) if (P[i][0] === 0 && P[i][1] === 'LAYER') {
      let name = '', flags = 0, color = 7; let j = i + 1;
      for (; j < b && P[j][0] !== 0; j++) { if (P[j][0] === 2) name = P[j][1]; if (P[j][0] === 70) flags = +P[j][1]; if (P[j][0] === 62) color = +P[j][1]; }
      if (name) layers.set(name, { off: color < 0 || (flags & 1) === 1 });
      i = j - 1;
    }
  }
  const blocks = new Map();
  if (sections.BLOCKS) {
    const [a, b] = sections.BLOCKS;
    for (let i = a; i < b; i++) if (P[i][0] === 0 && P[i][1] === 'BLOCK') {
      let j = i + 1, name = '', bx = 0, by = 0;
      for (; j < b && P[j][0] !== 0; j++) { if (P[j][0] === 2) name = P[j][1]; if (P[j][0] === 10) bx = +P[j][1]; if (P[j][0] === 20) by = +P[j][1]; }
      let k = j; while (k < b && !(P[k][0] === 0 && P[k][1] === 'ENDBLK')) k++;
      blocks.set(name, { base: [bx, by], ents: entitiesOf(P, j, k) }); i = k;
    }
  }
  const ents = sections.ENTITIES ? entitiesOf(P, ...sections.ENTITIES) : [];
  return { units, mpu: INSUNITS_M[units] || 0, layers, blocks, ents };
}

// ---------- geometria: cada entidade vira contornos [{pts:[[x,y]], closed, fill}] ----------
function arcPts(cx, cy, r, a0, a1, out) { // ângulos em radianos, sentido anti-horário
  while (a1 <= a0) a1 += Math.PI * 2;
  const n = Math.max(6, Math.ceil((a1 - a0) / (Math.PI / 24)));
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
function bulgeSeg(p0, p1, b, out) { // trecho de arco entre dois vértices (bulge = tan(ângulo/4))
  if (!b) { out.push(p1); return; }
  const th = 4 * Math.atan(b), dx = p1[0] - p0[0], dy = p1[1] - p0[1], c = Math.hypot(dx, dy); if (!c) return;
  const r = c / (2 * Math.sin(th / 2)), mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, h = r * Math.cos(th / 2);
  const cx = mx - h * dy / c, cy = my + h * dx / c;
  let a0 = Math.atan2(p0[1] - cy, p0[0] - cx), a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
  const tmp = []; if (th > 0) arcPts(cx, cy, Math.abs(r), a0, a1, tmp); else { arcPts(cx, cy, Math.abs(r), a1, a0, tmp); tmp.reverse(); }
  for (let i = 1; i < tmp.length; i++) out.push(tmp[i]);
}
function polyFromVerts(vs, closed) { // vs: [[x,y,bulge]]
  if (!vs.length) return [];
  const out = [[vs[0][0], vs[0][1]]];
  for (let i = 0; i < vs.length - 1; i++) bulgeSeg(vs[i], vs[i + 1], vs[i][2], out);
  if (closed && vs.length > 2) bulgeSeg(vs[vs.length - 1], vs[0], vs[vs.length - 1][2], out);
  return out;
}
function lwVerts(p) {
  const vs = []; let cur = null;
  for (const [c, v] of p) {
    if (c === 10) { cur = [+v, 0, 0]; vs.push(cur); } else if (c === 20 && cur) cur[1] = +v; else if (c === 42 && cur) cur[2] = +v;
  }
  return vs;
}
function hatchLoops(p) {
  const loops = []; let i = p.findIndex(a => a[0] === 91); if (i < 0) return loops;
  const n = +p[i][1]; i++;
  const next = c => { while (i < p.length && p[i][0] !== c) i++; return i < p.length ? +p[i++][1] : 0; };
  for (let k = 0; k < n && i < p.length; k++) {
    const flags = next(92);
    if (flags & 2) { // polilinha
      const hasB = next(72), closed = next(73), nv = next(93), vs = [];
      for (let j = 0; j < nv; j++) { const x = next(10), y = next(20), b = hasB ? (p[i]?.[0] === 42 ? +p[i++][1] : 0) : 0; vs.push([x, y, b]); }
      loops.push(polyFromVerts(vs, true || closed));
    } else {
      const ne = next(93), out = [];
      for (let j = 0; j < ne; j++) {
        const t = next(72);
        if (t === 1) { const a = [next(10), next(20)], b = [next(11), next(21)]; if (!out.length) out.push(a); out.push(b); }
        else if (t === 2) { const cx = next(10), cy = next(20), r = next(40), a0 = next(50), a1 = next(51), ccw = next(73); const tmp = []; const R = Math.PI / 180;
          if (ccw) arcPts(cx, cy, r, a0 * R, a1 * R, tmp); else { arcPts(cx, cy, r, -a1 * R, -a0 * R, tmp); tmp.reverse(); }
          out.push(...tmp); }
        else if (t === 3) { const cx = next(10), cy = next(20), mx = next(11), my = next(21), ra = next(40), a0 = next(50), a1 = next(51); next(73);
          const R = Math.PI / 180, ma = Math.hypot(mx, my), rot = Math.atan2(my, mx), tmp = arcPts(0, 0, 1, a0 * R, a1 * R, []);
          for (const [u, w] of tmp) out.push([cx + ma * u * Math.cos(rot) - ma * ra * w * Math.sin(rot), cy + ma * u * Math.sin(rot) + ma * ra * w * Math.cos(rot)]); }
        else if (t === 4) { next(94); next(73); next(74); const nk = next(95), nc = next(96); for (let q = 0; q < nk; q++) next(40); for (let q = 0; q < nc; q++) out.push([next(10), next(20)]); }
      }
      if (out.length > 2) loops.push(out);
    }
    const ns = next(97); for (let q = 0; q < ns; q++) next(330);
  }
  return loops;
}

function geomOf(e) { // contornos de uma entidade simples (sem INSERT), em coordenadas do desenho
  const p = e.p, t = e.type, R = Math.PI / 180;
  switch (t) {
    case 'LINE': return [{ pts: [[gn(p, 10), gn(p, 20)], [gn(p, 11), gn(p, 21)]], closed: false }];
    case 'LWPOLYLINE': { const cl = (gn(p, 70) & 1) === 1; const pts = polyFromVerts(lwVerts(p), cl); return pts.length > 1 ? [{ pts, closed: cl, fill: cl && pts.length > 2 }] : []; }
    case 'POLYLINE': {
      const fl = gn(p, 70); if (fl & 16 || fl & 64) return []; // malhas 3D ficam de fora
      const cl = (fl & 1) === 1, vs = e.verts.filter(v => !(gn(v, 70) & 16)).map(v => [gn(v, 10), gn(v, 20), gn(v, 42)]);
      const pts = polyFromVerts(vs, cl); return pts.length > 1 ? [{ pts, closed: cl, fill: cl && pts.length > 2 }] : [];
    }
    case 'CIRCLE': { const pts = arcPts(gn(p, 10), gn(p, 20), gn(p, 40), 0, Math.PI * 2, []); pts.pop(); return [{ pts, closed: true, fill: true }]; }
    case 'ARC': return [{ pts: arcPts(gn(p, 10), gn(p, 20), gn(p, 40), gn(p, 50) * R, gn(p, 51) * R, []), closed: false }];
    case 'ELLIPSE': {
      const cx = gn(p, 10), cy = gn(p, 20), mx = gn(p, 11), my = gn(p, 21), ra = gn(p, 40, 1), a0 = gn(p, 41, 0), a1 = gn(p, 42, Math.PI * 2);
      const ma = Math.hypot(mx, my), rot = Math.atan2(my, mx), full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6;
      const pts = arcPts(0, 0, 1, a0, a1, []).map(([u, w]) => [cx + ma * u * Math.cos(rot) - ma * ra * w * Math.sin(rot), cy + ma * u * Math.sin(rot) + ma * ra * w * Math.cos(rot)]);
      if (full) pts.pop(); return [{ pts, closed: full, fill: full }];
    }
    case 'SPLINE': { // aproximação pelos pontos de ajuste (11) ou de controle (10)
      const fit = [], ctl = []; let cur = null;
      for (const [c, v] of p) { if (c === 11) { cur = [+v, 0]; fit.push(cur); } else if (c === 21 && cur) cur[1] = +v; else if (c === 10) { cur = [+v, 0]; ctl.push(cur); } else if (c === 20 && cur) cur[1] = +v; }
      const pts = fit.length > 1 ? fit : ctl, cl = (gn(p, 70) & 1) === 1;
      if (pts.length < 2) return [];
      const curve = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(q[0], q[1])));
      return [{ pts: curve.getPoints(Math.min(400, pts.length * 8)).map(v => [v.x, v.y]), closed: cl, fill: cl }];
    }
    case 'SOLID': case 'TRACE': case '3DFACE': {
      const q = [[gn(p, 10), gn(p, 20)], [gn(p, 11), gn(p, 21)], [gn(p, 13, gn(p, 12)), gn(p, 23, gn(p, 22))], [gn(p, 12), gn(p, 22)]];
      if (t === '3DFACE') q.splice(2, 2, [gn(p, 12), gn(p, 22)], [gn(p, 13), gn(p, 23)]);
      return [{ pts: q, closed: true, fill: true }];
    }
    case 'HATCH': return hatchLoops(p).map(pts => ({ pts, closed: true, fill: true, hatch: true }));
    default: return [];
  }
}

const xf = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; // matriz 2D afim [a b c d e f]
const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
function insertMatrix(p, blk) {
  const sx = gn(p, 41, 1), sy = gn(p, 42, 1), r = gn(p, 50) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const T = [c * sx, s * sx, -s * sy, c * sy, gn(p, 10), gn(p, 20)];
  return mul(T, [1, 0, 0, 1, -blk.base[0], -blk.base[1]]);
}
function blockGeom(d, ents, M, depth, out) {
  for (const e of ents) {
    if (gn(e.p, 67) === 1) continue;
    const lay = g1(e.p, 8, '0'); if (d.layers.get(lay)?.off) continue;
    if (e.type === 'INSERT') { const b = d.blocks.get(g1(e.p, 2, '')); if (b && depth < 8) blockGeom(d, b.ents, mul(M, insertMatrix(e.p, b)), depth + 1, out); continue; }
    for (const g of geomOf(e)) { g.pts = g.pts.map(q => xf(M, q)); out.push(g); }
  }
  return out;
}

export function polyArea(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return Math.abs(a / 2); }

// peças do desenho: [{nome, guid, props, geo:[contornos]}]
export function dxfPieces(d, stem) {
  const pieces = [], byLayer = new Map(), I = [1, 0, 0, 1, 0, 0];
  for (const e of d.ents) {
    if (gn(e.p, 67) === 1) continue; // espaço do papel
    const lay = g1(e.p, 8, '0'); if (d.layers.get(lay)?.off) continue;
    const h = g1(e.p, 5, '');
    const base = { 'Item - Layer': lay, 'AutoCAD - ElementType': e.type };
    if (e.type === 'INSERT') {
      const bn = g1(e.p, 2, ''), b = d.blocks.get(bn); if (!b) continue;
      const geo = blockGeom(d, b.ents, insertMatrix(e.p, b), 1, []); if (!geo.length) continue;
      const props = { ...base, 'Item - Name': bn, 'Bloco - Nome': bn };
      for (const a of e.attribs) { const tag = g1(a, 2, ''), val = g1(a, 1, ''); if (tag) props['Atributo - ' + tag] = val; if (/^(TAG|TAG_?NUMBER|TAGNUMBER|TAG\s?NO)$/i.test(tag) && val) props['Element - Tag'] = val; if (/^(DISC|DISCIPLINA|DISCIPLINE)$/i.test(tag) && val) props['AutoCAD - DisciplineCode'] = val; if (/^(TIPO|TYPE|ELEMENTTYPE)$/i.test(tag) && val) props['AutoCAD - ElementType'] = val; }
      pieces.push({ nome: props['Element - Tag'] || bn, guid: `dxf:${stem}:${h || pieces.length}`, props, geo });
      continue;
    }
    const geo = geomOf(e); if (!geo.length) continue;
    const solo = geo.some(g => g.closed) || ((e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && geo[0].pts.length > 2);
    if (solo) {
      const fl = geo.filter(g => g.fill), big = fl.length ? Math.max(...fl.map(g => polyArea(g.pts))) : 0;
      const ar = e.type === 'HATCH' ? 2 * big - fl.reduce((s, g) => s + polyArea(g.pts), 0) : fl.reduce((s, g) => s + polyArea(g.pts), 0); // hachura: contorno externo menos os furos
      pieces.push({ nome: `${e.type === 'HATCH' ? 'Hachura' : e.type === 'CIRCLE' ? 'Círculo' : 'Contorno'} ${lay}`, guid: `dxf:${stem}:${h || pieces.length}`, props: { ...base, 'Item - Name': `${e.type} ${h}` }, geo, area: ar });
    } else {
      let L = byLayer.get(lay); if (!L) { L = { nome: `Linhas do layer ${lay}`, guid: `dxf:${stem}:layer:${lay}`, props: { ...base, 'AutoCAD - ElementType': 'LINHAS', 'Item - Name': `Linhas do layer ${lay}` }, geo: [] }; byLayer.set(lay, L); }
      L.geo.push(...geo);
    }
  }
  return [...pieces, ...byLayer.values()];
}

// extensão de todos os pontos (para centralizar: coordenadas UTM perdem precisão em Float32)
export function extentOf(pieces) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const pc of pieces) for (const g of pc.geo) for (const [x, y] of g.pts) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  return b;
}
// percentis 2–98 dos pontos: o miolo do desenho (ignora carimbo, notas e elementos soltos longe)
export function coreExtent(pieces) {
  const xs = [], ys = [];
  for (const pc of pieces) for (const g of pc.geo) for (let i = 0; i < g.pts.length; i += Math.max(1, g.pts.length >> 3)) { xs.push(g.pts[i][0]); ys.push(g.pts[i][1]); }
  if (!xs.length) return [0, 0, 1, 1];
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b); const q = (a, f) => a[Math.floor((a.length - 1) * f)];
  return [q(xs, 0.02), q(ys, 0.02), q(xs, 0.98), q(ys, 0.98)];
}

// malhas: preenchimento (triângulos) e contorno (faixas finas de largura w), tudo no plano z
export function fillGeometry(loops, z, ox, oy) {
  const pos = [];
  const outer = loops.reduce((a, b) => polyArea(b) > polyArea(a) ? b : a);
  const holes = loops.filter(l => l !== outer);
  const v2 = l => { const a = l.map(([x, y]) => new THREE.Vector2(x - ox, y - oy)); if (a.length > 2 && a[0].distanceTo(a[a.length - 1]) < 1e-9) a.pop(); return a; };
  const c = v2(outer), hs = holes.map(v2).filter(h => h.length > 2);
  if (c.length < 3) return null;
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(c, hs); } catch { return null; }
  const all = c.concat(...hs);
  for (const t of tris) for (const k of t) pos.push(all[k].x, all[k].y, z);
  if (!pos.length) return null;
  return geomFrom(pos);
}
export function lineGeometry(polys, w, z, ox, oy) {
  const pos = [], h = w / 2;
  for (const { pts, closed } of polys) {
    const n = pts.length, segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (!L) continue;
      const nx = -dy / L * h, ny = dx / L * h, ax = a[0] - ox, ay = a[1] - oy, bx = b[0] - ox, by = b[1] - oy;
      pos.push(ax + nx, ay + ny, z, ax - nx, ay - ny, z, bx + nx, by + ny, z, bx + nx, by + ny, z, ax - nx, ay - ny, z, bx - nx, by - ny, z);
    }
  }
  return pos.length ? geomFrom(pos) : null;
}
function geomFrom(pos) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(pos), n = new Float32Array(pos.length);
  for (let i = 2; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
