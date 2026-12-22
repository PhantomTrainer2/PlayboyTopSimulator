# Plano F2A — Fase 2, bloco 2.1 (anti-queda, paredes, linha de visão)

Diagnóstico e plano do arquiteto (2026-12-21). Este arquiteto não alterou nada em `public/` nem `server/`. Os testes de reprodução
FALHAM no código atual e servem de critério de aceite depois da correção. "Código atual" = HEAD b537609 + a árvore de trabalho no
momento das rodadas: os blocos 2.2/2.3 já têm mudanças não commitadas (`git status --short public server`: 14 arquivos modificados,
entre eles `engine/interaction.js`, `engine/thirdPerson.js`, `server/mods/gore.js`, `server/mods/rules.js`; novos `mods/deathFall.js`,
`mods/lift.js`, `server/mods/deathState.js`, `server/mods/lift.js`). Nenhum arquivo que este plano altera está nessa lista.

## Como rodar as provas
- Node, sem navegador (2.1e): `node tests/y9_f2a_fuzz_node.mjs 7` (em `tools/qa`) → hoje **FAIL** (sai 1);
  `PROTO=1 node tests/y9_f2a_fuzz_node.mjs 7` (mesmo `engine/physics.js` com o varredor do protótipo `tests/y9_f2a_proto_sweep.js`) → **PASS**.
- Navegador (2.1a/b/c/d/f/g/h): `node run.mjs http://localhost:3400 tests/y9_f2a_repro.mjs out/y9_f2a > out/y9_f2a/repro.json`
  (trava normal do run.mjs). `PROTO=1` instala antes do bloco B o protótipo `tests/y9_f2a_proto_groundGuard.js` no lugar de
  `public/js/mods/groundGuard.js` (prova do conserto 2.1b/c/d). Saída: `result.checks[]` (n, ok, d). B1c, B5 e G0 são CONTROLES
  (passam hoje e têm que continuar passando).
- Medição (não é aceite): `node run.mjs http://localhost:3400 tests/y9_f2a_terrainfloors.mjs out/y9_f2a_tf` — pisos/lajes enterrados
  e tokens abaixo do relevo nos mapas gerados com terreno (para o discriminador do Passo 2).

## 0. Resumo por item

| Item | Causa (status) | Conserto | Arquivos | Risco |
|---|---|---|---|---|
| 2.1a borda | Não existe borda em lugar nenhum: `TokenPhysics.constrain` (physics.js:40-64) só olha paredes; o servidor (`token.move` handlers.js:459-472, `drag` 514-521, moveLimit.js) só confere permissão e distância. **Provado**: correndo de x=12 numa área de 30 m o token chega a x=29,3; jogadora manda x=40 e o servidor grava 40 | Retângulo andável = área da cena ∪ terrenos ∪ imagem de fundo, menos 0,25 m; trava no cliente (constrain) e no servidor (mod novo) | `shared/mapEdge.js` (novo), `engine/physics.js`, `server/mods/posGuard.js` (novo) | Médio: mapa feito à mão maior que a "Área" (padrão ±50 m) passa a ter borda |
| 2.1b y sob o terreno | `terrain._raycast` não acerta raio que COMEÇA dentro do relevo (terrain.js:902) e `surfaceHeightAt` (sceneManager.js:1045-1052) cai no chão escondido sob o terreno (y = hOffset−0,08 = −1,57 m com relevo de 6 m). Uma vez embaixo, todo raio seguinte começa embaixo: fica preso. **Provado** (B1 0,1 s: 6,8 m dentro do morro e continua a −1,57 m no plano; B2: terreno levantado sob o token parado → ao andar vai para −1,57; B4: token 1,5 m dentro do morro com y ≥ 0 fica lá) | Gancho de altura "nunca abaixo do terreno" SÓ quando não há piso sob o pé (discriminador: altura achada = chão escondido/plano de fundo/0) + cão de guarda (última posição válida) | `mods/groundGuard.js` (novo) | Baixo: o controle B5 (porão dentro do morro) passa com o protótipo; nenhum piso andável enterrado nos mapas gerados (medido) |
| 2.1c ladeiras/degraus/vãos | Mesma causa do 2.1b nas subidas íngremes: o raio parte de y+0,6 m; passo > 0,6 m de subida (0,1 s correndo = 0,576 m de avanço) começa dentro do morro. **Provado** (andar a 1/30 s acompanha; correr a 0,1 s afunda). Escadas: nada novo reproduzido (v5d_stairs cobre) | O mesmo gancho do 2.1b. Inclinação máxima: NÃO planejada aqui (colide com 2.2) | `mods/groundGuard.js` | Baixo |
| 2.1d braseiro | "Andar até o objeto" (carry.js:16-27 `walkTo`, items.js:73-85 `walkNear`, stow.js:58-62, furniture `approach`) calcula y com raio de y+0,6 m no ponto pedido: objeto morro acima → raio começa dentro do morro → token vai para baixo do relevo. Braseiros ficam em morros e em adarves (horror-village y até 4,6; vila 2,7; cidade medieval 6–30 m). **Provado** (B3, amostra a cada 25 ms): "Carregar" o braseiro 3,3 m morro acima → aos 28 ms o token está em y=−1,57, 2,76 m DENTRO do morro; só volta porque o `settle` do mod de água (y < −0,1) o sobe depois. Com relevo mais baixo (y ≥ −0,1) ninguém corrige | O mesmo gancho (todos esses usam `surfaceHeightAt`) + cão de guarda (pega também `firewater/ui.js` `walkTo`, que nem recalcula y) | `mods/groundGuard.js` | Baixo |
| 2.1e atravessar parede | `sweepCapsule` (geometry.js:149-172) só detecta túnel pelo cruzamento ESTRITO do eixo (geometry.js:19, exclui a ponta comum) e depois empurra com `resolveCircle` (119-143) para o ponto mais perto de cada segmento, um de cada vez. **Provado em Node**: quina de sala (passo diagonal ≥ 0,50 m, ex. 0,576 m a 0,1 s) sai da sala; vão de 30 cm passa; ângulo agudo cruza; caixa encostada na parede engole o token; arrasto longo atravessa T/L | Varredura contínua (tempo de impacto contra a caixa real da parede + raio, desliza, nunca empurra) só no `constrain` | `shared/geometry.js` (função nova `sweepCircle`), `engine/physics.js` | Médio (núcleo do andar): por isso fica por último, com regressão |
| 2.1f encostar | (1) Menu da parede usa o ponto do CHÃO atrás da parede (`groundPoint`, interaction.js:522) para escolher o lado: **provado** — clique na parte baixa encosta o token do OUTRO lado (z −1 → +0,40); clique na parte alta não mostra o menu (ponto a 10 m). (2) `findWall` rejeita a 0,25 m das pontas: na junta de duas paredes não acha nenhuma (**provado**). (3) folga: `lean_wall` põe o centro a 0,238 m da face (< raio 0,25) | `findWall` com `from` (lado/distância pelo token) e ponta "grudada"; `leanSpot` com folga ≥ raio+3 cm e sem atravessar; menu da parede com a posição viva do token; servidor recusa teleporte de postura através de parede | `actions/social.js`, `mods/social.js`, `server/mods/posGuard.js` | Baixo |
| 2.1g ataque através de parede | `meleeTarget` (actionMode.js:139-146) não olha parede; `meleeStrike`/`fireShot` com `targetHit` pulam o raio (actionMode.js:297, 393); `rangeGate` (combatRules.js:52) só distância. **Provado**: parede de 20 cm entre os dois, `meleeTarget` devolve o alvo; `castRay` no mesmo caminho dá "wall" | `losGate` novo em combatRules (shared/reach.js `structureBetween`), aplicado no golpe, no tiro dirigido, no ataque do combate, na ficha e nas habilidades | `engine/combatRules.js`, `engine/actionMode.js`, `combat.js`, `app.js`, `classes/service.js` | Baixo |
| 2.1h sentar | `sit` grava `stand = assento + frente × 0,75` sem olhar nada (furniture.js:144-145); `useBed` idem pelo lado (176-177); `hideIn` (213-215); `standUp` (movement.js:356-376) teleporta para lá. **Provado**: parede 0,55 m à frente → levanta do outro lado, sobreposto à parede e PRESO (anda 0,14 m e 0 nas outras 3 direções); mesa à frente → levanta dentro da mesa, preso. Taverna gerada, ação real: 42 de 80 pontos de levantar ruins (38 dentro da mesa comunal, 4 camas do andar de cima através da parede) | Ponto de levantar livre (frente, lados, trás; sem parede no meio e sem sobrepor parede/objeto; senão onde o token estava) + servidor recusa levantar através de parede | `actions/furniture.js`, `server/mods/posGuard.js` | Baixo (furniture.js pode ser tocado pelo 2.3f: avisar) |

