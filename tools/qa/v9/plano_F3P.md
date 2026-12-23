# Plano F3P — pontas soltas das Fases 1 e 2 (V9)

Arquiteto: Opus, 2026-12-22. Base: 126c3ed; os números de linha são desse commit. Enquanto eu media, o P0 e o P2 do plano_F3B começaram a entrar na árvore de trabalho:
**reler cada trecho antes de editar**. Placa: RTX 4060 (`GPU=1` no run.mjs).
Marcas: **[MEDIDO]** número colhido nesta investigação; **[LIDO]** conclusão de leitura de código; **[HIPÓTESE]** falta provar.
Saídas das medições: `tools/qa/out/f3p/*.json`. Comentário novo no código: prefixo `V9 (F3P-n)`.

## 0. Resumo

| Item | Causa | Certeza | Decisão | Pacote |
|---|---|---|---|---|
| P1 empurrar | o servidor não conhece a caixa dos móveis; por isso a Fase 2 só inclinou | LIDO + protótipo MEDIDO | tabela gerada de caixas + `lift.push` com varredura no servidor | A |
| P2 paredes internas | corte por distância usa UMA janela (`cityLod.js:368`); parede longa aparece por várias | MEDIDO | limite por parede (opção a) | B |
| P3 esmaecer | não há transição; o único caminho sem shader novo dá degraus, não esmaecimento | MEDIDO | **não fazer** | — |
| P4 troca para Ultra | contagem de luzes muda no 1º quadro e os programas visíveis compilam bloqueando | MEDIDO | aquecer os programas da qualidade nova ANTES de trocar, com o jogo rodando | C |
| P5 +8% de triângulos | variação da flora (`floraRing.js:206`), não a Fase 2 | MEDIDO | só o teste muda | F |
| P6a morrer rolando | posição do rolamento só é gravada no fim, e o ramo "morto" não grava (`roll.js:65`) | LIDO | adotar a posição viva na morte | E |
| P6b linha de visão | conferida só no cliente (`combatRules.js:65`) | LIDO | guarda no servidor para quem declara a origem | D |
| P6c CD do levantar | `verifyRoll` não compara a CD (`server/mods/rules.js:29-39`) | LIDO | servidor calcula a CD com a mesma tabela do P1 | A |

## 1. Pacotes (nenhum arquivo se repete)

| Pacote | Arquivos | Depende de |
|---|---|---|
| **A** P1 + P6c | `public/js/shared/propBox.js` (novo), `public/js/shared/propBoxes.js` (gerado), `public/js/engine/primitives.js`, `server/mods/lift.js`, `server/mods/rules.js`, `server/mods/actions.js`, `public/js/mods/lift.js`, `public/js/mods/npcWalkers.js`, `public/js/rules/config.js` | nada |
| **B** P2 | `public/js/mods/cityLod.js` | nada (ver conflito abaixo) |
| **C** P4 (+ 1 linha do P6b em app.js) | `public/js/engine/{sceneManager,renderer}.js`, `public/js/app.js`, `public/js/characters/dollMedia.js`, `public/js/ui/panels/settingsPanel.js` | nada |
| **D** P6b | `server/mods/attackSight.js` (novo), `public/js/engine/{combatRules,actionMode}.js` | C (assinatura de `applyDamage`); usa `api.livePos` se existir |
| **E** P6a | `server/mods/deathState.js`, `server/mods/livePos.js` (1 função), `public/js/actions/{roll,movement}.js`, `public/js/mods/deathFall.js` | **P0 do plano_F3B** terminado |
| **F** P5 | `tools/qa/tests/y9_f2_vila_custo.mjs` | nada |

A, B, C e F podem ser implementados em paralelo. O D também, desde que só rode os testes de navegador depois do C. O E espera o P0 do F3B. Os testes de navegador rodam um por vez. Cada pacote escreve os próprios testes.

**Conflitos com os outros planos da Fase 3** (conferidos por nome de arquivo em plano_F3B.md e plano_F3C.md):
- `mods/cityLod.js`: o P3 do F3B mexe nas linhas 385-394 (carros). O pacote B mexe em 141, 164, 199, 305-316 e 367-370. Fazer o B **antes** do P3 do F3B, nunca junto.
- `server/mods/posGuard.js`, `moveLimit.js` e `engine/interaction.js` são do P0 do F3B, que já cria a posição viva e a amostra do mestre no P2P (vi os dois na árvore de trabalho). É o que o P6a precisa:
  o pacote E **não** toca nesses três arquivos, entra **depois** do P0 e só acrescenta uma função em `livePos.js`.
- `characters/dollMedia.js`: o pacote 1 do F3C também mexe nele; aqui é 1 linha (569). O C entra antes do F3C-1. `app.js` e `sceneManager.js` não são tocados pelo F3B nem pelo F3C, mas são compartilhados: Edits pequenos, relendo o trecho antes.

---
## 2. P1 — Empurrar móvel de verdade (pacote A)

### Diagnóstico
- `server/mods/lift.js:7` e `public/js/mods/lift.js:6` declaram que o móvel não muda de lugar. O motivo real: a caixa de cada móvel só existe no cliente (`propView.js:378-419` mede a malha); o servidor não tem como varrer a colisão. [LIDO]
- `PACK_FOOTPRINTS` (generators.js) não serve de tabela: não tem altura, cobre 39 dos 61 tipos movíveis e 31 com até 12 cm de erro. [MEDIDO]
- Tabela gerada é viável: 607 primitivas visíveis, 600 com caixa, ~34 KB. Em 761 móveis de 7 mapas, só 2 tipos (8 móveis) diferem mais de 6 cm da caixa real: `pack:restaurant-table` 13 cm e `pack:table-long` 12 cm. [MEDIDO]
- Varredura (protótipo do Anexo A) em mapas gerados, 8 direções por móvel com linha livre [MEDIDO, em Node]:

| Mapa | movíveis | sem tabela* | com algum lado livre | empurrões | andam 1 m inteiro | ms por empurrão |
|---|---|---|---|---|---|---|
| vila | 98 | 0 | 78 | 455 | 82 | 0,09 |
| cidade | 107 | 0 | 100 | 619 | 296 | 0,08 |
| hospital | 126 | 33 | 81 | 501 | 240 | 0,07 |
| taverna | 31 | 0 | 27 | 151 | 43 | 0,01 |
| escola | 292 | 10 | 268 | 1900 | 511 | 0,04 |
| masmorra | 17 | 0 | 17 | 108 | 77 | 0,02 |

  (*) só por falta de carregar os módulos do hospital e da escola no meu gerador em Node; o gerador definitivo roda no navegador, com tudo carregado.
- O que já existe e serve: `applyEntityChanges` (handlers.js:622) grava e difunde; mover móvel já refaz colisão, instâncias e superfícies (`sceneManager.updateEntity` ~401); inventário e baú vivem na própria entidade, então vão junto sem nada a fazer. `dragLimit.js` e `corpseDrag.js` são de TOKEN e do cliente: não servem.
- `companionOf` (luz e fogo do objeto): `ui/objectCatalog.js:54-73` acompanha, mas só com o mestre conectado. O servidor precisa mover junto.

### Opções
1. **Tabela gerada + varredura no servidor (recomendada).** Autoritativa, barata, testável em Node. Custo: um arquivo gerado, que precisa ser refeito quando um móvel novo entra (o teste `y9_f3p_boxes` reprova se estiver velho).
2. Cliente varre com `physics.js` e o servidor só confere distância. Menos código, mas o servidor aceitaria móvel dentro de parede. Rejeitada: o pedido exige colisão autoritativa.
3. Servidor importar Three.js e montar a malha. Exato, mas põe DOM falso e ~600 módulos no servidor. Rejeitada.

### Mudanças
1. `engine/primitives.js`: acrescentar `export function primitiveIds() { return [...REGISTRY.keys()]; }` (as ocultas entram também).
2. `shared/propBox.js`: copiar o **Anexo A** como está. Traz `LIFTABLE`, `NEVER`, `isLiftableProp`, `boxOf`, `liftDcOf`, `rectOf`, `segRect`, `wallRects`, `overlap2`, `pushDir`, `sweepPush`.
3. `shared/propBoxes.js`: gerado por `tests/y9_f3p_boxes.mjs` com `WRITE=1`. O teste gera antes um hospital, uma escola, um supermercado e uma cidade (carrega os módulos), monta cada `primitiveIds()` com
   `buildPrimitive(id)`, mede com `localBox` (`actions/furniture.js:44`), arredonda a 3 casas e grava `export const PROP_BOXES = {…}` com `[x0, z0, x1, z1, y0, y1, w, d, h]` (w, d, h = parâmetros padrão, 0 se não houver).
   Sem `WRITE`, compara com o arquivo e reprova se alguma caixa diferir mais de 1 cm ou faltar.
