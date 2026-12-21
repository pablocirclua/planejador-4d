// Navegação fluida em modelo pesado: mede quanto a placa de vídeo leva por milhão de triângulos e limita
// cada quadro a um orçamento (as peças que aparecem maiores na tela entram primeiro; as que ficariam com
// poucos pixels ficam de fora). Com a vista em movimento o quadro mira ~45 ms; parada, ~300 ms, o que
// em modelo comum é o modelo inteiro. Parada por mais de 1 s, desenha um quadro com tudo. Modelo leve (quadro rápido) nunca entra no corte.
export function createLod() {
  let pend = false, cheio = false, limitado = false, cur = 0, used = 0, movendo = false, foiMovendo = false, lastMove = -1e9, lastDraw = -1e9, msPorMi = 0, total = 0, desenhados = 0, ultimoDesenhado = 0;
  const MOVENDO = 45, PARADO_MS = 300, PARADO = 300, MIN = 2e5;
  return {
    get orcamento() { return cur; },
    get estado() { return { orc: Math.round(used), msPorMi: +msPorMi.toFixed(1), total: Math.round(total), desenhados: Math.round(desenhados) }; },
    moved() { lastMove = performance.now(); },
    report(r) { if (r) { total = r.total || total; desenhados = r.desenhados || 0; } },
    // a cada volta do laço (requestAnimationFrame): o intervalo depois de um quadro desenhado é o custo dele,
    // com a placa de vídeo (o navegador só chama o próximo quando o anterior foi para a tela)
    tick(now) {
      if (!pend) return;
      pend = false;
      const k = (now - lastDraw) / (ultimoDesenhado / 1e6);
      msPorMi = msPorMi ? msPorMi * 0.5 + k * 0.5 : k;
    },
    before(now, playing) {
      const moving = playing || now - lastMove < PARADO;
      let orc = 0;
      if (msPorMi > 0) orc = Math.max(MIN, (moving ? MOVENDO : PARADO_MS) / msPorMi * 1e6);
      cur = !cheio && orc && total > orc ? orc : 0; movendo = moving && cur > 0; cheio = false;
    },
    after(now) { lastDraw = now; used = cur; limitado = cur > 0; foiMovendo = movendo; ultimoDesenhado = desenhados || total; pend = ultimoDesenhado > 5e4; cur = 0; },
    // a vista parou depois de quadros cortados para o movimento: pede o quadro "parado" (mais completo)
    idle(now) {
      if (foiMovendo && now - lastMove >= PARADO) { foiMovendo = false; return true; }
      // vista parada há um tempo e ainda faltam peças pequenas: um quadro com tudo (uma vez)
      if (limitado && now - lastDraw > 1200 && now - lastMove > 1200) { limitado = false; cheio = true; return true; }
      return false;
    },
  };
}