## 1. Fatos gerais (verificados no código)
- **O servidor não decide colisão hoje**: `token.move` (server/handlers.js:459-472) confere dono e combate; `drag` (514-521) só
  repassa; `server/mods/moveLimit.js` limita a distância (balde) de jogador. Nada de parede, borda ou terreno. O servidor tem as
  entidades de parede/porta/janela (shared/reach.js `structureBetween` já roda no servidor: gore.js, firewater.js, reach.js) e a
  `scene.bounds`, mas não tem o campo de alturas do terreno (terrain.js importa three) nem os contornos de objetos (vêm das malhas).
- **Pelo P2P o servidor não vê o caminho** (interaction.js:946, amostra de auditoria a cada 0,4 s): conferir parede no servidor
  entre amostras de andar daria falso positivo em esquina (o caminho real faz a curva). Por isso o servidor só confere parede nos
  TELEPORTES CURTOS de postura (encostar/levantar), que são retas de verdade.
- `water/swim.js:35-47` (`settle`, bloco 2.2) já sobe para a superfície um token parado fora d'água com y < −0,1: por isso um token
  criado 1,5 m dentro do morro em y < 0 "volta" sozinho (B4 da 1ª rodada), mas abaixo do relevo com y ≥ 0 nada corrige (B4 atual, B2).
- Andar em 3ª pessoa: interaction.js:1088-1090 (numeração da árvore de trabalho; o 2.3e acrescentou linhas no arquivo) — y no
  ponto pedido (raio de y+0,6) e `constrain` só mexe em XZ. Passo máximo: dt
  limitado a 0,1 s (renderer.js:164) × 5,76 m/s = 0,576 m.
- Mapas gerados: em todos os 36 tipos (tamanho médio, semente 1) nenhum token fica fora de `scene.bounds`; só arranha-céus de fundo
  (japan-modern até 56 m fora, cyberpunk "neon-flash" a 180 m) — não são andáveis. O terreno gerado fica dentro da área. Logo a
  área da cena serve de borda para mapas gerados (medido em Node, script descartável).

## 2. Opções e recomendação
- **2.1a borda**: (A) só cliente — fácil, mas jogador com cliente velho/arrasto P2P sai; (B) cliente + servidor com o MESMO cálculo
  puro (`shared/mapEdge.js`) — **recomendada**; (C) borda = extensão de todo o conteúdo — pega os arranha-céus de fundo (180 m) e é
  cara no servidor. Retângulo: área da cena (o mestre já ajusta em Névoa → "Área"/"Ajustar ao conteúdo") ∪ terrenos ∪ imagem de fundo.
- **2.1b/c/d**: (A) consertar `terrain._raycast` para acertar raio que começa embaixo — mexe também no clique do mouse e na câmera
  (raios que nascem dentro do morro); (B) gancho em `sceneManager.surfaceHeightAt` — arquivo compartilhado; (C) **recomendada**: mod
  novo que registra um `heightHook` (o ponto de extensão que já existe, sceneManager.js:140) + cão de guarda. Zero edição em arquivo
  compartilhado; vale para todo chamador de `surfaceHeightAt` (andar, pular, cair, carregar, pegar, guardar, sentar). Servidor:
  sem campo de alturas — fica no cliente (decisão abaixo).
- **2.1e**: (A) diminuir o sub-passo do `sweepCapsule` — não resolve quina/vão (a falha é geométrica, não de passo); (B) trocar
  `sweepCapsule` em geometry.js — muda também `climb.js:296` (bloco 2.2); (C) **recomendada**: função nova `sweepCircle` e só o
  `TokenPhysics.constrain` passa a usá-la. Medido em Node: mesma mobilidade (porta 1,0 m 20/20, 0,8 m 18/20 nas duas; avanço médio
  0,534 nas duas), custo 6–8 µs por chamada nas duas.
