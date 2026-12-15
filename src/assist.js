// Assistente do FV Planner 4D: base de respostas local (sem internet, sem IA),
// no mesmo padrão do assistente do FV Riscos, FV Custos e FV Change.
// Cada item: { id, q: pergunta, p: frases parecidas, k: palavras-chave, aba, cmd, r: () => html, s: sugestões }

const PARADAS = new Set(('o a os as um uma uns umas de do da dos das e ou em no na nos nas ao aos para pra pro por pelo pela com sem que se ' +
  'meu minha meus minhas seu sua esse essa isso este esta isto aquele aquela eh voce me te nos ja ainda muito mais menos tem ter ser sao foi era ' +
  'como qual quais quanto quanta quantos onde quando porque pq entao ai la aqui sobre eu consigo posso faco fazer quero gostaria preciso da de').split(' '));
const TROCAS = [[/caminho critico/g, 'caminhocritico'], [/linha de base/g, 'linhadebase'], [/data de status/g, 'datadestatus'], [/curva s\b/g, 'curvas'],
  [/\b4 ?d\b/g, '4d'], [/\b5 ?d\b/g, '5d'], [/\b2 ?d\b/g, '2d'], [/\b3 ?d\b/g, '3d'], [/\bp ?(50|80|90)\b/g, 'p$1'], [/ms ?project/g, 'msproject'],
  [/primavera|\bp6\b/g, 'p6'], [/clash detective|clash/g, 'interferencia'], [/\bpq\b/g, 'porque'], [/\bvcs?\b/g, 'voce'], [/\bta\b/g, 'esta'],
  [/navis ?works/g, 'navisworks'], [/fv riscos/g, 'fvriscos'], [/ponto de vista|pontos de vista/g, 'pontovista']];
