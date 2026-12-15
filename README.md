# FV Planner 4D

Programa de planejamento 4D/5D de obras: abre modelos 3D (FBX do Navisworks, depois IFC) e cronogramas (Primavera P6 XER, MS Project XML), vincula as peças às atividades e simula a construção no tempo. Roda inteiro no computador do usuário, sem servidor.

## Estado atual (fase 1, MVP 4D)

- Leitura de FBX binário com propriedades do Navisworks (`src/fbxmeta.js`) e geometria via three.js.
- Leitura de XER (`src/xer.js`), XML do P6 / PMXML (`src/pmxml.js`, mesmo resultado do XER no CPM: 1635/1635 datas no PN01) e MS Project XML (`src/mspdi.js`).
- Revisões do modelo: identidade da peça sem o nome do arquivo (GUID; sem GUID, tag + nome + caminho na árvore), comando *Arquivo › Substituir modelo* e *Vínculo 4D › Conciliar vínculos* (peças novas/removidas, vínculos manuais sem peça com sugestão pela mesma tag e nome).
- Desempenho: materiais iguais compartilhados (FBX do 1300: 8142 → 11) e desenho só quando algo muda (parado = 0 quadros).
- Vínculo automático (`src/link.js`): EAP do P6 (área > subárea > tag > disciplina), tipo da peça escolhe a atividade, "Elevação NN" dividida por faixa de altura; regra geral pelo código da atividade.
- Gantt pela EAP, simulação no tempo, vínculo manual guardado por GUID.
- Ferramentas 3D (aba *Vista 3D*): árvore de peças (arquivo › disciplina › tag) com busca e olho para ocultar, isolar/ocultar/mostrar tudo (teclas I e H), caixa de corte e "cortar pela seleção", medição de distância (unidade lida do FBX: `UnitScaleFactor`; IFC em metros), vistas topo/frente/isométrica, exportar imagem PNG.
- Regras de vínculo configuráveis (aba *Vínculo 4D* › *Regras de vínculo*, `src/rules.js`): propriedade da peça (ou "Tag da peça") × campo da atividade (código, nome, EAP, códigos de atividade e campos UDF do P6), com recorte por expressão regular, filtro de peças e prévia. A regra do PN01 virou regra pronta que pode ser desligada. Regras ficam no `.p4d` (`regras`).
- Peças sem tag no FBX também entram (ancestral mais próximo com propriedades) e podem ser ligadas por regra ou à mão; arrastar peças da aba *Modelo* até uma atividade do Gantt faz o vínculo manual.
- Perfis de aparência por atividade (Construção, Demolição, Temporária) com cores ajustáveis; ficam salvos no projeto `.p4d` (`perfis`, `aparencia`, `ocultas`).

## Fase 2 (planejamento completo)

- Avanço físico: datas reais e % concluído do arquivo (XER, PMXML, MSPDI) ou editados em Propriedades; CPM em lógica retida a partir da data de status (aba *Planejamento*).
- Linhas de base gravadas no projeto (`linhasDeBase`), barra cinza no Gantt; 4D pela linha de base ou comparando (azul-claro adiantado, vermelho atrasado).
- Conferido com XER do P6 com avanço (PN01, data 30/10/2026): 1635/1635 datas iguais. Predecessora concluída vale até a data de status (a defasagem conta das datas reais).
- Recursos (v0.8): lê recursos e atribuições do XER (RSRC/TASKRSRC), PMXML e MSPDI. Aba *Histograma de recursos* ao lado do Gantt: semana ou mês, realizado x previsto, curva S, linha de base, filtro (todas, com peças, seleção do Gantt) e exportação CSV para Excel (`src/histo.js`). Quantidade real: a do arquivo, ou planejada × % físico.

## Fase 3 (custos 5D)

- v0.9: quantitativos tirados da geometria (volume de sólidos fechados, área de superfície, maior dimensão, contagem) por peça, atividade, disciplina, tipo, tag ou arquivo, com CSV (`src/qto.js`).
- Orçamento importado de planilha XLSX ou CSV, sem biblioteca externa (`src/sheet.js`); reconhece Item, Código, Descrição, Unidade, Quantidade, Preço unitário, Total e Atividade (`src/budget.js`). Item ligado a uma atividade pode tirar a quantidade do modelo. Custo por atividade vira o recurso "Custo do orçamento" no histograma (curva S financeira) e o quadro da simulação mostra o custo realizado até a data. Guardado no projeto (`orcamento`).