4. `server/mods/rules.js`:
   - linha 14: `push: true` ao lado de `lift: true`.
   - `verifyRoll(client, room, rollId, action, tokenId, minDc = null)`: depois de `if (!r.ok)`, `if (minDc != null && !(Number(r.dc) >= minDc)) throw new Error('A dificuldade desse teste não confere — tente de novo.');`
     Vale também para sistemas percentuais: `check.js:134` grava sempre a CD pedida.
   - `requireCheck(client, room, msg, action, tok, minDc = null)` repassa `minDc`. As outras chamadas não mudam.
5. `server/mods/lift.js`:
   - importar de `../../public/js/shared/propBox.js`; apagar as regexes das linhas 12-13; `liftable` passa a usar `isLiftableProp(prop)` + a varredura de `furniture` que já existe.
   - `lift.try` (l.71): `const dc = liftDcOf(prop); if (dc === null) throw new Error('Pesado demais para levantar.');` e `requireCheck(…, 'lift', tok, dc ?? 10)` (P6c). Tamanho desconhecido aceita CD ≥ 10.
   - extrair as conferências das linhas 52-65 para `common(client, room, msg, verbo)`, usada pelos dois.
   - `handlers['lift.push'] = (client, room, msg)` com `{ sceneId, tokenId, propId, rollId?, skipped?, y? }`, nesta ordem:
     1. `common`, mas a distância é até a BORDA do móvel (≤ 1,2 m, com `rectOf`), porque uma mesa comprida tem o centro longe.
     2. recusas com motivo: `prop.pushable === false`, `prop.locked`, `prop.wreck`, `interact.type` de energia/enigma/veículo → "Isso está preso no lugar."; alguém com `furniture.id === prop.id` → "Tem alguém usando esse móvel."; alguém carregando (`token.carry?.id === prop.id`) → idem; sem `rectOf` → mestre anda 1 m sem varredura, jogador recebe "Esse objeto não dá para empurrar.".
     3. `dir = pushDir(prop, tok.position)`; nulo → "Chegue de um dos lados do móvel.".
     4. itens em cima: props cujo centro cai no retângulo e com a base entre `y0 + 0,1` e `y1 + 0,6` (inclui o que está nas prateleiras do meio), repetindo até 3 níveis; mais os `companionOf` do móvel e dos itens. Mais de 24 → "Tem coisa demais em cima.". Token (vivo ou morto) em cima → "Tem alguém em cima.".
     5. obstáculos: paredes não destruídas/abertas com `wallRects(parede, portas)` (a entidade da parede atravessa o vão; sem isso a porta ABERTA continuaria barrando) e portas/janelas fechadas (`openingClosed`, já exportada por `shared/reach.js`) com `segRect`; props com `collider` diferente de `'none'` com `rectOf`, exceto o próprio, os que vão junto e `floor`/`roof`; prop sem tabela vira quadrado de 0,5 m × escala; tokens (menos quem empurra) como quadrado de 0,3 m. Pré-filtro por distância ≤ raio + 1,1 m.
     6. `inside = walkRect(sc, terrenos)` de `shared/mapEdge.js`.
     7. `q = sweepPush(rect, dir, PUSH, obst, inside)`; `q.dist < MIN_PUSH` → recusa ANTES do teste ser gasto: parede "🧱 Bateu na parede.", porta/janela "🚪 A porta está no caminho.", prop "📦 Tem outro móvel no caminho.", token "🧍 Tem alguém no caminho.", edge "🗺️ Fim do mapa.".
     8. altura: `y` do cliente só vale se finito e `|y − prop.position[1]| ≤ 0,25`; diferença maior → "⛰️ O chão ali é desnivelado.". Ausente = mantém.
     9. intervalo próprio de 1,5 s; `requireCheck(…, 'push', tok, pushDc)`, com `pushDc = max(8, liftDcOf − 3)`, 18 quando `liftDcOf` é nulo (pesado demais para levantar ainda se empurra) e 8 quando desconhecido. **[PADRÃO]**
     10. difundir PRIMEIRO `fx { type:'prop.push', ids, from:[x,y,z], to:[x,y,z], ms: 700 }`, depois `applyEntityChanges` UMA vez por item, só com `position` (o mesmo deslocamento para todos).
     11. guardar em memória (`Map` por sala, últimos 10): `{ sid, list:[{ id, from, to }], by, at }`. Devolver `{ ok, dist, why }`.
   - `handlers['lift.undoPush'] { sceneId, propId }`: só mestre; acha o último empurrão daquele móvel, confere que cada item ainda está a ≤ 2 cm do `to`, devolve ao `from` com o mesmo fx. Senão: "O móvel já foi mexido depois.".
6. `server/mods/actions.js:137` (`ACTING`): `'lift.try': m => m.tokenId, 'lift.push': m => m.tokenId`.
7. `rules/config.js:22`: rótulo de `lift` vira "Levantar (Força)"; nova `push: { label: 'Empurrar móvel (Força)', icon: '🫸', key: 'strength', dc: 12, on: true }`.
8. `public/js/mods/lift.js`:
   - regexes e `dcFor` saem; usar `isLiftableProp` e `liftDcOf(e) ?? (v?.content ? <volume medido, como hoje> : 13)`.
   - `push(e, tok)`: mesma forma de `lift`. Antes de rolar, faz a MESMA varredura local (Anexo A sobre `st.scene.entities`) para recusar sem gastar o dado; `y = app.scenes.surfaceHeightAt(x, z, e.position[1] + 0.3, e.id)` no centro do destino.
   - menu (grupo "Ações"): "🫸 Empurrar (Força)" abaixo de "💪 Levantar…", mostrado pela MESMA distância até a borda do servidor (≤ 1,2 m, `rectOf`), e não pelo `near()` até o centro: numa mesa comprida a opção não apareceria; para o mestre, "↩️ Desfazer empurrão" quando `pushed.has(e.id)` (Set alimentado pelo fx). A tecla F continua sendo Levantar.
   - `app.registerFx('prop.push', …)`: por id, `v._instOff = true` e, a cada quadro, posição desejada `P = from + (to − from)·easeOut(t/ms)`; deslocamento do conteúdo = `P − root.position`, levado para o espaço local (giro inverso de `root.rotation.y` ÷ escala), somado à posição original do conteúdo. A conta é relativa ao root, então tanto faz qual mensagem chega primeiro. No fim, restaurar posição e `_instOff` como em `finish` (l.119-123). Vetores reaproveitados: nada alocado por quadro.
   - som: `'wood-hit'` no começo.
9. `mods/npcWalkers.js`: em `install`, `app.scenes.on('entity.changed', (e, ch) => { if (ch?.position && e?.kind === 'prop' && TABLES.has(e.primitive)) for (const v of app.scenes.tokens()) if (v._walk) v._walk.key = ''; })` — a rota do garçom é guardada por posição do balcão (l.104-106) e não percebe a mesa andando.

### Cuidados do pedido, um a um
Itens em cima e luzes: passo 4. Baús e inventário: vão com a entidade. Sentado/escondido: recusa. Instâncias: `_instOff` durante a animação, o resto já funciona. Lotes: `staticLots.js` só junta paredes e `batcher.js` só portas e janelas [LIDO].
Colisão: refeita pela mudança de posição. Limite do mestre: `pushable:false`, `liftDc`, regra `push` da mesa e isenção do teste. Desfazer: `lift.undoPush`.

### Riscos
- Cada mudança de posição de prop marca o cityLod como sujo (`cityLod.js:57`) e refaz tudo 1,2 s depois. Por isso UMA posição final por empurrão, nunca uma por quadro.
- Móvel girado fora de 90° usa o retângulo orientado de verdade; não há folga extra. Encaixados (vila: 16 de 98) podem sair, porque `sweepPush` só proíbe entrar MAIS fundo.
- Um cliente adulterado pode mandar `y` até 0,25 m errado: o móvel flutua um pouco, sem outro efeito.