- **2.1g**: (A) LOS dentro de `rangeGate` — pegaria pontos de área e teleportes de habilidade; (B) **recomendada**: `losGate` separado,
  chamado onde há alvo-entidade. Janela: corpo a corpo bloqueia em janela fechada (= shared/reach.js); tiro passa e quebra o vidro
  (= `castRay` de hoje).
- **2.1f/2.1h**: corrigir no cliente onde o ponto nasce + servidor recusando o teleporte de postura através de parede (fica onde estava).

## 3. Plano fechado (ordem: menor risco e maior impacto primeiro)
Todos os comentários novos começam com `// V9 (2.1x)`. Nenhum shader, nenhuma luz nova. Arquivos compartilhados (app.js) só com
edições pequenas.

### Passo 1 — 2.1g linha de visão do ataque
1. `public/js/engine/combatRules.js`
   - Depois da linha 6: `import { structureBetween } from '../shared/reach.js';`
   - Depois de `rangeGate` (termina na linha 58), acrescentar:
     ```js
     // V9 (2.1g): linha de visão do ataque — parede, porta fechada (e janela fechada no corpo a corpo) entre o peito do atacante e o
     // alvo bloqueia ANTES de qualquer dado. Tiro passa pela janela (o vidro quebra: actionMode.castRay). Alvo que é a própria
     // estrutura (parede/porta/janela) não passa por aqui. → mensagem | null
     export const LOS_MSG = { wall: '🧱 Tem uma parede no caminho.', door: '🚪 A porta está fechada no caminho.', window: '🪟 A janela está fechada no caminho.' };
     export function losGate(app, attackerId, targetId, { ranged = false } = {}) {
       if (!attackerId || !targetId || attackerId === targetId || typeof targetId !== 'string') return null;
       const t = app.store.entity(targetId);
       if (!t || (t.a && t.b)) return null;
       const a = posOf(app, attackerId), b = posOf(app, targetId);
       if (!a || !b) return null;
       const all = Object.values(app.store.scene?.entities || {}), skip = new Set([attackerId, targetId]);
       // tiro: janela fechada não bloqueia — vai no `ignore` (NÃO tirar da lista: a janela continua sendo o vão que dispensa a parede
       // em volta, shared/reach.js:97 `inOpening`; sem ela na lista a parede bloquearia o tiro pela janela)
       if (ranged) for (const e of all) if (e.kind === 'window') skip.add(e.id);
       const hit = structureBetween(all, [a[0], a[1] + 1.2, a[2]], [b[0], b[1] + (t.kind === 'token' ? 1.0 : 0.5), b[2]], skip);
       return hit ? (LOS_MSG[hit.kind] || LOS_MSG.wall) : null;
     }
     ```
2. `public/js/engine/actionMode.js`
   - Linha 14: incluir `losGate` no import de `./combatRules.js`.
   - `meleeTarget`: depois da linha 144 e depois da linha 153 (os dois `if (... angleTo(dir) > half) continue;`):
     `if (losGate(app, view.e.id, v.e.id)) continue; // V9 (2.1g): atrás de parede não é alvo (cai na parede à frente, linhas 158-160)`
   - `meleeStrike`, depois da linha 300:
     `if (opts.targetHit && (opts.targetHit.kind === 'token' || opts.targetHit.kind === 'prop')) { const wall = losGate(app, tokenId, opts.targetHit.id); if (wall) { app.toast(wall, 'error'); return null; } } // V9 (2.1g)`
   - `fireShot`, depois da linha 363 (`let targetHit = opts.targetHit || null;`):
     `if (targetHit && (targetHit.kind === 'token' || targetHit.kind === 'prop') && losGate(app, tokenId, targetHit.id, { ranged: true })) targetHit = null; // V9 (2.1g): o raio decide (acerta a parede)`
3. `public/js/app.js` (pequeno): linha 20 importar também `losGate as _losGate`; depois da linha 1184:
   `losGate(attackerId, targetId, opts) { return _losGate(this, attackerId, targetId, opts); } // V9 (2.1g)`; linha 1202 vira
   `const msg = this.rangeGate(me, tid, range) || this.losGate(me, tid, { ranged: range > 2.4 }); // V9 (2.1g)`.
4. `public/js/combat.js`: depois da linha 330 (ramo corpo a corpo, depois da investida e da conferência de distância):
   `const wall = app.losGate?.(attackerId, tv.e.id); if (wall) { app.toast(wall, 'error'); return null; } // V9 (2.1g): antes de gastar a ação`
   (o ramo à distância já converte o alvo na parede, linhas 344-347).
5. `public/js/classes/service.js:270`: `farMsg ||= app.rangeGate(...) || app.losGate?.(tokenId, id, { ranged: (ab.range || 1.5) > 2.4 });`
   (habilidade com alvo-token; ponto de área/teleporte, linha 271, fica como está).
- Desempenho: em `meleeTarget` o `losGate` só roda para quem já passou no cone e no alcance (poucos); se o implementador quiser,
  aceite um 4º parâmetro `{ list }` para montar `Object.values(entities)` uma vez por chamada (cidade com ~6 000 entidades).
- Aceite: `y9_f2a_repro` G1, G2 OK e G0 continua OK; regressão `x5_a1_rules.mjs`, `v5e_combat.mjs` sem falha nova.
- Não cobre: `mods/animalAttack.js:84` (montaria, bloco 2.3) e o servidor (o dano chega por `actor.applyDelta`, sem atacante).

### Passo 2 — 2.1b / 2.1c / 2.1d piso de segurança
1. Criar `public/js/mods/groundGuard.js` = cópia de `tools/qa/tests/y9_f2a_proto_groundGuard.js` (cabeçalho com `// V9 (2.1b/c/d)`).
   Carrega sozinho (`/api/mods`, ordem alfabética, depois de `levels`). Dois pedaços:
   - `heightHooks.push((x, z, fromY, y) => …)`: SÓ quando a altura achada é "chão nenhum" — a do chão escondido do núcleo
     (`|y − scenes.ground.position.y| < 0,02`; terrain.js:521 põe em hOffset − 0,08), a do plano da imagem de fundo ou o padrão 0
     (`|y| < 0,003`) — devolve `max(y, relevo)` com o relevo de `tv.surfaceHeightAt(x, z)` (analítico, O(1)) de cada terreno.
     Se o raio achou um piso/laje/degrau (porão ou caverna feitos com lajes dentro do morro), não mexe. Sobre água
     (`app.water.world.query`) não mexe — nado/vadear/leito virtual continuam com o bloco 2.2.
   - cão de guarda a cada 0,3 s nos tokens pelos quais o cliente responde (jogador: os seus; mestre: os sem dono jogador online):
     > 5 cm abaixo do relevo E sem piso sob o pé (`scenes.surfaceHeightAt(x, z, y + 0,3, id)` — que já passa pelo gancho — dá mais
     de 5 cm acima do pé) → última posição válida (≤ 4 m) ou a superfície; pula token escondido, corpo pendurado (`e.rig`, horror/acts.js:125-132),
     veículo, montaria, escalada,
     nado/mergulho e arrasto em curso; grava com `store.moveToken`.