- v0.10: perfis de aparência editáveis (`src/profiles.js`): antes / durante / depois, cor, transparência, mudança de cor e de transparência ao longo da atividade e crescimento da peça numa direção (plano de corte local). Perfis guardados no projeto (`perfisDef`). Importa a curva ABC e a planilha de CAPEX (escolhe a aba com melhor cabeçalho; total em R$ manda). O orçamento detalhado fica no FV CAPEX / FV Custos: aqui só custo por atividade, curva S e custo na simulação.

## Fase 4 (extras 4D)

- v0.11: objetos de canteiro em glTF/GLB e OBJ (cada nó de primeiro nível vira uma peça; escala do primeiro modelo aberto), Posicionar por clique e Girar 90° (Vista 3D), posições salvas no projeto (`posicoes`). Conflitos espaço-tempo (`src/clash.js`, aba Conflitos): temporários × peças presentes e frentes de trabalho simultâneas no mesmo espaço, pelas caixas das peças, com folga em metros. No 1300: 1 conflito real (C-65 concreto × M-10 estrutura, jul–set/2027), 51 ms.

- v0.12: caminho animado dos objetos de canteiro (Vista 3D › Pontos do caminho; o objeto anda pelos pontos e gira o ângulo pedido durante a atividade ligada a ele; `posicoes[].caminho/giro`). Partes construtivas (Vínculo 4D › Dividir em partes): divide a peça em N partes iguais na altura, comprimento ou largura, por planos de corte; cada parte tem chave própria (`GUID#k`) e liga a outra atividade; quantitativos divididos por N; divisões salvas no projeto (`divisoes`) e reaplicadas ao abrir o modelo; Juntar partes desfaz.

