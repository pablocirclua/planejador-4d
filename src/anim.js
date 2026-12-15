// Roteiro da animação (como a animação do Synchro): quadros-chave no tempo do vídeo,
// cada um com câmera, data da obra, transição e legenda. Entre dois quadros a câmera
// e a data são interpoladas; dois quadros com a mesma data = pausa na obra enquanto a câmera anda.
export const TRANSICOES = { suave: 'suave', linear: 'linear', corte: 'corte seco' };
const ease = f => f * f * (3 - 2 * f);
const lerp = (a, b, f) => a + (b - a) * f;

// câmera em coordenadas esféricas em torno do alvo: a volta ao redor do modelo fica natural
function sph(c) {
  const dx = c.p[0] - c.alvo[0], dy = c.p[1] - c.alvo[1], dz = c.p[2] - c.alvo[2];
  const r = Math.hypot(dx, dy, dz) || 1e-9;
  return { r, th: Math.atan2(dx, dz), ph: Math.acos(Math.max(-1, Math.min(1, dy / r))) };
}
function lerpAng(a, b, f) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * f; }
export function lerpCam(a, b, f) {
  const alvo = a.alvo.map((v, i) => lerp(v, b.alvo[i], f)), A = sph(a), B = sph(b);
  const r = Math.exp(lerp(Math.log(A.r), Math.log(B.r), f)), th = lerpAng(A.th, B.th, f), ph = lerp(A.ph, B.ph, f);
  return { p: [alvo[0] + r * Math.sin(ph) * Math.sin(th), alvo[1] + r * Math.cos(ph), alvo[2] + r * Math.sin(ph) * Math.cos(th)], alvo };
}
export const sortKeys = keys => keys.sort((a, b) => a.t - b.t);
export const animDur = anim => anim?.keys?.length ? Math.max(...anim.keys.map(k => k.t)) : 0;
// estado no segundo s do vídeo: { cam, data (ms), legenda, i (quadro anterior), f }
export function animAt(anim, s) {
  const ks = anim.keys;
  if (!ks.length) return null;
  if (s <= ks[0].t) return { cam: ks[0].cam, data: ks[0].data, legenda: ks[0].legenda || '', i: 0, f: 0 };
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (s < b.t) {
      const g = (s - a.t) / ((b.t - a.t) || 1);
      const f = b.trans === 'corte' ? 0 : b.trans === 'linear' ? g : ease(g);
      return { cam: lerpCam(a.cam, b.cam, f), data: lerp(a.data, b.data, b.trans === 'corte' ? g : f), legenda: a.legenda || '', i, f: g };
    }
  }
  const z = ks[ks.length - 1];
  return { cam: z.cam, data: z.data, legenda: z.legenda || '', i: ks.length - 1, f: 1 };
}