### Testes e aceite
- `y9_f3p_push_node.mjs` (Node, molde de `y9_f2c_lift_node.mjs`). **Falha hoje**: "Mensagem desconhecida: lift.push". Casos: anda 1,00 m ± 0,05 na direção oposta ao token; para a ≤ 0,06 m de uma parede; vão de 1,0 m: caixote de 0,6 m passa com a porta aberta, para nela fechada (motivo porta), móvel de 1,2 m não passa (motivo parede), e armário de 2,6 m não passa por baixo da verga; recusa por móvel, token, borda, `y` com 0,4 m, longe, morto, `pushable:false`, alguém sentado e token em cima; 2 itens em cima, 1 luz `companionOf` e um baú com inventário andam o mesmo deslocamento, com inventário idêntico; desfazer volta a ≤ 1 cm; jogadora com ficha sem `rollId` é recusada.
- **P6c**, no mesmo arquivo: rolagem gravada com `rules.dc = 1` em caixote de CD 13 → recusada (**hoje é aceita**).
- `y9_f3p_push.mjs` (navegador, 2 clientes): o segundo cliente vê a posição final a ≤ 1 cm e a animação em ≥ 10 posições intermediárias; colisão do lugar antigo livre e do novo bloqueada; 0 programas novos; 0 `pageerror`.
- `y9_f3p_boxes.mjs`: arquivo em dia. **Falha hoje** (arquivo não existe).
- Regressão: `y9_f2c_lift_node`, `y9_f2c_interact`, `smoke`.

---
## 3. P2 — Paredes internas da cidade (pacote B)

### Causa [MEDIDO]
`cityLod.js:368` esconde a parede interna quando a câmera passa de `80 × maior janela × 1,1` (120 a 132 m com janela de 1,5 m). A conta supõe que a parede é vista por UMA janela. Paredes longas (10,5 m e 26,3 m)
aparecem por várias janelas ao mesmo tempo e somam pixels. Em 192 poses da cidade média, semente 1: 3.139 paredes vistas, 14 perdas de 45 a 151 px, todas em prédios a 135-180 m.

### Opções
| | Desenhos a mais (órbita / rua / tática) | Observação |
|---|---|---|
| hoje (K = 80) | 2541 / 938 / 1664 chamadas | 14 perdas |
| nunca cortar | +10,5% / +14,5% / +17,6% | conserta, caro |
| K = 160 | +7,0% / +14,9% / +17,4% | quase o mesmo custo |
| **(a) limite por parede** `52 × √(comprimento × janela)` | **+3,3% / +6,3% / +9,9%** (2626 / 1005 / 1836) | **0 perdas nas mesmas 192 poses**; só cityLod.js |
| (b) nunca cortar + `occlusion.js` recorta a 100% tapada | +11,5% / +14,5% / +17,6% de longe; −2% perto do maior prédio; 0 perdas | muda a regra escrita "paredes NUNCA são recortadas" |

O código da seção Mudanças abaixo foi servido por troca de texto e medido na placa [MEDIDO]. `C = 46` custa quase o mesmo (2622 / 982 / 1780); 44 não basta; 52 dá ~13% de folga. **Escolha: (a).** O protótipo de (b) também zerou as perdas, mas de longe custa o mesmo que nunca cortar (o recorte quase não acha parede 100% tapada nessas vistas), mexe em mais um arquivo e muda uma regra escrita.

### Mudanças
1. l.37: `const WALL_C = 52;` com comentário; `STRUCT_K` sai (só servia às paredes). `FLOOR_K` fica.
2. l.141: acrescentar `wFar: []` ao grupo. Depois da linha 183: para cada grupo, `g.wFar = g.walls.map(id => { const e = st.scene.entities[id]; return WALL_C * Math.sqrt(Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) * g.win); })` (precisa vir depois do laço: `g.win` só está pronto no fim).
3. Nova `syncWalls(g, gd, show)` ao lado de `syncStruct`:
```js
  /** V9 (F3P-2): parede interna sai pela distância DELA (comprimento × janela), não a do prédio. true = alguma escondida. */
  function syncWalls(g, gd, show) {
    let hid = false;
    for (let i = 0; i < g.walls.length; i++) {
      const v = sm.view(g.walls[i]); if (!v) continue;
      const was = !!v._lodHidden, hide = !show && gd > g.wFar[i] * (was ? 1 : HYST);
      if (was !== hide || (hide && v.root.parent)) { if (S.left <= 0) { S.more = true; hid ||= was; continue; } S.left--; setView(v, hide); }
      hid ||= hide;
    }
    return hid;
  }
```
4. l.368-369: `g.wHid = syncWalls(g, gd, show);`, mantendo `fh` como está. A herança da l.199 continua valendo (`wHid` verdadeiro = há parede escondida).
5. Atualizar o comentário das linhas 23-24.

### Riscos
Mais paredes desenhadas em visão de longe: +3% a +10% de chamadas nas três vistas medidas. Medi só a cidade média, semente 1, preset alta.
`y9_walls_pair.mjs` troca `g.walls` por `[]` no modo antigo: continua funcionando, porque `syncWalls` percorre a lista.

### Teste e aceite
`y9_f3p_walls.mjs`: cidade média, semente 1, preset alta; as mesmas 192 poses (4 prédios × distância 6/10/30 × elevação 0,3/0,35 × 8 azimutes + 0,2), com `Y.measure()` de `y9_walls_lib.mjs`.
Aprova com 0 perdas de parede com motivo `cityLod` e ≤ +12% de chamadas em cada vista (órbita, rua, tática, como em `p2_a`). **Falha hoje: 14 perdas.** Depois, `MAPS=city,village node run.mjs … tests/y9_walls_sweep.mjs` **sem `QUICK`**: a varredura rápida não mostrava o defeito.

### Achado à parte (não corrigido, reconfirmar)
A varredura completa antiga (`q_otim2`) tem, na vila em 3ª pessoa, uma parede EXTERNA perdida com 119.561 px por "câmera dentro da parede", pose `[-37.3, 0, 9.7, 8, [-40.22, 2.22, 8.56]]`. Contradiz o status 1.1a.
Rodei a leitura, não o reteste no código atual. O pacote B deve reconfirmar com `y9_walls_cam.mjs` e, se ainda acontecer, voltar ao arquiteto: é a câmera, não o corte por distância.

---
## 4. P3 — Transição suave de objetos distantes: recomendo NÃO fazer

- Para OBJETOS, a única forma que achei sem shader novo e sem variante de material é `gl.sampleCoverage` (usa as 4 amostras do MSAA) ligado em `onBeforeRender` das malhas em transição (NPCs têm outro caminho, abaixo). Testada na placa, preset alta [MEDIDO]: 0 programas novos, 0 vazamento de estado, 0,14 µs por malha.
- Mas o resultado não é um esmaecimento. Fração da imagem final em cada nível:

| Nível pedido | 5% | 25% | 50% | 75% | 100% |
|---|---|---|---|---|---|
| barril | 3% | 9% | 16% | **89%** | 100% |
| cadeira | 1% | 9% | 16% | **96%** | 100% |
| boneco | 0% | 31% | 54% | 86% | 100% |

  Nos objetos, o salto de 16% para ~90% continua num quadro só: o estalo muda de hora, não some. Causa provável [HIPÓTESE]: a oclusão ambiente usa a profundidade resolvida de uma amostra só. Não muda a decisão, porque a oclusão ambiente fica ligada em alta e ultra.
  O arbusto não gerou diferença (total 0): essa linha do teste não vale.
- Além disso não funcionaria no baixo (sem MSAA) nem no ultra com reflexo na tela (o passe de SSR não tem MSAA).
- Tamanhos no instante da troca (tela de 900 px, fov 50) [calculado]: objeto de rua de 1 m a 160 m ≈ 6 px; carro a 137-151 m ≈ 29 px; recheio de interiores a 24-26 m ≈ 37 px por metro, visto pela janela.
- Rejeitadas: `discard` em todos os materiais (desliga o early-Z; `postfx.js:142` já registrou ~2 ms de GPU); `transparent`/`alphaHash` (variante nova de shader no meio do jogo); crescer a escala do conteúdo (mexe em caixa e matriz de tudo que entra); aumentar as distâncias (carro a 300 m custou +26% de chamadas; recheio a 44 m no ultra foi de 1.511 para 5.565, `cityLod.js:29-30`).
- **Opção parcial, não medida:** os NPCs já têm pontilhado por uniform (`uTokGhost`, `tokenView.js:16-37`). Daria para esmaecer só eles ao entrar e sair do corte, sem programa novo. Não incluí: os estalos visíveis são de móveis e carros. Fica para o dono decidir (§10).
- **Alternativa mais simples:** manter a histerese e as parcelas de 60 trocas que a Fase 1 já pôs e registrar 1.1c como "sem piscar; sem transição suave", com os números acima. Não há teste novo: não há mudança.

