// Exporta a simulação 4D como vídeo, quadro a quadro (sem perder quadros), com WebCodecs + Mediabunny (MPL-2.0).
import { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, canEncodeVideo, QUALITY_HIGH } from 'mediabunny';

// drawFrame(i, n, ctx, w, h) desenha o quadro i de n no canvas 2D; onProgress(f) de 0 a 1; isCancelled() para parar
export async function exportVideo({ width, height, fps, frames, drawFrame, onProgress, isCancelled }) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  let format, codec;
  if (await canEncodeVideo('avc', { width, height })) { format = new Mp4OutputFormat(); codec = 'avc'; }
  else if (await canEncodeVideo('vp9', { width, height })) { format = new WebMOutputFormat(); codec = 'vp9'; }
  else throw new Error('este computador não consegue gerar vídeo (sem codificador H.264 ou VP9)');
  const output = new Output({ format, target: new BufferTarget() });
  const src = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(src, { frameRate: fps });
  await output.start();
  for (let i = 0; i < frames; i++) {
    if (isCancelled?.()) { await output.cancel(); return null; }
    drawFrame(i, frames, ctx, width, height);
    await src.add(i / fps, 1 / fps);
    onProgress?.((i + 1) / frames);
  }
  await output.finalize();
  return { bytes: new Uint8Array(output.target.buffer), ext: codec === 'avc' ? 'mp4' : 'webm' };
}
