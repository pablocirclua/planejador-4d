// Ponte entre o navegador e o programa desktop (Tauri). No navegador usa download/inputs;
// no desktop usa as janelas nativas de abrir/salvar e lê os arquivos pelo caminho.
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

let core = null, dialog = null;
async function tauri() {
  if (!core) { core = await import('@tauri-apps/api/core'); dialog = await import('@tauri-apps/plugin-dialog'); }
  return { core, dialog };
}
const baseName = p => p.split(/[\\/]/).pop();

// lê um arquivo do disco pelo caminho (só no desktop); devolve um File com .path.
// Arquivo grande (modelo pesado) não é lido aqui: vira um "arquivo preguiçoso" com .size e .path,
// lido só quando alguém pede os bytes (ou em trechos, com slice), para não encher a memória da janela.
const LAZY = 64 * 1048576;
export async function readPath(path) {
  const { core } = await tauri();
  const info = await core.invoke('info_arquivo', { caminho: path }).catch(() => null);
  if (info && info.tamanho > LAZY) return lazyFile(path, info.tamanho);
  const buf = await core.invoke('ler_arquivo', { caminho: path });
  const f = new File([buf], baseName(path));
  f.path = path;
  return f;
}
function lazyFile(path, size) {
  const ler = () => core.invoke('ler_arquivo', { caminho: path });
  const trecho = (a, b) => ({ arrayBuffer: () => core.invoke('ler_trecho', { caminho: path, inicio: a, tamanho: Math.max(0, Math.min(b ?? size, size) - a) }) });
  return { name: baseName(path), path, size, lazy: true, arrayBuffer: ler, text: async () => new TextDecoder().decode(await ler()), slice: trecho };
}

// modelos pesados: cache compacto (.fvc) ao lado do FBX, gerado pelo programa (Rust) lendo o FBX em partes
export async function fbxCacheState(path) {
  const { core } = await tauri();
  return core.invoke('estado_cache', { caminho: path }); // { valido, cache }
}
export async function convertFbx(path, onProgress) {
  const { core } = await tauri();
  const { listen } = await import('@tauri-apps/api/event');
  const off = await listen('fvc-progresso', e => { const p = e.payload || {}; if (p.caminho === path) onProgress?.(p.fase, p.feito, p.total); });
  try { return await core.invoke('converter_fbx', { caminho: path }); } finally { off(); }
}
export function cacheSource(cachePath) {
  return { nome: baseName(cachePath), trecho: async (o, n) => { const { core } = await tauri(); return core.invoke('ler_trecho', { caminho: cachePath, inicio: o, tamanho: n }); } };
}
// pasta para gravar vários arquivos (exportação dividida); no navegador devolve null (cada arquivo é baixado)
export async function pickFolder(title) {
  if (!isDesktop) return null;
  const { dialog } = await tauri();
  return (await dialog.open({ title, directory: true, multiple: false })) || false;
}
export async function writePath(path, bytes) {
  const { core } = await tauri();
  await core.invoke('gravar_arquivo', bytes, { headers: { caminho: encodeURIComponent(path) } });
  return path;
}

// janela nativa de abrir; devolve Files com .path
export async function pickFiles(title, name, exts, multiple) {
  const { dialog } = await tauri();
  let r = await dialog.open({ title, multiple, filters: [{ name, extensions: exts }] });
  if (!r) return [];
  if (!Array.isArray(r)) r = [r];
  const out = [];
  for (const p of r) out.push(await readPath(p));
  return out;
}

// salva bytes: no desktop pergunta onde; no navegador baixa o arquivo
export async function saveBytes(suggested, bytes, name, exts) {
  if (isDesktop) {
    const { core, dialog } = await tauri();
    const path = await dialog.save({ defaultPath: suggested, filters: [{ name, extensions: exts }] });
    if (!path) return null;
    await core.invoke('gravar_arquivo', bytes, { headers: { caminho: encodeURIComponent(path) } });
    return path;
  }
  // dentro do Claude (artefato) o download passa pela permissão "downloads"; .p4d vira .p4d.json (extensão aceita lá)
  const dl = typeof window.claude?.use === 'function' ? await window.claude.use('downloads').catch(() => null) : null;
  if (dl) {
    const filename = /\.p4d$/i.test(suggested) ? suggested + '.json' : suggested;
    try { await dl.save({ filename, data: new Blob([bytes]) }); return filename; }
    catch (e) { if (e?.code === 'declined') return null; throw new Error(e?.message || 'não foi possível salvar o arquivo'); }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes]));
  a.download = suggested; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return suggested;
}

// caminho relativo/absoluto: guarda os dois para achar os arquivos se a pasta do projeto mudar de lugar
export function relPath(from, to) {
  const sep = /\\/.test(from) ? '\\' : '/';
  const a = from.split(/[\\/]/).slice(0, -1), b = to.split(/[\\/]/);
  if (a[0]?.toLowerCase() !== b[0]?.toLowerCase()) return null;
  let i = 0; while (i < a.length && i < b.length - 1 && a[i].toLowerCase() === b[i].toLowerCase()) i++;
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].join(sep);
}
export function joinPath(from, rel) {
  const sep = /\\/.test(from) ? '\\' : '/';
  const parts = from.split(/[\\/]/).slice(0, -1);
  for (const s of rel.split(/[\\/]/)) s === '..' ? parts.pop() : s !== '.' && parts.push(s);
  return parts.join(sep);
}