---
## 5. P4 — Trocar para Ultra no meio do jogo (pacote C)

### Causa [MEDIDO]
Duas causas, uma em cada sentido.
1. **Subir (alta → ultra).** Muda a contagem de luzes (`renderer.js:8-13`: `maxLights` 12→16, `maxShadowLights` 2→3). `sceneManager._padLights` (l.1404) completa essa contagem logo antes de desenhar, então no **1º quadro depois da troca** todos
   os materiais visíveis pedem programa novo e o quadro espera cada um (perfil: `WebGLProgram.getUniforms → onFirstUse → getProgramInfoLog`). O overlay não ajuda: `progressiveWarm.collect()` (l.70-76) enfileira token, auxiliares, módulos e
   andares escondidos, **nunca a cena visível**, e só aparece depois do quadro travado.
2. **Descer (ultra → alta).** `_updateShadowBudget` (l.1351) só refaz o orçamento de luzes a cada 15 quadros; no 1º quadro de alta ainda há até 16 pontuais e 3 sombras ligadas, uma contagem que não é de preset nenhum,
   e a cena compila ~30 programas que não servirão para mais nada. Provado isolando a variável: com `_lightsDirty = true` na troca, o mesmo protótipo foi de 30,6 s para 0,08 s e 0 programas.

Os NPCs borrados são consequência: pedidos e respostas do pintor ficam parados junto com o quadro.

Placa de verdade, vila pequena com 24 NPCs, troca por `app.applyGraphics`, perfil de navegador novo a cada rodada (o `run.mjs` não guarda cache). "Durante" = quadro mais longo enquanto prepara; "na troca" = quadro mais longo a partir da troca (entre parênteses, programas ligados nele):

| Troca | Hoje | Protótipo final (Anexo B): durante | na troca | espera até trocar |
|---|---|---|---|---|
| alta → ultra | **40,6 s** (43) | 1 quadro de 1,05 s; média 27 ms | 0,08 s (nenhum quadro longo) | 75 s |
| ultra → alta | **30,5 s** (35) | — | 0,07 s (0) | 0,5 s |
| → média (1ª vez) | não medido | 4 quadros de 0,32 a 0,77 s; média 28 ms | 0,14 s (5) | 48 s |
| ultra, 2ª vez | 0,12 s (0) | — | 0,11 s (0), na versão anterior do protótipo | 0,1 s |

Nos ~10 s seguintes à troca o protótipo ainda liga programas em segundo plano (61 no ultra, 56 na média), sem quadro acima de 0,14 s: são os aquecedores que já rodam hoje.

NPC próximo em meia resolução: hoje até 41,6 s; no protótipo final, nenhum em nenhuma troca.

Duas versões anteriores do protótipo mostram o que NÃO fazer:
- compilar 4 lotes por vez, confiando no `compileAsync`: espera menor (32 a 39 s), mas quadros de até 1,7 s (ultra) e 3,4 s (média). O quadro em andamento devolve `material.currentProgram` ao programa atual, o `compileAsync` resolve cedo e a fila inteira
  vai para a placa de uma vez. Correção: a vez só passa quando os programas DAQUELE lote ficam prontos, um lote por vez;
- escolher a resolução dos bonecos pela qualidade nova também ao DESCER: NPCs borrados por 27 s durante a espera. Correção: `nextRatio = max(1, k)`.

O status falava em 1,5 s (`out/y9fim/troca_new.json`: 1,511 s; NPC até 2,7 s), também com perfil novo. Não sei explicar a diferença para os 40 s de hoje. [HIPÓTESE] cache de shader do driver quente naquele dia, ou menos limite de CPU.
Por isso, comparar só versões medidas na mesma sessão, como na tabela: o tempo absoluto varia muito, a causa é a mesma.

### Opções
- **(A) Aquecer antes de trocar (recomendada).** O jogo segue na qualidade atual enquanto os programas da nova compilam em segundo plano; quando todos estão prontos, troca num quadro. Preço: nestas condições a troca leva 48 a 75 s para valer
  (menos onde a compilação for mais rápida [HIPÓTESE]) e mexe em `warmObject`. Provada pelo protótipo do Anexo B.
- (B) Segurar só o desenho atrás do overlay até compilar. Poucas linhas, mas a mesa ficaria sem imagem por todo o tempo da compilação — dezenas de segundos nestas medições. Eu preferia esta antes de medir; os 40 s a derrubam.
- (C) Contagem de luzes fixa em todos os presets. Acaba com a recompilação, mas o preset baixo pagaria 16 luzes por pixel. Rejeitada.

### Mudanças
1. `engine/sceneManager.js`, ouvinte `'graphics'` (l.243): primeira linha `this._lightsDirty = true; // V9 (F3P-4): orçamento de luzes refeito antes do 1º quadro da qualidade nova`. O `_tick` roda antes do desenho no mesmo quadro (`renderer.js:168-176`), então basta isso.
2. `engine/sceneManager.js`: `prewarmGraphics(next)`, `_nextProxy(nx)` e `_warmObj(obj, opts, nx)` exatamente como no **Anexo B**. `warmObject` vira um invólucro de `_warmObj`. O conjunto de "já aquecidos" passa a ser um por época (`Map`), e não um só. Um lote por vez (`_gateMax = 1`), e a vez só passa quando os programas do lote estão prontos.
   `progressive.request('graphics', …)` recebe `overlay: !this._gfxReady`.
3. `app.js:197` `applyGraphics`: versão assíncrona do Anexo B, com estes acréscimos:
   - quando `same` for verdadeiro ou chegar pedido novo: `E.pending = null; E.nextRatio = 1;` (no protótipo eles ficavam presos se a troca fosse cancelada);
   - aviso `this.toast('⚙️ Preparando a nova qualidade… o jogo continua enquanto isso.', 'info', 6000)` se passar de 700 ms;
   - teto de 180 s: passou disso, aplica assim mesmo;
   - a linha do clima (l.201) continua, depois da aplicação.
   Quem chama não usa o retorno (`settingsPanel.js:52`; conferido por grep). `app.js:497` (vigia de FPS) chama o motor direto e só desliga o SSR: fica como está; se houver `E.pending`, gravar também `E.pending.ssr = false`.
4. `app.js:910` `applyDamage(ref, amount, resource = null, src = null)`: a edição do pacote D neste arquivo entra AQUI, para `app.js` ter um dono só (ver §8, passo 3).
5. `engine/renderer.js:93`: `this.pending = null; this.nextRatio = 1;` ao lado de `this.paused`.
6. `characters/dollMedia.js:569`: `const vh = (r?.domElement?.height || 900) * (this.app.engine?.nextRatio || 1);` — os bonecos já repintam para a resolução nova durante a espera (o ultra usa `pixelRatio` 1,5).
7. `ui/panels/settingsPanel.js:48`: `const g = { ...(app.engine.pending || app.engine.settings) };`, para o painel não voltar ao preset antigo durante a espera.

### Riscos
- `warmObject` é o núcleo de tudo que nasce em jogo. A regressão obrigatória é o diagnóstico de compilação em quadro, não só o teste novo.
- Sobram quadros isolados de 0,3 a 1 s durante a espera (1 em 75 s; 4 em 48 s). Causa não encontrada.
- Enquanto prepara, `_gateMax = 1` vale também para objetos novos: eles entram na frente com `priority`, os demais esperam.
- Memória de vídeo: os programas dos dois presets ficam vivos (já acontece hoje depois da 1ª troca).
- Objeto criado durante a espera é aquecido para as duas qualidades (`_nextGfx`); quem trocar de cena durante a espera deve cancelar: em `loadScene`/`view.scene`, `_nextGfx = null` e aplicar direto (a entrada de cena já tem overlay).

