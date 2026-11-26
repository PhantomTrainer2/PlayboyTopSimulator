# W3 — Campo de flores criado pelo mestre

Item 19 do relatório V7 (campos floridos). Decisão do dono: o mestre escolhe o formato (retângulo, redondo ou oval) e a área na hora de criar, e a área definida é preenchida com flores. A meta de cobertura fica assim decidida: o mestre define a área de cada campo.

## O que foi feito

- **Primitiva `flowerfield`** (`public/js/build/flowerField.js`): prop com `params { shape: rect | round | oval, w, d, density, palette, seed }`.
  - `rect`: w × d. `round`: círculo de diâmetro w (d é ignorado). `oval`: elipse w × d.
  - Uma malha só, cor por vértice, material `vcol(0.9, 0)` do `kit3d.js`, o mesmo material das manchas de flor do terreno.
  - Cada flor tem caule e cabeça: 36 vértices por flor.
  - Teto fixo de **4000 flores** por campo, independente da área.
  - Sem colisor (`collider: 'none'`), sem sombra (`castShadow: false`).
  - `hidden: true`: não aparece na biblioteca de objetos; só se cria pelo menu do mestre.
- **Menu do mestre** (`public/js/mods/flowerfield.js`): com o botão direito no chão, o item "🌸 Campo de flores aqui…" abre um diálogo (formato, largura, profundidade, densidade, paleta) e cria o campo no ponto clicado. O diálogo mostra quantas flores vão nascer. Só aparece para o mestre.
- **Painel de propriedades** (`public/js/ui/creativeFields.js`): formato e paleta viram listas de escolha ao editar o campo depois.
- **Servidor**: nenhuma mudança. `server/handlers.js` (`entity.create`) já recusa criação de `prop` por jogador ("Sem permissão para criar este objeto").

## Como rodar

```powershell
powershell -ExecutionPolicy Bypass -File tools/qa/server.ps1 3790
cd tools/qa
node run.mjs http://localhost:3790 tests/w3_flores.mjs out/w3_flores > out/w3_flores.json
Q=ultra node run.mjs http://localhost:3790 tests/w3_flores.mjs out/w3_flores_ultra > out/w3_flores_ultra.json
```

Um teste de navegador por vez (trava de `run.mjs`). Não use `QA_NOLOCK`.

## O que o teste confere (`tests/w3_flores.mjs`)

1. Cria quatro campos: rect 10×6, round Ø8, oval 12×5 e rect 60×60 (teto).
2. Medidas por campo: 36 vértices por flor, todas as bases de caule dentro da forma, oval com proporção de elipse (não é círculo), material compartilhado com `vcol(0.9, 0)`, sem sombra, sem colisor.
3. Desenhos: a diferença de `renderer.info.render.calls` entre com e sem campos é igual ao número de campos em vista (1 desenho por campo).
4. Programas: nenhum programa novo atribuível ao campo (com janela ociosa de 8 s antes da linha de base).
5. Diálogo: pelo item do menu, escolhe "Redondo", largura 6, clica em "Criar aqui" e confere a entidade criada.
6. Edição pelo painel: `updateEntity` muda o campo de rect 10×6 para oval 10×4; a malha é reconstruída com o número certo de vértices, todas as bases ficam dentro da elipse, e continua havendo uma única malha por entidade.
7. Persistência: após recarregar a página, os 5 campos têm os mesmos parâmetros e posições, com 5 malhas.
8. Jogador que entra depois: vê os 5 campos (5 malhas), não vê o item do menu, e o servidor recusa a criação.
9. Geometrias na GPU (`renderer.info.memory.geometries`): antes, depois de criar, depois de apagar, depois do diálogo e depois da edição.

## Resultados

| Medida | Q normal (padrão) | Q=ultra |
|---|---|---|
| Passa no teste inteiro | sim | não (só pelo item de programas) |
| Flores e vértices: rect 10×6 | 180 flores, 6480 vértices | igual |
| Flores e vértices: round Ø8 | 151 flores, 5436 vértices | igual |
| Flores e vértices: oval 12×5 | 141 flores, 5076 vértices | igual |
| Flores e vértices: rect 60×60 | 4000 flores (teto), 144000 vértices | igual |
| Bases dentro da forma | 100% em todos | 100% em todos |
| Extensão do oval | maxX 5,72; maxZ 2,47 | igual |
| Desenhos sem / com 4 campos em vista | 34 / 38 (+4 = 1 por campo) | 38 / 42 (+4 = 1 por campo) |
| Programas novos após janela ociosa | 0 | 4 (ver nota) |
| Geometrias: base / 4 campos / após apagar | 57 / 61 / 57 | 57 / 61 / 57 |
| Geometrias: com o diálogo / após editar | 62 / 61 | 62 / 61 |
| Edição pelo painel | malha reconstruída, 3384 vértices, 564 bases dentro da elipse, 1 malha | igual |
| Material | `vcol(0.9, 0)` compartilhado | igual |
| Sombra / colisor | nenhuma / nenhum | igual |
| Diálogo | 1 campo redondo, largura 6, no ponto clicado | igual |
| Persistência | 5 campos iguais após recarregar; 5 malhas | igual |
| Jogador que entra depois | 5 campos e 5 malhas; sem item de menu; criação recusada | igual |
| Erros de página | nenhum | nenhum |

**Nota sobre os programas no Q=ultra:** após o campo aparecer surgem 4 variantes de programa que não existem na linha de base. Três delas são de material com textura (`uv`), que o campo não usa. A quarta é uma `physical` sem `uv`, que poderia ser a variante do material do campo no passe extra do ultra. Não consegui confirmar isso pelo `cacheKey`. No padrão o número é 0.

**Nota sobre as geometrias:** a contagem vai de 62 para 61 na edição. A contagem só inclui geometrias já enviadas à GPU, então a nova malha pode ainda não estar contada no momento da leitura. O ponto importante é que a contagem nunca sobe na edição, e volta exatamente ao valor de base ao apagar os campos.

## Notas de medição (para quem for mexer no teste)

- `renderer.render` direto no teste cria variantes de programa (saída `srgb`, passadas de sombra) que o composer nunca usa. Por isso a contagem de desenhos usa `info.autoReset = false` e o render normal do app, dividido por 2 frames.
- A view do prop é montada depois da compilação de shader (`warmObject`). O teste espera as malhas e os programas assentarem antes de medir.
- A posição do mundo não serve para casar a malha com a entidade (a cena pode usar origem deslocada). O teste casa por `userData.entityId`.

## Limites conhecidos

- O campo nasce no ponto clicado, com altura do chão naquele ponto. Em terreno inclinado as flores não acompanham o relevo (ficam planas dentro do campo).
- Um campo de 4000 flores tem 144 mil vértices. Vários campos grandes ao mesmo tempo custam memória de GPU.
- A seleção de um campo pelo clique no chão não foi verificada no teste (as flores são finas). O guia pede "selecione o campo", sem indicar o clique.
- Os 4 programas do Q=ultra ainda não foram atribuídos com certeza ao campo.
