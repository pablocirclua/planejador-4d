// Leitura do relatório "Avaliação de qualidade" do Schedule Analyzer (PDF gerado pelo próprio Schedule Analyzer).
// O Schedule Analyzer não exporta dados: lemos o texto do PDF, linha a linha, e guardamos a nota, as notas por categoria
// e, para cada regra, o resultado e as atividades apontadas (pelo código da atividade).

// texto do PDF em linhas (agrupa os pedaços pela altura na página e ordena da esquerda para a direita)
export async function pdfLinhas(pdfjs, data) {
  const doc = await pdfjs.getDocument({ data }).promise, out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n), tc = await pg.getTextContent(), rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4], y = it.transform[5];
      let r = rows.find(r => Math.abs(r.y - y) < 2.5); if (!r) rows.push(r = { y, its: [] });
      r.its.push({ x, s: it.str, w: it.width || 0 });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) { r.its.sort((a, b) => a.x - b.x); let s = '', fim = -1e9; for (const it of r.its) { s += (s && it.x - fim > 3 ? '  ' : s && it.x - fim > 0.8 ? ' ' : '') + it.s; fim = it.x + it.w; } out.push({ pag: n, s: s.replace(/\s+$/, ''), cols: r.its.map(i => ({ x: i.x, s: i.s.trim() })) }); }
  }
  return out;
}

const num = s => s == null ? null : parseFloat(String(s).replace(/\./g, '').replace(',', '.').replace('−', '-'));
const RULE = /^([A-Z][A-Z0-9]{0,5}-\d{1,3})\s*·\s*(.+?)\s+(Atende|Não atende|Nao atende|Não se aplica|Não avaliada)(?:,\s*nota\s*([\d.,]+))?\s*$/;

export function lerQualidade(linhas) {
  const L = linhas.map(l => l.s.trim()).filter(Boolean);
  if (!L.some(s => /Avaliação de qualidade/i.test(s)) || !L.some(s => /Schedule Analyzer/i.test(s))) throw new Error('Este PDF não é uma Avaliação de qualidade do Schedule Analyzer');
  const r = { formato: 'schedule-analyzer-qualidade', projeto: '', origem: '', perfil: '', versao: '', corte: '', arquivo: '', nota: null, saude: '', categorias: [], regras: [] };
  const campo = (re) => { const l = L.find(s => re.test(s)); return l ? l.replace(re, '').trim() : ''; };
  r.projeto = campo(/^Projeto:\s*/); r.origem = campo(/^Origem:\s*/); r.perfil = campo(/^Perfil de avaliação:\s*/); r.arquivo = campo(/^Arquivo:\s*/);
  const v = campo(/^Versão:\s*/); const mv = v.match(/^(.*?)\s*[—-]\s*data de corte\s*(\d{2}\/\d{2}\/\d{4})/i); r.versao = mv ? mv[1] : v; r.corte = mv ? mv[2] : '';
  for (const l of L.slice(0, 25)) { const mn = l.match(/(?:^|\s{2})(\d{1,3},\d)$/); if (mn) { r.nota = num(mn[1]); break; } }
  r.versao = r.versao.replace(/\s{2,}\d{1,3},\d$/, ''); r.corte = r.corte.replace(/\s.*$/, '');
  const ms = L.slice(0, 40).join(' ').match(/\b(Saudável|Em atenção|Atenção|Crítico)\b/); if (ms) r.saude = ms[1];
  // notas por categoria
  const iCat = L.findIndex(s => /^Notas por categoria/i.test(s)), iReg = L.findIndex(s => /^Regras avaliadas/i.test(s));
  if (iCat >= 0) for (let i = iCat + 1; i < (iReg > iCat ? iReg : iCat + 15); i++) { const m = L[i].match(/^(.+?)\s+([\d.,]+)$/); if (m && !/^Categoria/i.test(L[i])) r.categorias.push({ nome: m[1].trim(), nota: num(m[2]) }); }
  // tabela-resumo das regras: código, regra, severidade, limite, peso, resultado, nota, pontos
  const resumo = new Map();
  if (iReg >= 0) for (let i = iReg + 1; i < L.length && !/^Regra a regra/i.test(L[i]); i++) {
    const m = L[i].match(/^([A-Z][A-Z0-9]{0,5}-\d{1,3})\s+(.+?)\s+(Crítica|Alta|Média|Baixa)\s+(.+?)\s+(\d+)\s+(Atende|Não atende|Não se aplica|Não avaliada)\s+([\d.,]+|—)\s+(−?[\d.,]+)\s*$/);
    if (m) resumo.set(m[1], { severidade: m[3], limite: m[4], peso: +m[5], pontos: num(m[8]) });
  }
  // regra a regra, com as atividades apontadas
  let cur = null, tabela = false, idX = 0, wbsX = 0, atX = 0, rec = false;
  for (const l of linhas) {
    const s = l.s.trim(); if (!s) continue;
    const m = s.match(RULE);
    if (m) { rec = false; cur = { codigo: m[1], regra: m[2].trim(), resultado: m[3].replace('Nao', 'Não'), nota: num(m[4]), ocorrencias: null, total: null, atividades: [], ...(resumo.get(m[1]) || {}) }; r.regras.push(cur); tabela = false; continue; }
    if (!cur) continue;
    let mo = s.match(/^Ocorrências:\s*(\d+)\s*de\s*(\d+)/); if (mo) { cur.ocorrencias = +mo[1]; cur.total = +mo[2]; continue; }
    if (/^Recomendação:/.test(s)) { cur.recomendacao = s.replace(/^Recomendação:\s*/, ''); rec = true; continue; }
    if (rec && !/^Identificador\b/.test(s) && !/Future Vision Project Control/.test(s) && !/^(Avaliação de qualidade|Verificações|Indicadores)/.test(s)) { cur.recomendacao += ' ' + s; continue; }
    rec = false;
    if (/^Identificador\b/.test(s)) {
      tabela = true; idX = l.cols[0]?.x ?? 0;
      wbsX = l.cols.find(c => /^WBS/i.test(c.s))?.x ?? idX + 90; atX = l.cols.find(c => /^Atividade/i.test(c.s))?.x ?? wbsX + 120;
      if (/WBS/.test(l.cols[0].s)) { wbsX = idX + 90; atX = idX + 210; } // cabeçalho num pedaço só
      continue;
    }
    const mm = s.match(/^Mostrando\s+(\d+)\s+de\s+(\d+)/); if (mm) { cur.parcial = true; tabela = false; continue; }
    if (/Future Vision Project Control · Schedule Analyzer/.test(s)) continue;
    if (!tabela) continue;
    // colunas pela posição: o código pode quebrar em duas linhas ("1000-COM-CA-" / "001-C") e às vezes vem colado à WBS
    const idc = l.cols.filter(c => c.x < wbsX - 3);
    if (!idc.length) continue; // continuação do nome da atividade ou cabeçalho da página
    let txt = idc.map(c => c.s).join(' ').trim(), junto = false;
    if (/\s/.test(txt)) { txt = txt.split(/\s+/)[0]; junto = true; }
    const temWbs = junto || l.cols.some(c => c.x >= wbsX - 3 && c.x < atX - 3);
    if (!/^[A-Za-z0-9][\w.\-/#]*$/.test(txt) || txt.length > 40) { tabela = false; continue; }
    if (temWbs) cur.atividades.push(txt);
    else if (cur.atividades.length) cur.atividades[cur.atividades.length - 1] += txt;
  }
  return r;
}
