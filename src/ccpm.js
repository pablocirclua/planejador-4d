// Corrente crítica (CCPM, Goldratt) sobre o cronograma do FV Planner 4D.
// Partimos das atividades já calculadas pelo CPM (cpm.js schedule), reduzimos as durações para a estimativa "agressiva"
// (P50 do FV Riscos, ou um corte fixo), recalculamos (com nivelamento, se estiver ligado), achamos a corrente crítica
// (a cadeia que comanda o término, seguindo a lógica e também os recursos) e dimensionamos os pulmões:
//  - com o FV Riscos: raiz da soma dos quadrados de (P90 − P50) das atividades da cadeia (método SSQ); o do projeto
//    vai no mínimo até o P90 do projeto simulado pelo FV Riscos;
//  - sem riscos: raiz da soma dos quadrados do que foi cortado de cada atividade da cadeia.
import { schedule, levelStarts } from './cpm.js';

const mvF = (c, x, l) => l > 0 ? c.add(x, l) : l < 0 ? c.sub(x, -l) : x;

// minutos de trabalho por dia do calendário (média de 4 semanas a partir de m)
export function minPorDia(cal, m) {
  let tot = 0, dias = 0; const d0 = Math.floor(m / 1440) * 1440;
  for (let i = 0; i < 28; i++) { const w = cal.work(d0 + i * 1440, d0 + (i + 1) * 1440); if (w > 0) { tot += w; dias++; } }
  return dias ? tot / dias : 480;
}

