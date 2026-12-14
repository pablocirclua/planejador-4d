// Leitor leve de metadados de FBX binário: devolve Map(id do Model -> propriedades do usuário)
export function readFbxMeta(buf) {
  const dv = new DataView(buf);
  const ver = dv.getUint32(23, true);
  const big = ver >= 7500;
  const dec = new TextDecoder('utf-8');
  const out = new Map();
  const u64 = p => dv.getUint32(p, true) + dv.getUint32(p + 4, true) * 4294967296;
  const i64 = p => {
    let low = dv.getUint32(p, true), high = dv.getUint32(p + 4, true);
    if (high & 0x80000000) {
      high = ~high & 0xFFFFFFFF; low = ~low & 0xFFFFFFFF;
      if (low === 0xFFFFFFFF) high = (high + 1) & 0xFFFFFFFF;
      low = (low + 1) & 0xFFFFFFFF;
      return -(high * 0x100000000 + low);
    }
    return high * 0x100000000 + low;
  };
  function header(pos) {
    let end, np, pl, hs;
    if (big) { end = u64(pos); np = u64(pos + 8); pl = u64(pos + 16); hs = 24; }
    else { end = dv.getUint32(pos, true); np = dv.getUint32(pos + 4, true); pl = dv.getUint32(pos + 8, true); hs = 12; }
    const nl = dv.getUint8(pos + hs);
    const name = dec.decode(new Uint8Array(buf, pos + hs + 1, nl));
    const propStart = pos + hs + 1 + nl;
    return { end, np, name, propStart, childStart: propStart + pl };
  }
  function props(p, n) {
    const vals = [];
    for (let i = 0; i < n; i++) {
      const t = String.fromCharCode(dv.getUint8(p)); p++;
      switch (t) {
        case 'S': case 'R': { const l = dv.getUint32(p, true); p += 4; vals.push(t === 'S' ? dec.decode(new Uint8Array(buf, p, l)) : null); p += l; break; }
        case 'Y': vals.push(dv.getInt16(p, true)); p += 2; break;
        case 'C': vals.push(dv.getUint8(p)); p += 1; break;
        case 'I': vals.push(dv.getInt32(p, true)); p += 4; break;
        case 'F': vals.push(dv.getFloat32(p, true)); p += 4; break;
        case 'D': vals.push(dv.getFloat64(p, true)); p += 8; break;
        case 'L': vals.push(i64(p)); p += 8; break;
        default: { const cl = dv.getUint32(p + 8, true); p += 12 + cl; vals.push(null); }
      }
    }
    return vals;
  }
  function children(h) { // itera filhos de um nó
    const list = []; let p = h.childStart;
    while (p < h.end) {
      const c = header(p);
      if (c.end === 0) break;
      list.push(c); p = c.end;
    }
    return list;
  }
  let pos = 27;
  while (pos < buf.byteLength - 160) {
    const h = header(pos);
    if (h.end === 0) break;
    if (h.name === 'GlobalSettings') { // escala da unidade (centímetros por unidade do arquivo)
      for (const c of children(h)) if (c.name === 'Properties70') for (const pnode of children(c)) {
        const v = props(pnode.propStart, pnode.np);
        if (v[0] === 'UnitScaleFactor' && typeof v[4] === 'number') out.unitScale = v[4];
      }
    }
    if (h.name === 'Objects') {
      for (const o of children(h)) {
        if (o.name !== 'Model') continue;
        const [id, nm] = props(o.propStart, Math.min(o.np, 2));
        const rec = { _name: (nm || '').split('\u0000')[0] };
        for (const c of children(o)) {
          if (c.name !== 'Properties70') continue;
          for (const pnode of children(c)) {
            const v = props(pnode.propStart, pnode.np);
            if (typeof v[3] === 'string' && v[3].includes('U')) rec[v[0]] = v[v.length - 1];
          }
        }
        out.set(id, rec);
      }
    }
    pos = h.end;
  }
  return out;
}