### Teste e aceite
`y9_f3p_preset.mjs`: vila pequena, semente 7, 24 NPCs a 3,4-23 m, troca por `app.applyGraphics` (o caminho dos Ajustes; `y9_npc_sharp` chama `engine.applyGraphics` direto e por isso não via o problema).
Sequência alta → ultra → alta → ultra → média, perfil de navegador novo. Aprova com, em TODAS: nenhum quadro > 200 ms a partir da troca; durante a preparação, nenhum > 1,2 s, no máximo 5 acima de 250 ms e média ≤ 40 ms; nenhum NPC próximo em meia resolução por mais de 0,5 s;
preset final certo no painel e no `localStorage`; e troca dupla rápida (ultra e, 200 ms depois, média) terminando em média, com `pending` nulo. **Falha hoje**: 40,6 s e 30,5 s.
Regressão: `y9_npc_sharp`, `smoke`, diagnósticos `x5_diag_progs_lib`/`x9_pc_*` com 0 compilações em quadro no jogo NORMAL. O critério não vale da troca até ~10 s depois: o próprio protótipo liga 5 programas no quadro da troca para média.

---
## 6. P5 — "+8% de triângulos na Fase 2": não é a Fase 2 (pacote F)

- O mesmo teste, 5 cenas por versão [MEDIDO, em milhões de triângulos]:

| | cena 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| atual (126c3ed) | 4,548 | 4,733 | 4,410 | 4,659 | 4,743 |
| b537609 | 4,640 | 4,639 | 4,501 | 4,797 | 4,408 |

  As faixas se sobrepõem. Sem a flora: 1,126-1,229 (atual) e 1,131-1,229 (antigo). Desenhos: 536-569 nos dois.
- Causa da variação: `engine/floraRing.js:206`, `instanceCount = hwm * PAGE`. O número de páginas é o PICO já usado; depende do id do terreno (sorteado a cada criação) e do caminho da câmera.
  Em Node, com o mesmo id e três trajetos: 386.624 / 454.336 / 403.264 triângulos; com outro id: 473.184; em 24 ids, desvio de 12%. [MEDIDO]
- Minha primeira hipótese (fixar o id do terreno resolveria) foi **refutada**: dois casos com o mesmo id deram 3,319 e 3,592 mi de flora.
- As instâncias a mais são folhas sem uso dentro das páginas, não folhas visíveis [LIDO]. Encolher o pico quando a página é devolvida é possível, mas não vale abrir agora: o custo é igual nas duas versões.

**Mudança** (só `tools/qa/tests/y9_f2_vila_custo.mjs`): guardar também os triângulos SEM a flora. Contar por malha, embrulhando `renderer.renderBufferDirect` e separando as malhas com `userData.flora`
(`floraRing.js:86`). Publicar `triangulos`, `triangulosSemFlora` e `desenhos`, com aviso no cabeçalho: comparar versões só por `triangulosSemFlora` e `desenhos`.
**Aceite**: 3 rodadas de cada versão, `triangulosSemFlora` com faixas sobrepostas e diferença de medianas ≤ 5%.
Não há `y9_f3p_*` que falhe no código atual, porque não há defeito no jogo: escrever um seria fingir prova.

---
## 7. P6a — Morrer rolando volta ao ponto de partida (pacote E)

### Causa [LIDO]
1. `actions/roll.js:63-65`: o rolamento usa `noCommit`; ao terminar com o personagem morto, `end()` só faz `dragging = false` e sai. Nada é gravado, e a vista volta para `e.position`, que é onde a queda começou (até 15 m antes, `MAX_M`).
2. O servidor não pode corrigir sozinho: `handlers.js:518` descarta `drag` de morto, e `deathState.settle` (l.31-44) só sabe tratar escalada e montaria.
3. A rede de segurança também falha: `gore.ragdoll` recusa mais de 8 m ou 4 m de altura da posição gravada (`gore.js:157`). `mods/deathFall.js:6` só age quando `climbing` vira `null`.
O mesmo vale para quem morre no meio de uma corrida em 3ª pessoa, porque a posição só é gravada ao parar.

### Mudanças (depois do P0 do plano_F3B)
0. `server/mods/livePos.js` (como está hoje na árvore): `api.livePosRaw = (room, sid, tok) => { const s = samples.get(room)?.get(`${sid}|${tok.id}`); return s && !moved(s.base, tok.position) ? { p: s.p.slice(), t: s.t, foot: s.foot } : null; };`.
   A amostra leva `foot` = andando em 3ª pessoa; arrasto com o mouse não leva. Hoje `actions/movement.js:25` (`place`) não manda `foot`, então o rolamento se confunde com o mouse: `place(app, v, x, y, z, facing = null, foot = false)` passa
   `sendDrag(v.e.id, [x, y, z], v.e.facing, false, false, foot)`; `roll.js:58` e `stepMove` (movement.js, andar agachado) chamam com `true`. Pulo e queda NÃO: `livePos` grava sozinho a amostra `foot` de quem cai da conexão, e gravaria no ar.
1. `server/mods/deathState.js`, em `settle`, depois do bloco da montaria e só se `ch.position` ainda não existir:
```js
    // V9 (F3P-6a): morreu em movimento (rolando, correndo): vale a última posição VIVA aceita, não a de quando parou pela última vez
    if (!ch.position && !t.vehicleId && !t.mountId) {
      const s = api.livePosRaw?.(room, sid, t);
      if (s?.foot && Date.now() - s.t < 1500 && Math.hypot(s.p[0] - t.position[0], s.p[2] - t.position[2]) > 0.3) {
        ch.position = s.p.map(n => +n.toFixed(3));
        drops.set(room.state.id + '|' + t.id, { t: Date.now(), y: s.p[1] });
      }
    }
```
   Na chamada do gancho (l.46), pular quando a própria mudança já traz posição: `if (… && !Array.isArray(changes.position))` só para este trecho (passar um 5º parâmetro `keepPos`).
   Os hooks rodam em ordem alfabética: `deathState` lê a amostra antes de `livePos` apagá-la.
2. `actions/roll.js:65`: morto → se `app.store.isGM`, `commitNow(app, view)` (já importado) em vez de só `dragging = false`; se jogador, `app.socket.request('gore.ragdoll', { sceneId, tokenId: id, position: [x, y, z].map(r3), facing }).catch(() => {})` e depois `dragging = false`. O servidor já descarta repetição em 2,5 s.
3. `mods/deathFall.js:6`: aceitar também `'position' in changes` de quem está morto e no ar (`p[1] − chão > 0,3`), com um temporizador por token (`Map`) para não empilhar.

### Riscos
Amostra de arrasto com o mouse (sem `foot`) nunca é adotada. A amostra já passou por `moveLimit` e pela borda do mapa: não abre teleporte. Pelo P2P a amostra vem a cada 0,4 s: erro máximo ≈ 0,4 s × velocidade do rolamento (≤ 5 m/s) ≈ 2 m, coberto pelo passo 2.

### Teste e aceite
- `y9_f3p_rolldeath_node.mjs` (Node): token de jogadora; `drag` com `foot: true`, 0,4 m a cada 100 ms até x = 6; PV a −5; 300 ms depois, a posição no servidor tem de estar a ≤ 0,5 m de x = 6. **Hoje fica em 0.** Casos de controle: parado há 3 s não muda; sem `foot` não muda; morte com `position` na própria mudança respeita essa posição; montado continua como hoje.
- `y9_f3p_rolldeath.mjs` (navegador, jogadora): rolar numa ladeira e zerar o PV no meio; aos 4 s o corpo está a ≤ 1 m de onde parou, nos dois clientes.
- Regressão: `y9_f2c_death`, `y9_f2c_srv_node`.

---
## 8. P6b — Linha de visão do ataque no servidor (pacote D)

### Causa [LIDO]
`losGate` (`combatRules.js:65-77`) só roda no cliente. O servidor não sabe quem ataca: `combat.hitRoll` (`hitRoll.js:67`) recebe só o alvo e `actor.applyDelta` (`handlers.js:897`) só a ficha.

### Opções
1. **Origem declarada (recomendada):** o cliente manda `src` nos golpes que já passaram por `losGate`; o servidor confere. Pega atraso, cliente velho e portas fechadas no meio do golpe. Limite: um cliente adulterado pode omitir `src`.
2. Exigir `src` sempre. Quebraria dano por habilidade, chat, teste coletivo (`app.js:1129`), queda e arremesso, que não têm linha de visão. Rejeitada.
3. Mover todo o ataque para o servidor. É o certo contra trapaça, mas é refazer o combate. Fora do escopo.

