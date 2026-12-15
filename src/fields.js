// Campos das atividades e das peças: servem às colunas do Gantt e aos filtros.
// Cada campo: { id, label, type: 'text'|'num'|'date'|'bool', w (largura da coluna), get(t, ctx) }
import { fieldVal } from './rules.js';

const DAYM = 480; // minutos de trabalho num dia (8 h), como no resto do programa
const days = m => m === undefined || m === null || !isFinite(m) ? null : m / DAYM;
const dt = v => v instanceof Date ? v : typeof v === 'number' ? new Date(v) : v ? new Date(String(v).replace(' ', 'T')) : null;
const TYPE = { TT_Task: 'Tarefa', TT_Mile: 'Marco de início', TT_FinMile: 'Marco de término', TT_LOE: 'Nível de esforço', TT_WBS: 'Resumo da EAP', TT_Rsrc: 'Dependente de recurso' };
export const SIT = { ns: 'Não iniciada', ip: 'Em andamento', cp: 'Concluída' };
const sitOf = t => t.done || t.pctEff >= 100 ? 'cp' : t.active || t.pctEff > 0 || t.as ? 'ip' : 'ns';
const varDays = (a, b) => a && b ? Math.round((+a - +b) / 864e5) : null; // dias corridos; positivo = depois da linha de base
const linkTxt = (code, p) => code + (p.type && p.type !== 'FS' ? ' ' + p.type : '') + (p.lag ? (p.lag > 0 ? '+' : '') + Math.round(p.lag / DAYM * 10) / 10 + 'd' : '');

export const TASK_FIELDS = [
  { id: 'code', label: 'Código', type: 'text', w: 150, wbs: true, get: t => t.code },
  { id: 'name', label: 'Nome', type: 'text', w: 290, wbs: true, get: t => t.name },
  { id: 'ini', label: 'Início', type: 'date', w: 84, wbs: true, get: t => t.start },
  { id: 'fim', label: 'Término', type: 'date', w: 84, wbs: true, get: t => t.end },
  { id: 'dur', label: 'Duração (d)', type: 'num', w: 64, get: t => days(t.dur) },
  { id: 'durOrig', label: 'Duração original (d)', type: 'num', w: 74, get: t => days(t.durTotal || t.dur0) },
  { id: 'rem', label: 'Duração restante (d)', type: 'num', w: 74, get: t => t.done ? 0 : days(t._dur) },
  { id: 'tf', label: 'Folga total (d)', type: 'num', w: 64, get: t => days(t.tf) },
  { id: 'ff', label: 'Folga livre (d)', type: 'num', w: 64, get: (t, c) => days(c.freeFloat(t)) },
  { id: 'pct', label: '% concluído', type: 'num', w: 64, get: t => t.pctEff || 0 },
  { id: 'sit', label: 'Situação', type: 'text', w: 96, get: t => SIT[sitOf(t)] },
  { id: 'as', label: 'Início real', type: 'date', w: 84, get: (t, c) => c.realStart(t) },
  { id: 'ae', label: 'Término real', type: 'date', w: 84, get: (t, c) => c.realEnd(t) },
  { id: 'bs', label: 'Início LB', type: 'date', w: 84, get: (t, c) => c.base(t)?.[0] },
  { id: 'be', label: 'Término LB', type: 'date', w: 84, get: (t, c) => c.base(t)?.[1] },
  { id: 'vs', label: 'Var. início LB (d)', type: 'num', w: 84, get: (t, c) => varDays(t.start, c.base(t)?.[0]) },
  { id: 'vf', label: 'Var. término LB (d)', type: 'num', w: 84, get: (t, c) => varDays(t.end, c.base(t)?.[1]) },
  { id: 'crit', label: 'Crítica', type: 'bool', w: 56, get: t => !!t.critical },
  { id: 'tipo', label: 'Tipo', type: 'text', w: 110, get: t => TYPE[t.type] || t.type || '' },
  { id: 'cal', label: 'Calendário', type: 'text', w: 140, get: (t, c) => c.calName(t) },
  { id: 'pred', label: 'Predecessoras', type: 'text', w: 160, get: (t, c) => (t.preds || []).map(p => linkTxt(c.codeOf(p.id), p)).filter(Boolean).join(', ') },
  { id: 'succ', label: 'Sucessoras', type: 'text', w: 160, get: (t, c) => (c.succOf(t) || []).map(([s, p]) => linkTxt(s.code, p)).join(', ') },
  { id: 'eap', label: 'Código da EAP', type: 'text', w: 120, get: (t, c) => c.xer ? fieldVal(t, 'wbsCode', c.xer) : '' },
  { id: 'eapNome', label: 'EAP', type: 'text', w: 200, get: (t, c) => c.xer ? fieldVal(t, 'wbsPath', c.xer) : '' },
  { id: 'n', label: 'Peças', type: 'num', w: 54, wbs: true, get: (t, c) => c.pieces(t) },
  { id: 'custo', label: 'Custo (R$)', type: 'num', w: 100, money: true, get: (t, c) => c.cost(t) },
  { id: 'p50', label: 'Término P50', type: 'date', w: 84, get: (t, c) => c.prob(t, 'p50') },
  { id: 'p80', label: 'Término P80', type: 'date', w: 84, get: (t, c) => c.prob(t, 'p80') },
  { id: 'p90', label: 'Término P90', type: 'date', w: 84, get: (t, c) => c.prob(t, 'p90') },
  { id: 'perfil', label: 'Perfil de aparência', type: 'text', w: 120, get: (t, c) => c.profile(t) }
];
export const DEFAULT_COLS = ['code', 'name', 'ini', 'fim', 'dur', 'tf', 'n'];

