// Orçamento (5D): itens de uma planilha (SINAPI ou composição própria) ligados às atividades.
// A quantidade do item pode vir da planilha ou do modelo (volume, área, comprimento ou contagem
// das peças ligadas à atividade). Custo do item = quantidade × preço unitário.
import { toNum } from './sheet.js';

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// cada campo: lista de padrões do cabeçalho (o primeiro que casar)
const COLS = {
  item: [/^item$/, /^n(o|um|umero)? ?item$/, /^seq/],
  codigo: [/^codigo( sinapi| da composicao| do servico| servico| ref)?$/, /^cod( sinapi)?$/, /^composicao$/, /^referencia$/],
  desc: [/^descricao/, /^servico$/, /^discriminacao/, /^especificacao/],
  un: [/^unid/, /^un$/, /^und$/, /^u$/],
  qtd: [/^quant/, /^qtd/, /^qtde/, /^qt$/],
  pu: [/^(preco|custo|valor) unit/, /^p ?unit/, /^c ?unit/, /^v ?unit/, /^unitario/],
  total: [/^(preco|custo|valor) total/, /^total$/, /^p ?total/, /^subtotal$/],
  ativ: [/atividade/, /^id( da)? atividade/, /^activity/, /^codigo p6$/, /^eap$/, /^wbs$/]
};
export function detectHeader(rows) {
  let best = null;
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const map = {};
    rows[r].forEach((h, i) => {
      const n = norm(h); if (!n) return;
      for (const [k, pats] of Object.entries(COLS)) if (map[k] === undefined && pats.some(p => p.test(n))) { map[k] = i; break; }
    });
    const score = Object.keys(map).length + (map.desc !== undefined) + (map.pu !== undefined || map.total !== undefined);
    if (map.desc !== undefined && score > (best?.score || 2)) best = { row: r, map, score };
  }
  return best;
}
export function parseBudget(rows, nome) {
  const h = detectHeader(rows);
  if (!h) throw new Error('não achei o cabeçalho (preciso pelo menos de Descrição e de Preço unitário ou Total)');
  const { map } = h, get = (r, k) => map[k] === undefined ? '' : r[map[k]];
  const itens = [];
  for (let i = h.row + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r || !r.length) continue;
    const desc = String(get(r, 'desc') ?? '').trim(); if (!desc) continue;
    let qtd = toNum(get(r, 'qtd')), pu = toNum(get(r, 'pu')), total = toNum(get(r, 'total'));
    if (!isFinite(pu) && isFinite(total) && isFinite(qtd) && qtd) pu = total / qtd;
    if (!isFinite(qtd) && isFinite(total) && isFinite(pu) && pu) qtd = total / pu;
    // linhas de título (etapas) não têm preço: ficam como grupo
    const grupo = !isFinite(pu) && !isFinite(qtd);
    itens.push({ id: 'i' + i, item: String(get(r, 'item') ?? '').trim(), codigo: String(get(r, 'codigo') ?? '').trim(), desc, un: String(get(r, 'un') ?? '').trim(),
      qtd: isFinite(qtd) ? qtd : 0, pu: isFinite(pu) ? pu : 0, ativ: String(get(r, 'ativ') ?? '').trim(), fonte: 'planilha', grupo });
  }
  if (!itens.some(x => !x.grupo)) throw new Error('nenhum item com preço na planilha');
  return { nome, itens, colunas: Object.keys(map) };
}
// quantidade efetiva de um item; qtyOf(código da atividade) devolve {vol, area, len, n} das peças ligadas
export function itemQtd(it, qtyOf) {
  if (it.fonte && it.fonte !== 'planilha' && it.ativ) { const q = qtyOf(it.ativ); if (q) return q[it.fonte] || 0; }
  return it.qtd;
}
export const itemTotal = (it, qtyOf) => it.grupo ? 0 : itemQtd(it, qtyOf) * it.pu;
export const brl = v => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
