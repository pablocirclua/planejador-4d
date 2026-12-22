// Como o modelo vira peças na importação (pedido de Pablo, 22/12/2026: modelo do Navisworks vinha
// "muito quebrado"). Modos:
//   auto     — como sempre: a peça é o objeto com tag/propriedades (ou, sem propriedades, o 1º nome de verdade)
//   nivel    — a árvore do arquivo até o nível N: cada nó do nível N vira uma peça com tudo o que está abaixo
//              dele; a árvore de peças mostra os níveis 1 a N-1 como pastas
//   completa — a árvore do arquivo inteira: cada objeto com geometria vira uma peça
//   unica    — sem árvore: o arquivo inteiro vira uma peça só (modelo de contexto: terreno, canteiro)
// O nível 1 é o primeiro nível dentro do arquivo.
import { limpaNome, dadosDosNomes } from './nomes.js';

export const MODOS = { auto: 'Automático', nivel: 'Árvore do arquivo até um nível', completa: 'Árvore completa', unica: 'Sem árvore (uma peça só)' };
export const NIVEL_MAX = 12;

// cadeia: nomes da malha (0) até o nível 1 (último). Devolve { rec, i, arvore } ou null (modo auto).
// i: posição na cadeia do nó que é a peça (-1 = o arquivo inteiro); arvore: pastas acima da peça (do nível 1 para baixo).
export function pecaPelaEstrutura(est, cadeia, arquivo, area) {
  if (!est || est.modo === 'auto') return null;
  const L = cadeia.length;
  if (est.modo === 'unica') {
    const nome = limpaNome(arquivo).nome || arquivo;
    return { i: -1, arvore: [], rec: { _name: nome, _generic: true, 'Item - Name': nome } };
  }
  const n = est.modo === 'completa' ? NIVEL_MAX * 10 : Math.max(1, est.nivel | 0);
  const i = Math.max(0, L - n);
  const arvore = []; for (let k = L - 1; k > i; k--) arvore.push(limpaNome(cadeia[k]).nome || '(sem nome)');
  const rec = dadosDosNomes(cadeia, i, area);
  rec['Nível na árvore'] = L - i;
  return { i, arvore, rec };
}

// contagem de peças por nível. cadeias: iterável de arrays de ids de nós da malha (0) até o nível 1;
// nomeDe(id) dá o nome do nó. Devolve [{ nivel, pecas, exemplos }] e o nível mais fundo.
export function contarNiveis(cadeias, nomeDe) {
  const sets = Array.from({ length: NIVEL_MAX }, () => new Set());
  let fundo = 0, malhas = 0;
  for (const c of cadeias) {
    malhas++;
    const L = c.length; if (L > fundo) fundo = L;
    for (let n = 1; n <= NIVEL_MAX; n++) sets[n - 1].add(c[Math.max(0, L - n)]);
  }
  const out = sets.map((s, k) => {
    const ex = []; for (const id of s) { const nm = limpaNome(nomeDe(id)).nome; if (nm && !ex.includes(nm)) ex.push(nm); if (ex.length >= 3) break; }
    return { nivel: k + 1, pecas: s.size, exemplos: ex };
  });
  return { niveis: out.slice(0, Math.min(NIVEL_MAX, Math.max(1, fundo))), fundo, malhas };
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = v => Math.round(v).toLocaleString('pt-BR');

// janela: como montar as peças deste modelo. contagem = contarNiveis(...); autoN = peças no modo automático.
// Devolve { modo, nivel } ou null (cancelar).
export function escolherEstrutura(arquivo, contagem, atual, autoN) {
  const { niveis, malhas } = contagem;
  const sug = atual?.nivel || (niveis.find(l => l.pecas >= 50)?.nivel ?? Math.min(3, niveis.length));
  const modo0 = atual?.modo || 'auto';
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'estrut-dlg';
    d.style.maxWidth = 'min(680px,95vw)';
    d.innerHTML = `<style>.estrut-dlg .eopt{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;color:var(--texto);font-size:13px}
      .estrut-dlg .eopt input[type=radio]{width:auto;margin:0;flex:none}.estrut-dlg .eopt span{color:var(--suave);font-size:12.5px}.estrut-dlg .eopt .eniv{padding:2px 4px}
      .estrut-dlg .etab tr:hover td{background:rgba(0,0,0,.04)}</style><h2>Como montar as peças</h2>
      <p style="margin:0 0 8px;color:var(--grafite);font-size:13px">${esc(arquivo)} tem ${fmt(malhas)} objetos com geometria. Escolha o que vira uma peça (o que se liga ao cronograma e aparece na árvore). Dá para mudar depois em Arquivo › Peças do modelo.</p>
      <label class="eopt"><input type="radio" name="em" value="auto"> <b>Automático</b> <span>pelas propriedades ou nomes do arquivo${autoN != null ? ` (${fmt(autoN)} peças)` : ''}</span></label>
      <label class="eopt"><input type="radio" name="em" value="nivel"> <b>Árvore do arquivo até o nível</b> <input type="number" class="eniv" min="1" max="${niveis.length}" value="${Math.min(sug, niveis.length)}" style="width:56px"> <span>tudo abaixo desse nível vira uma peça</span></label>
      <div class="etab" style="max-height:34vh;overflow:auto;border:1px solid var(--linha);border-radius:6px;margin:4px 0 6px 24px">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;color:var(--suave)"><th style="padding:3px 8px">Nível</th><th style="padding:3px 8px;text-align:right">Peças</th><th style="padding:3px 8px">Exemplos</th></tr></thead>
        <tbody>${niveis.map(l => `<tr data-n="${l.nivel}" style="cursor:pointer"><td style="padding:3px 8px">${l.nivel}</td><td style="padding:3px 8px;text-align:right">${fmt(l.pecas)}</td><td style="padding:3px 8px;color:var(--grafite);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:380px">${esc(l.exemplos.join(' · '))}</td></tr>`).join('')}</tbody></table></div>
      <label class="eopt"><input type="radio" name="em" value="completa"> <b>Árvore completa</b> <span>cada objeto vira uma peça (${fmt(malhas)} peças)</span></label>
      <label class="eopt"><input type="radio" name="em" value="unica"> <b>Sem árvore</b> <span>o arquivo inteiro vira uma peça só (terreno, canteiro, modelo de referência)</span></label>
      <div class="acts"><button type="button" class="pri" data-a="ok">Abrir</button><button type="button" data-a="cancelar">Cancelar</button></div>`;
    document.body.append(d);
    const radio = v => d.querySelector(`input[name=em][value=${v}]`);
    const niv = d.querySelector('.eniv');
    const marca = () => { const n = +niv.value; d.querySelectorAll('.etab tr[data-n]').forEach(tr => tr.style.background = radio('nivel').checked && +tr.dataset.n === n ? 'rgba(236,0,139,.10)' : ''); };
    radio(modo0).checked = true; marca();
    d.addEventListener('change', marca);
    niv.addEventListener('input', () => { radio('nivel').checked = true; marca(); });
    d.querySelector('.etab').addEventListener('click', e => { const tr = e.target.closest('tr[data-n]'); if (!tr) return; niv.value = tr.dataset.n; radio('nivel').checked = true; marca(); });
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      d.close(); d.remove();
      if (b.dataset.a !== 'ok') return resolve(null);
      const modo = d.querySelector('input[name=em]:checked').value;
      resolve({ modo, nivel: Math.max(1, Math.min(niveis.length, +niv.value || 1)) });
    });
    d.addEventListener('cancel', () => { d.remove(); resolve(null); });
    d.showModal();
  });
}