// itens: [{id, dur, cal, type, preds, actStart, actEnd, ref}] como o runCpm monta.
// fator(item) -> {f50, f90}: frações da duração restante (f50 = agressiva, f90 = segura).
// opts: {start, lagCal, metodo: 'riscos'|'corte', nivelar: {limits, dem}|null}
export function calcCC(itens, fator, { start, lagCal = 'pred', metodo = 'corte', nivelar = null, pbAte = null }) {
  const c = itens.map(i => {
    const fin = i.actEnd != null, { f50, f90 } = fin ? { f50: 1, f90: 1 } : fator(i);
    return { id: i.id, cal: i.cal, type: i.type, preds: i.preds, actStart: i.actStart, actEnd: i.actEnd, ref: i.ref, full: i.dur, dur: Math.max(0, Math.round(i.dur * f50)), d90: Math.max(0, Math.round(i.dur * f90)), f50, f90 };
  });
  let r = schedule(c, { start, lagCal });
  if (nivelar) {
    const L = levelStarts(c, { start, lagCal, limits: nivelar.limits, dem: nivelar.dem });
    for (const i of c) i.notBefore = L.starts.get(i.id) ?? null;
    r = schedule(c, { start, lagCal });
  }
  const byId = new Map(c.map(i => [i.id, i]));
  // quem usa cada recurso (para achar a ligação por recurso quando o nivelamento adiou a atividade)
  const usos = new Map();
  if (nivelar) for (const i of c) for (const a of nivelar.dem(i)) if (a.qty > 0) { let s = usos.get(a.r); if (!s) usos.set(a.r, s = []); s.push(i); }
  const lagC = (p, s) => (lagCal === 'succ' ? s.cal : p.cal);
  // predecessora que comanda o início (ou término) da atividade; tipo 'logica' ou 'recurso'
  const motora = t => {
    if (t.done || t.active) return null;
    let best = null, bv = -Infinity;
    for (const r of t.preds) {
      const p = byId.get(r.id); if (!p || p.done || p.es === undefined) continue;
      const cl = lagC(p, t); let v;
      if (r.type === 'FS') v = mvF(cl, p.ef, r.lag);
      else if (r.type === 'SS') v = mvF(cl, p.es, r.lag);
      else if (r.type === 'FF') v = t.cal.sub(mvF(cl, p.ef, r.lag), t.dur);
      else v = t.cal.sub(mvF(cl, p.es, r.lag), t.dur);
      v = t.cal.add(v, 0);
      if (v > bv) { bv = v; best = p; }
    }
    if (best && bv >= t.es - 1) return { p: best, tipo: 'logica' };
    if (t.notBefore != null && t.notBefore >= t.es - 1 && nivelar) {
      const meus = new Set(nivelar.dem(t).filter(a => a.qty > 0).map(a => a.r));
      let q = null;
      for (const r of meus) for (const o of usos.get(r) || []) if (o !== t && !o.done && o.ef <= t.es + 1 && (!q || o.ef > q.ef)) q = o;
      if (q) return { p: q, tipo: 'recurso' };
    }
    return null;
  };
  // fim da corrente: a atividade não concluída que termina por último
  let fim = null; for (const i of c) if (!i.done && i.es !== undefined && (!fim || i.ef > fim.ef || (i.ef === fim.ef && i.preds.length > fim.preds.length))) fim = i;
  const cadeia = [], tipos = [];
  for (let t = fim, guard = 0; t && guard < c.length; guard++) { cadeia.unshift(t); const m = motora(t); if (!m) break; tipos.unshift(m.tipo); t = m.p; }
  const naCadeia = new Set(cadeia.map(t => t.id));
  // raiz da soma dos quadrados da segurança de cada atividade (P90 − P50 com riscos; o corte sem riscos)
  const tam = lista => Math.sqrt(lista.reduce((s, t) => s + Math.max(0, metodo === 'riscos' ? t.d90 - t.dur : t.full - t.dur) ** 2, 0));
  const pbSsq = Math.round(tam(cadeia));
  const ccFim = fim ? fim.ef : start, calFim = fim?.cal;
  // com o FV Riscos, o pulmão do projeto vai até o P90 do projeto simulado (que já inclui os eventos de risco e o efeito das junções)
  const pb = metodo === 'riscos' && pbAte != null && calFim && pbAte > ccFim ? Math.max(pbSsq, calFim.work(ccFim, pbAte)) : pbSsq;
  // cadeias de alimentação: cada predecessora (fora da corrente) de uma atividade da corrente
  const alim = [], vistos = new Set(), naAlim = new Set();
  for (const t of cadeia) for (const r of t.preds) {
    const p = byId.get(r.id); if (!p || p.done || naCadeia.has(p.id) || vistos.has(p.id)) continue;
    vistos.add(p.id);
    const lista = [];
    for (let q = p, g = 0; q && !q.done && !naCadeia.has(q.id) && g < 500; g++) { lista.unshift(q); const m = motora(q); q = m?.p || null; }
    const fb = Math.round(tam(lista));
    const cl = lagC(p, t);
    let lim = r.type === 'FS' ? t.es : r.type === 'SS' ? t.es : t.ef; // instante que a cadeia não pode passar
    if (r.lag) lim = mvF(cl, lim, -r.lag);
    const ref = r.type === 'FS' || r.type === 'FF' ? p.ef : p.es;
    const folga = Math.max(0, p.cal.work(ref, lim)) * (ref <= lim ? 1 : -1);
    for (const q of lista) naAlim.add(q.id);
    alim.push({ junta: t.id, fimId: p.id, tarefas: lista.map(q => q.id), fb, folga, tipo: r.type });
  }
  alim.sort((a, b) => (a.folga - a.fb) - (b.folga - b.fb));
  return {
    itens: c, cadeia: cadeia.map(t => t.id), tipos, naCadeia, naAlim, pb, pbSsq, ccFim, calFim, fimId: fim?.id ?? null,
    fimPrometido: calFim ? calFim.add(ccFim, pb) : ccFim, alim, loops: r.loops, byId,
  };
}

// consumo do pulmão do projeto e % concluído da corrente, comparando o cálculo de hoje com o plano gravado.
// plano: {cadeia:[{code, agg}], ccFim, pb, fimCode}; atual: resultado de calcCC com os mesmos fatores; pct(code) -> 0..100
export function febre(plano, atual, codeOf, pct, calFim) {
  let tot = 0, feito = 0;
  for (const a of plano.cadeia) { tot += a.agg; feito += a.agg * Math.min(100, Math.max(0, pct(a.code) || 0)) / 100; }
  const fimHoje = (() => { for (const i of atual.itens) if (codeOf(i) === plano.fimCode) return i.ef; return atual.ccFim; })();
  const cal = calFim || atual.calFim;
  const atraso = fimHoje >= plano.ccFim ? cal.work(plano.ccFim, fimHoje) : -cal.work(fimHoje, plano.ccFim);
  return { pctCadeia: tot ? feito / tot : 0, consumo: plano.pb > 0 ? atraso / plano.pb : (atraso > 0 ? 1 : 0), atraso, fimHoje };
}

// zona do gráfico de febre: limites lineares (verde até 15%→70%, amarelo até 35%→100% ao longo da corrente)
export const zonaFebre = (x, y) => y <= 0.15 + 0.55 * x ? 'verde' : y <= 0.35 + 0.65 * x ? 'amarelo' : 'vermelho';
