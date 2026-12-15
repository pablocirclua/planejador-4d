// Conflitos espaço-tempo (4D): peças que ocupam o mesmo espaço no mesmo período.
// Modo "temp": objeto temporário (andaime, guindaste, escoramento) durante a atividade dele × peças já
// presentes (em execução ou prontas, e peças sem atividade, que já existem no local).
// Modo "frentes": peças de atividades diferentes em execução ao mesmo tempo, no mesmo espaço
// (com uma folga em volta): duas equipes trabalhando no mesmo lugar.
// items: [{ el, box: {min:{x,y,z}, max:{x,y,z}} já com a folga, s, e (ms; null = sem atividade), act, temp }]
const hit = (a, b) => a.min.x < b.max.x && a.max.x > b.min.x && a.min.y < b.max.y && a.max.y > b.min.y && a.min.z < b.max.z && a.max.z > b.min.z; // encostar não conta

export function findClashes(items, mode) {
  const groups = new Map();
  const add = (a, b, s, e) => {
    const [x, y] = (a.act || '') <= (b.act || '') ? [a, b] : [b, a];
    const k = (x.act || '') + '|' + (y.act || '');
    let g = groups.get(k);
    if (!g) groups.set(k, g = { a: x.act, b: y.act, s, e, pares: 0, els: new Set() });
    g.s = Math.min(g.s, s); g.e = Math.max(g.e, e); g.pares++; g.els.add(x.el); g.els.add(y.el);
  };
  if (mode === 'temp') {
    const temps = items.filter(i => i.temp && i.s != null), others = items.filter(i => !i.temp);
    for (const t of temps) for (const o of others) {
      if (o.act && o.act === t.act) continue;
      if (o.s != null && o.s >= t.e) continue; // a peça só aparece depois que o temporário saiu
      if (!hit(t.box, o.box)) continue;
      add(t, o, o.s != null ? Math.max(t.s, o.s) : t.s, t.e);
    }
  } else {
    // varredura no tempo: só compara peças cujos períodos se cruzam
    const act = items.filter(i => i.s != null && i.act && !i.temp).sort((p, q) => p.s - q.s);
    const open = [];
    for (const it of act) {
      for (let j = open.length - 1; j >= 0; j--) if (open[j].e <= it.s) open.splice(j, 1);
      for (const o of open) if (o.act !== it.act && hit(o.box, it.box)) add(o, it, Math.max(o.s, it.s), Math.min(o.e, it.e));
      open.push(it);
    }
  }
  return [...groups.values()].sort((p, q) => p.s - q.s);
}
