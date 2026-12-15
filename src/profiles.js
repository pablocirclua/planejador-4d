// Perfis de aparência (como no 4D tradicional): cada perfil diz como a peça aparece antes, durante e
// depois da atividade. "Durante" pode mudar de cor e de transparência ao longo da atividade e ter
// crescimento (a peça surge aos poucos numa direção).
export const TIPOS = { instalar: 'Instalação (construção)', remover: 'Remoção (demolição)', temporario: 'Temporário', manter: 'Manutenção', neutro: 'Neutro' };
export const MODOS_FORA = { fantasma: 'fantasma (transparente)', original: 'cor original do modelo', cor: 'uma cor', oculto: 'oculta' };
export const MODOS_DURANTE = { disciplina: 'cor da disciplina', cor: 'uma cor', original: 'cor original do modelo' };
export const CRESC = { nenhum: 'sem crescimento', 'y+': 'de baixo para cima', 'y-': 'de cima para baixo', 'x+': 'da esquerda para a direita', 'x-': 'da direita para a esquerda', 'z-': 'de trás para a frente', 'z+': 'da frente para trás' };

const est = (modo, cor = '#9aa3b5', transp = 0) => ({ modo, cor, transp });
export function defaultProfiles(look = {}) {
  return [
    { id: 'build', nome: 'Construção', tipo: 'instalar', fixo: true, antes: est('fantasma'), durante: { modo: 'disciplina', cor: '#e2600a', cor2: '', transpIni: 0, transpFim: 0, crescimento: 'nenhum' }, depois: est(look.doneMode === 'cor' ? 'cor' : 'original', look.done || '#9aa3b5') },
    { id: 'demo', nome: 'Demolição', tipo: 'remover', fixo: true, antes: est('original'), durante: { modo: 'cor', cor: look.demo || '#d01c1c', cor2: '', transpIni: 0, transpFim: 60, crescimento: 'nenhum' }, depois: est('oculto') },
    { id: 'temp', nome: 'Temporária', tipo: 'temporario', fixo: true, antes: est('oculto'), durante: { modo: 'cor', cor: look.temp || '#f2a900', cor2: '', transpIni: 0, transpFim: 0, crescimento: 'nenhum' }, depois: est('oculto') }
  ];
}
// garante os três perfis fixos e campos completos (projetos antigos)
export function normalizeProfiles(list, look) {
  const base = defaultProfiles(look), out = [];
  for (const d of base) { const p = (list || []).find(x => x.id === d.id); out.push(p ? merge(d, p) : d); }
  for (const p of list || []) if (!base.some(d => d.id === p.id)) out.push(merge(base[0], { ...p, fixo: false }));
  return out;
}
const merge = (d, p) => ({ ...d, ...p, antes: { ...d.antes, ...p.antes }, durante: { ...d.durante, ...p.durante }, depois: { ...d.depois, ...p.depois }, fixo: d.fixo && p.fixo !== false });

// cor de legenda do perfil (a de "durante")
export const legendColor = (p, look) => p.durante.modo === 'disciplina' ? null : p.durante.modo === 'original' ? '#b8bcc6' : p.durante.cor;

// mistura de cores #rrggbb
export function mix(a, b, f) {
  if (!b) return a;
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (x, s) => (x >> s) & 255;
  const c = s => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * f);
  return '#' + ((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0');
}