2. Nada mais muda: `carry.js`, `items.js`, `stow.js`, `furniture.js`, `movement.js` e o andar usam `surfaceHeightAt` e passam a receber
   a altura certa. `firewater/ui.js:43-55` e `bathroom/ui.js:50-56` (`walkTo` que mantém o y) ficam cobertos pelo cão de guarda.
- Aceite: `y9_f2a_repro` B1, B2, B3, B4 OK e o controle B5 (token numa laje dentro do morro continua nela) OK (com o protótipo:
  ver §5); B1c continua OK; regressão `v8y_cavewalk.mjs` (cidade com colinas + caverna) e `y9_footprints.mjs`,
  `y9_fow_slope.mjs`, `v7y_walk.mjs`, `v5d_stairs.mjs`, `v5s_swim.mjs`, `v7p_water.mjs`, `v6a_ice.mjs` sem falha nova.

### Passo 3 — 2.1h ponto de levantar livre
`public/js/actions/furniture.js`
1. Imports: `import { structureBetween } from '../shared/reach.js';` e `import { distPointSegment } from '../shared/geometry.js';`
2. Helper novo antes de `sit` (linha 118):
   ```js
   // V9 (2.1h): ponto de levantar LIVRE — o 1º candidato (direções na ordem, a `dist` e a `dist + 0,25`) sem parede/porta/janela fechada
   // entre o assento e ele (altura da mão), com chão no MESMO andar (desnível ≤ 0,45 m) e sem o corpo (raio do token, faixa
   // base..base+1,7) sobrepor parede ou entrar em objeto (inclusive o próprio móvel: banco comprido). Nenhum livre → null (quem chama usa a posição
   // atual do token; `approach` ainda confere o alcance, então não dá para sentar através de parede).
   function freeStand(app, tok, view, seat, base, dirs, dist) {
     const all = Object.values(app.store.scene?.entities || {}), skip = new Set([tok.id]); // o PRÓPRIO móvel conta: em pé em cima/dentro do banco ou da cama não vale
     const r = app.physics?.radiusOf?.(tok) ?? 0.25;
     const blocked = (x, z) => {
       const segs = app.physics?.near ? [...app.physics.near(x, z, r + 0.6)] : [];
       const byId = new Map();
       for (const s of segs) {
         if (!s.move || skip.has(s.id) || (s.top !== undefined && (s.top <= base + 0.05 || s.bottom >= base + 1.7))) continue;
         if (distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]).d < (s.thickness || 0) / 2 + r - 0.01) return true;
         if (!s.thickness && s.id) { let l = byId.get(s.id); if (!l) byId.set(s.id, l = []); l.push(s); }
       }
       for (const l of byId.values()) { if (l.length < 3) continue; /* contorno de objeto (sem espessura) com o ponto do lado de dentro de todos; U aberto de escada também conta — conservador para ponto de levantar */ let sg = 0, inside = true; for (const s of l) { const c = (s.b[0] - s.a[0]) * (z - s.a[1]) - (s.b[1] - s.a[1]) * (x - s.a[0]); const k = c > 0 ? 1 : -1; if (sg && k !== sg) { inside = false; break; } sg = k; } if (inside) return true; }
       return false;
     };
     for (const d of dirs) for (const k of [dist, dist + 0.25]) {
       const p = seat.clone().addScaledVector(d, k);
       if (structureBetween(all, [seat.x, base + 1, seat.z], [p.x, base + 1, p.z], skip)) continue;
       if (Math.abs(app.scenes.surfaceHeightAt(p.x, p.z, base + 0.6, tok.id) - base) > 0.45) continue; // sem chão neste andar (beira de mezanino, vão de escada)
       if (!blocked(p.x, p.z)) return p;
     }
     return null;
   }
   ```
3. `sit`, linha 144: `const side = worldDir(view, 1, 0);`
   `const stand = freeStand(app, tok, view, seat, base, [face, side, side.clone().negate(), face.clone().negate()], 0.75) || new THREE.Vector3(tok.position[0], base, tok.position[2]); // V9 (2.1h)`
4. `useBed`, linha 176: `const stand = freeStand(app, tok, view, center, base, [sideDir, sideDir.clone().negate(), head.clone().negate()], halfW + 0.45) || new THREE.Vector3(tok.position[0], base, tok.position[2]); // V9 (2.1h)`
5. `hideIn`, linha 213: `const stand = freeStand(app, tok, view, c, base, [front, worldDir(view, 1, 0), worldDir(view, -1, 0)], (box.max.z - box.min.z) / 2 + 0.5) || new THREE.Vector3(tok.position[0], base, tok.position[2]); // V9 (2.1h)`
6. `movement.js` `standUp` NÃO muda (o ponto gravado já é bom; sentados antigos com ponto ruim: o servidor recusa — Passo 5).
- Observação: o ponto de levantar é calculado ANTES de `approach` (furniture.js:145-146) e também é o destino de "andar até o
  móvel"; um ponto livre melhora as duas coisas.
- Aceite: `y9_f2a_repro` H1, H2, H3 OK (H3 agora também reprova desnível > 0,45 m entre o assento e o chão no ponto; H1/H2:
  `andouAoSair` ≥ 0,5 m em pelo menos 2 direções); regressão `v5k_sit.mjs`,
  `v6b_sittalk.mjs`, `v5p_onsen.mjs` sem falha nova.

### Passo 4 — 2.1f encostar
`public/js/actions/social.js`
1. Import: `import { structureBetween } from '../shared/reach.js';`
2. `findWall(app, pos, { id = null, reach = REACH, from = null } = {})` (linha 143), com `const P = from || pos;`:
   - linha 155 (pontas): `if (t < -0.35 || t > len + 0.35) continue; const tc = Math.max(0.25, Math.min(len - 0.25, t)); // V9 (2.1f): junta de paredes`
   - linhas 158 e 160 (lado e distância): `P` no lugar de `pos` (o lado é o do TOKEN, não o do clique);
   - linhas 163 (vão de porta/janela) e 164 (ponto na face): `tc` no lugar de `t`;
   - objetos (linhas 171-172): `flatDist(e.position, P)` e `propFace(v, P)`.
