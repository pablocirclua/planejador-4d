// Navegação fluida em modelo pesado: mede quanto a placa de vídeo leva por milhão de triângulos e limita
// cada quadro a um orçamento (as peças que aparecem maiores na tela entram primeiro; as que ficariam com
// poucos pixels ficam de fora). Com a vista em movimento o quadro mira ~45 ms; parada, ~250 ms.
// Nenhum quadro passa de ~250 ms de placa de vídeo: quadro muito longo faz o Windows reiniciar a placa
// (o 3D congela, "perde o contexto"). Com a vista parada, o que ficou de fora entra em passadas por cima
// do quadro já desenhado (sem limpar a tela), das peças maiores para as menores, até completar.
// Modelo leve (quadro rápido) nunca entra no corte.
export function createLod() {
  let pend = false, limitado = false, cur = 0, teto = 64, used = 0, movendo = false, foiMovendo = false, lastMove = -1e9, lastDraw = -1e9, msPorMi = 0, total = 0, desenhados = 0, ultimoDesenhado = 0;
  let podeRef = true, refinando = false, pedeRefino = false, corte = 0, faltam = 0, perdas = 0;
  const MOVENDO = 45, PARADO_MS = 250, PARADO = 300, MIN = 2e5;
  const SEGURO = 1.5e6; // antes de medir a placa: o 1º quadro de um modelo pesado não passa disso
  return {
    get orcamento() { return cur; },
    get teto() { return teto; },
    get refinando() { return refinando; },
    get estado() { return { orc: Math.round(used), msPorMi: +msPorMi.toFixed(1), total: Math.round(total), desenhados: Math.round(desenhados), faltam: Math.round(faltam), perdas }; },
    moved() { lastMove = performance.now(); },
    report(r) { if (r) { total = r.total || total; desenhados = r.desenhados || 0; corte = r.corte || 0; faltam = r.faltam || 0; } },
    // orçamento de cada passada de uma imagem ou quadro de vídeo (fora do laço da tela)
    get passada() { return msPorMi > 0 ? Math.max(MIN, PARADO_MS / msPorMi * 1e6) : SEGURO; },
    // a tela foi limpa ou usada por outra coisa (imagem, vídeo, novo tamanho): não completa o quadro antigo nem mede esse intervalo
    limpou() { pend = false; limitado = false; pedeRefino = false; foiMovendo = false; },
    // algo mudou na cena: o próximo quadro é inteiro, não uma passada por cima do anterior
    mudou() { pedeRefino = false; },
    // a placa de vídeo reiniciou (quadro longo demais): daqui em diante, orçamento menor
    perdeu() { perdas++; msPorMi = Math.max(msPorMi * 4, 50); },
    // a cada volta do laço (requestAnimationFrame): o intervalo depois de um quadro desenhado é o custo dele,
    // com a placa de vídeo (o navegador só chama o próximo quando o anterior foi para a tela)
    tick(now) {
      if (!pend) return;
      pend = false;
      const k = (now - lastDraw) / (ultimoDesenhado / 1e6);
      if (!(k > 0 && isFinite(k))) return;
      const piso = perdas ? 50 * perdas : 0; // depois de uma reinicialização, não volta a confiar em medidas otimistas
      msPorMi = Math.max(piso, msPorMi ? msPorMi * 0.5 + k * 0.5 : k);
    },
    // refinavel: dá para completar por cima (uma janela só; nas duas janelas lado a lado só corta)
    before(now, playing, refinavel = true) {
      const moving = playing || now - lastMove < PARADO;
      podeRef = refinavel;
      refinando = refinavel && pedeRefino && !moving; pedeRefino = false;
      let orc = msPorMi > 0 ? Math.max(MIN, (moving ? MOVENDO : PARADO_MS) / msPorMi * 1e6) : SEGURO;
      if (refinando) { cur = orc; teto = corte || 64; if (teto >= 64) refinando = false; }
      if (!refinando) { teto = 64; cur = !total || total > orc ? orc : 0; }
      movendo = moving && cur > 0;
    },
    after(now) {
      lastDraw = now; used = cur; foiMovendo = movendo;
      limitado = faltam > 0 && podeRef;
      ultimoDesenhado = desenhados || total; pend = ultimoDesenhado > 5e4; cur = 0; teto = 64; refinando = false;
    },
    // vista parada: pede o quadro "parado" depois do movimento e, em seguida, as passadas que completam o quadro
    idle(now) {
      if (now - lastMove < PARADO) return false;
      if (foiMovendo) { foiMovendo = false; return true; }
      if (limitado && corte > 0 && now - lastDraw > 30) { limitado = false; pedeRefino = true; return true; }
      return false;
    },
  };
}
