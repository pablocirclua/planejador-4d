// Navegação fluida em modelo pesado: mede quanto cada quadro leva enquanto a vista se move e ajusta
// um orçamento de triângulos (as peças maiores na tela primeiro; as pequenas somem por um instante).
// Parada a vista, desenha um quadro completo. Modelo leve (quadro rápido) nunca entra no corte.
export function createLod() {
  let orc = 0, cur = 0, used = 0, lastMove = -1e9, lastDraw = -1e9, ms = 16, total = 0, desenhados = 0;
  const ALVO = 45, PARADO = 300, MIN = 2e5;
  return {
    get orcamento() { return cur; },
    get estado() { return { orc: Math.round(used), ms: Math.round(ms), total: Math.round(total), desenhados: Math.round(desenhados) }; },
    moved() { lastMove = performance.now(); },
    report(r) { if (r) { total = r.total || total; desenhados = r.desenhados || 0; } },
    before(now, playing) {
      const dt = now - lastDraw;
      if (dt < 1500) ms = dt; // quadros seguidos: dt é o custo do anterior
      const moving = playing || now - lastMove < PARADO;
      if (moving) {
        if (ms > ALVO) orc = Math.max(MIN, (orc || desenhados || total || 1e7) * ALVO / ms * 0.85);
        else if (orc && ms < ALVO / 2) { orc *= 1.3; if (orc >= total) orc = 0; }
      }
      cur = moving ? orc : 0;
    },
    // custo do quadro completo (para começar o movimento já com orçamento certo)
    after(now, custo) { if (!cur && custo > ms) ms = custo; lastDraw = now; used = cur; cur = 0; },
    idle(now) { if (used > 0 && now - lastMove >= PARADO) { used = 0; return true; } return false; },
  };
}