3. `leanSpot` (linhas 213-234): linha 215 vira `const cur = app.scenes.view(e.id)?.displayPos?.toArray() || e.position, from = near || cur;`
   (árvore continua com `from`); linha 226: `target = findWall(app, from, { id: targetId, from: cur })`; linha 216, distância
   `const dist = st.on === 'tree' ? leanDist(app, e, st.id) : Math.max(leanDist(app, e, st.id), (app.physics?.radiusOf?.(e) ?? 0.25) + 0.03); // V9 (2.1f)`;
   antes do `return`: `if (structureBetween(Object.values(app.store.scene?.entities || {}), [cur[0], (cur[1] || 0) + 1, cur[2]], [x, y + 1, z], new Set([e.id]))) return null; // V9 (2.1f): nunca do outro lado`.
4. `public/js/mods/social.js` linhas 110-111: `const live = app.scenes.view(actor.id)?.displayPos?.toArray() || actor.position;`
   `const spot = S.findWall(app, at || live, { id: e.id, reach: 3.5, from: live }); if (!spot || flatDist(live, [spot.x, 0, spot.z]) > 3.5) return [];`
   (linha 112 fica igual: o lado vem da posição viva dentro do `leanSpot`).
- Aceite: `y9_f2a_repro` F1, F2, F3, F4 OK; regressão `v5k_lean.mjs`, `v5k_ui.mjs`.

### Passo 5 — 2.1a borda do mapa + guarda de posição no servidor
1. Criar `public/js/shared/mapEdge.js` (puro):
   ```js
   // V9 (2.1a): borda do mapa — retângulo onde o CENTRO de um token pode ficar (cliente: engine/physics.js; servidor: server/mods/posGuard.js).
   // Andável = área da cena (scene.bounds, a "Área" do painel da névoa) ∪ cada terreno ∪ a imagem de fundo, menos o raio do corpo.
   // Quem já está fora (mapa antigo, o mestre pôs lá) só pode andar de volta: não se afasta mais.
   export const EDGE_PAD = 0.25;
   export function boundsRect(scene) {
     const b = scene?.bounds || {}, x0 = Number.isFinite(+b.minX) ? +b.minX : -50, z0 = Number.isFinite(+b.minZ) ? +b.minZ : -50, s = +b.size > 0 ? +b.size : 100;
     return { x0, z0, x1: x0 + s, z1: z0 + s };
   }
   export function walkRect(scene, terrains = []) {
     const r = boundsRect(scene);
     const add = (x0, z0, x1, z1) => { r.x0 = Math.min(r.x0, x0); r.z0 = Math.min(r.z0, z0); r.x1 = Math.max(r.x1, x1); r.z1 = Math.max(r.z1, z1); };
     for (const t of terrains) { const h = (+t.size || 80) / 2, c = t.center || [0, 0]; add(c[0] - h, c[1] - h, c[0] + h, c[1] + h); }
     const bg = scene?.background;
     if (bg?.image) { const w = (+bg.width || 30) / 2, d = (+bg.height || 30) / 2, ox = +bg.offsetX || 0, oz = +bg.offsetZ || 0; add(ox - w, oz - d, ox + w, oz + d); }
     return r;
   }
   export const inRect = (r, x, z, pad = EDGE_PAD) => x >= r.x0 + pad && x <= r.x1 - pad && z >= r.z0 + pad && z <= r.z1 - pad;
   export function clampToRect(r, from, to, pad = EDGE_PAD) {
     const lim = (v, f, lo, hi) => Math.max(Math.min(lo, Number.isFinite(f) ? f : lo), Math.min(Math.max(hi, Number.isFinite(f) ? f : hi), v));
     const x = lim(+to[0], +from?.[0], r.x0 + pad, r.x1 - pad), z = lim(+to[2], +from?.[2], r.z0 + pad, r.z1 - pad);
     return x === +to[0] && z === +to[2] ? to : [x, to[1], z];
   }
   ```
2. `public/js/engine/physics.js`: import `{ boundsRect, walkRect, inRect, clampToRect }` de `../shared/mapEdge.js`; método novo
   ```js
   /** V9 (2.1a): borda do mapa (mesma regra do servidor, server/mods/posGuard.js). Veículo/montaria: o próprio controle decide. */
   edge(entity, from, pos) {
     const sc = this.store.scene;
     if (!sc || entity.vehicleId || entity.mountId || inRect(boundsRect(sc), pos[0], pos[2])) return pos;
     return clampToRect(walkRect(sc, (this.scenes.viewsOf?.('terrain') || []).map(v => v.e)), from, pos);
   }
   ```
   e o `return` da linha 63 vira:
   `const out = [res.x, to[1], res.z], e2 = this.edge(entity, from, out); return { pos: e2 === out ? out : e2.slice(), blocked: res.blocked || e2 !== out };`
   (o mestre com Alt continua livre: `collides` devolve falso antes).