### Mudanças
1. `server/mods/attackSight.js` (novo), só com `api.messageGuards.push` (não edita `handlers.js`):
   - age em `combat.hitRoll` e em `actor.applyDelta` com `delta < 0`, quando existe `msg.src = { sceneId, attackerId, targetId, ranged }`; mestre isento.
   - confere: atacante é token do cliente (`ownsEntity`), senão "Você não controla este token"; `targetId` bate com `msg.targetId`, ou `alvo.actorId === msg.id`, senão "Alvo inválido".
   - pula se atacante ou alvo tem `vehicleId`, `mountId` ou `ride` (a altura real não está na entidade).
   - posições candidatas de cada um: gravada e `api.livePos?.()`. Para cada par, linha do peito (y + 1,2) ao alvo (y + 1,0) no centro e a ±0,35 m de lado do atacante, com `structureBetween`; `ranged` põe as janelas no conjunto ignorado, como em `combatRules.js:74`.
   - recusa só se TODAS as combinações estiverem bloqueadas, com os mesmos textos de `LOS_MSG`.
2. `combatRules.js`: `rollToHit(…, { …, src = null })` manda `src` no pedido (l.198). **Atenção ao `catch` da l.201**: hoje qualquer erro cai na CA 10 e o golpe seguiria. Se a mensagem do erro for uma das de `LOS_MSG`: `app.toast(msg, 'error'); return { hit: false, blocked: true, nat: 0, total: 0 };`.
3. `app.js:910` (**feito pelo pacote C**, dono de `app.js`): `applyDamage(ref, amount, resource = null, src = null)` e `...(src ? { src } : {})` no pedido `actor.applyDelta`.
4. `actionMode.js`: `applyHit(…, { …, src = null })` e l.244 `app.applyDamage(target.id, dmg, null, src)`. Quem monta `src`:
   - corpo a corpo (l.314 e 321), quando `hit.kind === 'token'`: `ranged: false`;
   - tiro dirigido com `targetHit` que passou pela l.367 (l.375): `ranged: true`.
   - **Não** passam `src`: tiro por raio (l.426 e 436: o raio já bate na parede e pode acertar um braço exposto), `classes/service.js:497`, `mods/animalAttack.js` e `app.js:1129`.

### Teste e aceite
`y9_f3p_los_node.mjs`: jogadora e alvo a 1,2 m com parede no meio → `applyDelta` e `hitRoll` com `src` recusados e PV igual (**hoje passam**). Sem parede, passam. Porta fechada recusa e aberta passa. Janela fechada: recusa corpo a corpo, passa tiro. Mestre passa. Atacante de outro dono, recusa. Sem `src`, igual a hoje.
Regressão: `y9_f2a_*` do ataque, `smoke`.

---
## 9. Como rodar
```
powershell -ExecutionPolicy Bypass -File tools/qa/server.ps1 <PORTA>      (reiniciar o PRÓPRIO servidor depois de mexer em server/)
cd tools/qa
node tests/y9_f3p_push_node.mjs <PORTA>          A
node tests/y9_f3p_rolldeath_node.mjs <PORTA>     E
node tests/y9_f3p_los_node.mjs <PORTA>           D
GPU=1 node run.mjs http://localhost:<PORTA> tests/y9_f3p_boxes.mjs     out/f3p_boxes      A (WRITE=1 grava a tabela)
GPU=1 node run.mjs http://localhost:<PORTA> tests/y9_f3p_push.mjs      out/f3p_push       A
GPU=1 node run.mjs http://localhost:<PORTA> tests/y9_f3p_walls.mjs     out/f3p_walls      B
GPU=1 node run.mjs http://localhost:<PORTA> tests/y9_f3p_preset.mjs    out/f3p_preset     C
GPU=1 node run.mjs http://localhost:<PORTA> tests/y9_f3p_rolldeath.mjs out/f3p_rolldeath  E
```
Prova "antes": cliente por `routeSwap` (`tests/v6d_lib.mjs`) ou `serve()` (`y9_walls_lib.mjs`). Servidor: rodar o teste ANTES de implementar e guardar a saída em `out/f3p_*_antes.json`.
Sem `GPU=1` a renderização é por software: contagens valem, tempos não.

## 10. Decisões do dono (o plano segue com o padrão indicado)
1. CD de empurrar = CD de levantar − 3 (mínimo 8); o que é pesado demais para levantar ainda se empurra com CD 18.
2. Empurrão de 1 m, para no primeiro obstáculo; menos de 15 cm é recusado sem gastar o teste.
3. Direção: a até 25° de um lado do móvel, anda reto por esse lado (não raspa na parede).
4. P3: aceitar que não haja transição suave; ou pedir só a dos NPCs (opção parcial do §4, não medida).
5. P4: a qualidade nova só passa a valer depois da preparação (48 a 75 s medidos aqui), com o jogo rodando e um aviso. A alternativa é a tela parada atrás do overlay.
6. P6b: aceitar que a conferência proteja contra atraso e erro, não contra cliente adulterado.

## 11. Não verificado
- Nenhum teste do projeto (smoke, regressão) foi rodado por mim: nada foi alterado no jogo.
- P1: só a varredura e a tabela foram provadas (em Node). Animação, ordem das mensagens e menu são desenho.
- P1: `server/mods/cyberTraffic.js` usa geometria de obstáculos; não conferi se guarda em memória a posição de móveis.
- P6a e P6b: causa lida no código, não reproduzida ao vivo; os testes acima são a reprodução.
- P2: outros mapas, tamanhos e presets (só cidade média, semente 1, alta).
- P3: o motivo do salto entre 50% e 75%.