// campos de atividade com os códigos de atividade / UDFs do arquivo
export function taskFieldList(xer) {
  const out = [...TASK_FIELDS];
  for (const k of xer?.attrNames || []) out.push({ id: 'a:' + k, label: k, type: 'text', w: 120, get: t => t.attrs?.[k] ?? '' });
  return out;
}

// valores de campo dados por main.js (o que depende do estado do programa)
export function fieldCtx(o) {
  const ffCache = new Map();
  return {
    ...o,
    realStart: t => t._as != null ? o.fromMin(t._as) : dt(t.as),
    realEnd: t => t._ae != null ? o.fromMin(t._ae) : dt(t.ae),
    // folga livre: o menor espaço até as sucessoras, no calendário da atividade
    freeFloat(t) {
      if (ffCache.has(t)) return ffCache.get(t);
      let ff;
      if (!t.done && t._cal && t._es != null) {
        const ss = o.succOf(t) || [];
        if (!ss.length) ff = t.tf;
        else {
          ff = Infinity;
          for (const [s, p] of ss) {
            if (s._es == null) continue;
            const ty = p.type || 'FS', a = /^S/.test(ty) ? t._es : t._ef, b = /S$/.test(ty) ? s._es : s._ef;
            ff = Math.min(ff, t._cal.work(a, b) - (p.lag || 0));
          }
          ff = isFinite(ff) ? Math.max(0, t.tf !== undefined ? Math.min(ff, t.tf) : ff) : t.tf;
        }
      }
      ffCache.set(t, ff); return ff;
    }
  };
}

// texto da célula
const fmtD = d => d ? dt(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '';
export function fmtField(f, v) {
  if (v === undefined || v === null || v === '') return '';
  if (f.type === 'date') return fmtD(v);
  if (f.type === 'bool') return v ? 'Sim' : 'Não';
  if (f.type === 'num') {
    if (!isFinite(v)) return '';
    return f.money ? Math.round(v).toLocaleString('pt-BR') : (Math.round(v * 10) / 10 + 0).toLocaleString('pt-BR');
  }
  return String(v);
}

// ---------- filtros ----------
// filtro: { id, nome, alvo: 'ativ'|'peca', modo: 'e'|'ou', regras: [{ campo, op, valor }] }
export const OPS = {
  contem: 'contém', ncontem: 'não contém', igual: 'é igual a', dif: 'é diferente de', comeca: 'começa com',
  maior: 'maior que / depois de', menor: 'menor que / antes de', entre: 'entre (a ; b)', vazio: 'está vazio', nvazio: 'não está vazio',
  sim: 'é sim', nao: 'é não'
};
export const OPS_OF = {
  text: ['contem', 'ncontem', 'igual', 'dif', 'comeca', 'vazio', 'nvazio'],
  num: ['igual', 'dif', 'maior', 'menor', 'entre', 'vazio', 'nvazio'],
  date: ['maior', 'menor', 'entre', 'igual', 'vazio', 'nvazio'],
  bool: ['sim', 'nao']
};
const norm = v => String(v ?? '').trim().toLowerCase();
// "dd/mm/aaaa", "aaaa-mm-dd", "hoje", "data" (a data da simulação), "hoje+30"
function parseDate(s, ctx) {
  s = norm(s); let m;
  if ((m = s.match(/^(hoje|data|status)\s*([+-]\s*\d+)?$/))) {
    const base = m[1] === 'hoje' ? new Date() : m[1] === 'status' ? ctx?.statusDate?.() : ctx?.cur ? new Date(ctx.cur()) : new Date();
    if (!base) return null; const d = new Date(base); d.setHours(0, 0, 0, 0); if (m[2]) d.setDate(d.getDate() + +m[2].replace(/\s/g, '')); return d;
  }
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], m[2] - 1, +m[1]);
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return new Date(+m[1], m[2] - 1, +m[3]);
  return null;
}
const parseNum = s => { const v = parseFloat(String(s).replace(/\./g, '').replace(',', '.')); return isFinite(v) ? v : null; };
const dayKey = d => { const x = dt(d); return x ? new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime() : null; };