3. Criar `server/mods/posGuard.js` (carrega depois de `moveLimit.js` — ordem alfabética — e por isso embrulha POR FORA: corrige a
   posição antes do balde de distância). Esqueleto:
   ```js
   // V9 (2.1a/2.1f/2.1h): guarda de posição dos tokens de JOGADOR (o mestre continua livre).
   //  - borda do mapa (public/js/shared/mapEdge.js, mesma conta do cliente): fora do retângulo andável → para na borda;
   //  - teleporte de postura (encostar = mudança com `social`, sentar/levantar = com `furniture`) que ATRAVESSA parede/porta/janela
   //    fechada (shared/reach.js) → fica onde estava. O andar comum não é conferido contra parede (o P2P só manda amostras).
   import { boundsRect, walkRect, inRect, clampToRect } from '../../public/js/shared/mapEdge.js';
   import { structureBetween } from '../../public/js/shared/reach.js';
   export function register(api) {
     const { handlers, isGM } = api;
     const sceneOf = (room, id) => room.state.scenes[id] || null;
     const wrap = (name, fn) => { const orig = handlers[name]; if (orig) handlers[name] = (client, room, msg) => fn(orig, client, room, msg); };
     const guarded = (client, sc, tok, ch = tok) => tok?.kind === 'token' && !isGM(client) && sc?.physics?.tokenCollision !== false && !ch.vehicleId && !tok.vehicleId && !ch.mountId && !tok.mountId && !ch.climbing && !tok.climbing;
     function edge(sc, tok, pos) {
       if (!Array.isArray(pos) || pos.length < 3 || inRect(boundsRect(sc), +pos[0], +pos[2])) return pos;
       return clampToRect(walkRect(sc, Object.values(sc.entities).filter(e => e.kind === 'terrain')), tok.position, pos);
     }
     wrap('token.move', (orig, client, room, msg) => { const sc = sceneOf(room, msg?.sceneId), tok = sc?.entities[msg?.id]; if (guarded(client, sc, tok)) msg.position = edge(sc, tok, msg.position); return orig(client, room, msg); });
     wrap('drag', (orig, client, room, msg) => { const sc = sceneOf(room, msg?.sceneId), tok = sc?.entities[msg?.id]; if (guarded(client, sc, tok)) msg.position = edge(sc, tok, msg.position); return orig(client, room, msg); });
     wrap('entity.update', (orig, client, room, msg) => {
       const sc = sceneOf(room, msg?.sceneId);
       if (sc && !isGM(client)) for (const u of (msg.updates || [{ id: msg.id, changes: msg.changes }])) {
         const tok = sc.entities[u?.id], ch = u?.changes;
         if (!ch || !Array.isArray(ch.position) || !guarded(client, sc, tok, ch)) continue;
         if (('social' in ch || 'furniture' in ch) && Array.isArray(tok.position)) {
           const a = tok.position, b = ch.position;
           if (structureBetween(Object.values(sc.entities), [a[0], (a[1] || 0) + 1, a[2]], [b[0], (b[1] || 0) + 1, b[2]], new Set([tok.id]))) { ch.position = a.slice(); continue; }
         }
         ch.position = edge(sc, tok, ch.position);
       }
       return orig(client, room, msg);
     });
   }
   ```
   (Se `msg.updates` não existir, o handler original lê `msg.changes`: o objeto `u.changes` É `msg.changes`, a troca vale.)
   Conferir no implementador: o caminho relativo do import funciona como em `server/mods/gore.js`/`firewater.js` (que já importam
   `public/js/shared/reach.js`) — copiar a mesma forma de import deles.
- Aceite: `y9_f2a_repro` A1, A2 OK; regressão `x5_a2_movelimit.mjs`, `v7r_move.mjs`, `v7p_move.mjs`, `v5k_lean.mjs`, `v5k_sit.mjs`.

### Passo 6 — 2.1e colisão contínua
1. `public/js/shared/geometry.js`: depois de `sweepCapsule` (linha 172) acrescentar `sweepCircle(fromX, fromZ, toX, toZ, radius,
   segments, yMin, yMax)` = cópia das linhas 8-101 de `tools/qa/tests/y9_f2a_proto_sweep.js` (sem imports; renomear
   `EPS` → `SWEEP_EPS`, `insideOwnPolygon` → `_insideClosed`, `toi` → `_toiWall`, `sweepCapsule` → `sweepCircle`, para não colidir
   com nomes do geometry.js). Retorno igual: `{ x, z, blocked }`.
   `sweepCapsule` e `resolveCircle` ficam como estão (climb.js:296 e `depenetrate` continuam usando).
2. `public/js/engine/physics.js`: import `sweepCircle`; linhas 49 e 57 trocam `sweepCapsule(` por `sweepCircle(`.
- Depois do Passo 5 o modo `PROTO=1` do fuzz deixa de funcionar (a cópia temporária do physics.js não reescreve o import relativo
  de `../shared/mapEdge.js`); o aceite é SEM `PROTO`, com o arquivo real.
- Aceite: `node tests/y9_f2a_fuzz_node.mjs 7` e `… 11` saem 0 com o arquivo real (sem PROTO) e `quina45.saiu=false`; mobilidade
  igual à de hoje (porta 1,0 m 20/20, 0,8 m 18/20); regressão de andar no navegador: `v5d_stairs.mjs`, `v7y_walk.mjs`,
  `v8y_cavewalk.mjs`, `v7z_cyber_walk.mjs`, `y9_otim_move.mjs`, `v5d_climb.mjs`, e o `y9_f2a_repro` inteiro.

## 4. Arquivos que o plano altera (para evitar conflito)
Novos: `public/js/shared/mapEdge.js`, `public/js/mods/groundGuard.js`, `server/mods/posGuard.js`.
Editados: `public/js/engine/physics.js`, `public/js/shared/geometry.js` (só acréscimo), `public/js/engine/combatRules.js`,
`public/js/engine/actionMode.js`, `public/js/combat.js`, `public/js/app.js` (3 linhas), `public/js/classes/service.js` (1 linha),
`public/js/actions/furniture.js`, `public/js/actions/social.js`, `public/js/mods/social.js`.
NÃO toca: `interaction.js`, `movement.js`, `climb.js`, `swim.js`, `thirdPerson.js`, `sceneManager.js`, `terrain.js`, `levels.js`.
Atenção: `furniture.js` (2.3f Força/móveis) e `actionMode.js`/`combat.js` (2.3a morte?) podem ser tocados no 2.3 — combinar a ordem.
Testes deste bloco (já criados, só QA): `tools/qa/tests/y9_f2a_repro.mjs` (navegador, aceite), `y9_f2a_fuzz_node.mjs` (Node, aceite do
2.1e), `y9_f2a_terrainfloors.mjs` (medição), protótipos `y9_f2a_proto_sweep.js` e `y9_f2a_proto_groundGuard.js` (base do código dos
Passos 2 e 6; depois da implementação o PROTO=1 deixa de ser necessário).

## 5. Evidências (rodadas)
Arquivos em `tools/qa/out/y9_f2a/`: `repro_r5.json` (código atual, rodada final), `repro_r4.json`, `repro_rodada2.json`/`repro_rodada3.json`
(rodadas anteriores), `repro_proto.json` (PROTO=1, só o bloco B muda); `tools/qa/out/y9_f2a_tf/tf.json` (medição dos mapas).

**Node, 2.1e** (`node tests/y9_f2a_fuzz_node.mjs 7`, 48 000 passos por linha; atual → sai 1 / PROTO=1 → sai 0 nas sementes 7, 11, 23, 99, 1234):

