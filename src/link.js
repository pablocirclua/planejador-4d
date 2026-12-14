// Regras de vínculo elemento do modelo -> atividade do cronograma
const P = (p, ...keys) => { for (const k of keys) if (p[k] !== undefined && p[k] !== '' && p[k] !== '-') return String(p[k]); return ''; };

export function elementInfo(p) {
  const tag = P(p, 'AA_TagIdentity - TagNumber', 'AutoCAD - Tag', 'Element - Tag');
  if (!tag && !p._ifc && !p._generic) return null; // sem tag só vira elemento no IFC ou como peça genérica do FBX (vínculo por regra ou à mão)
  return {
    tag,
    disc: P(p, 'AA_TagIdentity - DisciplineCode', 'AutoCAD - DisciplineCode'),
    type: P(p, 'SM_Measurement - elementType', 'AutoCAD - ElementType'),
    ifc: P(p, 'Element - IfcClass', 'Item - Type'),
    name: P(p, 'Item - Name') || p._name,
    guid: P(p, 'Element - IfcGUID', 'AutoCAD - PnPGuid', 'Item - GUID'),
    cwp: P(p, 'J_Const/Commissioning - CWP', 'AutoCAD - CWP'),
    desc: P(p, 'AA_TagIdentity - Description', 'AutoCAD - Description'),
    sub: P(p, 'AA_TagIdentity - PBSSubarea', 'AutoCAD - PBSSubarea') || tag.slice(0, 4),
    source: P(p, 'Item - Source File'),
    layer: P(p, 'Item - Layer', 'Layer - Name', 'General - Layer')
  };
}

const DISC = { C: /CIVIL/i, S: /ESTRUTURA/i, M: /MEC[AÂ]NICA/i };
const KEY = t => /FUNDA/i.test(t) ? /concreto/i : /PERFIL|GUARDA|ESCADA/i.test(t) ? /estruturas met/i : /EQUIP/i.test(t) ? /equipamentos mec/i : null;

function tagCodes(w) { // "ED-001/002/003 - TORRE" -> {ED-001, ED-002, ED-003}
  const head = (w.name.split(' - ')[0] || '') + ' ' + w.short;
  const set = new Set(); let pre = '';
  for (const m of head.matchAll(/([A-Z]{2,3})-(\d{3})|\/\s*(\d{3})/g)) {
    if (m[1]) { pre = m[1]; set.add(pre + '-' + m[2]); } else if (pre) set.add(pre + '-' + m[3]);
  }
  return set;
}

export function buildLinker(xer) {
  const subNodes = new Map(); // "1312" -> nó WBS da subárea
  for (const w of xer.wbs.values()) {
    const par = xer.wbs.get(w.parent);
    if (!par || !/^\d{1,2}$/.test(w.short) || !/^\d{2}$/.test(par.short)) continue;
    if (!w.kids.some(k => tagCodes(k).size)) continue;
    subNodes.set(par.short + w.short.padStart(2, '0'), w);
  }
  const byPrefix = new Map(); // "1312-ED-001" -> atividades cujo código começa assim
  for (const t of xer.tasks) {
    const m = (t.code || '').match(/^(\d{4}-[A-Z]{2,3}-\d{3})/);
    if (m) { const a = byPrefix.get(m[1]) || []; a.push(t); byPrefix.set(m[1], a); }
  }
  const cache = new Map();
  return function link(el) {
    if (!el.tag) return null;
    const key = el.sub + '|' + el.tag + '|' + el.disc + '|' + el.type;
    if (cache.has(key)) return cache.get(key);
    let res = null;
    const N = subNodes.get(el.sub);
    if (N) {
      const suffix = el.tag.startsWith(el.sub + '-') ? el.tag.slice(el.sub.length + 1) : el.tag;
      const rx = DISC[el.disc] || /./;
      let T = N.kids.find(k => tagCodes(k).has(suffix)), exact = !!T;
      let D = T && T.kids.find(k => rx.test(k.name) && k.tasks.length);
      if (!D) { // regra aproximada: mesma subárea, mesma disciplina
        exact = false;
        for (const k of N.kids) { D = k.kids.find(c => rx.test(c.name) && c.tasks.length); if (D) { T = k; break; } }
      }
      if (D) {
        const kw = KEY(el.type);
        let tasks = kw ? D.tasks.filter(t => kw.test(t.name)) : [];
        if (!tasks.length) tasks = D.tasks.filter(t => /montar|construir|executar/i.test(t.name));
        if (!tasks.length) tasks = D.tasks;
        tasks = [...tasks].sort((a, b) => a.start - b.start);
        res = { tasks, group: D.id + '|' + (kw ? kw.source : ''), exact, rule: exact ? 'código do tag + disciplina' : 'subárea + disciplina (aproximado)' };
      }
    }
    if (!res) { // regra geral: o código (ou o nome) da atividade começa com o tag
      let tasks = byPrefix.get(el.tag) || xer.tasks.filter(t => t.name.includes(el.tag));
      const kw = KEY(el.type);
      if (tasks.length && kw && tasks.some(t => kw.test(t.name))) tasks = tasks.filter(t => kw.test(t.name));
      if (tasks.length) res = { tasks: [...tasks].sort((a, b) => a.start - b.start), group: 'code|' + el.tag + '|' + (kw ? kw.source : ''), exact: true, rule: 'tag no código da atividade' };
    }
    cache.set(key, res);
    return res;
  };
}
