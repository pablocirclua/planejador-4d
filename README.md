# Planejador 4D

Programa de planejamento 4D/5D de obras: abre modelos 3D (FBX do Navisworks, depois IFC) e cronogramas (Primavera P6 XER, MS Project XML), vincula as peças às atividades e simula a construção no tempo. Roda inteiro no computador do usuário, sem servidor.

## Estado atual (fase 1, MVP 4D)

- Leitura de FBX binário com propriedades do Navisworks (`src/fbxmeta.js`) e geometria via three.js.
- Leitura de XER (`src/xer.js`) e de MS Project XML (`src/mspdi.js`).
- Vínculo automático (`src/link.js`): EAP do P6 (área > subárea > tag > disciplina), tipo da peça escolhe a atividade, "Elevação NN" dividida por faixa de altura; regra geral pelo código da atividade.
- Gantt pela EAP, simulação no tempo, vínculo manual guardado por GUID.

## Rodar

```
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera dist/index.html (arquivo único)
```

## Próximos passos

Caminho crítico (CPM) e edição do Gantt, leitura de IFC, app de desktop com Tauri (salvar projeto, exportar vídeo) e instalador do Windows gerado pelo GitHub Actions.

Dados de obra (FBX, XER, IFC) ficam fora do repositório; veja `.gitignore`.
