// Base de respostas do assistente do FV Planner 4D.
// c = contexto com os dados abertos (funções que leem o estado do main.js).
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const n0 = v => Number(v || 0).toLocaleString('pt-BR');
const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
const DAYMIN = 480;
const dias = m => { const d = Math.round((m || 0) / DAYMIN * 10) / 10; return `${String(d).replace('.', ',')} dia${Math.abs(d) === 1 ? '' : 's'}`; };
const diasCal = ms => Math.round(ms / 864e5);

export function buildKb(c) {
  const L = (aba, cmd, txt) => c.link(aba, cmd, txt);
  const semCron = () => `<p>Ainda não há cronograma aberto. Abra o XER ou XML do Primavera P6, ou o XML do MS Project.</p><p>${L('arquivo', 'openSched', 'Abrir cronograma')}</p>`;
  const semModelo = () => `<p>Ainda não há modelo aberto. Abra um FBX (exportado do Navisworks), IFC, glTF ou um desenho 2D.</p><p>${L('arquivo', 'openModels', 'Abrir modelos')}</p>`;
  const precisaCron = f => () => c.xer() ? f() : semCron();
  const tarefas = () => c.xer()?.tasks || [];
  const termino = () => tarefas().reduce((m, t) => t.end && (!m || t.end > m) ? t.end : m, null);
  const tLi = t => `<li><b>${esc(t.code)}</b> ${esc(String(t.name || '').slice(0, 60))} · ${c.fmt(t.start)} a ${c.fmt(t.end)}</li>`;
  const atrasoBase = t => { const b = c.base()?.datas?.[t.code]; return b && t.end ? +t.end - +c.fromMin(b[1]) : null; };
  const ligadas = () => c.els().filter(e => e.start);
  const fmtCur = () => c.fmt(new Date(c.cur()));

  // atividade que "segura" o início: a predecessora com menor folga que termina mais tarde
  const motora = t => {
    const byId = c.taskById();
    const ps = (t.preds || []).map(p => ({ p, t: byId.get(p.id) })).filter(x => x.t && x.t.end);
    if (!ps.length) return null;
    ps.sort((a, b) => (a.t.tf ?? 0) - (b.t.tf ?? 0) || +b.t.end - +a.t.end);
    return ps[0];
  };
  const TIPO_LIG = { FS: 'término-início', SS: 'início-início', FF: 'término-término', SF: 'início-término', PR_FS: 'término-início', PR_SS: 'início-início', PR_FF: 'término-término', PR_SF: 'início-término' };

  const base = [
    // ---------- conversa ----------
    { id: 'oi', q: 'Olá', p: ['oi', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'e ai', 'tudo bem'],
      r: () => '<p>Olá! Pergunte como fazer algo no FV Planner 4D ou peça para eu explicar um resultado do seu projeto.</p>', s: ['status', 'comecar', 'selecao', 'q_lista'] },
    { id: 'obrigado', q: 'Obrigado', p: ['obrigado', 'obrigada', 'valeu', 'agradeco', 'show', 'perfeito', 'otimo', 'beleza'], r: () => '<p>Por nada! Se precisar, é só perguntar.</p>' },
    { id: 'quem', q: 'Quem é você?', p: ['quem e voce', 'o que voce faz', 'o que voce sabe', 'ajuda', 'como voce funciona', 'voce e uma ia', 'inteligencia artificial', 'chatgpt'],
      r: () => '<p>Sou o assistente do FV Planner 4D. Funciono dentro do próprio programa, sem internet: não sou uma IA conectada, e sim uma base de respostas que lê os dados do projeto aberto.</p><p>Explico como fazer as operações (abrir arquivos, ligar peças, simular, gerar vídeo, relatórios…) e explico resultados: término, caminho crítico, folga, atrasos, custos e riscos. A tecla <b>F1</b> abre e fecha esta janela.</p>',
      s: ['q_lista', 'status', 'comecar'] },
    { id: 'privacidade', q: 'Meus arquivos são enviados para a internet?', p: ['privacidade', 'meus dados sao enviados', 'seguranca', 'dados confidenciais', 'precisa de internet', 'funciona offline', 'nuvem'],
      k: ['privacidade', 'internet', 'offline', 'seguranca', 'nuvem'],
      r: () => '<p>Não. Tudo é lido e calculado no seu computador: modelos, cronograma, orçamento e o próprio assistente. Nada é enviado para servidores.</p>', s: ['salvar'] },

    // ---------- resultados do projeto ----------
    { id: 'status', q: 'Como está o projeto?', p: ['como esta o projeto', 'resumo do projeto', 'situacao do projeto', 'visao geral', 'resumo', 'como estamos', 'diagnostico', 'status do projeto'],
      k: ['resumo', 'situacao', 'geral', 'diagnostico'],
      r: () => {
        const x = c.xer(), els = c.els();
        if (!x && !els.length) return `<p>Ainda não há nada aberto. Comece abrindo o cronograma e os modelos.</p><p>${L('arquivo', 'openSched', 'Abrir cronograma')} · ${L('arquivo', 'openModels', 'Abrir modelos')}</p>`;
        const li = [];
        if (x) {
          const ts = tarefas(), crit = ts.filter(t => t.critical).length, done = ts.filter(t => t.done).length, act = ts.filter(t => t.active).length;
          li.push(`Cronograma <b>${esc(x.project || c.loaded().schedule?.name || '')}</b>: ${n0(ts.length)} atividades (${n0(done)} concluídas, ${n0(act)} em andamento).`);
          li.push(`Data de status ${c.fmt(c.dataStatus())}; término calculado <b>${c.fmt(termino())}</b>; ${n0(crit)} atividades no caminho crítico.`);
          const ci = c.cpmInfo();
          if (ci && ci.finish0 != null && ci.finish != null && Math.abs(ci.finish - ci.finish0) > DAYMIN / 2) li.push(`Com as mudanças feitas aqui o término mudou de ${c.fmt(c.fromMin(ci.finish0))} para ${c.fmt(c.fromMin(ci.finish))}.`);
          const b = c.base();
          if (b) { const late = ts.filter(t => (atrasoBase(t) ?? 0) > 864e5 / 2).length; li.push(`Linha de base “${esc(b.nome)}”: ${n0(late)} atividades terminam depois do previsto.`); }
        }
        if (els.length) { const lk = ligadas().length; li.push(`${n0(els.length)} peças em ${c.loaded().models.length} modelo(s); ${n0(lk)} ligadas a atividades (${pc(lk, els.length)}).`); }
        const tc = c.taskCost(); if (tc.size) li.push(`Orçamento ligado: ${c.brlK([...tc.values()].reduce((a, v) => a + v, 0))}.`);
        const pr = c.probRes(); if (pr?.prazo) li.push(`FV Riscos: término P80 ${c.fmt(new Date(pr.prazo.p80))}.`);
        return `<ul>${li.map(s => `<li>${s}</li>`).join('')}</ul>`;
      }, s: ['termino', 'critico', 'atrasadas', 'vinculo_status'] },
    { id: 'termino', q: 'Quando o projeto termina e por quê?', p: ['quando termina', 'data de termino', 'data final', 'fim do projeto', 'termino do projeto', 'porque termina nessa data', 'o que define o termino', 'qual o prazo'],
      k: ['termino', 'prazo', 'final'],
      r: precisaCron(() => {
        const ts = tarefas(), fim = termino(), last = ts.filter(t => t.end && +t.end === +fim)[0];
        const ci = c.cpmInfo(), b = c.base(), pr = c.probRes();
        let h = `<p>O término calculado é <b>${c.fmt(fim)}</b>, contado a partir da data de status ${c.fmt(c.dataStatus())} pelo caminho crítico (a sequência de atividades sem folga).</p>`;
        if (last) h += `<p>A última atividade é <b>${esc(last.code)}</b> ${esc(last.name)}.</p>`;
        const ex = [];
        if (ci && ci.finish0 != null && Math.abs(ci.finish - ci.finish0) > DAYMIN / 2) ex.push(`as mudanças feitas aqui (lógica, durações, avanço ou nivelamento) mudaram o término de ${c.fmt(c.fromMin(ci.finish0))} para ${c.fmt(c.fromMin(ci.finish))}`);
        if (c.levInfo()) ex.push(`o nivelamento de recursos está ligado e adiou ${n0(c.levInfo().atrasadas)} atividades`);
        if (b) { const bf = Math.max(...Object.values(b.datas || {}).map(d => d[1])); if (isFinite(bf)) { const dlt = diasCal(+fim - +c.fromMin(bf)); ex.push(`na linha de base “${esc(b.nome)}” o término era ${c.fmt(c.fromMin(bf))} (${dlt > 0 ? dlt + ' dias de atraso' : dlt < 0 ? -dlt + ' dias de adiantamento' : 'mesma data'})`); } }
        if (pr?.prazo) ex.push(`pelo FV Riscos, há 50% de chance de terminar até ${c.fmt(new Date(pr.prazo.p50))} e 80% até ${c.fmt(new Date(pr.prazo.p80))}`);
        if (ex.length) h += `<ul>${ex.map(s => `<li>${s}</li>`).join('')}</ul>`;
        return h;
      }), s: ['critico', 'atrasadas', 'riscos_res', 'cenario'] },
    { id: 'critico', q: 'Quais atividades estão no caminho crítico?', p: ['caminho critico', 'atividades criticas', 'o que e caminho critico', 'mostrar caminho critico', 'criticas', 'sem folga'],
      k: ['caminhocritico', 'critica', 'criticas'], aba: 'inicio', cmd: 'crit', abaTxt: 'Destacar o caminho crítico no Gantt',
      r: precisaCron(() => {
        const cr = tarefas().filter(t => t.critical).sort((a, b) => a.start - b.start);
        return `<p>O caminho crítico é a sequência de atividades com folga total zero (ou negativa): qualquer atraso nelas atrasa o término do projeto. Hoje são <b>${n0(cr.length)}</b> atividades.</p>${cr.length ? `<ul>${cr.slice(0, 8).map(tLi).join('')}</ul>${cr.length > 8 ? `<p>… e mais ${cr.length - 8}. Ligue o botão Caminho crítico para vê-las em vermelho no Gantt.</p>` : ''}` : ''}`;
      }), s: ['folga', 'termino', 'atividade'] },
    { id: 'folga', q: 'O que é folga total?', p: ['o que e folga', 'folga total', 'folga negativa', 'float', 'margem da atividade', 'quanto posso atrasar'],
      k: ['folga', 'float'],
      r: () => '<p><b>Folga total</b> é quanto a atividade pode atrasar sem atrasar o término do projeto. Folga zero = caminho crítico. Folga negativa significa que a atividade já não cabe na data imposta (restrição ou término exigido) e precisa recuperar tempo.</p><p>A folga aparece em Propriedades quando você clica numa atividade do Gantt, e pode virar coluna (Filtros › Colunas).</p>',
      s: ['critico', 'atividade', 'colunas'] },
    { id: 'atividade', q: 'Explique a atividade selecionada', p: ['explique a atividade', 'atividade selecionada', 'porque essa atividade comeca nessa data', 'porque esta atrasada', 'o que segura essa atividade', 'datas da atividade', 'por que essa data'],
      k: ['selecionada'],
      r: precisaCron(() => {
        const t = c.selTask();
        if (!t) return '<p>Clique numa atividade do Gantt e pergunte de novo: explico as datas, a folga, o que segura o início dela, as peças ligadas, o custo e a comparação com a linha de base.</p>';
        const li = [`${c.fmt(t.start)} a ${c.fmt(t.end)} · duração restante ${dias(t._dur)} · ${t.done ? 'concluída' : t.active ? `em andamento (${Math.round(t.pctEff || 0)}%)` : 'não iniciada'}`];
        if (t.tf !== undefined) li.push(`Folga total ${dias(t.tf)}${t.critical ? ' · <b>está no caminho crítico</b>' : ''}.`);
        const m = !t.done && !t.active && motora(t);
        if (m) li.push(`O início depende principalmente de <b>${esc(m.t.code)}</b> ${esc(String(m.t.name).slice(0, 50))} (${TIPO_LIG[m.p.type] || m.p.type || 'término-início'}${m.p.lag ? `, defasagem ${dias(m.p.lag)}` : ''}), que termina em ${c.fmt(m.t.end)}.`);
        else if (!t.done && !t.active && !(t.preds || []).length) li.push('Não tem predecessoras: começa na data de status ou na restrição dela.');
        if (t._lev) li.push('O início foi adiado pelo nivelamento de recursos.');
        const a = atrasoBase(t); if (a != null) li.push(Math.abs(a) < 864e5 / 2 ? 'Termina na mesma data da linha de base.' : `Termina ${Math.abs(diasCal(a))} dias ${a > 0 ? 'depois' : 'antes'} da linha de base.`);
        const pm = c.probMap?.()?.get?.(t.code); if (pm?.p80) li.push(`Pelo FV Riscos, término P80 em ${c.fmt(new Date(pm.p80[1]))}.`);
        const n = c.linkCount().get(t)?.length || 0; li.push(n ? `${n0(n)} peça(s) do modelo ligadas.` : 'Nenhuma peça do modelo ligada.');
        const cs = c.taskCost().get(t.code); if (cs) li.push(`Custo orçado ${c.brlK(cs)}.`);
        return `<p><b>${esc(t.code)}</b> ${esc(t.name)}</p><ul>${li.map(s => `<li>${s}</li>`).join('')}</ul>`;
      }), s: ['folga', 'logica', 'duracao', 'ligar'] },
    { id: 'selecao', q: 'Explique a peça selecionada', p: ['peca selecionada', 'explique a peca', 'porque essa peca esta nessa cor', 'por que essa peca esta ligada', 'a que atividade a peca pertence', 'porque a peca nao aparece', 'objeto selecionado', 'elemento selecionado'],
      k: ['selecionada', 'cor'],
      r: () => {
        const sel = [...c.selected()];
        if (!c.els().length) return semModelo();
        if (!sel.length) return '<p>Clique numa peça na Vista 3D e pergunte de novo: digo a que atividade ela está ligada, por qual regra, e por que está com aquela cor na data da simulação.</p>';
        const e = sel[0], i = e.info || {};
        const li = [];
        if (sel.length > 1) li.push(`${n0(sel.length)} peças selecionadas; explico a primeira.`);
        li.push(`Tag ${esc(i.tag || '—')} · ${esc(i.name || '')}${i.disc ? ' · disciplina ' + esc(i.disc) : ''}`);
        if (!e.start) li.push(`Não está ligada a nenhuma atividade, por isso aparece com a aparência de “peças sem atividade” (Simulação › Opções). Para ligar, arraste a peça para a atividade no Gantt ou crie uma regra de vínculo.`);
        else {
          const ts = e.tasksAll || [];
          li.push(`Ligada a ${ts.map(t => `<b>${esc(t.code)}</b> ${esc(String(t.name).slice(0, 40))}`).join(', ')}${e.link?.rule ? ` · ${c.isManual(e) ? 'vínculo manual' : 'regra: ' + esc(e.link.rule)}` : ''}.`);
          const st = c.stAt(e.start, e.end), d = fmtCur();
          li.push(st === 'before' ? `Em ${d} ainda não começou (início ${c.fmt(e.start)}), por isso aparece como fantasma ou oculta.` : st === 'doing' ? `Em ${d} está em execução (${c.fmt(e.start)} a ${c.fmt(e.end)}), por isso aparece na cor de “durante” do perfil de aparência.` : `Em ${d} já está concluída (término ${c.fmt(e.end)}), por isso aparece na cor de “depois” do perfil.`);
        }
        if (e.part) li.push('É uma parte de uma peça dividida (Vínculo 4D › Dividir em partes).');
        return `<ul>${li.map(s => `<li>${s}</li>`).join('')}</ul>`;
      }, s: ['cores', 'ligar', 'regras', 'semvinculo'] },
    { id: 'atrasadas', q: 'Quais atividades estão atrasadas?', p: ['atividades atrasadas', 'o que esta atrasado', 'atraso em relacao a linha de base', 'desvio de prazo', 'comparar com a linha de base', 'atrasos'],
      k: ['atrasada', 'atrasadas', 'atraso', 'desvio'],
      r: precisaCron(() => {
        const b = c.base();
        if (!b) return `<p>Para saber o que está atrasado é preciso uma linha de base: grave uma em Planejamento › Gravar linha de base (de preferência antes de aplicar o avanço) e escolha-a na lista.</p><p>${L('plan', 'saveBase', 'Gravar linha de base')}</p>`;
        const late = tarefas().map(t => ({ t, a: atrasoBase(t) })).filter(x => x.a != null && x.a > 864e5 / 2).sort((x, y) => y.a - x.a);
        return `<p>Comparando com a linha de base “${esc(b.nome)}”, <b>${n0(late.length)}</b> atividades terminam depois do previsto.</p>${late.length ? `<ul>${late.slice(0, 8).map(x => `<li><b>${esc(x.t.code)}</b> ${esc(String(x.t.name).slice(0, 50))} · +${diasCal(x.a)} dias</li>`).join('')}</ul>` : ''}<p>No 4D, escolha a vista “planejado x linha de base” (Planejamento › Vistas 4D): vermelho = atrasado, azul-claro = adiantado.</p>`;
      }), s: ['linhabase', 'janelas', 'termino'] },
    { id: 'vinculo_status', q: 'Quantas peças estão ligadas ao cronograma?', p: ['quantas pecas estao ligadas', 'pecas sem vinculo', 'situacao dos vinculos', 'percentual vinculado', 'vinculos', 'pecas ligadas'],
      k: ['vinculo', 'ligadas', 'vinculadas'], aba: 'vinculo', cmd: 'selUnlinked', abaTxt: 'Selecionar as peças sem vínculo',
      r: () => {
        const els = c.els(); if (!els.length) return semModelo();
        const lk = ligadas().length, man = els.filter(e => c.isManual(e)).length;
        const comPeca = c.xer() ? tarefas().filter(t => c.linkCount().get(t)?.length).length : 0;
        return `<p><b>${n0(lk)}</b> de ${n0(els.length)} peças estão ligadas a atividades (${pc(lk, els.length)}); ${n0(man)} por vínculo manual e o resto pelas regras.${c.xer() ? ` ${n0(comPeca)} de ${n0(tarefas().length)} atividades têm peças.` : ''}</p><p>Peças sem atividade aparecem na cor original (pode trocar em Simulação › Opções). Use “Peças sem vínculo” para selecioná-las e ligá-las.</p>`;
      }, s: ['ligar', 'regras', 'conciliar'] },
    { id: 'cores', q: 'O que significam as cores no 4D?', p: ['o que significam as cores', 'legenda de cores', 'porque esta vermelho', 'porque esta azul', 'fantasma', 'cores da simulacao', 'cor laranja', 'cor verde', 'transparente'],
      k: ['cor', 'cores', 'legenda', 'fantasma'],
      r: () => `<p>As cores vêm dos <b>perfis de aparência</b> de cada atividade (Simulação › Perfis de aparência). No perfil Construção padrão:</p><ul><li><b>antes</b> do início: fantasma transparente (ou oculta, se desligar “Mostrar o que falta como fantasma”);</li><li><b>durante</b>: cor da disciplina (civil laranja, estrutura metálica azul, mecânica verde);</li><li><b>depois</b>: cor original do modelo.</li></ul><p>Demolição usa vermelho e Temporária amarelo. Na vista “planejado x linha de base”, vermelho = atrasado e azul-claro = adiantado. Com “Cor por propriedade” (Filtros) ligada, a cor vem da propriedade escolhida.</p>`,
      s: ['perfis', 'janelas', 'corprop'] },
    { id: 'custo_res', q: 'Quanto custa o projeto e quanto já foi gasto?', p: ['quanto custa', 'custo do projeto', 'custo realizado', 'valor gasto', 'orcamento total', 'custo ate a data', 'quanto ja foi gasto'],
      k: ['custo', 'gasto', 'valor'],
      r: () => {
        const tc = c.taskCost();
        if (!tc.size) return `<p>Ainda não há orçamento ligado ao cronograma. Importe a planilha (XLSX ou CSV, como a curva ABC do CAPEX) em Custos 5D e ligue os itens às atividades.</p><p>${L('custos', 'budgetOpen', 'Importar orçamento')}</p>`;
        const tot = [...tc.values()].reduce((a, v) => a + v, 0);
        const re = String(c.costAt() || '').replace(/^[·\s]*custo\s*/i, '');
        return `<p>Custo orçado ligado às atividades: <b>${c.brlK(tot)}</b>.${re ? ` Realizado até ${fmtCur()}: <b>${esc(re)}</b>.` : ''}</p><p>O custo de cada atividade é distribuído pelos dias de trabalho dela; o realizado é o custo das partes já executadas até a data da simulação. A Curva S financeira mostra isso no tempo.</p>`;
      }, s: ['curvas', 'orcamento', 'riscos_res'] },
    { id: 'riscos_res', q: 'O que significam P50, P80 e P90?', p: ['o que e p80', 'o que e p50', 'p90', 'cronograma probabilistico', 'resultado do fv riscos', 'chance de terminar', 'datas probabilisticas', 'contingencia'],
      k: ['p50', 'p80', 'p90', 'probabilistico', 'contingencia', 'fvriscos'],
      r: () => {
        const pr = c.probRes();
        let h = '<p>São resultados da simulação de Monte Carlo feita no FV Riscos. <b>P80</b> é a data (ou o custo) com 80% de chance de não ser ultrapassada; P50 é 50% e P90, 90%. A diferença entre o P80 e o valor sem riscos é a contingência.</p>';
        if (pr?.prazo) h += `<ul><li>Término P50 ${c.fmt(new Date(pr.prazo.p50))} · P80 <b>${c.fmt(new Date(pr.prazo.p80))}</b> · P90 ${c.fmt(new Date(pr.prazo.p90))}</li>${pr.capex?.p80 ? `<li>CAPEX P80 ${c.brlK(pr.capex.p80)} (base ${c.brlK(pr.capex.base)}, contingência ${c.brlK(pr.capex.p80 - pr.capex.base)})</li>` : ''}</ul><p>Escolha P50, P80 ou P90 numa janela 4D para ver a obra nessas datas.</p>`;
        else h += `<p>Ainda não há resultado importado. No FV Riscos use Relatório › Exportar para o FV Planner 4D e depois importe aqui.</p><p>${L('plan', 'riskOpen', 'Importar do FV Riscos')}</p>`;
        return h;
      }, s: ['riscos', 'janelas', 'termino'] },
    { id: 'interf_res', q: 'Quantas interferências foram encontradas?', p: ['resultado das interferencias', 'quantos clashes', 'conflitos encontrados', 'interferencias encontradas', 'resultado do clash'],
      k: ['interferencia', 'conflito'],
      r: () => {
        const ts = c.ctests();
        if (!ts.length) return `<p>Nenhum teste de interferência criado ainda. Crie um em Simulação › Interferências (Clash).</p><p>${L('sim', 'clashTab', 'Abrir Interferências')}</p>`;
        return `<ul>${ts.map(t => `<li><b>${esc(t.nome || 'Teste')}</b>: ${t.quando ? `${n0((t.res || []).length)} resultado(s)` : 'ainda não rodado'}${(t.res || []).length ? ` · ${n0(t.res.filter(r => r.st === 'resolvido').length)} resolvido(s)` : ''}</li>`).join('')}</ul><p>Clique num resultado na aba Interferências para enquadrar as duas peças.</p>`;
      }, s: ['interferencias'] },
    { id: 'banana', q: 'Como ver a curva banana e o mais tarde possível no 3D?', p: ['curva banana', 'grafico de banana', 'banana', 'mais tarde possivel', 'mais cedo possivel', 'late start', 'late finish', 'datas mais tarde', 'curva s mais tarde'],
      k: ['banana', 'tarde', 'cedo'], aba: 'plan', cmd: 'banana', abaTxt: 'Curva banana',
      r: () => '<p>Planejamento › <b>Curva banana</b> abre a aba de baixo do mesmo nome. O gráfico mostra o avanço acumulado (peso = custo do orçamento, ou duração) se todas as atividades fossem feitas no <b>mais cedo possível</b> (azul) e no <b>mais tarde possível</b> (laranja) sem atrasar o término; a área entre as duas é a banana. A linha preta é o <b>realizado</b> até a data de status e a tracejada é a <b>tendência</b> pelo cronograma atual.</p><p>Abaixo da curva do mais tarde, o término já está em risco. O painel diz quantos dias o realizado está atrás do mais cedo e à frente do mais tarde, e lista as atividades que já passaram das datas mais tarde. "Curvas do plano" recalcula o caminho crítico desde o início, sem o avanço; "cronograma atual" usa as datas a partir da data de status.</p><p>No 3D: <b>Ver no 3D</b> pinta o modelo na data de status (vermelho = atrás do mais tarde, amarelo = atrás do mais cedo mas na folga, verde = em dia); <b>lado a lado</b> põe o realizado na janela 1 e o mais tarde na janela 2. As vistas "mais cedo possível", "mais tarde possível" e "realizado x mais cedo e mais tarde" também estão em Simulação › Janela 1 e 2. Clique no gráfico para levar a simulação àquela data.</p>',
      s: ['corrente', 'critico'] },
    { id: 'corrente', q: 'Como usar a corrente crítica e o gráfico de febre?', p: ['corrente critica', 'ccpm', 'goldratt', 'pulmao do projeto', 'pulmao de alimentacao', 'grafico de febre', 'fever chart', 'buffer', 'consumo do pulmao'],
      k: ['corrente', 'ccpm', 'pulmao', 'pulmoes', 'buffer', 'febre', 'goldratt'], aba: 'plan', cmd: 'ccTab', abaTxt: 'Corrente crítica',
      r: () => {
        let h = '<p>Planejamento › <b>Corrente crítica</b> abre a aba de baixo do mesmo nome. Clique em <b>Calcular</b>: o programa reduz as durações restantes para a estimativa agressiva (P50 do FV Riscos, ou um corte fixo, 50% por padrão), recalcula as datas (com o nivelamento, se estiver ligado) e acha a <b>corrente crítica</b>: a sequência que comanda o término pela lógica <b>e pelos recursos</b>.</p><p>A segurança tirada vira pulmões: o <b>pulmão do projeto</b> no fim (com FV Riscos: até o P90 do projeto, e no mínimo a raiz da soma dos quadrados de P90 − P50 de cada atividade da corrente; sem riscos: raiz da soma dos quadrados do que foi cortado) e um <b>pulmão de alimentação</b> onde cada outra cadeia entra na corrente. A lista mostra onde a folga é menor que o pulmão e quantos dias antecipar.</p><p><b>Gravar plano</b> guarda o término prometido. A cada data de status, atualize o avanço e clique em <b>Registrar no gráfico de febre</b>: o eixo X é quanto da corrente foi feito, o Y quanto do pulmão foi consumido. Verde: tudo bem; amarelo: prepare uma ação; vermelho: aja. O mapa de calor “Corrente crítica” pinta a corrente no 3D.</p>';
        const i = c.ccInfo?.();
        if (i && i.n) h += `<p>Neste projeto: corrente com <b>${n0(i.n)}</b> atividade(s)${i.rec ? ` (${i.rec} ligação(ões) por recurso)` : ''}, termina ${c.fmt(i.ccFim)} + pulmão de ${String(Math.round(i.pbDias * 10) / 10).replace('.', ',')} dias úteis = <b>${c.fmt(i.prometido)}</b>; ${n0(i.alim)} pulmão(ões) de alimentação${i.ruins ? `, ${n0(i.ruins)} sem folga suficiente` : ''}.${i.febre ? ` Hoje: corrente ${Math.round(i.febre.x * 100)}% feita, pulmão ${Math.round(i.febre.y * 100)}% consumido (<b>${i.febre.zona}</b>).` : ''}</p>`;
        return h;
      },
      s: ['critico', 'riscos_res', 'nivelar'] },
    { id: 'schedule_analyzer', q: 'Como trazer a avaliação de qualidade do Schedule Analyzer?', p: ['schedule analyzer', 'qualidade do cronograma', 'avaliacao de qualidade', 'nota do cronograma', 'dcma', 'regras de qualidade', 'saude do cronograma'],
      k: ['analyzer', 'qualidade', 'dcma', 'nota', 'avaliacao'], aba: 'suite', cmd: 'saImp', abaTxt: 'Importar avaliação',
      r: () => {
        let h = '<p>No Schedule Analyzer, gere o relatório <b>Avaliação de qualidade</b> em PDF. Aqui, aba <b>Suíte FV › Importar avaliação</b>: o programa lê a nota, as notas por categoria e, de cada regra, as atividades apontadas.</p><p>Depois: <b>Ver nota e regras</b> lista tudo e o botão de cada regra seleciona as atividades e as peças delas; Filtros › Mapa de calor › <b>Qualidade do cronograma</b> pinta o 3D pelo número de regras que cada atividade não atende; as Propriedades da atividade mostram as regras; o book mensal ganha o indicador. Para mandar o cronograma de volta ao Schedule Analyzer, use Exportar XER.</p>';
        const a = c.sAnal?.(); if (a) h += `<p>Avaliação importada: nota <b>${String(a.nota ?? '—').replace('.', ',')}</b> (${a.saude}), perfil ${a.perfil}, ${a.regras.filter(g => /Não atende/.test(g.resultado)).length} regra(s) não atendida(s).</p>`;
        return h;
      },
      s: ['suite', 'calor', 'exportar_xer'] },
    { id: 'nivel_res', q: 'O que o nivelamento mudou?', p: ['resultado do nivelamento', 'o que o nivelamento fez', 'atividades adiadas pelo nivelamento', 'nivelado'],
      k: ['nivelado'],
      r: precisaCron(() => {
        const li = c.levInfo();
        if (!li) return `<p>O nivelamento está desligado. Ele adia atividades não iniciadas para que nenhum recurso passe do limite por dia.</p><p>${L('plan', 'level', 'Nivelar recursos')}</p>`;
        return `<p>O nivelamento adiou <b>${n0(li.atrasadas)}</b> atividades e levou o término de ${c.fmt(c.fromMin(li.finish0))} para ${c.fmt(termino())}.</p><p>Atividades adiadas mostram “Nivelamento” nas Propriedades. Para voltar, desligue no diálogo Nivelar recursos.</p>`;
      }), s: ['nivelar', 'histograma'] },

    // ---------- como fazer ----------
    { id: 'comecar', q: 'Por onde começo?', p: ['por onde comeco', 'primeiros passos', 'como comecar', 'como usar o programa', 'tutorial', 'passo a passo', 'iniciar um projeto novo', 'novo projeto'],
      k: ['comecar', 'tutorial', 'passos'],
      r: () => `<ol><li><b>Abra o cronograma</b> (XER ou XML do P6, XML do MS Project).</li><li><b>Abra os modelos</b> (FBX do Navisworks, IFC, glTF/OBJ, ou desenho 2D DXF/PDF). Também pode arrastar os arquivos para a tela.</li><li>As peças são ligadas às atividades pelas <b>regras de vínculo</b>; ajuste à mão arrastando peças para o Gantt.</li><li>Clique em <b>Reproduzir</b> para ver a obra no tempo.</li><li><b>Salve o projeto</b> (.p4d) para guardar vínculos, vistas e ajustes.</li></ol><p>${L('arquivo', 'openSched', 'Abrir cronograma')} · ${L('arquivo', 'openModels', 'Abrir modelos')}</p>`,
      s: ['abrir_modelo', 'abrir_cron', 'ligar', 'salvar'] },
    { id: 'montagem_peca', q: 'Como mostrar a montagem peça a peça dentro de uma atividade?', p: ['montagem peca a peca', 'sequencia de montagem', 'ordem de montagem', 'pecas aparecem todas juntas', 'mostrar peca por peca', 'construtibilidade detalhada', 'sequencia dentro da atividade', 'resource sequencing'],
      k: ['montagem', 'sequencia', 'peca', 'ordem'], aba: 'sim', cmd: 'play', abaTxt: 'Simulação',
      r: () => '<p>Em <b>Simulação › Opções › Montagem na atividade</b> escolha:</p><ul><li><b>todas as peças juntas</b>: todas as peças da atividade aparecem durante a atividade inteira (padrão);</li><li><b>peça a peça (Sequência)</b>: cada peça ocupa a sua fatia da duração, na ordem do atributo <b>Sequência</b> do modelo (por exemplo FV_4D - Sequencia no SketchUp ou uma propriedade do IFC/FBX). Peças com o mesmo número entram juntas; as sem número entram no fim, de baixo para cima;</li><li><b>peça a peça (de baixo para cima)</b>: a ordem sai da cota de cada peça, sem precisar de atributo.</li></ul><p>Vale para o planejado, a linha de base e os cenários P50/P80/P90. O realizado continua pela data real das atividades. A escolha é gravada no projeto.</p>' },
    { id: 'abrir_modelo', q: 'Como abrir um modelo 3D?', p: ['abrir modelo', 'importar modelo', 'importar fbx', 'importar ifc', 'abrir fbx', 'carregar modelo', 'navisworks', 'nwd', 'revit', 'formatos aceitos', 'abrir glb', 'abrir obj', 'abrir skp', 'importar skp', 'sketchup', '3d warehouse'],
      k: ['fbx', 'ifc', 'modelo', 'navisworks', 'nwd', 'revit', 'gltf', 'obj', 'skp', 'sketchup', 'warehouse'], aba: 'arquivo', cmd: 'openModels', abaTxt: 'Abrir modelos',
      r: () => '<p>Arquivo › <b>Abrir modelos</b>, ou arraste os arquivos para a Vista 3D. Formatos: <b>FBX</b> (exporte do Navisworks: Saída › FBX), <b>IFC</b>, <b>SketchUp (SKP)</b>, glTF/GLB e OBJ. NWD e RVT não são lidos direto: exporte em FBX ou IFC.</p><p>Pode abrir vários modelos de uma vez. Modelos pesados (centenas de MB) levam alguns segundos; a barra de status mostra o progresso.</p><p><b>SKP</b> (SketchUp 2013 até as versões atuais, inclusive modelos do 3D Warehouse): cada grupo ou componente de primeiro nível vira uma peça, com nome, definição, camada (tag) e atributos; um atributo TAG, DISCIPLINA ou TIPO é usado pelas regras de vínculo. O modelo entra como objeto: aparece ao lado da obra e pode ser movido, girado e escalado em Objetos.</p>',
      s: ['posicao_modelo', 'pesado', 'substituir'] },
    { id: 'abrir_cron', q: 'Como abrir o cronograma?', p: ['abrir cronograma', 'importar xer', 'importar cronograma', 'abrir p6', 'abrir msproject', 'abrir mpp', 'importar xml', 'formatos de cronograma'],
      k: ['xer', 'cronograma', 'mpp', 'p6', 'msproject'], aba: 'arquivo', cmd: 'openSched', abaTxt: 'Abrir cronograma',
      r: () => '<p>Arquivo › <b>Abrir cronograma</b>. Aceita <b>XER</b> e XML (PMXML) do Primavera P6 e <b>XML do MS Project</b>. Arquivo .mpp não é lido direto: no MS Project use Salvar como › XML.</p><p>O programa recalcula as datas com o próprio CPM (mesmo resultado do P6), usando a data de status e o avanço do arquivo.</p>',
      s: ['avanco', 'ligar', 'exportar_xer'] },
    { id: 'ligar', q: 'Como ligar peças a uma atividade?', p: ['associar modelo selecionado a atividade selecionada', 'botao direito', 'menu do botao direito', 'ligar pecas', 'como ligo pecas a uma atividade', 'como vinculo o modelo', 'vincular pecas', 'como vincular', 'associar modelo ao cronograma', 'link manual', 'arrastar peca para o gantt', 'ligar atividade', 'vincular atividade', 'desvincular'],
      k: ['ligar', 'ligo', 'vincular', 'vinculo', 'associar', 'link', 'desvincular'], aba: 'vinculo', cmd: 'link', abaTxt: 'Abrir Vínculo 4D',
      r: () => '<p>Quatro jeitos:</p><ul><li><b>Botão direito</b>: clique nas peças no modelo e na atividade no Gantt (em qualquer ordem), clique com o botão direito e escolha <b>Associar à atividade</b>.</li><li><b>Arrastar</b>: selecione peças na Vista 3D ou na aba Modelo e arraste até a atividade no Gantt.</li><li><b>Botão</b>: selecione a atividade no Gantt, depois as peças (Ctrl+clique soma), e clique em Vínculo 4D › Ligar seleção à atividade.</li><li><b>Regras</b>: ligam automaticamente por tag, disciplina, tipo ou qualquer propriedade.</li></ul><p>O vínculo manual vale mais que a regra. Desvincular tira a peça da atividade; Voltar à regra desfaz o manual.</p>',
      s: ['regras', 'semvinculo', 'dividir'] },
    { id: 'regras', q: 'Como criar regras de vínculo automático?', p: ['regras de vinculo', 'vinculo automatico', 'ligar automaticamente', 'regra por tag', 'regra por propriedade', 'appearance rules', 'auto matching'],
      k: ['regra', 'regras', 'automatico'], aba: 'vinculo', cmd: 'rules', abaTxt: 'Abrir Regras de vínculo',
      r: () => '<p>Vínculo 4D › <b>Regras de vínculo</b>. Cada regra compara uma propriedade da peça (tag, disciplina, tipo, CWP, qualquer Pset do IFC ou propriedade do FBX) com um campo da atividade (código, nome, código de atividade ou UDF do P6). A prévia mostra quantas peças vão ligar antes de salvar.</p><p>As regras rodam em ordem; a primeira que ligar a peça vale. Vínculos manuais sempre ganham.</p>',
      s: ['ligar', 'conciliar', 'semvinculo'] },
    { id: 'semvinculo', q: 'Como achar as peças sem vínculo?', p: ['pecas sem vinculo', 'pecas sem atividade', 'o que falta ligar', 'pecas soltas', 'nao ligadas', 'peca sem link'],
      k: ['semvinculo', 'soltas'], aba: 'vinculo', cmd: 'selUnlinked', abaTxt: 'Peças sem vínculo',
      r: () => '<p>Vínculo 4D › <b>Peças sem vínculo</b> seleciona todas as peças que não têm atividade. Depois é só arrastá-las para a atividade no Gantt. Em Simulação › Opções você escolhe se elas aparecem na cor original, em cinza transparente ou ocultas.</p>',
      s: ['ligar', 'vinculo_status'] },
    { id: 'dividir', q: 'Como dividir uma peça em partes?', p: ['dividir peca', 'partes construtivas', 'concretagem por etapas', 'dividir em lances', 'quebrar peca', 'juntar partes'],
      k: ['dividir', 'partes', 'lances', 'etapas'], aba: 'vinculo', cmd: 'split', abaTxt: 'Abrir Partes construtivas',
      r: () => '<p>Selecione a peça, escolha o número de partes e a direção (em altura, no comprimento ou na largura) e clique em Vínculo 4D › <b>Dividir em partes</b>. Cada parte vira uma peça própria que você liga à sua atividade. <b>Juntar partes</b> volta a uma peça só.</p>',
      s: ['ligar'] },
    { id: 'conciliar', q: 'O modelo mudou de revisão. Como manter os vínculos?', p: ['substituir modelo', 'nova revisao do modelo', 'atualizar modelo', 'conciliar vinculos', 'vinculos quebraram', 'reexportei o fbx', 'trocar modelo'],
      k: ['conciliar', 'substituir', 'revisao', 'atualizar'], aba: 'arquivo', cmd: 'replace', abaTxt: 'Substituir modelo',
      r: () => '<p>Use Arquivo › <b>Substituir modelo</b> e escolha o arquivo novo: os vínculos manuais são mantidos pela chave da peça (GUID; sem GUID, tag + nome). Depois abra Vínculo 4D › <b>Conciliar vínculos</b> para ver as peças que sumiram e aceitar as trocas sugeridas.</p><p>Para ver o que mudou entre as revisões, use Arquivo › Comparar revisões.</p>',
      s: ['revisoes', 'ligar'] },
    { id: 'revisoes', q: 'Como comparar duas revisões do modelo?', p: ['comparar revisoes', 'diferenca entre modelos', 'o que mudou no modelo', 'comparar modelos'],
      k: ['comparar', 'revisoes'], aba: 'arquivo', cmd: 'revTab', abaTxt: 'Comparar revisões',
      r: () => '<p>Abra as duas versões do modelo e use Arquivo › <b>Comparar revisões</b>. A lista mostra peças novas, removidas e alteradas (posição, tamanho ou propriedades), e você clica para ver cada uma.</p>', s: ['conciliar'] },
    { id: 'simular', q: 'Como reproduzir a simulação 4D?', p: ['reproduzir', 'simular', 'play', 'rodar a simulacao', 'ver a obra no tempo', 'animacao 4d', 'velocidade da simulacao', 'mudar a data'],
      k: ['reproduzir', 'simular', 'simulacao', 'play'], aba: 'sim', cmd: 'play', abaTxt: 'Reproduzir',
      r: () => '<p>Clique em <b>Reproduzir</b> (Início ou Simulação). A régua de tempo embaixo da Vista 3D mostra a data; arraste-a para ir a qualquer dia. Velocidade e “mostrar o que falta como fantasma” ficam em Simulação › Opções.</p>',
      s: ['cores', 'janelas', 'video'] },
    { id: 'janelas', q: 'Como comparar planejado e realizado em duas janelas?', p: ['duas janelas', 'comparar planejado e realizado', 'segunda janela 4d', 'previsto x realizado', 'vista 4d', 'janela 2', 'planejado x linha de base'],
      k: ['janela', 'janelas', 'realizado', 'previsto'], aba: 'plan', abaTxt: 'Abrir Vistas 4D',
      r: () => '<p>Em Planejamento › <b>Vistas 4D</b>, escolha o que a Janela 1 mostra e marque <b>Janela 2</b> para abrir a segunda, lado a lado, com a mesma câmera e a mesma data. Opções: planejado, linha de base, realizado (avanço até a data de status), planejado x linha de base e probabilístico P50/P80/P90.</p>',
      s: ['linhabase', 'avanco', 'riscos'] },
    { id: 'linhabase', q: 'Como gravar uma linha de base?', p: ['gravar linha de base', 'criar linha de base', 'baseline', 'linha de base', 'congelar o plano'],
      k: ['linhadebase', 'baseline'], aba: 'plan', cmd: 'saveBase', abaTxt: 'Gravar linha de base',
      r: () => '<p>Planejamento › <b>Gravar linha de base</b> guarda as datas atuais de todas as atividades com um nome. Escolha a linha ativa na lista ao lado. Com ela você vê atrasos nas Propriedades, no relatório e na vista 4D “planejado x linha de base”.</p>',
      s: ['atrasadas', 'janelas', 'cenario'] },
    { id: 'avanco', q: 'Como atualizar o avanço e a data de status?', p: ['data de status', 'atualizar avanco', 'informar avanco', 'percentual concluido', 'progresso', 'datas reais', 'realizado'],
      k: ['datadestatus', 'avanco', 'progresso', 'percentual'], aba: 'plan', abaTxt: 'Abrir Avanço',
      r: () => '<p>O avanço vem do cronograma (datas reais e % do P6). Para mudar aqui: clique na atividade e edite % e datas reais nas Propriedades. A <b>data de status</b> fica em Planejamento › Avanço: escolha a data e clique em Recalcular; “Usar a do arquivo” volta à original.</p><p>O CPM respeita a lógica retida, como o P6.</p>',
      s: ['janelas', 'termino'] },
    { id: 'duracao', q: 'Como mudar a duração de uma atividade?', p: ['mudar duracao', 'editar duracao', 'alterar prazo da atividade', 'aumentar duracao', 'reduzir duracao'],
      k: ['duracao'],
      r: () => '<p>Clique na atividade no Gantt e altere a duração nas Propriedades. O cronograma é recalculado na hora. A mudança fica guardada no projeto e vai junto ao exportar XER ou XML.</p>',
      s: ['logica', 'cenario', 'exportar_xer'] },
    { id: 'logica', q: 'Como editar predecessoras e criar atividades?', p: ['editar logica', 'predecessora', 'sucessora', 'criar atividade', 'nova atividade', 'excluir atividade', 'mudar ligacao', 'lag', 'defasagem', 'relacionamento'],
      k: ['logica', 'predecessora', 'sucessora', 'lag', 'defasagem', 'relacionamento'],
      r: () => '<p>Clique na atividade e abra <b>Propriedades › Lógica</b>: lá você muda nome, duração, calendário e tipo, adiciona ou remove predecessoras e sucessoras (tipo e defasagem), cria uma atividade nova depois desta ou exclui a atividade. “Desfazer tudo” volta ao arquivo original.</p><p>As mudanças ficam por cima do arquivo e são exportadas no XER.</p>',
      s: ['cenario', 'exportar_xer', 'atividade'] },
    { id: 'cenario', q: 'Como criar e comparar cenários?', p: ['criar cenario', 'comparar cenarios', 'what if', 'simular alternativa', 'cenario alternativo', 'e se'],
      k: ['cenario', 'cenarios', 'alternativa'], aba: 'plan', cmd: 'scNew', abaTxt: 'Novo cenário',
      r: () => '<p>Planejamento › <b>Novo cenário</b> cria uma cópia do plano atual; as mudanças de lógica e duração passam a valer só nele. Troque de cenário na lista “Cenário ativo”. <b>Comparar cenários</b> mostra o término e as atividades que mudaram, e “Comparar no 4D” abre as duas versões lado a lado.</p>',
      s: ['logica', 'janelas'] },
    { id: 'nivelar', q: 'Como nivelar recursos?', p: ['nivelar recursos', 'nivelamento', 'limite de recurso', 'superalocacao', 'recurso acima do limite'],
      k: ['nivelar', 'nivelamento', 'superalocacao'], aba: 'plan', cmd: 'level', abaTxt: 'Nivelar recursos',
      r: () => '<p>Planejamento › <b>Nivelar recursos</b>: informe o limite por dia útil de cada recurso e ligue o nivelamento. Atividades não iniciadas são adiadas (pela ordem de início e folga) até caberem nos limites. O histograma mostra o resultado.</p>',
      s: ['histograma', 'nivel_res'] },
    { id: 'histograma', q: 'Como ver o histograma de recursos?', p: ['histograma', 'recursos', 'mao de obra', 'curva de recursos', 'alocacao de recursos'],
      k: ['histograma', 'recurso', 'recursos'], aba: 'plan', cmd: 'histo', abaTxt: 'Histograma',
      r: () => '<p>Planejamento › <b>Histograma</b> mostra, no lugar do Gantt, a quantidade por período de cada recurso do cronograma (com curva acumulada). Escolha o recurso na lista à esquerda. Exportar CSV leva os números para o Excel.</p><p>Observação: o XER não grava a quantidade real de recurso; o realizado é estimado pelo % físico.</p>',
      s: ['nivelar', 'curvas'] },
    { id: 'riscos', q: 'Como trazer os riscos do FV Riscos?', p: ['importar riscos', 'fv riscos', 'trazer resultado probabilistico', 'monte carlo', 'importar p80'],
      k: ['fvriscos', 'risco', 'riscos', 'montecarlo'], aba: 'plan', cmd: 'riskOpen', abaTxt: 'Importar do FV Riscos',
      r: () => '<p>No FV Riscos: Relatório › <b>Exportar para o FV Planner 4D</b> (gera um arquivo .json). Aqui: Planejamento › <b>Importar do FV Riscos</b>. Depois escolha P50, P80 ou P90 numa janela 4D, veja a faixa P50–P90 no Gantt e a curva S com contingência.</p>',
      s: ['riscos_res', 'janelas'] },
    { id: 'orcamento', q: 'Como importar o orçamento (5D)?', p: ['importar orcamento', 'custos 5d', '5d', 'importar capex', 'curva abc', 'planilha de custos', 'ligar item a atividade', 'sinapi'],
      k: ['orcamento', 'capex', '5d', 'abc', 'sinapi'], aba: 'custos', cmd: 'budgetOpen', abaTxt: 'Importar orçamento',
      r: () => '<p>Custos 5D › <b>Importar orçamento</b> lê XLSX ou CSV (por exemplo a curva ABC do CAPEX: item, código da atividade, descrição, unidade, quantidade, total). Itens que trazem o código da atividade já entram ligados; os outros você liga em <b>Ligar item à atividade</b>. A quantidade pode vir da planilha ou do modelo (volume, área, comprimento, contagem).</p><p>O 5D aqui é simples de propósito: a análise de custos completa fica no FV CAPEX e no FV Custos.</p>',
      s: ['custo_res', 'curvas', 'quantitativos'] },
    { id: 'quantitativos', q: 'Como tirar quantitativos do modelo?', p: ['quantitativos', 'volume do modelo', 'area do modelo', 'levantamento de quantidades', 'qto', 'exportar quantitativos'],
      k: ['quantitativo', 'quantitativos', 'volume', 'area', 'qto'], aba: 'custos', cmd: 'qto', abaTxt: 'Quantitativos',
      r: () => '<p>Custos 5D › <b>Quantitativos</b> soma volume, área, comprimento e contagem das peças, por atividade ou por tag, a partir da geometria. Exportar quantitativos leva a tabela para o Excel. Em desenhos 2D, as áreas desenhadas também entram.</p>',
      s: ['orcamento'] },
    { id: 'curvas', q: 'Como ver a curva S financeira?', p: ['curva s', 'curva s financeira', 'custo no tempo', 'desembolso', 'fluxo de custo'],
      k: ['curvas', 'desembolso'], aba: 'custos', cmd: 'costCurve', abaTxt: 'Curva S financeira',
      r: () => '<p>Custos 5D › <b>Curva S financeira</b> mostra o custo por período e o acumulado, distribuindo o custo de cada atividade pelos dias de trabalho dela. Com o FV Riscos importado aparecem também as curvas P50/P80/P90.</p>',
      s: ['custo_res', 'orcamento'] },
    { id: 'perfis', q: 'Como mudar as cores da simulação (perfis de aparência)?', p: ['perfis de aparencia', 'mudar cores', 'aparencia', 'cor da atividade', 'demolicao', 'temporaria', 'crescimento', 'transparencia'],
      k: ['perfil', 'perfis', 'aparencia', 'demolicao', 'temporaria', 'crescimento'], aba: 'sim', cmd: 'look', abaTxt: 'Perfis de aparência',
      r: () => '<p>Simulação › <b>Perfis de aparência</b>: cada perfil define como a peça aparece antes, durante e depois da atividade (cor, transparência, transição suave e crescimento por plano de corte). Já vêm Construção, Demolição e Temporária; você pode criar outros e escolher o perfil de cada atividade.</p>',
      s: ['cores', 'video'] },
    { id: 'video', q: 'Como exportar o vídeo da simulação?', p: ['exportar video', 'gerar video', 'mp4', 'gravar animacao', 'filme da obra', 'roteiro da animacao', 'camera', 'pontos de camera', 'animacao'],
      k: ['video', 'mp4', 'roteiro', 'camera', 'filme'], aba: 'sim', cmd: 'animTab', abaTxt: 'Roteiro da animação',
      r: () => '<p>1. Simulação › <b>Roteiro da animação</b>: posicione a câmera e adicione pontos-chave na linha do tempo (câmera, data, legenda e transição em cada momento).<br>2. Simulação › <b>Exportar vídeo</b>: escolha resolução e duração; o vídeo MP4 segue o roteiro. Sem roteiro, usa a câmera atual.</p>',
      s: ['perfis', 'imagem'] },
    { id: 'imagem', q: 'Como exportar uma imagem da vista?', p: ['exportar imagem', 'print da tela', 'png', 'captura de tela', 'foto da vista'],
      k: ['imagem', 'png', 'print'], aba: 'vista', cmd: 'image', abaTxt: 'Exportar imagem',
      r: () => '<p>Vista 3D › <b>Exportar imagem</b> salva um PNG da Vista 3D na data atual, com a legenda.</p>', s: ['pontovista', 'relatorio'] },
    { id: 'relatorio', q: 'Como gerar relatório em PDF ou Excel?', p: ['relatorio', 'relatorio pdf', 'planilha excel', 'exportar excel', 'imprimir', 'relatorio de avanco'],
      k: ['relatorio', 'pdf', 'excel', 'xlsx', 'imprimir'], aba: 'arquivo', cmd: 'repPdf', abaTxt: 'Relatório PDF',
      r: () => '<p>Arquivo › <b>Relatório PDF</b>: vista 3D na data da simulação, indicadores (peças construídas, atividades, término, linha de base, custo, riscos) e listas de atividades em andamento, próximos 30 dias, atrasadas e caminho crítico.</p><p>Arquivo › <b>Planilha Excel</b>: abas Atividades, Peças e Orçamento.</p>',
      s: ['exportar_xer', 'imagem'] },
    { id: 'exportar_xer', q: 'Como levar as mudanças de volta para o P6 ou MS Project?', p: ['exportar xer', 'exportar para o p6', 'exportar msproject', 'salvar cronograma', 'devolver ao primavera', 'exportar cronograma', 'exportar xml'],
      k: ['exportar', 'p6', 'msproject'], aba: 'arquivo', cmd: 'expXer', abaTxt: 'Exportar XER (P6)',
      r: () => '<p>Arquivo › <b>Exportar XER (P6)</b> grava o cronograma com as mudanças feitas aqui (lógica, durações, nomes, calendários, avanço), a partir do XER original. Importe no P6 normalmente.</p><p>Arquivo › <b>Exportar para MS Project/P6</b> grava MS Project XML (o P6 também importa).</p>',
      s: ['logica', 'relatorio'] },
    { id: 'salvar', q: 'Como salvar o projeto?', p: ['salvar projeto', 'salvar', 'abrir projeto', 'p4d', 'onde ficam os dados', 'levar para outro computador', 'backup'],
      k: ['salvar', 'p4d', 'backup'], aba: 'arquivo', cmd: 'savePrj', abaTxt: 'Salvar projeto',
      r: () => '<p>Arquivo › <b>Salvar projeto</b> grava um arquivo .p4d com os caminhos dos modelos e do cronograma e tudo o que você fez aqui: vínculos, regras, perfis, linhas de base, cenários, orçamento, filtros, pontos de vista, roteiro do vídeo. Os modelos e o XER não vão dentro: guarde-os junto do .p4d.</p><p>Para abrir: Arquivo › Abrir projeto.</p>',
      s: ['privacidade'] },
    { id: 'posicao_modelo', q: 'O modelo abriu longe ou em outra coordenada. Como mover?', p: ['mover modelo', 'modelo longe', 'modelo nao aparece', 'outra coordenada', 'alinhar modelo', 'girar modelo', 'posicao do modelo', 'modelo fora do lugar', 'nao vejo o modelo'],
      k: ['coordenada', 'mover', 'alinhar', 'longe'], aba: 'objetos', cmd: 'moveModel', abaTxt: 'Abrir Posição do modelo',
      r: () => '<p>Selecione uma peça do modelo e use Objetos › <b>Posição do modelo</b>:</p><ul><li><b>Alinhar aos outros</b> leva o modelo para junto dos demais, no mesmo nível;</li><li><b>Mover modelo</b> mostra as setas para mover e girar o modelo inteiro (W mover, E girar);</li><li><b>Enquadrar modelo</b> leva a câmera até ele;</li><li><b>Posição original</b> desfaz.</li></ul><p>A posição fica salva no projeto. Se não acha o modelo, use Enquadrar tudo.</p>',
      s: ['abrir_modelo', 'objetos'] },
    { id: 'objetos', q: 'Como criar e mover objetos simples?', p: ['criar objeto', 'criar caixa', 'cilindro', 'esfera', 'cone', 'quadrado', 'circulo', 'mover objeto', 'rotacionar objeto', 'escalar objeto', 'guindaste', 'andaime', 'canteiro'],
      k: ['caixa', 'cilindro', 'esfera', 'cone', 'rotacionar', 'escalar', 'guindaste', 'canteiro'], aba: 'objetos', abaTxt: 'Abrir Objetos',
      r: () => '<p>Objetos › <b>Criar objeto</b>: caixa, cilindro, esfera, cone, quadrado ou círculo. Selecione-o e use Mover (W), Rotacionar (E) ou Escalar (R), arrastando as setas na tela; Delete exclui. Tamanho e cor ficam nas Propriedades.</p><p>Guindastes e equipamentos em glTF/GLB/OBJ entram por Abrir modelos; com <b>Caminho animado</b> eles se deslocam durante a atividade ligada.</p>',
      s: ['ligar', 'posicao_modelo'] },
    { id: 'navegar', q: 'Como girar, aproximar e navegar na vista 3D?', p: ['girar a vista', 'zoom', 'navegar', 'mouse', 'orbitar', 'aproximar', 'arrastar a vista', 'caminhar', 'primeira pessoa', 'teclas de atalho', 'atalhos'],
      k: ['zoom', 'navegar', 'orbitar', 'mouse', 'caminhar', 'atalho', 'atalhos'], aba: 'vista', abaTxt: 'Abrir Vista 3D',
      r: () => '<ul><li>Botão esquerdo arrasta: gira em torno do ponto do modelo que está sob a seta do mouse (bolinha rosa). Botão direito ou rodinha apertada: desloca. Girar a rodinha: aproxima de onde a seta aponta.</li><li>Clique seleciona; Ctrl+clique soma à seleção; Vista 3D › Enquadrar seleção leva a câmera até ela.</li><li>Vista 3D › Topo, Frente, Isométrica; Enquadrar tudo ou a seleção.</li><li><b>Caminhar</b>: W A S D andam, o mouse olha, com gravidade e colisão; Esc sai.</li><li>F1 abre este assistente; Ctrl+F1 recolhe a faixa de comandos.</li></ul>',
      s: ['corte', 'medir', 'filtros'] },
    { id: 'corte', q: 'Como cortar o modelo (caixa de corte)?', p: ['caixa de corte', 'cortar modelo', 'section box', 'secao', 'corte'],
      k: ['corte', 'cortar', 'secao'], aba: 'vista', cmd: 'clip', abaTxt: 'Caixa de corte',
      r: () => '<p>Vista 3D › <b>Caixa de corte</b> liga uma caixa ajustável; arraste os controles para cortar. <b>Cortar pela seleção</b> ajusta a caixa às peças selecionadas. Limpar corte desliga.</p>', s: ['isolar', 'medir'] },
    { id: 'excluir_pecas', q: 'Como excluir peças do modelo?', p: ['excluir pecas', 'apagar caminhao', 'limpar modelo', 'tirar lixo do modelo', 'deletar peca', 'restaurar peca excluida'],
      k: ['excluir', 'apagar', 'deletar', 'limpar', 'lixo', 'restaurar'], aba: 'vista', cmd: 'excluidas', abaTxt: 'Peças excluídas',
      r: () => '<p>Clique na peça (Shift + clique soma) e aperte <b>Delete</b>, ou botão direito › <b>Excluir</b>. Se o objeto é feito de várias peças, use antes botão direito › <b>Selecionar o conjunto</b>; repetir sobe mais um nível. Na aba Modelo dá para excluir uma pasta inteira.</p><p><b>Ctrl+Z</b> desfaz. A lista fica em Vista 3D › <b>Peças excluídas</b>, de onde dá para restaurar. O arquivo do modelo não muda: a exclusão fica no projeto (.p4d), então salve o projeto.</p>', s: ['isolar', 'abrir_modelo'] },
    { id: 'isolar', q: 'Como isolar ou ocultar peças?', p: ['isolar pecas', 'ocultar pecas', 'esconder', 'mostrar tudo', 'ver so a selecao'],
      k: ['isolar', 'ocultar', 'esconder'], aba: 'vista', cmd: 'isolate', abaTxt: 'Isolar',
      r: () => '<p>Selecione as peças e use Vista 3D › <b>Isolar</b> (só elas ficam visíveis) ou <b>Ocultar</b>. Mostrar tudo desfaz. Na aba Modelo (painel da direita) o olho de cada item também oculta.</p>', s: ['filtros', 'corte'] },
    { id: 'medir', q: 'Como medir distâncias?', p: ['medir', 'medir distancia', 'regua', 'unidade do modelo', 'cotas'],
      k: ['medir', 'meco', 'medida', 'medicao', 'distancia', 'unidade'], aba: 'vista', cmd: 'measure', abaTxt: 'Medir distância',
      r: () => '<p>Vista 3D › <b>Medir distância</b>: clique em dois pontos das peças. A unidade vem do arquivo; se o resultado parecer errado, troque “Unidade do modelo” (mm, cm, m, pé).</p>', s: ['corte'] },
    { id: 'filtros', q: 'Como filtrar atividades e peças?', p: ['filtrar', 'filtro', 'filtros personalizados', 'filtrar atividades', 'filtrar pecas', 'filtro 3d', 'buscar atividade', 'procurar'],
      k: ['filtro', 'filtrar', 'filtros', 'buscar', 'procurar'], aba: 'filtros', abaTxt: 'Abrir Filtros',
      r: () => '<p>Aba <b>Filtros</b>: escolha um filtro pronto ou personalizado de atividades (Gantt; pode valer também no 3D) e de peças 3D (mostrar só as que atendem, ocultar ou esmaecer as outras). Gerenciar filtros cria filtros com várias condições sobre qualquer campo. A caixa de busca do Gantt procura por código ou nome.</p>',
      s: ['colunas', 'corprop'] },
    { id: 'colunas', q: 'Como escolher as colunas do Gantt?', p: ['colunas', 'colunas do gantt', 'adicionar coluna', 'mostrar folga no gantt', 'campos do gantt'],
      k: ['coluna', 'colunas'], aba: 'filtros', cmd: 'colunas', abaTxt: 'Colunas',
      r: () => '<p>Filtros › <b>Colunas</b>: escolha e ordene as colunas (datas, durações, folga, % concluído, linha de base, recursos, custo, códigos de atividade e UDFs do P6…). Arraste a borda do cabeçalho para mudar a largura.</p>', s: ['filtros', 'escala'] },
    { id: 'escala', q: 'Como mudar a escala do Gantt?', p: ['zoom do gantt', 'escala do gantt', 'ver o cronograma todo', 'aproximar gantt', 'expandir eap', 'ver tudo no gantt'],
      k: ['gantt', 'escala', 'eap'], aba: 'exibir', abaTxt: 'Abrir Exibir',
      r: () => '<p>Exibir › <b>Escala do Gantt</b>: Aproximar, Afastar, Tudo e Ir para a data. Clique no triângulo da EAP para abrir ou fechar níveis. “Só atividades com peças” esconde as que não têm modelo; desmarcado, o cronograma aparece inteiro.</p>', s: ['colunas'] },
    { id: 'corprop', q: 'Como colorir peças por propriedade?', p: ['cor por propriedade', 'colorir por disciplina', 'colorir por cwp', 'colorir por fornecedor', 'appearance profiler'],
      k: ['corprop', 'colorir'], aba: 'filtros', cmd: 'cprof', abaTxt: 'Cor por propriedade',
      r: () => '<p>Filtros › <b>Cor por propriedade</b>: escolha uma propriedade (disciplina, CWP, tipo, status de suprimento do Excel…) e cada valor ganha uma cor, com legenda. Também dá para usar regras com condições. Ligar/desligar cores alterna com as cores do 4D.</p>', s: ['excel', 'filtros'] },
    { id: 'excel', q: 'Como trazer dados do Excel para as peças?', p: ['dados do excel', 'importar planilha para as pecas', 'status de suprimento', 'dados externos', 'juntar planilha por tag'],
      k: ['excel', 'suprimento', 'externos'], aba: 'arquivo', cmd: 'extData', abaTxt: 'Dados do Excel',
      r: () => '<p>Arquivo › <b>Dados do Excel</b>: escolha a planilha e a coluna-chave (tag, GUID ou nome da peça). As colunas viram propriedades das peças: aparecem nas Propriedades e servem para filtros, cor por propriedade e regras de vínculo.</p>', s: ['corprop', 'regras'] },
    { id: 'interferencias', q: 'Como verificar interferências (clash)?', p: ['clash', 'verificar interferencias', 'clash detective', 'conflito entre pecas', 'colisao', 'folga minima', 'espaco tempo'],
      k: ['interferencia', 'colisao', 'conflito'], aba: 'sim', cmd: 'clashTab', abaTxt: 'Interferências (Clash)',
      r: () => '<p>Simulação › <b>Interferências (Clash)</b>: crie um teste escolhendo dois conjuntos de peças (por exemplo Estrutura × Civil) e o tipo: <b>rígido</b> (peças se cruzam), <b>folga mínima</b> ou <b>espaço-tempo</b> (temporários × peças presentes na mesma época). Cada resultado tem status (novo, ativo, revisado, aprovado, resolvido) e enquadra as peças ao clicar.</p><p>Dica: use conjuntos por disciplina; aço × aço gera milhares de toques normais.</p>',
      s: ['interf_res', 'pontovista'] },
    { id: 'pontovista', q: 'Como salvar pontos de vista e fazer marcações?', p: ['ponto de vista', 'salvar vista', 'marcacao', 'comentario', 'redline', 'anotacao'],
      k: ['pontovista', 'marcacao', 'comentario', 'redline'], aba: 'vista', cmd: 'vpSave', abaTxt: 'Salvar ponto de vista',
      r: () => '<p>Vista 3D › <b>Salvar ponto de vista</b> guarda a câmera e a data da simulação. <b>Marcação</b> desenha à mão, setas, nuvens e texto sobre a vista. Em <b>Pontos de vista</b> você abre, comenta e exporta todos em PDF.</p>', s: ['imagem', 'relatorio'] },
    { id: 'desenho2d', q: 'Como fazer 4D com desenho 2D (DXF ou PDF)?', p: ['desenho 2d', 'planta 2d', 'importar dxf', 'importar pdf', 'quase 4d', 'dwg', 'planta baixa', 'calibrar escala', 'desenhar area'],
      k: ['2d', 'dxf', 'dwg', 'planta', 'calibrar'], aba: 'arquivo', cmd: 'open2d', abaTxt: 'Desenho 2D',
      r: () => '<p>Arquivo › <b>Desenho 2D</b> abre DXF, PDF, PNG ou JPG. No DXF, blocos com atributos TAG, DISCIPLINA e TIPO ligam pelas regras como peças do modelo. No PDF/imagem, use Vista 3D › <b>Calibrar escala</b> (clique dois pontos de medida conhecida) e <b>Desenhar área</b> para criar regiões que você liga às atividades. DWG não é lido: salve como DXF.</p>',
      s: ['ligar', 'quantitativos'] },
    { id: 'sequencia', q: 'Como verificar a sequência construtiva?', p: ['construtibilidade', 'verificar sequencia', 'sequencia construtiva', 'estrutura antes da fundacao', 'peca apoiada', 'sequencia impossivel', 'ordem de montagem', 'erros de sequencia', 'problemas de sequencia'],
      k: ['construtibilidade', 'sequencia', 'apoio', 'apoiada', 'montagem'], aba: 'sim', cmd: 'seqTab', abaTxt: 'Sequência construtiva',
      r: () => {
        let h = '<p>Simulação › <b>Sequência construtiva</b>. O programa procura, pela geometria, peças apoiadas sobre outras (estrutura sobre fundação, equipamento sobre suporte) e confere se a atividade da peça de cima só começa depois que a da peça de apoio termina. Cada problema mostra quantos dias de conflito, as duas atividades e a ligação que existe hoje.</p><p><b>Criar ligação TI</b> adiciona a predecessora término-início que falta e recalcula o cronograma; <b>Ignorar</b> tira da lista um caso aceito (por exemplo, montagem que pode começar com a fundação parcial).</p>';
        const r = c.seqRes?.();
        if (r) { const ab = r.grupos.filter(g => !c.seqIgn().has(g.k)); h += `<p>Última verificação: <b>${ab.length}</b> problema(s) em ${r.pecas} peças${ab[0] ? `; o pior: ${esc(ab[0].cima)} começa ${Math.round(ab[0].dias)} dias antes de ${esc(ab[0].apoio)} terminar` : ''}.</p>`; }
        return h;
      }, s: ['logica', 'interferencias', 'critico'] },
    { id: 'calor', q: 'Como ver mapas de calor no modelo?', p: ['mapa de calor', 'heatmap', 'pintar o modelo por folga', 'pintar por atraso', 'colorir por risco', 'ver no modelo onde esta atrasado', 'onde esta o problema na obra', 'colorir por custo', 'colorir por avanco'],
      k: ['calor', 'heatmap', 'pintar'], aba: 'filtros', abaTxt: 'Abrir Filtros › Mapa de calor',
      r: () => '<p>Filtros › <b>Mapa de calor</b>: escolha o que pintar no modelo. Cada peça pega a cor da atividade dela:</p><ul><li><b>Folga total</b>: vermelho = caminho crítico, verde = muita folga;</li><li><b>Atraso x linha de base</b>: verde no prazo, amarelo a vinho conforme os dias de atraso, azul adiantada;</li><li><b>Risco</b>: dias entre o P80 do FV Riscos e a data planejada;</li><li><b>Custo da atividade</b>: cinco faixas do mais barato ao mais caro;</li><li><b>% concluído</b> e <b>Dias até começar</b> (a partir da data da simulação).</li></ul><p>A legenda mostra quantas peças há em cada faixa. Peças sem atividade ficam cinza. Escolha “(desligado)” para voltar às cores do 4D.</p>',
      s: ['folga', 'atrasadas', 'riscos_res'] },
    { id: 'suite', q: 'Como trocar dados com os outros programas FV?', p: ['suite fv', 'integrar com fv custos', 'integracao', 'enviar para o fv custos', 'importar cpi', 'importar spi', 'fv capex', 'schedule analyzer', 'enviar linha de base', 'outros programas da future vision', 'ambiente integrado'],
      k: ['suite', 'integracao', 'integrar', 'cpi', 'spi', 'capex', 'analyzer'], aba: 'suite', abaTxt: 'Abrir Suíte FV',
      r: () => '<p>A aba <b>Suíte FV</b> liga o 4D aos outros programas da Future Vision:</p><ul><li><b>FV Riscos</b>: importa P50/P80/P90 e CAPEX com contingência; envia o cronograma em XER.</li><li><b>FV Custos</b>: <b>Enviar linha de base</b> (atividades com orçamento e datas, abre em Linha de base › Importar linha de base), <b>Enviar avanço</b> (id;% na data de status, para 1 · Importar avanço) e <b>Importar CPI/SPI</b> (o “resultado por atividade” do FV Custos). CPI e SPI aparecem nas Propriedades e viram mapa de calor no modelo.</li><li><b>FV CAPEX</b>: importa a planilha do CAPEX e envia o <b>desembolso mensal</b> de cada item pelas datas do cronograma, para alinhar os pacotes e o escalation.</li><li><b>Schedule Analyzer</b>: envie o XER com as mudanças feitas aqui.</li></ul>',
      s: ['calor', 'riscos', 'orcamento'] },
    { id: 'medir_avanco', q: 'Como medir o avanço físico pelo modelo?', p: ['avanco pelo modelo', 'medir avanco no modelo', 'marcar pecas construidas', 'percentual fisico pelo modelo', 'medicao por peca', 'atualizar avanco clicando nas pecas', 'marcar construida'],
      k: ['medir', 'medicao', 'construida', 'construidas', 'fisico'], aba: 'plan', cmd: 'med100', abaTxt: 'Marcar construídas',
      r: () => '<p>Em Planejamento › <b>Avanço pelo modelo</b>: selecione as peças construídas no 3D (Ctrl+clique soma) e clique em <b>Marcar construídas</b>, ou informe um % e clique em Marcar. O botão direito na peça também tem “Marcar como construída”. A data da medição é a data de status.</p><p><b>Aplicar ao cronograma</b> calcula o % físico de cada atividade pela média das peças, com peso pelo volume (peça não medida conta 0%), grava as datas reais e recalcula as datas. Depois exporte o XER para o P6 ou o avanço para o FV Custos. O mapa de calor “Avanço medido por peça” mostra o que já foi medido.</p>',
      s: ['avanco', 'suite', 'exportar_xer'] },
    { id: 'book', q: 'Como gerar o book mensal de avanço?', p: ['book mensal', 'book de avanco', 'relatorio mensal', 'relatorio do mes', 'relatorio para o cliente', 'relatorio gerencial', 'fechamento do mes'],
      k: ['book', 'mensal', 'mes', 'gerencial', 'fechamento'], aba: 'arquivo', cmd: 'book', abaTxt: 'Book mensal',
      r: () => '<p>Arquivo › <b>Book mensal</b> monta um PDF de 3 páginas na data de status: indicadores (avanço físico planejado x realizado, término previsto, atrasadas, custo realizado, risco P80) com a variação contra o mês anterior, curva S de avanço físico (peso pelo custo, ou pela duração sem orçamento), três imagens 4D (planejado na linha de base, realizado e o próximo mês) e as listas de atenção (atrasadas, caminho crítico, próximos 30 dias, problemas de sequência, pior CPI do FV Custos).</p><p>Cada book fica guardado no histórico do projeto (.p4d); no mês seguinte a curva realizada e as variações usam esse histórico. Atualize a data de status e o avanço antes de gerar.</p>',
      s: ['relatorio', 'medir_avanco', 'suite'] },
    { id: 'ar', q: 'Como exportar o modelo para realidade aumentada (FV AR)?', p: ['realidade aumentada', 'fv ar', 'exportar para ar', 'exportar glb', 'exportar gltf', 'usdz', 'modelo no celular', 'abrir no celular', 'ver na obra', 'exportar modelo 3d', 'exportar construido'],
      k: ['ar', 'glb', 'gltf', 'usdz', 'aumentada', 'celular', 'tablet'], aba: 'arquivo', cmd: 'arExp', abaTxt: 'Exportar para FV AR',
      r: () => '<p>Arquivo › <b>Exportar para FV AR</b> (também em Vista 3D e, já com as cores do mapa de calor, em Filtros › <b>Mapa de calor para FV AR</b>) gera um modelo 3D para o FV AR e outros apps de realidade aumentada.</p><ul><li><b>O que exportar</b>: só o que já está construído (pela simulação na data atual ou pelo avanço medido peça a peça), o modelo inteiro ou exatamente o que está na tela.</li><li><b>Cores</b>: originais, uma cor por situação (construída, em execução, não iniciada transparente), de um mapa de calor (folga, atraso, risco, custo, avanço…) ou como estão na tela.</li><li><b>Formato</b>: GLB compactado com Draco (padrão, lido pelo FV AR) ou USDZ (iPhone/iPad).</li></ul><p>O arquivo vai em metros, centrado com a base no chão, e cada peça leva seus dados (tag, atividade, datas, % de avanço, situação, valor do mapa de calor, custo do FV Custos: orçado, real, valor agregado, CPI e SPI, e risco do FV Riscos: término P80 e atraso) para o app mostrar ao tocar nela. O arquivo leva também a curva S física e a curva financeira, semanais, com o previsto e o real até a data de status. Modelos muito pesados: isole uma área e exporte o que está na tela.</p>',
      s: ['calor', 'medir_avanco', 'pesado'] },
    { id: 'pecas_modelo', q: 'Como escolher o que vira peça ao importar o modelo?', p: ['modelo quebrado', 'pecas demais', 'muitas pecas', 'nivel da arvore', 'arvore do arquivo', 'agrupar pecas', 'juntar pecas', 'importar sem arvore', 'uma peca so', 'pecas do modelo'],
      k: ['nivel', 'arvore', 'agrupar', 'quebrado', 'pecas'], aba: 'arquivo', cmd: 'pecasModelo', abaTxt: 'Arquivo › Peças do modelo',
      r: () => '<p>Ao abrir um modelo FBX, o programa pergunta <b>como montar as peças</b> (a peça é o que se liga ao cronograma e aparece na árvore):</p><ul><li><b>Automático</b>: pelas propriedades (tag, GUID) ou pelos nomes do arquivo, como sempre.</li><li><b>Árvore do arquivo até o nível N</b>: cada item do nível N vira uma peça com tudo o que está abaixo dele, e a árvore de peças mostra os níveis acima como pastas. A tabela mostra quantas peças cada nível dá e exemplos de nomes; clique num nível para escolher.</li><li><b>Árvore completa</b>: cada objeto do arquivo vira uma peça.</li><li><b>Sem árvore</b>: o arquivo inteiro vira uma peça só (bom para terreno, canteiro e modelos de referência).</li></ul><p>Para mudar depois: Arquivo › <b>Peças do modelo</b> (selecione antes uma peça do modelo, se houver vários abertos). A escolha fica salva no projeto. Vínculos manuais feitos com outra montagem podem ficar sem peça: confira em Conciliar vínculos.</p>',
      s: ['abrir_modelo', 'pesado'] },
    { id: 'pesado', q: 'O programa aguenta modelos pesados?', p: ['modelo pesado', 'modelo grande', 'lento', 'travando', 'desempenho', 'placa de video', 'desenho rapido', 'demora para abrir'],
      k: ['pesado', 'lento', 'travando', 'desempenho', 'performance'], aba: 'sim', abaTxt: 'Abrir Simulação › Opções',
      r: () => '<p>Sim. Testado com 6 modelos e 5,7 milhões de triângulos e com cronograma de 29 mil atividades. O <b>Desenho rápido</b> (Simulação › Opções) agrupa milhares de peças em poucas chamadas da placa de vídeo; deixe ligado. Abrir um FBX de 100–300 MB leva de 10 a 30 s.</p><p>Se a vista 3D aparecer com defeito, desligue o Desenho rápido. Um computador com placa de vídeo dedicada ajuda bastante.</p>',
      s: ['abrir_modelo', 'isolar'] },
    { id: 'contato', q: 'Como falar com a Future Vision?', p: ['contato', 'suporte', 'falar com voces', 'telefone', 'whatsapp', 'email', 'quem fez o programa', 'future vision', 'treinamento', 'licenca', 'comprar'],
      k: ['contato', 'suporte', 'whatsapp', 'licenca', 'comprar'], aba: 'ajuda', cmd: 'about', abaTxt: 'Sobre',
      r: () => '<p>O FV Planner 4D é da <b>Future Vision Project Control</b>, consultoria em project controls que também desenvolve o FV Riscos, FV CAPEX e FV Custos, e oferece treinamentos.</p><p>WhatsApp <a href="https://wa.me/5521988613314" target="_blank" rel="noopener">(21) 98861-3314</a> · <a href="mailto:contatofuturevision@gmail.com">contatofuturevision@gmail.com</a></p>' },
  ];
  const LISTA = ['status', 'termino', 'critico', 'sequencia', 'calor', 'suite', 'medir_avanco', 'book', 'corrente', 'schedule_analyzer', 'atrasadas', 'atividade', 'selecao', 'cores', 'custo_res', 'riscos_res', 'comecar', 'ligar', 'regras', 'simular', 'janelas', 'video', 'ar', 'logica', 'posicao_modelo', 'interferencias', 'relatorio', 'salvar'];
  base.push({ id: 'q_lista', q: 'Quais perguntas posso fazer?', p: ['quais perguntas posso fazer', 'perguntas frequentes', 'o que posso perguntar', 'lista de perguntas', 'menu', 'opcoes'],
    k: ['perguntas', 'frequentes'], r: () => `<p>As perguntas mais comuns. Clique em uma:</p><div class="asLista">${LISTA.map(id => base.find(e => e.id === id)).map(e => `<button type="button" class="asChip" data-id="${e.id}" data-q="${esc(e.q)}">${esc(e.q)}</button>`).join('')}</div>` });
  return base;
}
