// Verificação de construtibilidade: cruza a geometria com o cronograma.
// Uma peça "apoiada" (de cima) não pode começar antes da peça que a apoia (de baixo) terminar.
// itens: [{ b: [x0, y0, z0, x1, y1, z1] (y para cima), s: início ms, e: término ms, t: código da atividade, ref, r: ordem da disciplina (civil 0, estrutura 1, mecânica 2) }]
// opções: tol = folga de contato (unidades do mundo), folgaDias = tolerância em dias, minSobre = fração mínima de sobreposição em planta
const DIA = 864e5;
export function checkSequence(itens, { tol = 0.05, folgaDias = 0.5, minSobre = 0.1, confirma = null } = {}) {
  // confirma(a, b, regiao): confere na geometria real (não só nas caixas) que b tem superfície logo abaixo da base de a
  const v = itens.filter(i => i.b && i.s != null && i.e != null && i.t && isFinite(i.b[0]) && i.b[3] > i.b[0] - 1e-9);
  if (!v.length) return { grupos: [], pares: 0, pecas: v.length };
  // grade em planta (x, z)
  const lados = v.map(i => Math.max(i.b[3] - i.b[0], i.b[5] - i.b[2])).sort((a, b) => a - b);
  const cel = Math.max(lados[Math.floor(lados.length / 2)] * 2, tol * 10, 1e-6);
  const grade = new Map(), k = (x, z) => x + ',' + z;
  const faixa = i => [Math.floor(i.b[0] / cel), Math.floor(i.b[3] / cel), Math.floor(i.b[2] / cel), Math.floor(i.b[5] / cel)];
  for (const i of v) {
    const [x0, x1, z0, z1] = faixa(i);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4000) { (grade.get('*') || grade.set('*', []).get('*')).push(i); continue; } // peça enorme: confere com todas
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const c = k(x, z); (grade.get(c) || grade.set(c, []).get(c)).push(i); }
  }
  const grupos = new Map(); let pares = 0;
  const visto = new Set();
  for (const a of v) {
    const [x0, x1, z0, z1] = faixa(a), cand = new Set(grade.get('*') || []);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4000) for (const i of v) cand.add(i);
    else for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (const i of grade.get(k(x, z)) || []) cand.add(i);
    const aA = (a.b[3] - a.b[0]) * (a.b[5] - a.b[2]);
    for (const b of cand) {
      if (b === a || b.t === a.t) continue;
      if (a.r != null && b.r != null && a.r < b.r) continue; // civil não se apoia em aço, aço não se apoia em equipamento (é o contrário)
      const hB = b.b[4] - b.b[1];
      // a está em cima de b: a base de a encosta no topo de b (ou entra na metade de cima de b) e a sobe acima de b
      if (!(a.b[1] <= b.b[4] + tol && a.b[1] >= b.b[4] - Math.max(hB * 0.5, tol) && a.b[4] > b.b[4] + tol)) continue;
      const ox = Math.min(a.b[3], b.b[3]) - Math.max(a.b[0], b.b[0]), oz = Math.min(a.b[5], b.b[5]) - Math.max(a.b[2], b.b[2]);
      if (ox <= 0 || oz <= 0) continue;
      const aB = (b.b[3] - b.b[0]) * (b.b[5] - b.b[2]);
      if (ox * oz < minSobre * Math.max(1e-12, Math.min(aA, aB))) continue;
      const dias = (b.e - a.s) / DIA; // quanto a começa antes de b terminar
      if (dias <= folgaDias) continue;
      if (confirma) {
        const reg = [Math.max(a.b[0], b.b[0]), a.b[1] - tol, Math.max(a.b[2], b.b[2]), Math.min(a.b[3], b.b[3]), Math.min(b.b[4], a.b[4]) + tol, Math.min(a.b[5], b.b[5])];
        if (!confirma(a, b, reg)) continue;
      }
      const par = a.ref + '|' + b.ref; if (visto.has(par)) continue; visto.add(par); pares++;
      const gk = a.t + '|' + b.t;
      let g = grupos.get(gk);
      if (!g) grupos.set(gk, g = { cima: a.t, apoio: b.t, dias: 0, pecasCima: new Set(), pecasApoio: new Set(), antes: false, sCima: a.s, eApoio: b.e });
      g.dias = Math.max(g.dias, dias); g.pecasCima.add(a.ref); g.pecasApoio.add(b.ref);
      if (a.e <= b.s) g.antes = true; // a de cima termina antes da de baixo começar
      g.sCima = Math.min(g.sCima, a.s); g.eApoio = Math.max(g.eApoio, b.e);
    }
  }
  return { grupos: [...grupos.values()].sort((x, y) => y.dias - x.dias), pares, pecas: v.length };
}