// prepara uma regra: devolve função valor -> sim/não
function compileCond(r, f, ctx) {
  const op = r.op, type = f?.type || 'text';
  const empty = v => v === undefined || v === null || v === '' || (typeof v === 'number' && !isFinite(v));
  if (op === 'vazio') return v => empty(v);
  if (op === 'nvazio') return v => !empty(v);
  if (op === 'sim') return v => !!v && v !== 'Não';
  if (op === 'nao') return v => !v || v === 'Não';
  if (type === 'date' || type === 'num') {
    const parse = type === 'date' ? s => dayKey(parseDate(s, ctx)) : parseNum, val = type === 'date' ? dayKey : v => v;
    const [a, b] = String(r.valor ?? '').split(';').map(s => parse(s.trim()));
    if (op === 'entre') return v => !empty(v) && a != null && b != null && val(v) >= Math.min(a, b) && val(v) <= Math.max(a, b);
    if (a == null) return () => true; // valor ainda não digitado: não filtra
    if (op === 'maior') return v => !empty(v) && val(v) > a;
    if (op === 'menor') return v => !empty(v) && val(v) < a;
    if (op === 'igual') return v => !empty(v) && val(v) === a;
    if (op === 'dif') return v => empty(v) || val(v) !== a;
  }
  const q = norm(r.valor), alts = q.split('|').map(s => s.trim()).filter(Boolean); // "a|b" = a ou b
  const any = fn => v => { const x = norm(v); return alts.length ? alts.some(a => fn(x, a)) : true; };
  if (op === 'igual') return any((x, a) => x === a);
  if (op === 'dif') return v => !any((x, a) => x === a)(v);
  if (op === 'comeca') return any((x, a) => x.startsWith(a));
  if (op === 'ncontem') return v => !any((x, a) => x.includes(a))(v);
  return any((x, a) => x.includes(a));
}
// filtro -> função (item) => sim/não; fields: lista de campos do alvo
export function compileFilter(flt, fields, ctx) {
  const byId = new Map(fields.map(f => [f.id, f]));
  const conds = (flt.regras || []).filter(r => r.campo && byId.has(r.campo)).map(r => { const f = byId.get(r.campo), c = compileCond(r, f, ctx); return x => c(f.get(x, ctx)); });
  if (!conds.length) return () => true;
  return flt.modo === 'ou' ? x => conds.some(c => c(x)) : x => conds.every(c => c(x));
}