| sala / modo | atual: cruzou meio da parede | saiu da sala | passou vão de 30 cm | corpo sobreposto | centro dentro da caixa | protótipo |
|---|---|---|---|---|---|---|
| L e T / arrastar | 8 | 1 | – | 0 | – | 0 em tudo |
| vão 30 cm / andar | 0 | 0 | 48 | 0 | – | 0 |
| vão 30 cm / arrastar | 14 | 2 | 38 | 0 | – | 0 |
| ângulo 20° / andar | 5 | 0 | – | 11 | – | 0 |
| ângulo 20° / arrastar | 6 | 0 | – | 2 | – | 0 |
| porta fechada / andar | 0 | 1 | – | 0 | – | 0 |
| porta fechada / arrastar | 2 | 2 | – | 0 | – | 0 |
| caixa 25 cm da parede / andar | 0 | 0 | – | 0 | 14 245 passos | 0 |
| caixa 25 cm da parede / arrastar | 2 | 1 | – | 0 | 18 107 passos | 0 |
| parede grossa 60 cm | 0 | 0 | 0 | 0 | – | 0 |

Caso mínimo (`quina45`): token encostado no canto de uma sala (0,35 m das duas paredes) corre na diagonal para o canto com passo de
0,576 m (0,1 s) → termina em (−6,247; −6,247), FORA da sala. Varredura: com parede de 20 cm sai para todo passo diagonal ≥ 0,50 m
(10 cm: ≥ 0,43 m; 30 cm: ≥ 0,57 m). Protótipo: fica em (−5,65; −5,65). Mobilidade igual (porta 1,0 m 20/20, 0,8 m 18/20, avanço
médio 0,534 nos dois); custo 6–8 µs por chamada nos dois.

**Navegador, código atual** (`out/y9_f2a/repro_r5.json`, rodada final; `repro_r4.json` e as rodadas 2–3 dão os mesmos números, exceto H3, que passou a usar a ação real):
- G: parede de 20 cm entre atacante (z −0,55) e alvo (z +0,55): `meleeTarget` → token "Alvo"; `rangeGate` → null; `castRay` no
  mesmo caminho → "wall". Sem parede (controle): token. `losGate` não existe.
- A: área −15..15; correndo de x=12 por 3 s a 1/30 s → x máx 29,28. Jogadora (dona) manda `token.move` x=40 → servidor grava [40, 0, 0].
- H1 (parede a 0,55 m na frente da cadeira): sentou; `furniture.stand` = [0; 0; 0,79] (além da parede, que vai de 0,45 a 0,65); ao
  levantar o token fica a 0,24 m do eixo da parede (sobreposto) e PRESO: anda 0,14 m para trás e 0 m nas outras 3 direções (1 s cada).
- H2 (mesa "table-long" à frente): levanta DENTRO da mesa e preso (0,29 m; 0; 0; 0). Numa rodada a mesa ainda não tinha contorno de
  colisão (malha carregando) e o caso passou: o teste agora espera o contorno (`contornoPronto` = true na rodada final, e falha).
- H3 (taverna gerada, média, semente 1), pela AÇÃO real (`app.actions.sit`, camas via `useBed`; `repro_r5.json`): 80 tentativas
  (72 lados de banco "dos dois lados" + 8 lugares de cama), todas sentaram; **42 pontos de levantar ruins**: 38 de banco (o lado
  voltado para a "Mesa comunal" levanta DENTRO da mesa — acontece quando o token está do lado da mesa, ex. pediu para sentar do
  outro lado da mesa; 3 deles atravessam parede) e as 4 camas do andar de cima (levantam através da parede externa). 7 atravessam
  parede, 4 sobrepõem parede, 1 com desnível > 0,45 m. (Rodadas anteriores usavam a fórmula dentro do teste: 6 ruins de 44.)
  Depois da rodada o teste ficou mais estrito (o corpo também não pode ficar sobre/dentro do PRÓPRIO móvel); com a fórmula de hoje
  isso não acrescenta casos (0,45–0,55 m de folga do móvel), mas pega o ponto "de lado, em cima do banco comprido" que um conserto
  ingênuo escolheria.
- F: clique direito na parte baixa da parede → ponto do chão atrás (z +0,52) → menu aparece → "pé na parede" → token vai de z −1 para
  z +0,399 (outro lado). Parte alta → ponto a z +10,33 → sem menu. Junta de duas paredes (token a 0,1 m da junta) → `findWall` null.
  Folga: `lean_wall` centro a 0,238 m da face (< raio 0,25); `lean_wall_foot` 0,299 m.
- B (morro de 5,3 m, raio 3 m): andar 1/30 s e correr 1/30 s acompanham (pior 0); correr a 0,1 s → 6,79 m DENTRO do morro em
  x=5,76 e termina a y=−1,57 no plano (relevo 0,01) — 1,5 s depois continua −1,57 gravado. Terreno levantado debaixo do token
  parado: y 0,01 sob relevo 2,65 (nada corrige); andando vai a −1,57. Token parado 1,5 m dentro do morro com y ≥ 0 (2,93 sob 4,43):
  fica lá. "Carregar" o braseiro morro acima (amostra 25 ms): aos 25–28 ms o token está em y=−1,57 (2,76 m dentro do morro) nas
  duas rodadas; no fim está em 1,19 porque o `settle` do mod de água (y < −0,1) corrige depois. Controle B5 (laje dentro do morro):
  OK no código atual — o porão funciona hoje e o conserto tem que preservar.

**Navegador, PROTO=1** (`out/y9_f2a/repro_proto.json`, protótipo do groundGuard COM discriminador): B1 pior 0 (fim em 0,01 sobre relevo 0,01);
B2 parado 2,65 = relevo, andando pior 0; B3 pior 0 em todas as amostras; B4 4,43 = relevo; B5 (laje com topo 1,0 m dentro do morro,
relevo 4,0 m em cima): parado [6; 1; −1], andou 1,62 m, desvio da laje 0 — o porão continua valendo. Os demais itens seguem falhando
(o protótipo só cobre 2.1b/c/d). 200–203 programas de shader nas rodadas (sem programa novo pelo protótipo), sem erro de página.
O pulo de corpo pendurado (`e.rig`) no cão de guarda foi acrescentado ao protótipo DEPOIS desta rodada (não muda B1–B5: nenhum deles
tem `rig`). Água: `wet` usa `app.water.world.query(x, z, y)` (water/world.js:33 — devolve a água cuja faixa de nível cobre `y`;
`null` sem água), com `y` = relevo: sobre lago/rio/leito o gancho e o cão de guarda não agem. Verificado no código, não rodado com
água (B1–B5 não têm água); a regressão `v5s_swim.mjs`/`v7p_water.mjs` cobre.