const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function normaliza(a) {
  let o = semAcento(a).replace(/[?!.,;:()"'“”«»]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [e, t] of TROCAS) o = o.replace(e, t);
  return o;
}
const radical0 = a => a.length > 4 ? a.replace(/(coes|cao|mente|oes|ais|eis|res|s)$/, o => ({ coes: 'cao', oes: 'ao', ais: 'al', eis: 'el', res: 'r' })[o] ?? '') : a;
// tira também a terminação de verbo/gênero (salvo, salva, salvar -> salv), igual dos dois lados
const radical = a => { const r = radical0(a); return r.length >= 4 && /^[a-z]+$/.test(r) ? r.replace(/(ando|endo|ado|ada|ar|er|ir|o|a|e)$/, '') : r; };
const termos = a => normaliza(a).split(' ').filter(o => o && !PARADAS.has(o)).map(radical);
function dist(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let s = Array.from({ length: b.length + 1 }, (_, n) => n);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let c = 1; c <= b.length; c++) n[c] = Math.min(s[c] + 1, n[c - 1] + 1, s[c - 1] + (a[i - 1] === b[c - 1] ? 0 : 1));
    s = n;
  }
  return s[b.length];
}
function indice(base) {
  const df = {};
  const its = base.map(it => {
    const w = {};
    [it.q, ...(it.p || [])].forEach(f => termos(f).forEach(t => { w[t] = Math.max(w[t] || 0, 1); }));
    (it.k || []).forEach(f => termos(f).forEach(t => { w[t] = 3; }));
    Object.keys(w).forEach(t => { df[t] = (df[t] || 0) + 1; });
    return { it, w, frases: [it.q, ...(it.p || [])].map(normaliza) };
  });
  const n = its.length;
  return { its, idf: t => Math.log(1 + n / (df[t] || n)), vocab: Object.keys(df) };
}
export function procura(ix, texto) {
  const ts = termos(texto), inteiro = normaliza(texto);
  if (!ts.length && !inteiro) return [];
  const perto = new Set();
  const q = ts.map(t => {
    if (ix.vocab.includes(t)) return t;
    if (t.length >= 5) { const c = ix.vocab.find(v => v.length >= 5 && dist(t, v) <= 1); if (c) { perto.add(c); return c; } }
    return t;
  });
  return ix.its.map(e => {
    let s = 0;
    q.forEach(t => { if (e.w[t]) s += e.w[t] * ix.idf(t) * (perto.has(t) ? 0.3 : 1); });
    if (e.frases.some(f => f === inteiro)) s += 6;
    else if (inteiro.length > 6 && e.frases.some(f => f.length > 6 && (f.includes(inteiro) || inteiro.includes(f)))) s += 3;
    return { it: e.it, s: s / Math.sqrt(Math.max(1, q.length)) };
  }).filter(e => e.s > 0).sort((a, b) => b.s - a.s);
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICONE = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.6 21l4.1-2.2c1 .3 2.1.4 3.3.4 5.5 0 10-3.6 10-8s-4.5-8.2-10-8.2Zm-4 9.2a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Zm4 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Zm4 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4Z"/></svg>';

// base: array de itens; ir(aba, cmd): abre a aba da faixa e destaca o botão; ola: { texto, sugestoes }
export function createAssistant({ base, ir, ola, nome = 'Assistente FV Planner 4D' }) {
  let ix = null, aberto = false;
  const idx = () => ix || (ix = indice(base));
  const btn = document.createElement('button');
  btn.id = 'asBtn'; btn.type = 'button'; btn.title = nome + ' (F1)'; btn.setAttribute('aria-label', 'Abrir o assistente'); btn.innerHTML = ICONE;
  const pn = document.createElement('div');
  pn.id = 'asPainel'; pn.setAttribute('role', 'dialog'); pn.setAttribute('aria-label', nome);
  pn.innerHTML = `<div class="asTopo"><div><b>${esc(nome)}</b><div class="asSub">Funciona sem internet · responde com os dados do seu projeto</div></div><button type="button" id="asFechar" title="Fechar (Esc)" aria-label="Fechar">✕</button></div><div id="asMsgs" aria-live="polite"></div><div id="asSug"></div><div id="asForm"><input id="asIn" type="text" autocomplete="off" placeholder="Pergunte como fazer algo ou o que um resultado quer dizer…" maxlength="300" enterkeyhint="send"><button type="button" id="asEnviar" aria-label="Enviar">➤</button></div>`;
  document.body.append(btn, pn);
  const $ = s => pn.querySelector(s);
  const chips = ids => ids.map(id => base.find(e => e.id === id)).filter(Boolean)
    .map(e => `<button type="button" class="asChip" data-id="${e.id}" data-q="${esc(e.q)}">${esc(e.q)}</button>`).join('');
  const bot = (html, sug) => {
    const d = document.createElement('div'); d.className = 'asMsg asBot'; d.innerHTML = html; $('#asMsgs').appendChild(d);
    $('#asSug').innerHTML = sug?.length ? chips(sug) : '';
    const m = $('#asMsgs'), prev = d.previousElementSibling;
    m.scrollTop = Math.max(0, (prev?.classList.contains('asUser') ? prev.offsetTop : d.offsetTop) - 8);
  };
  const user = t => { const d = document.createElement('div'); d.className = 'asMsg asUser'; d.textContent = t; $('#asMsgs').appendChild(d); };
  const link = (aba, cmd, txt) => `<a href="#" class="asIr" data-ir="${aba}"${cmd ? ` data-alvo="${cmd}"` : ''}>${txt} ›</a>`;
  function responde(texto, id) {
    let e = id ? base.find(x => x.id === id) : null, alt = [];
    if (!e) {
      const r = procura(idx(), texto);
      if (r.length && r[0].s >= 1.1) { e = r[0].it; alt = r.slice(1, 4).filter(x => x.s >= r[0].s * 0.55).map(x => x.it.id); }
      else alt = r.slice(0, 4).map(x => x.it.id);
    }
    if (!e) {
      bot(alt.length ? '<p>Não tenho certeza do que você quis dizer. É uma destas perguntas?</p>'
        : '<p>Ainda não sei responder isso. Respondo como fazer as operações do FV Planner 4D e explico os resultados do seu projeto (datas, caminho crítico, atrasos, custos, riscos). Tente com outras palavras ou comece por aqui:</p>',
        alt.length ? alt : ['q_lista', 'status', 'comecar']);
      return;
    }
    let h;
    try { h = e.r(); } catch (err) { console.error(err); h = '<p>Não consegui montar essa resposta com os dados abertos agora.</p>'; }
    if (e.aba && !/class="asIr"/.test(h)) h += `<p class="asLink">${link(e.aba, e.cmd, e.abaTxt || 'Mostrar onde fica')}</p>`;
    bot(h, [...new Set([...(e.s || []), ...alt])].filter(x => x !== e.id).slice(0, 4));
  }
  const pergunta = (t, id) => { user(t); try { responde(t, id); } catch (err) { console.error(err); bot('<p>Não entendi a pergunta. Tente com outras palavras.</p>', ['q_lista', 'comecar']); } };
  function abre(on) {
    aberto = on; pn.classList.toggle('aberto', on); btn.classList.toggle('aberto', on);
    if (on) { if (!$('#asMsgs').children.length) bot(ola.texto, ola.sugestoes); setTimeout(() => $('#asIn').focus(), 50); }
  }
  const envia = () => { const t = $('#asIn').value.trim(); if (t) { $('#asIn').value = ''; pergunta(t); } };
  btn.onclick = () => abre(!aberto);
  $('#asFechar').onclick = () => abre(false);
  $('#asEnviar').onclick = envia;
  $('#asIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); envia(); } else if (e.key === 'Escape') abre(false); });
  pn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') abre(false); });
  pn.addEventListener('click', e => {
    const a = e.target.closest('.asIr');
    if (a) { e.preventDefault(); ir(a.dataset.ir, a.dataset.alvo); return; }
    const c = e.target.closest('.asChip'); if (c) pergunta(c.dataset.q, c.dataset.id);
  });
  addEventListener('keydown', e => {
    if (e.key === 'F1' && !e.ctrlKey && !e.altKey) { e.preventDefault(); abre(!aberto); }
    else if (e.key === 'Escape' && aberto && !document.querySelector('dialog[open]')) abre(false);
  });
  return { abre, pergunta, link, get aberto() { return aberto; } };
}