- v0.13: relatórios (Arquivo › Relatórios e exportação): PDF de situação 4D gerado sem biblioteca (`src/pdfw.js`: vista 3D na data, indicadores, em andamento, próximos 30 dias, atrasadas x linha de base, caminho crítico) e planilha XLSX (`src/xlsxw.js`: Atividades, Peças, Orçamento). Exportar cronograma em MS Project XML (`src/mspdiw.js`; EAP como resumos, vínculos, avanço, linha de base, código e nº de peças em Texto1/Número1; conferido no MPXJ: 1635 atividades e 4767 vínculos). Arquivo .mpp: mensagem para salvar como XML no MS Project. Corrigido: o campo "Giro durante" da v0.12 registrava o evento a cada quadro.
- v0.14: duas janelas 4D lado a lado (Planejamento › Vistas 4D), cada uma mostrando planejado, linha de base, realizado (datas reais e % físico até a data de status), planejado x linha de base ou probabilístico P50/P80/P90. Cronograma probabilístico: importa o JSON `fv-riscos-resultado` exportado pelo FV Riscos (datas P50/P80/P90 por atividade e CAPEX com contingência por item); faixa P50–P90 do término no Gantt; recursos "Custo com contingência P50/P80/P90" no histograma (fator do item do CAPEX pelo prefixo do item do orçamento, senão o fator global); planilhas Probabilístico e CAPEX com contingência no XLSX e indicador de risco no PDF; o resultado vai no .p4d ("riscos").
- v0.15: roteiro da animação (Simulação › Roteiro da animação, aba Animação), no estilo do Synchro: quadros-chave no tempo do vídeo com câmera, data da obra, transição (suave, linear, corte seco) e legenda; câmera interpolada em coordenadas esféricas em torno do alvo (`src/anim.js`); dois quadros com a mesma data = pausa da obra com a câmera andando; linha do tempo com arrastar e clicar; pré-visualização na vista 3D; Exportar vídeo segue o roteiro; salvo no .p4d ("animacao").
- v0.16: aba Objetos: criar caixa, cilindro, esfera, cone, quadrado e círculo (medidas em metros, nome e cor no painel "Objeto criado"; quadrado e círculo com área exata e volume zero), mover, rotacionar e escalar com as setas na tela (TransformControls do three.js; teclas W, E, R, Delete e Esc) para objetos criados e de canteiro; posição, rotação nos 3 eixos e escala salvas (posicoes: rx, rz, s); objetos criados ligam a atividades como qualquer peça e ficam no .p4d ("objetosCriados").
- v0.17: faixa de comandos recolhível (botão Recolher/Fixar, Ctrl+F1 ou duplo clique na aba; recolhida mostra só os nomes e abre ao passar o mouse), logo menor no topo, ícones menores; colunas do Gantt no estilo Synchro (src/fields.js: folga livre, % concluído, situação, início/término real, linha de base e variação, crítica, tipo, calendário, predecessoras, sucessoras, EAP, custo, P50/P80/P90, perfil e códigos de atividade do XER; escolher, ordenar, largura arrastando o título; .p4d "colunas"); aba Filtros: filtros prontos e personalizados de atividades (Gantt, opcionalmente também no 3D) e de peças (mostrar só, ocultar ou esmaecer as outras; selecionar), condições campo + operador + valor com E/OU, datas relativas (data, hoje+30); .p4d "filtros" e "filtrosAtivos".
- v0.18: recursos do Navisworks. Cor por propriedade (Filtros › Cor por propriedade, como o Appearance Profiler: por valor de qualquer propriedade ou por filtros 3D, legenda na vista, .p4d "corPorPropriedade"); testes de interferência (aba Interferências, como o Clash Detective: rígido e folga mínima pelos triângulos com three-mesh-bvh (MIT), conjuntos A e B por arquivo ou filtro 3D, regras para ignorar pares, status novo/ativo/revisado/aprovado/resolvido mantidos entre execuções, comentários, agrupar por atividade, vista A vermelho × B verde, data em que aparece na obra, relatório PDF com imagem por interferência e Excel; os conflitos espaço-tempo viraram tipos de teste; .p4d "testesInterferencia").
- v0.19: pontos de vista com marcação e comentários (como Viewpoints/Redlines do Navisworks): salvar a vista (câmera, data da simulação, modo, peças ocultas/isoladas), marcação por cima (livre, seta, retângulo, nuvem de revisão, texto, cor, desfazer), comentários com autor e data, aba Pontos de vista com miniaturas, relatório PDF com a imagem e os comentários; .p4d "pontosDeVista".
- v0.20: comparar revisões do modelo (aba Revisões, como o Compare do Navisworks): abre a nova versão do FBX/IFC ao lado, casa as peças pela chave (GUID ou tag+nome+caminho), pinta nova/removida/geometria mudou (deslocamento em m)/só propriedades (quais mudaram), lista com filtro por situação, Excel; depois usa a revisão (substitui mantendo vínculos e abre a conciliação) ou descarta.
- v0.21: caminhar pelo modelo (Vista 3D › Caminhar, como o Walk do Navisworks): primeira pessoa a 1,70 m, W A S D/setas, arrastar para olhar, Shift corre, gravidade (cai até o piso, sobe degraus), colisão (raios no joelho e no peito), boneco de capacete em terceira pessoa, velocidades; raios acelerados com BVH (three-mesh-bvh).
- v0.22: dados externos do Excel/CSV ligados às peças por tag, GUID, nome ou propriedade (Arquivo › Dados do Excel, como o Data Tools do Navisworks); colunas viram propriedades usáveis em filtros, cores, regras e interferências; Propriedades mostra dados externos e todas as propriedades do modelo; .p4d "dadosExternos".
- v0.23: desenho rápido para modelos grandes (src/batch.js, BatchedMesh do three.js): as peças de cada modelo são desenhadas em poucas chamadas da placa de vídeo (4 FBX do PN01: 10.706 → 10 chamadas por quadro; 6 modelos/5,7 mi triângulos: 29.662 → 16), imagem idêntica; opção Simulação › Desenho rápido. Teste de carga: cronograma de 29.430 atividades abre em 1,5 s, CPM em 0,9 s.
- v0.24: 4D em 2D (Arquivo › Desenho 2D): DXF ASCII com leitor próprio (src/plan2d.js: blocos com atributos TAG/DISCIPLINA/TIPO, polilinhas com arcos, círculos, arcos, elipses, splines, hachuras com furos, sólidos; linhas soltas por layer; coordenadas UTM centralizadas; unidade do $INSUNITS), PDF (1ª página, pdf.js Apache-2.0) e PNG/JPG como fundo com escala 1:N; Vista 3D › Desenho 2D: vista de topo, desenhar áreas (frentes de serviço), calibrar escala por 2 pontos, lista para renomear/excluir áreas; peças planas ligam às atividades por regra ou à mão e seguem os perfis de aparência; .p4d "desenhos2d".
- v0.25: editar a lógica do cronograma (Propriedades da atividade › Lógica): nome, duração, calendário, tipo (nas novas), predecessoras e sucessoras com tipo TI/II/TT/IT e defasagem, nova atividade depois desta ou na EAP, excluir atividade, desfazer tudo; as edições ficam por cima do XER/XML e são reaplicadas ao reabrir; CPM recalcula na hora; .p4d "logica".
- v0.26: exportar XER para o P6 (Arquivo › Exportar XER) a partir do XER original (src/xerw.js): nomes, durações, calendários, atividades novas (task_id e GUID novos) e excluídas (com as linhas filhas), vínculos com tipo e defasagem, avanço lançado aqui e datas/folgas recalculadas; demais tabelas intactas; mesma codificação do original. Reaberto aqui: 0 datas diferentes; lido no MPXJ ok.
- v0.27: cenários (Planejamento › Cenários): novo cenário como cópia do plano, cada um com lógica e durações próprias, troca do cenário ativo, comparar términos (diferença em dias, críticas, atividades que mudaram) e "Comparar no 4D" (o cenário vira linha de base e abre as duas janelas); .p4d "cenarios".
- v0.28: nivelamento de recursos (Planejamento › Nivelar recursos): pico por dia de cada recurso, limite por dia útil, esquema serial por início cedo e folga (src/cpm.js levelStarts/resourceProfile) que adia só as não iniciadas; CPM refeito com os inícios mínimos; 4D, Gantt e histograma com as datas niveladas; .p4d "nivelamento". PN01 com 3 recursos a 50% do pico: 1069 adiadas, picos dentro dos limites, 0,6 s.
- v0.29 (pedido do Pablo): o Gantt mostra o cronograma completo por padrão ("Só atividades com peças" desmarcado; sem vínculos abre os dois primeiros níveis da EAP); peças sem atividade aparecem na cor original (Simulação › Peças sem atividade: original, cinza transparente ou ocultas); modelo longe dos outros é enquadrado e avisado; Objetos › Posição do modelo: Mover modelo (setas/giro do modelo inteiro), Alinhar aos outros, Enquadrar modelo, Posição original; posição de FBX/IFC salva no projeto; plano de fundo da câmera acompanha cenas grandes.
- v0.30 (pedido do Pablo): assistente FV Planner 4D, no mesmo padrão do FV Riscos/FV Custos/FV Change (src/assist.js motor; src/assistkb.js respostas). Funciona sem internet: base de respostas com busca por palavras (tolerante a erro de digitação e conjugação). Responde como fazer as operações (com link que abre a aba e destaca o botão) e explica resultados do projeto aberto: resumo, término, caminho crítico, folga, atividade selecionada (predecessora que segura o início, linha de base, P80, custo), peça selecionada (vínculo, regra, cor na data), atrasos, custo realizado, P50/P80/P90, interferências, nivelamento. Abre pelo botão flutuante, Ajuda › Assistente ou F1.
- v0.31 (pedido do Pablo): menu do botão direito na Vista 3D, no Gantt e na árvore do Modelo: Associar as peças selecionadas à atividade selecionada (escolhidas em qualquer ordem: as peças clicadas no modelo continuam selecionadas ao clicar na atividade), desvincular, voltar à regra, isolar/ocultar/enquadrar, explicar no assistente. Tema escuro do Windows: color-scheme light, caixa de texto do assistente com fundo branco e texto escuro.
- v0.32 (diferencial 1): verificação de construtibilidade (src/seq.js): peças apoiadas sobre outras (caixas + contato confirmado na geometria com BVH; civil < estrutura < mecânica) cuja atividade começa antes da atividade de apoio terminar. Aba Sequência construtiva (Simulação › Verificação): dias de conflito, ligação atual, Criar ligação TI (camada de lógica, desfaz se gerar ciclo), Corrigir todos, Ignorar (.p4d sequenciaIgnorar), Excel; pares intercalados marcados para dividir em partes. PN01 (1300/1301/1312): 2 problemas reais (transportador antes do suporte, 213 d; aço Elev. 01 sobre concreto C-65 com II 65d).
- v0.33 (diferencial 2): mapas de calor no modelo (Filtros › Mapa de calor; cprof.modo 'calor'): folga total, atraso x linha de base, risco (P80 do FV Riscos − planejado), custo da atividade (quintis), % concluído, dias até começar. Legenda com contagem por faixa; peças sem atividade em cinza.
- v0.34 (diferencial 3): aba Suíte FV. FV Riscos (importar resultado, enviar XER). FV Custos: enviar linha de base (xlsx id/grupo/nome/orcamento/inicio/termino, aceito pelo FV Custos v1.3), enviar avanço (CSV id;% na data de status, aceito), importar resultado por atividade (id;grupo;nome;bac;pv;ev;ac;pct;cv;sv;cpi;spi) → CPI/SPI nas Propriedades e mapas de calor CPI/SPI (.p4d fvCustos). FV CAPEX: importar, enviar desembolso mensal por item pelas datas do cronograma.
- v0.35 (diferencial 4): avanço físico medido no modelo (Planejamento › Avanço pelo modelo; botão direito): peças marcadas com % e data de status (.p4d medicaoPecas), % da atividade = média ponderada pelo volume, Aplicar ao cronograma grava progEdits (datas reais) e recalcula; resumo; mapa de calor Avanço medido por peça.
- v0.36: book de avanço mensal em PDF (Arquivo › Book mensal): indicadores com variação contra o mês anterior, curva S física, três imagens 4D e listas de atenção; histórico guardado no .p4d.
- v0.37: corrente crítica (Planejamento › Corrente crítica; src/ccpm.js): durações agressivas (P50 do FV Riscos ou corte fixo), corrente pela lógica e pelos recursos, pulmão do projeto (até o P90 do FV Riscos) e de alimentação (raiz da soma dos quadrados), plano gravado e gráfico de febre; mapa de calor da corrente; indicador no book.
- v0.38: importação de SketchUp (.skp, 2013 até as atuais) com OpenSKP (MIT; src/skp.js): cada grupo/componente vira peça com camada e atributos; avaliação de qualidade do Schedule Analyzer lida do PDF (src/sanalyzer.js; Suíte FV › Importar avaliação; mapa de calor, propriedades da atividade e indicador no book).
- v0.39: SKP pela cena com instâncias (cópias de um componente compartilham a geometria; cada instância é uma peça); leitura do PDF do Schedule Analyzer pela posição das colunas (códigos que quebram em duas linhas). Testado com industry.skp (51 peças, 927 mil triângulos, 6 s) e a avaliação versão 2 do PN01 (135 atividades, todas encontradas).