## 6. Riscos, decisões do dono e o que não foi verificado

### Decisões do dono (o padrão escolhido já está no plano; o dono autorizou o padrão mais sensato)
1. **Borda do mapa** = "Área" da cena (Névoa → Área / "Ajustar ao conteúdo") ∪ terrenos ∪ imagem de fundo. Mapa feito à mão maior
   que a área padrão (±50 m) passa a ter borda: o mestre ajusta a Área. Mestre: livre no servidor; no cliente para na borda andando,
   Alt atravessa (igual às paredes). Cena com "Tokens colidem com paredes" desligado: sem borda. **[padrão escolhido]**
2. **Terreno no servidor**: sem autoridade (o servidor não tem o campo de alturas; portar o relevo para o servidor é trabalho à
   parte). Fica no cliente (gancho + cão de guarda do responsável pelo token). **[padrão escolhido]**
3. **Porão/caverna dentro do morro**: continuam valendo (discriminador do gancho). Consequência: token em cima de um objeto ENTERRADO
   (pedra/laje parcialmente dentro do relevo) fica nele, como hoje. **[padrão escolhido]**
4. **Janela**: corpo a corpo bloqueado por janela fechada; tiro passa e quebra o vidro (como hoje). **[padrão escolhido]**
5. **Linha de visão também para habilidades e linhas da ficha com alvo-token** (cura, magia): sim. Área num ponto/teleporte: não. **[padrão escolhido]**
6. **Inclinação máxima caminhável**: não neste bloco (é do 2.2; o gancho só impede afundar — subida íngreme continua como hoje). **[padrão escolhido]**
7. **Folga do encostar**: centro a raio + 3 cm da face (o "encostado de costas" fica ~4 cm mais longe que hoje). **[padrão escolhido]**
8. **Servidor e paredes no andar comum**: não (falso positivo em esquina com o P2P); só nos teleportes de postura. **[padrão escolhido]**

### Riscos
- 2.1e muda o núcleo do andar: a geometria passa a ser a caixa real da parede (cantos arredondados com o raio do corpo, não com
  raio + meia espessura) — encostar na ponta de parede fica uns cm mais justo; token que JÁ está dentro de parede não é mais
  empurrado ao andar, só pode sair (o `depenetrate` do soltar do arrasto continua). Por isso é o último passo, com a bateria de andar.
- groundGuard: o discriminador depende de o chão escondido do núcleo estar em `hOffset − 0,08` (terrain.js:521) e de o plano de fundo
  estar em 0,001; se alguém mudar essas alturas, o gancho deixa de agir (falha segura: volta ao comportamento de hoje). Token
  escondido pelo mestre não é mexido; corpo morto abaixo do relevo é levantado (bom para o ragdoll; `mods/deathFall.js` usa o mesmo
  `surfaceHeightAt` e passa a achar o relevo).
- Interação com o trabalho em paralelo (verificado na árvore de trabalho): `server/mods/deathState.js` e `server/mods/lift.js` não
  embrulham `token.move`/`drag`/`entity.update` (mexem por `applyEntityChanges` direto) — o `posGuard` não os afeta; os dois carregam
  antes dele (ordem alfabética), e o `posGuard` fica por fora de `moveLimit`. `mods/deathFall.js` manda o corpo ao chão por
  `gore.ragdoll` (não embrulhado). `mods/lift.js` não move tokens.
- `furniture.js` (2.3f) e `actionMode.js`/`combat.js` (2.3) podem receber mudanças de outros blocos: aplicar na ordem e reler as linhas.
- Servidor recusando teleporte de postura através de parede: um sentado antigo com ponto ruim levanta no próprio assento.

### Não verificado / não reproduzido
- Frestas entre degraus/escadas (2.1c): nada novo reproduzido; `v5d_stairs.mjs` cobre andar e arrastar na escada. Laje sólida > 0,6 m
  sem colisão no térreo: nenhuma nos 36 tipos gerados (Node), então "cair no vão" de estrado não foi reproduzido.
- O relato exato do "roubar" (2.1d): reproduzido com "Carregar" (o mesmo `walkTo`); "pegar item" (items.js `walkNear`) e "guardar"
  (stow.js) usam a mesma conta e não foram rodados um a um.
- Pé do boneco "entrando" na parede visto de lado: o boneco é pintado num plano voltado para a câmera; a folga do centro não resolve
  o recorte do plano pela parede em ângulo raso — não medido.
- Linha de visão no servidor (dano chega por `actor.applyDelta` sem atacante) — fora do plano.
- Desempenho do `losGate` em mapa de cidade (~6 000 entidades): um `Object.values` + filtro por golpe; estimado < 0,5 ms, não medido.
- Mapas gerados com terreno (medição `out/y9_f2a_tf/tf.json`, 17 variações, tamanho médio, semente 1): nenhuma laje/piso ANDÁVEL
  enterrado; só a cidade medieval tem 690 pontos (de 48 843 com relevo ≥ 0,7 m) em que a malha de "Torre da muralha", "Torre de
  canto" e do talude ("city-talus") fica dentro do morro — são sólidos com colisão, ninguém anda ali; com o discriminador o gancho
  também não age nesses pontos (igual a hoje). Tokens > 10 cm abaixo do relevo: 2 de 1 315 — "Constança" (vila, 0,14 m) e
  "Enforcado" (vila de terror, 0,26 m; corpo pendurado, que o cão de guarda pula). O cão de guarda corrigiria a Constança (14 cm).
  Não medi sementes/tamanhos além de médio/1 nem os mapas de guerra (trincheiras e crateras são relevo rebaixado, não lajes).
- Só 2.1b/c/d e 2.1e têm protótipo PROVADO (navegador e Node). Os consertos de 2.1a, 2.1f, 2.1g e 2.1h estão escritos aqui mas não
  foram rodados antes da implementação; o aceite é o próprio `y9_f2a_repro`. A versão mais estrita do H3 (corpo fora do próprio
  móvel) foi escrita depois da última rodada e não rodou.