---
## Anexo A — `public/js/shared/propBox.js` (copiar; testado em Node nos 6 mapas da tabela do §2 e no caso do vão da porta: aberta, fechada, trancada, móvel largo, verga, janela)
```js
// V9 (F3P-1): caixa de colisão dos objetos conhecida pelo SERVIDOR e pelo cliente (mesma conta), para empurrar móveis.
// A tabela PROP_BOXES (shared/propBoxes.js) é GERADA por tools/qa/tests/y9_f3p_boxes.mjs (WRITE=1): id da primitiva → [x0, z0, x1, z1, y0, y1]
// (caixa local, com os parâmetros padrão) + [w, d, h] padrão quando a primitiva tem esses parâmetros.
import { PROP_BOXES } from './propBoxes.js';
import { inRect } from './mapEdge.js';
export const LIFTABLE = /table|mesa|desk|crate|caixote|caixa|box|barrel|barril|rock|pedra|stone|boulder|rocha|shelf|estante|bookcase|cabinet|arm[aá]rio|chest|ba[uú]|sof[aá]|bench|banco|trunk/i;
export const NEVER = /(^|:)(floor|roof|stairs?)\b|^(veh|mount):|\b(bed|cama|bunk|beliche|mattress|colch[aã]o)\b/i;
const num = (v, d) => (Number.isFinite(+v) ? +v : d);

/** O tipo de objeto pode ser levantado/empurrado (sem olhar quem está em cima)? prop.liftable do mestre vence. */
export function isLiftableProp(e) {
  if (!e || e.kind !== 'prop' || e.liftable === false || e.interact?.locked || e.gmOnly) return false;
  if (e.liftable === true) return true;
  const id = String(e.primitive || ''), nm = String(e.name || '');
  return !NEVER.test(id) && !NEVER.test(nm) && (LIFTABLE.test(id) || LIFTABLE.test(nm));
}

/** Caixa local já com parâmetros e escala: { x0, z0, x1, z1, y0, y1 } ou null (modelo importado / primitiva fora da tabela). */
export function boxOf(e) {
  if (!e || e.kind !== 'prop' || e.model) return null;
  const T = PROP_BOXES[e.primitive === 'chest' ? 'pack:chest' : e.primitive]; if (!T) return null;
  const s = e.scale || [1, 1, 1], p = e.params || {}, k = (n, i) => (T[6 + i] > 0 && num(p[n], 0) > 0 ? num(p[n], 0) / T[6 + i] : 1);
  const sx = num(s[0], 1) * k('w', 0), sy = num(s[1], 1) * k('h', 2), sz = num(s[2], 1) * k('d', 1);
  return { x0: Math.min(T[0] * sx, T[2] * sx), z0: Math.min(T[1] * sz, T[3] * sz), x1: Math.max(T[0] * sx, T[2] * sx), z1: Math.max(T[1] * sz, T[3] * sz), y0: T[4] * sy, y1: T[5] * sy };
}

/** CD de Força pelo volume (m³): null = pesado demais; undefined = tamanho desconhecido. prop.liftDc do mestre vence. */
export function liftDcOf(e) {
  if (e?.liftDc != null && Number.isFinite(+e.liftDc)) return +e.liftDc;
  const b = boxOf(e); if (!b) return undefined;
  const v = (b.x1 - b.x0) * (b.y1 - b.y0) * (b.z1 - b.z0);
  return v < 0.15 ? 10 : v < 0.6 ? 13 : v < 1.5 ? 15 : v < 3.5 ? 18 : null;
}

// ------------------------------------------------------------------ retângulos orientados no chão: { x, z, ux, uz, hx, hz, y0, y1 }
export function rectOf(e, pos = e.position) {
  const b = boxOf(e); if (!b || !Array.isArray(pos)) return null;
  const r = num(e.rotation?.[1], 0), c = Math.cos(r), s = Math.sin(r), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  return { x: pos[0] + cx * c + cz * s, z: pos[2] - cx * s + cz * c, ux: c, uz: -s, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2, y0: pos[1] + b.y0, y1: pos[1] + b.y1 };
}
export function segRect(e) {
  const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1, b = e.bottom || 0;
  return { x: (e.a[0] + e.b[0]) / 2, z: (e.a[1] + e.b[1]) / 2, ux: dx / l, uz: dz / l, hx: l / 2, hz: Math.max(0.02, (e.thickness ?? (e.kind === 'wall' ? 0.2 : 0.1)) / 2), y0: b, y1: b + (e.height ?? (e.kind === 'door' ? 2.2 : 3)) };
}
/**
 * Retângulos sólidos de uma parede: a entidade da parede atravessa o vão da porta inteiro, então cada porta encaixada (aberta OU fechada) abre um
 * buraco; sobram os pedaços dos lados, a verga e o que houver embaixo. A porta fechada é obstáculo próprio (segRect dela). Janela não corta: o
 * peitoril barra. Mesmas tolerâncias de shared/reach.js (inOpening). doors = entidades de porta da cena.
 */
export function wallRects(w, doors) {
  const full = segRect(w), L = full.hx * 2, ax = w.a[0], az = w.a[1], tol = Math.max(0.15, full.hz + 0.1), holes = [];
  for (const d of doors) {
    if (!d.a || !d.b) continue;
    const pr = p => [(p[0] - ax) * full.ux + (p[1] - az) * full.uz, -(p[0] - ax) * full.uz + (p[1] - az) * full.ux], A = pr(d.a), B = pr(d.b);
    if (Math.abs(A[1]) > tol || Math.abs(B[1]) > tol) continue;
    const q = segRect(d), t0 = Math.max(0, Math.min(A[0], B[0])), t1 = Math.min(L, Math.max(A[0], B[0]));
    if (t1 - t0 > 0.05 && q.y0 < full.y1 - 0.05 && q.y1 > full.y0 + 0.05) holes.push([t0, t1, q.y0, q.y1]);
  }
  if (!holes.length) return [full];
  const out = [], part = (t0, t1, y0, y1) => { if (t1 - t0 > 0.02 && y1 - y0 > 0.02) out.push({ ...full, x: ax + full.ux * (t0 + t1) / 2, z: az + full.uz * (t0 + t1) / 2, hx: (t1 - t0) / 2, y0, y1 }); };
  holes.sort((a, b) => a[0] - b[0]);
  let at = 0;
  for (const [t0, t1, y0, y1] of holes) { part(at, t0, full.y0, full.y1); part(Math.max(at, t0), t1, y1, full.y1); part(Math.max(at, t0), t1, full.y0, y0); at = Math.max(at, t1); }
  part(at, L, full.y0, full.y1);
  return out;
}
/** Penetração (m) de dois retângulos orientados (≤ 0 = separados). */
export function overlap2(a, b, ox = 0, oz = 0) {
  const dx = b.x - a.x - ox, dz = b.z - a.z - oz; let best = Infinity;
  for (const r of [a, b]) for (let k = 0; k < 2; k++) {
    const nx = k ? -r.uz : r.ux, nz = k ? r.ux : r.uz;
    const ra = a.hx * Math.abs(a.ux * nx + a.uz * nz) + a.hz * Math.abs(-a.uz * nx + a.ux * nz), rb = b.hx * Math.abs(b.ux * nx + b.uz * nz) + b.hz * Math.abs(-b.uz * nx + b.ux * nz);
    const d = ra + rb - Math.abs(dx * nx + dz * nz); if (d < best) best = d; if (best <= 0) return best;
  }
  return best;
}
export const STEP = 0.05, PUSH = 1, MIN_PUSH = 0.15, SNAP = Math.cos(25 * Math.PI / 180);

/** Direção do empurrão: do token para o centro do móvel; a ≤ 25° de um eixo do móvel, segue o eixo (desliza rente à parede). */
export function pushDir(e, from) {
  const r = rectOf(e); if (!r) return null;
  let dx = r.x - from[0], dz = r.z - from[2]; const l = Math.hypot(dx, dz); if (l < 0.05) return null; dx /= l; dz /= l;
  for (const [ax, az] of [[r.ux, r.uz], [-r.ux, -r.uz], [-r.uz, r.ux], [r.uz, -r.ux]]) if (ax * dx + az * dz >= SNAP) return [ax, az];
  return [dx, dz];
}
/** Quanto o móvel anda (m, múltiplo de STEP) e o que segurou. obst = [{ rect, why }]; inside = retângulo andável do mapa. Encostado agora não prende, mas nunca entra mais fundo. */
export function sweepPush(rect, dir, max, obst, inside = null) {
  const near = [], R = Math.hypot(rect.hx, rect.hz) + max + 0.1;
  for (const o of obst) { const q = o.rect; if (!q || q.y1 <= rect.y0 + 0.06 || q.y0 >= rect.y1 - 0.02 || Math.hypot(q.x - rect.x, q.z - rect.z) > R + Math.hypot(q.hx, q.hz)) continue; near.push({ o, d0: Math.max(0, overlap2(rect, q)) }); }
  const n = Math.round(max / STEP); let i = 1, why = null;
  for (; i <= n; i++) {
    const ox = dir[0] * STEP * i, oz = dir[1] * STEP * i;
    const hit = near.find(({ o, d0 }) => overlap2(rect, o.rect, ox, oz) > d0 + 0.01); if (hit) { why = hit.o.why; break; }
    if (inside) { let out = false; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (!inRect(inside, rect.x + ox + a * rect.hx * rect.ux - b * rect.hz * rect.uz, rect.z + oz + a * rect.hx * rect.uz + b * rect.hz * rect.ux)) out = true; if (out) { why = 'edge'; break; } }
  }
  return { dist: +((i - 1) * STEP).toFixed(2), why };
}
```