// filtros prontos (não editáveis; podem ser duplicados para virar personalizados)
export const PRESETS = [
  { id: 'pa-crit', alvo: 'ativ', nome: 'Críticas', regras: [{ campo: 'crit', op: 'sim' }] },
  { id: 'pa-ns', alvo: 'ativ', nome: 'Não iniciadas', regras: [{ campo: 'sit', op: 'igual', valor: 'Não iniciada' }] },
  { id: 'pa-ip', alvo: 'ativ', nome: 'Em andamento', regras: [{ campo: 'sit', op: 'igual', valor: 'Em andamento' }] },
  { id: 'pa-cp', alvo: 'ativ', nome: 'Concluídas', regras: [{ campo: 'sit', op: 'igual', valor: 'Concluída' }] },
  { id: 'pa-data', alvo: 'ativ', nome: 'Em execução na data da simulação', regras: [{ campo: 'ini', op: 'menor', valor: 'data+1' }, { campo: 'fim', op: 'maior', valor: 'data-1' }] },
  { id: 'pa-4s', alvo: 'ativ', nome: 'Próximas 4 semanas (a partir da data)', regras: [{ campo: 'ini', op: 'entre', valor: 'data ; data+28' }] },
  { id: 'pa-atraso', alvo: 'ativ', nome: 'Atrasadas em relação à linha de base', regras: [{ campo: 'vf', op: 'maior', valor: '0' }] },
  { id: 'pa-folga', alvo: 'ativ', nome: 'Folga total até 10 dias', regras: [{ campo: 'tf', op: 'menor', valor: '10' }] },
  { id: 'pa-marco', alvo: 'ativ', nome: 'Marcos', regras: [{ campo: 'tipo', op: 'contem', valor: 'marco' }] },
  { id: 'pa-sem', alvo: 'ativ', nome: 'Sem peças do modelo', regras: [{ campo: 'n', op: 'igual', valor: '0' }] },
  { id: 'pp-sem', alvo: 'peca', nome: 'Peças sem vínculo', regras: [{ campo: '@vinc', op: 'nao' }] },
  { id: 'pp-com', alvo: 'peca', nome: 'Peças com vínculo', regras: [{ campo: '@vinc', op: 'sim' }] },
  { id: 'pp-doing', alvo: 'peca', nome: 'Em execução na data', regras: [{ campo: '@estado', op: 'igual', valor: 'Em execução' }] },
  { id: 'pp-done', alvo: 'peca', nome: 'Concluídas na data', regras: [{ campo: '@estado', op: 'igual', valor: 'Concluída' }] },
  { id: 'pp-before', alvo: 'peca', nome: 'Ainda não iniciadas na data', regras: [{ campo: '@estado', op: 'igual', valor: 'Não iniciada' }] },
  { id: 'pp-crit', alvo: 'peca', nome: 'Peças de atividades críticas', regras: [{ campo: '@crit', op: 'sim' }] },
  { id: 'pp-c', alvo: 'peca', nome: 'Disciplina: civil', regras: [{ campo: '@disc', op: 'igual', valor: 'C' }] },
  { id: 'pp-s', alvo: 'peca', nome: 'Disciplina: estrutura metálica', regras: [{ campo: '@disc', op: 'igual', valor: 'S' }] },
  { id: 'pp-m', alvo: 'peca', nome: 'Disciplina: mecânica', regras: [{ campo: '@disc', op: 'igual', valor: 'M' }] },
  { id: 'pp-obj', alvo: 'peca', nome: 'Objetos criados no programa', regras: [{ campo: '@obj', op: 'sim' }] }
].map(f => ({ ...f, pronto: true, modo: 'e' }));

// campos das peças: os fixos e as propriedades do modelo (as mais comuns primeiro)
export function pieceFieldList(propNames, ctx) {
  const st = { before: 'Não iniciada', doing: 'Em execução', done: 'Concluída', unlinked: 'Sem vínculo' };
  const f = [
    { id: '@tag', label: 'Tag', type: 'text', get: e => e.info?.tag },
    { id: '@name', label: 'Nome da peça', type: 'text', get: e => e.info?.name },
    { id: '@disc', label: 'Disciplina (código)', type: 'text', get: e => e.info?.disc },
    { id: '@type', label: 'Tipo do elemento', type: 'text', get: e => e.info?.type },
    { id: '@ifc', label: 'Classe IFC / tipo do item', type: 'text', get: e => e.info?.ifc },
    { id: '@file', label: 'Arquivo do modelo', type: 'text', get: e => e.file },
    { id: '@guid', label: 'GUID', type: 'text', get: e => e.info?.guid },
    { id: '@cwp', label: 'CWP', type: 'text', get: e => e.info?.cwp },
    { id: '@layer', label: 'Camada (layer)', type: 'text', get: e => e.info?.layer },
    { id: '@vinc', label: 'Tem atividade ligada', type: 'bool', get: e => !!e.start },
    { id: '@ativ', label: 'Código da atividade ligada', type: 'text', get: e => (e.tasksAll || (e.task ? [e.task] : [])).map(t => t.code).join(' ') },
    { id: '@ativNome', label: 'Nome da atividade ligada', type: 'text', get: e => (e.tasksAll || (e.task ? [e.task] : [])).map(t => t.name).join(' | ') },
    { id: '@ini', label: 'Início (atividade ligada)', type: 'date', get: e => e.start },
    { id: '@fim', label: 'Término (atividade ligada)', type: 'date', get: e => e.end },
    { id: '@estado', label: 'Situação na data da simulação', type: 'text', get: e => st[ctx.stateOf(e)] || '' },
    { id: '@crit', label: 'Atividade crítica', type: 'bool', get: e => (e.tasksAll || (e.task ? [e.task] : [])).some(t => t.critical) },
    { id: '@obj', label: 'Objeto criado no programa', type: 'bool', get: e => !!e.prim }
  ];
  for (const [k] of propNames) if (!k.startsWith('@')) f.push({ id: 'p:' + k, label: k, type: 'text', get: e => e.props?.[k] });
  return f;
}
