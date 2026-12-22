// Modelo sem propriedades (FBX exportado só com a árvore de nomes, como o Navisworks faz às vezes):
// a peça e os dados dela saem dos nomes da árvore. Exemplo de caminho de uma viga:
//   1602.fbx > 1602.nwd > 1602_METALICA.nwd > CI001-1602-S-BLDG-503.ifc > ... > Nível 4 > IfcBeam >
//   tipo > tipo:617838 > IfcMappedItem > Mesh > (sem nome)
// A peça é o primeiro nó com nome de verdade acima da malha ("tipo:617838"); do caminho vêm o arquivo de
// origem, a disciplina, o nível, a classe IFC, o GUID (entre colchetes no nome) e o ID do Revit.

// nós que são só geometria (não são a peça)
const GEOM = /^(mesh|ifcmappeditem|ifcshaperepresentation|body|geometry|geometria|solid|sólido|faces?|default|ifcpolygonalfaceset|ifcfacetedbrep|ifcextrudedareasolid|ifcbooleanclippingresult)\b/i;
const GUID = /\s*\[([0-9A-Za-z_$]{22}|[0-9a-f-]{36})\]\s*$/;

// "NomeNome [GUID]" -> "Nome" (o Navisworks repete o nome); devolve { nome, guid }
export function limpaNome(s) {
  let n = String(s || ''), guid = '';
  const m = n.match(GUID); if (m) { guid = m[1]; n = n.slice(0, m.index); }
  n = n.trim();
  if (n.length % 2 === 0 && n.length >= 2) { const h = n.length / 2; if (n.slice(0, h) === n.slice(h)) n = n.slice(0, h); }
  return { nome: n, guid };
}

const DISC = [[/METALIC|METÁLIC|ESTRUT|STEEL|-S-/i, 'S'], [/CIVIL|CONCRET|FUNDA|-C-/i, 'C'], [/MEC[AÂ]N|EQUIP|-M-/i, 'M'], [/TUBUL|PIPING|-P-/i, 'P'], [/EL[EÉ]TR|-E-/i, 'E']];

// nomes: do nó da malha (0) até a raiz. Devolve { i: posição da peça na lista, rec } ou null.
export function pecaPorNomes(nomes, area) {
  let i = -1;
  for (let k = 0; k < nomes.length; k++) {
    const { nome } = limpaNome(nomes[k]);
    if (!nome || GEOM.test(nome)) continue;
    i = k; break;
  }
  if (i < 0) return null;
  return { i, rec: dadosDosNomes(nomes, i, area) };
}

// dados da peça que está na posição i da lista de nomes (da malha até a raiz)
export function dadosDosNomes(nomes, i, area) {
  let { nome, guid } = limpaNome(nomes[i]);
  if (!nome) for (let k = i + 1; k < nomes.length && !nome; k++) nome = limpaNome(nomes[k]).nome; // nó sem nome: usa o do pai
  nome = nome || 'peça';
  const rec = { _name: nome, _generic: true, 'Item - Name': nome };
  if (guid) rec['Item - GUID'] = guid;
  const id = nome.match(/:(\d{3,})$/); if (id) rec['Element ID - Value'] = id[1];
  let fonte = '', classe = '', nivel = '';
  for (let k = i + 1; k < nomes.length; k++) {
    const n = limpaNome(nomes[k]).nome;
    if (!classe && /^Ifc[A-Z]/.test(n) && !/^Ifc(MappedItem|Building|BuildingStorey|Site|Project|Space)\b/.test(n)) classe = n;
    if (!nivel && /^(n[ií]vel|level|pavimento)\b|^el\.?\s*[+-]?\d/i.test(n)) nivel = n;
    if (!fonte && /\.(ifc|nwd|nwc|rvt|dwg|dgn|fbx)$/i.test(n)) fonte = n;
  }
  if (classe) rec['Element - IfcClass'] = classe;
  if (nivel) rec['Item - Layer'] = nivel;
  if (fonte) rec['Item - Source File'] = fonte;
  // disciplina pelo arquivo de origem (o mais próximo que disser)
  for (let k = i + 1; k < nomes.length; k++) {
    const n = limpaNome(nomes[k]).nome; if (!/\.(ifc|nwd|nwc|rvt|dwg|dgn)$/i.test(n)) continue;
    const d = DISC.find(([rx]) => rx.test(n)); if (d) { rec['AutoCAD - DisciplineCode'] = d[1]; break; }
  }
  const sub = String(area || '').match(/^\d{4}/); if (sub) rec['AutoCAD - PBSSubarea'] = sub[0];
  if (area) rec['Área do modelo'] = limpaNome(area).nome;
  return rec;
}