---
## Anexo B — protótipo do P4 usado na medição final (trocas de texto; aplicar o equivalente nos arquivos)
`sub(arquivo, antigo, novo)` = substituição literal; os trechos "antigo" existem no código de 126c3ed. Faltam aqui os acréscimos da lista de Mudanças do §5 (limpeza de `pending`, aviso, teto, cancelamento ao trocar de cena).
```js
// Protótipo P4: trocas de texto sobre engine/sceneManager.js, app.js e characters/dollMedia.js (nada em public/ é alterado)
import fs from 'node:fs';
const ROOT = 'C:/Users/gallo/Desktop/PUC/Tabletop2/public/js/';
const src = f => fs.readFileSync(ROOT + f, 'utf8').split('\r\n').join('\n');
const sub = (s, a, b, all = false) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 90)); return all ? s.split(a).join(b) : s.replace(a, () => b); };
export function patched() {
  let s = src('engine/sceneManager.js');
  s = sub(s, `  async warmObject(obj, { priority = false, gbuffer = false } = {}) {
    const r = this.engine.renderer;
    if (!r.compileAsync || !obj) return;
    this._ensurePads();`, `  async warmObject(obj, opts = {}) {
    await this._warmObj(obj, opts, null);
    const nx = this._nextGfx; // V9 (P4): qualidade pedida e ainda não aplicada — o que nasce agora também já sai pronto para ela
    if (nx) await this._warmObj(obj, opts, nx);
  }
  /** V9 (P4): compila tudo o que está na cena para a qualidade \`next\` com o jogo rodando na atual. Resolve quando os programas estão prontos. */
  async prewarmGraphics(next) {
    const R = this.engine.renderer;
    this._nextGfx = next;
    this._gateMax = 1;
    try {
      await this._warmObj(this.engine.scene, {}, next);
      await this.warmTokenNow?.();
      for (const fn of this.warmers.values()) { if (this._nextGfx !== next) return false; try { await fn(); } catch { } }
      // compileAsync confere material.currentProgram, que o quadro em andamento devolve ao programa atual: quem manda é a lista de programas
      while (this._nextGfx === next && !R.info.programs.every(p => !p.isReady || p.isReady())) await new Promise(r => setTimeout(r, 30));
      return this._nextGfx === next;
    } finally { this._gateMax = 2; }
  }
  _nextProxy(nx) {
    const sc = this.engine.scene, st = this.engine.settings;
    this._lightProxy();
    const bud = s => { const p = s.shadows ? Math.min(MAX_SHADOW_LIGHTS, s.maxShadowLights ?? 2) : 0, m = s.maxLights ?? 12; return { sp: p, ss: Math.min(1, p), p: m, s: Math.max(2, Math.round(m / 3)) }; };
    const A = bud(st), B = bud(nx), src = this._lp.lights, out = [];
    let nP = 0, nS = 0, nPs = 0, nSs = 0;
    for (const l of src) { if (l.isPointLight) { nP++; if (l.castShadow) nPs++; } else if (l.isSpotLight) { nS++; if (l.castShadow) nSs++; } else { const g = Object.create(l); g.castShadow = l.isDirectionalLight ? !!(nx.shadows && (l.castShadow || l.userData.wantsShadow)) : l.castShadow; out.push(g); } }
    const P = nP + B.p + B.sp - A.p - A.sp, PS = Math.max(0, nPs + B.sp - A.sp), S = nS + B.s + B.ss - A.s - A.ss, SS = Math.max(0, nSs + B.ss - A.ss);
    const pool = (this._nxPool ||= { p: [], s: [] }), mk = (k, i, sh) => { const a = pool[k]; while (a.length <= i) { const l = k === 'p' ? new THREE.PointLight(0xffffff, 0, 0.01, 2) : new THREE.SpotLight(0xffffff, 0, 0.01, 0.3, 0, 2); l.position.set(0, -9999, 0); l.shadow.mapSize.set(16, 16); l.updateMatrixWorld(); a.push(l); } a[i].castShadow = sh; return a[i]; };
    for (let i = 0; i < P; i++) out.push(mk('p', i, i < PS));
    for (let i = 0; i < S; i++) out.push(mk('s', i, i < SS));
    const px = Object.create(sc); px.traverseVisible = cb => { for (const l of out) cb(l); };
    return px;
  }
  async _warmObj(obj, { priority = false, gbuffer = false } = {}, nx = null) {
    const r = this.engine.renderer;
    if (!r.compileAsync || !obj) return;
    const cfg = nx || this.engine.settings, shOn = nx ? !!nx.shadows : r.shadowMap.enabled;
    if (!nx) this._ensurePads();`);
  s = sub(s, `    const sh = this._shadowKindsCached();\n    // V5 (T1): pares`, `    const sh = nx ? { depth: shOn, dist: shOn && (nx.maxShadowLights ?? 2) > 0 } : this._shadowKindsCached();\n    // V5 (T1): pares`);
  s = sub(s, "${r.shadowMap.enabled ? 1 : 0}|${r.shadowMap.type}|${r.toneMapping}|${this.engine.settings?.maxLights ?? ''}|${this._shadowBudgets().point}`;", "${shOn ? 1 : 0}|${r.shadowMap.type}|${r.toneMapping}|${cfg?.maxLights ?? ''}|${shOn ? Math.min(MAX_SHADOW_LIGHTS, cfg.maxShadowLights ?? 2) : 0}`;\n    const sets = (this._warmSets ||= new Map());\n    if (!sets.has(epoch)) sets.set(epoch, new Set());");
  s = sub(s, `    if (this._warmEpoch !== epoch) { this._warmEpoch = epoch; this._warmed = new Set();`, `    if (!nx && this._warmEpoch !== epoch) { this._warmEpoch = epoch; this._warmed = sets.get(epoch);`);
  s = sub(s, `    const done = this._warmed;`, `    const done = sets.get(epoch);`);
  s = sub(s, `        try { pr = Promise.resolve(r.compileAsync(g, this.engine.camera, this._lightProxy())).catch(() => { }); } catch { pr = Promise.resolve(); }`, `        const en = r.shadowMap.enabled; r.shadowMap.enabled = shOn; const nPr = r.info.programs.length;
        try { pr = Promise.resolve(r.compileAsync(g, this.engine.camera, nx ? (proxy ||= this._nextProxy(nx)) : this._lightProxy())).catch(() => { }); } catch { pr = Promise.resolve(); }
        r.shadowMap.enabled = en;
        // V9 (P4): o quadro em andamento devolve material.currentProgram ao programa atual e o compileAsync resolve cedo: a vez só passa quando ESTES programas ficam prontos
        if (nx) { const fresh = r.info.programs.slice(nPr); if (fresh.length) pr = (async () => { while (!fresh.every(p => !p.isReady || p.isReady())) await new Promise(s => setTimeout(s, 16)); })(); }`);
  s = sub(s, `    const waits = [];\n    for (let i = 0; i < jobs.length; i += 2) {`, `    const waits = []; let proxy = null;\n    for (let i = 0; i < jobs.length; i += 2) {`);
  s = sub(s, `    if (this._warmEpoch === epoch) for (const j of jobs) done.add(j[4]);`, `    for (const j of jobs) done.add(j[4]);`);
  s = sub(s, `this.progressive.request('graphics');`, `this.progressive.request('graphics', { overlay: !this._gfxReady });`);
  s = sub(s, `    this.engine.on?.('graphics', (s) => {`, `    this.engine.on?.('graphics', (s) => {\n      this._lightsDirty = true; // V9 (P4)`);
  let a = src('app.js');
  a = sub(a, `  applyGraphics(g) {
    this.engine.applyGraphics(g);
    this.settings.graphics = { ...this.engine.settings };
    this.saveSettings();`, `  async applyGraphics(g) {
    const E = this.engine, next = { ...E.settings, ...g }, S = this.scenes;
    this.settings.graphics = { ...next };
    this.saveSettings();
    const same = ['shadows', 'maxLights', 'maxShadowLights'].every(k => next[k] === E.settings[k]);
    if (S._nextGfx) S._nextGfx = null;
    if (!same) {
      const k = (Math.min(devicePixelRatio || 1, 2) * (next.pixelRatio ?? 1)) / E.renderer.getPixelRatio();
      E.nextRatio = Math.max(1, k); E.pending = next;
      const ok = await S.prewarmGraphics(next);
      if (!ok) return;
      S._nextGfx = null; E.pending = null; E.nextRatio = 1; S._gfxReady = true;
    }
    try { E.applyGraphics(next); } finally { S._gfxReady = false; }`);
  let d = src('characters/dollMedia.js');
  d = sub(d, `const vh = r?.domElement?.height || 900;`, `const vh = (r?.domElement?.height || 900) * (this.app.engine?.nextRatio || 1);`);
  return { 'engine/sceneManager.js': s, 'app.js': a, 'characters/dollMedia.js': d };
}
```

## Revisão do Opus principal (2026-12-22): vale sobre o texto acima
- Aceitos: P1, P2 opção (a), P4 opção (A), P5, P6a, P6b, P6c e as decisões 1, 2, 3, 5 e 6. Decisão 4: sem transição suave (o único caminho barato não esmaece); fica registrada como limite.
- `propBoxes.js` precisa ser refeito no fim de cada fase que criar móvel novo (4 a 7): `y9_f3p_boxes` entra na bateria final de todas.
- Testes no navegador com `GPU=1`. Quem mede tempo mede as duas versões na mesma sessão.
- Pacote B: além dos testes do plano, reconfirmar a parede EXTERNA sumida na vila (pose do "Achado à parte"). Se ainda ocorrer, parar e relatar com a imagem.
