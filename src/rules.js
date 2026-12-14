// Regras de vínculo configuráveis: propriedade da peça × campo da atividade.
// Cada regra é tentada em ordem; a primeira que achar atividade para a peça vale.
export const BUILTIN = { id: 'pn01', builtin: true, on: true, nome: 'EAP › tag › disciplina (regra pronta do PN01)' };
export const MODOS = {
  igual: 'é igual ao valor',
  comeca: 'começa com o valor',
  campoContem: 'contém o valor',
  valorContem: 'aparece dentro do valor'
};
const norm = v => v === undefined || v === null ? '' : String(v).trim().toLowerCase();

export function taskFields(xer) {
  const f = [['code', 'Código da atividade'], ['name', 'Nome da atividade'], ['wbsCode', 'Código da EAP'], ['wbsPath', 'EAP (nomes do caminho)']];
  for (const k of xer?.attrNames || []) f.push(['a:' + k, k]);
  return f;
}

function wbsChain(xer, id) {
  const out = []; let w = xer.wbs.get(id), guard = 0;
  while (w && guard++ < 50) { out.unshift(w); w = xer.wbs.get(w.parent); }
  return out;
}
export function fieldVal(t, f, xer) {
  if (f === 'code') return t.code;
  if (f === 'name') return t.name;
  if (f === 'wbsCode') return wbsChain(xer, t.wbs).map(w => w.short).join('.');
  if (f === 'wbsPath') return wbsChain(xer, t.wbs).map(w => w.name).join(' / ');
  if (f.startsWith('a:')) return t.attrs?.[f.slice(2)] ?? '';
  return '';
}

// nomes das propriedades das peças, do mais comum para o menos comum
export const PSEUDO = { '@tag': 'Tag da peça (TagNumber, AutoCAD Tag ou Tag do IFC)', '@name': 'Nome da peça' };
export function propNames(elements) {
  const c = new Map([['@tag', elements.filter(e => e.info?.tag).length], ['@name', elements.filter(e => e.info?.name).length]]);
  for (const e of elements) for (const k of Object.keys(e.props || {})) if (!k.startsWith('_')) c.set(k, (c.get(k) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// valor da peça usado pela regra (com o recorte opcional por expressão regular)
function pieceValue(r, rx, el) {
  const p = el.props || {};
  if (r.filtroProp && !norm(p[r.filtroProp]).includes(norm(r.filtroValor))) return '';
  let v = r.prop === '@tag' ? el.info?.tag : r.prop === '@name' ? el.info?.name : p[r.prop];
  if (v === undefined || v === null || v === '') return '';
  v = String(v);
  if (rx) { const m = v.match(rx); if (!m) return ''; v = m[1] ?? m[0]; }
  return norm(v);
}

export function compileRule(r, xer) {
  let rx = null;
  if (r.parte) { try { rx = new RegExp(r.parte, 'i'); } catch { throw new Error(`a expressão "${r.parte}" da regra "${r.nome || ''}" não é válida`); } }
  const nc = norm(r.nomeContem);
  const vals = xer.tasks.filter(t => !nc || norm(t.name).includes(nc)).map(t => [norm(fieldVal(t, r.campo, xer)), t]).filter(v => v[0]);
  let idx = null;
  if (r.modo === 'igual') { idx = new Map(); for (const [v, t] of vals) { const a = idx.get(v) || []; a.push(t); idx.set(v, a); } }
  const cache = new Map();
  return el => {
    const v = pieceValue(r, rx, el);
    if (!v) return null;
    if (cache.has(v)) return cache.get(v);
    let ts;
    if (idx) ts = idx.get(v) || [];
    else if (r.modo === 'comeca') ts = vals.filter(([f]) => f.startsWith(v)).map(x => x[1]);
    else if (r.modo === 'campoContem') ts = vals.filter(([f]) => f.includes(v)).map(x => x[1]);
    else ts = vals.filter(([f]) => f.length >= 3 && v.includes(f)).map(x => x[1]);
    const res = ts.length ? { tasks: [...ts].sort((a, b) => a.start - b.start), group: 'r' + r.id + '|' + v, exact: true, rule: 'regra: ' + (r.nome || 'sem nome') } : null;
    cache.set(v, res);
    return res;
  };
}

// junta as regras ligadas numa função peça -> vínculo
export function buildRuleLinker(rules, xer, builtin) {
  const fns = rules.filter(r => r.on).map(r => r.builtin ? (el => builtin(el.info)) : compileRule(r, xer));
  return el => { for (const f of fns) { const res = f(el); if (res) return res; } return null; };
}

// prévia de uma regra: quantas peças ela liga e alguns exemplos
export function previewRule(r, xer, elements) {
  const f = compileRule(r, xer), tasks = new Set(), ex = [];
  let n = 0, withVal = 0;
  const rx = r.parte ? new RegExp(r.parte, 'i') : null;
  for (const el of elements) {
    if (pieceValue(r, rx, el)) withVal++;
    const res = f(el); if (!res) continue;
    n++; res.tasks.forEach(t => tasks.add(t));
    if (ex.length < 5 && !ex.some(x => x[2] === res.group)) ex.push([r.prop === '@tag' ? el.info?.tag : r.prop === '@name' ? el.info?.name : el.props?.[r.prop], res.tasks.slice(0, 2).map(t => t.code).join(', ') + (res.tasks.length > 2 ? ` (+${res.tasks.length - 2})` : ''), res.group]);
  }
  return { n, withVal, tasks: tasks.size, ex };
}
