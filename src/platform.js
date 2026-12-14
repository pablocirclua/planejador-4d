// Ponte entre o navegador e o programa desktop (Tauri). No navegador usa download/inputs;
// no desktop usa as janelas nativas de abrir/salvar e lê os arquivos pelo caminho.
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

let core = null, dialog = null;
async function tauri() {
  if (!core) { core = await import('@tauri-apps/api/core'); dialog = await import('@tauri-apps/plugin-dialog'); }
  return { core, dialog };
}
const baseName = p => p.split(/[\\/]/).pop();

// lê um arquivo do disco pelo caminho (só no desktop); devolve um File com .path
export async function readPath(path) {
  const { core } = await tauri();
  const buf = await core.invoke('ler_arquivo', { caminho: path });
  const f = new File([buf], baseName(path));
  f.path = path;
  return f;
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