## Rodar

```
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera dist/index.html (arquivo único)
```

## Próximos passos

Fase 3: base SINAPI (preços por estado), medição e valor agregado (EVM), fluxo de caixa. Fase 2 restante: relatórios PDF/Excel, MPP (via MPXJ), exportar para P6/MS Project, cenários.

Dados de obra (FBX, XER, IFC) ficam fora do repositório; veja `.gitignore`.


## Programa desktop (Windows)

O programa desktop usa [Tauri 2](https://tauri.app) (gratuito, MIT/Apache). A interface é a mesma do protótipo web; no desktop os
arquivos são abertos pela janela do Windows, e o projeto (`.p4d`) guarda o caminho dos modelos e do cronograma para reabrir tudo sozinho.

- **Gerar o instalador:** aba *Actions* do GitHub → *Instalador Windows* → *Run workflow*. Ao terminar, o instalador
  (`.exe` e `.msi`) fica em *Artifacts* na página da execução. Marcando uma versão (`git tag v0.2.0 && git push --tags`),
  o instalador também vai para uma *Release* em rascunho.
- **Rodar no seu computador (desenvolvimento):** instale Node 22 e Rust, depois `npm ci` e `npm run tauri dev`.

## Projeto `.p4d`

Arquivo JSON com: cronograma e modelos usados (nome, caminho absoluto e relativo ao projeto), vínculos manuais (por GUID),
durações editadas (por código da atividade) e a vista da câmera/data. Não guarda o conteúdo dos modelos nem do cronograma.

## Vídeo

*Exportar vídeo* gera um MP4 (H.264) quadro a quadro, do início ao fim das atividades com peças, com data e legenda na tela.
Usa WebCodecs + [Mediabunny](https://mediabunny.dev) (MPL-2.0).
