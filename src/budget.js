// Orçamento (5D): itens de uma planilha (SINAPI ou composição própria) ligados às atividades.
// A quantidade do item pode vir da planilha ou do modelo (volume, área, comprimento ou contagem
// das peças ligadas à atividade). Custo do item = quantidade × preço unitário.
import { toNum } from './sheet.js';

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// cada campo: lista de padrões do cabeçalho (o primeiro que casar)
// padrões em ordem de preferência; se o mesmo padrão casar com várias colunas, vale a última
// (no CAPEX o código completo e o total em reais vêm depois das colunas parciais)
const COLS = {
  item: [/^item$/, /^n(o|um|umero)? ?item$/, /^seq/],
  codigo: [/^codigo( sinapi| da composicao| do servico| servico| ref)?$/, /^cod( sinapi)?$/, /^cod atividade$/, /^codigo da atividade$/, /^composicao$/, /^referencia$/],
  desc: [/^descricao/, /^servico$/, /^lista de servicos$/, /^discriminacao/, /^especificacao/],
  un: [/^unid/, /^un$/, /^und$/, /^u$/],
  qtd: [/^quant/, /^qtd/, /^qtde/, /^qt$/],
  pu: [/^(preco|custo|valor) unit/, /^p ?unit/, /^c ?unit/, /^v ?unit/, /^unitario/],
  total: [/^total geral r/, /^(preco|custo|valor) total( sem frete)? r$/, /^(preco|custo|valor) total/, /^total( r)?$/, /^p ?total/, /^subtotal$/],
  ativ: [/^atividade( do cronograma| p6)?$/, /^id( da)? atividade/, /^activity( id)?$/, /^codigo p6$/, /^atividade p6$/]
};
export function detectHeader(rows) {
  let best = null;
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const hs = (rows[r] || []).map(norm), map = {};
    for (const [k, pats] of Object.entries(COLS)) for (const p of pats) {
      let at = -1; hs.forEach((h, i) => { if (h && p.test(h) && !Object.values(map).includes(i)) at = i; });
      if (at >= 0) { map[k] = at; break; }
    }
    const score = Object.keys(map).length + (map.desc !== undefined) + (map.pu !== undefined || map.total !== undefined);
    if (map.desc !== undefined && score > (best?.score || 2)) best = { row: r, map, score };
  }
  return best;
}
// sheets: lista de abas {name, rows} ou só as linhas (CSV); usa a aba com o melhor cabeçalho
export function parseBudget(sheets, nome) {
  if (!Array.isArray(sheets[0]?.rows)) sheets = [{ name: '', rows: sheets }];
  let pick = null;
  for (const sh of sheets) { const h = detectHeader(sh.rows); if (h && (!pick || h.score > pick.h.score)) pick = { sh, h }; }
  if (!pick) throw new Error('não achei o cabeçalho (preciso pelo menos de Descrição e de Preço unitário ou Total)');
  const rows = pick.sh.rows, h = pick.h;
  const { map } = h, get = (r, k) => map[k] === undefined ? '' : r[map[k]];
  const itens = [];
  for (let i = h.row + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r || !r.length) continue;
    const desc = String(get(r, 'desc') ?? '').trim(); if (!desc || /^total/i.test(desc)) continue; // linhas de total não são itens
    let qtd = toNum(get(r, 'qtd')), pu = toNum(get(r, 'pu')), total = toNum(get(r, 'total'));
    if (isFinite(total) && isFinite(qtd) && qtd) pu = total / qtd; // o total manda (já em reais, com BDI e impostos)
    if (!isFinite(qtd) && isFinite(total) && isFinite(pu) && pu) qtd = total / pu;
    // linhas de título (etapas) não têm preço: ficam como grupo
    const grupo = !isFinite(pu) && !isFinite(qtd);
    itens.push({ id: 'i' + i, item: String(get(r, 'item') ?? '').trim(), codigo: String(get(r, 'codigo') ?? '').trim(), desc, un: String(get(r, 'un') ?? '').trim(),
      qtd: isFinite(qtd) ? qtd : 0, pu: isFinite(pu) ? pu : 0, ativ: String(get(r, 'ativ') ?? '').trim(), fonte: 'planilha', grupo });
  }
  if (!itens.some(x => !x.grupo)) throw new Error('nenhum item com preço na planilha');
  return { nome, aba: pick.sh.name, itens, colunas: Object.keys(map) };
}
// quantidade efetiva de um item; qtyOf(código da atividade) devolve {vol, area, len, n} das peças ligadas
export function itemQtd(it, qtyOf) {
  if (it.fonte && it.fonte !== 'planilha' && it.ativ) { const q = qtyOf(it.ativ); if (q) return q[it.fonte] || 0; }
  return it.qtd;
}
export const itemTotal = (it, qtyOf) => it.grupo ? 0 : itemQtd(it, qtyOf) * it.pu;
export const brl = v => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
