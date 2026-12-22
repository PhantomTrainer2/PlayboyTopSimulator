# Plano F2B — bloco 2.2 da Fase 2 (escalada, pulo, queda, rolamento, sair da água)

Arquiteto: Opus (investigação 2026-12-21). Pedido: "Caludio V6.txt" §2.2, itens 2.2a–2.2f de `tools/qa/v9/items.txt`.
Servidor de teste: http://localhost:3420. Código investigado = HEAD `b537609`. Ao fechar o plano, o working tree tinha mudanças
locais de outros blocos (2.3: interaction.js, thirdPerson.js, fishing.js, aim.js…); dos arquivos deste plano só thirdPerson.js
estava alterado (linha nova 54 e `isDead` na 75; a linha 73 do 2.2a continua igual).
Testes deste bloco: `tools/qa/tests/y9_f2b_*.mjs` (+ `y9_f2b_lib.mjs`). Resultados "antes": `tools/qa/out/y9f2b/*.json` e `*.png`.

Comandos (a partir de `tools/qa`; um teste de navegador por vez, pela trava do run.mjs):

    cd tools/qa
    node tests/y9_f2b_keys_node.mjs                                              # Node puro (sem navegador)
    node run.mjs http://localhost:3420 tests/y9_f2b_climb.mjs out/y9f2b          # 2.2a + 2.2b
    MIN_CLIMB_PCT=95 MAP=village node run.mjs http://localhost:3420 tests/y9_f2b_fkey.mjs out/y9f2b   # 2.2a: F livre para Escalar nas casas
    MAP=village node run.mjs http://localhost:3420 tests/y9_f2b_ceiling.mjs out/y9f2b   # 2.2c (repetir com MAP=city)
    node run.mjs http://localhost:3420 tests/y9_f2b_fall.mjs out/y9f2b           # 2.2d
    node run.mjs http://localhost:3420 tests/y9_f2b_roll.mjs out/y9f2b           # 2.2e
    node run.mjs http://localhost:3420 tests/y9_f2b_water.mjs out/y9f2b          # 2.2f (padrão MAP=medieval-city; repetir MAP=japan-feudal)
    OLD=1 node run.mjs ...                                                       # mesmos testes servindo do HEAD os JS do cliente: tem que FALHAR

`OLD=1` troca por rota os arquivos de `F2B_CLIENT_FILES` (y9_f2b_lib.mjs): climb.js, movement.js, keys.js, swim.js, poses.js,
moveFlip.js, shared/falls.js, mods/actions.js. Se o implementador alterar outro arquivo do cliente usado pelos testes,
acrescente-o à lista (actions/roll.js é novo e só é importado por mods/actions.js, que já está na lista: com OLD=1 ele nem carrega).
**Critério de um "antes" válido com OLD=1:** sem `scriptError` e sem `pageerror` no JSON, `old` lista os arquivos trocados e
falham os checks NOMEADOS do item (não "tudo"). Os outros arquitetos mexem nos mesmos arquivos: se a mistura HEAD + código novo
quebrar a importação, o FAIL é falso — nesse caso compare com as saídas guardadas em `out/y9f2b/` (seção 5). O servidor não troca por rota:
o padrão novo de `shared/falls.js` (2.2d) e `server/mods/falls.js` (2.2e) só valem depois de REINICIAR o servidor do
implementador (nunca o da porta 3000).

Confiança: **[PROVADO]** = teste falha no código atual; **[ESTÁTICO]** = lido no código, sem teste; **[HIPÓTESE]** = não confirmado.

---

## 0. Fatos gerais (verificados)

- Escalada: `public/js/actions/climb.js` (796 linhas). Pulo/queda/roteiros: `public/js/actions/movement.js` (541).
  Nado: `public/js/water/swim.js` (254). Regra de queda: `public/js/shared/falls.js` (cliente e servidor) + `server/mods/falls.js`
  (rola e aplica). Flip: `public/js/mods/moveFlip.js`. Camada de pose: `public/js/actions/poses.js`.
- O andar comum em 3ª pessoa é do núcleo, `engine/interaction.js:1066-1105` (`_tick`): `y = surfaceHeightAt(to, from.y + 0.6)` —
  a altura gruda no chão de baixo, sem queda. Os `followHooks` podem assumir (`ctx.handled`) ou trocar a altura (`ctx.yFn`).
  O gancho do nado é o primeiro (`unshift`, swim.js:179); o de ações é empurrado em movement.js:394-423.
- Dano: o servidor tira de `data.<damageResource>.value` da ficha; os 5 sistemas (coc7, dnd5e, generic, ordem-paranormal,
  tormenta20) usam `damageResource: "pv"`; token sem ficha usa `stats.hp`. Pose final 'lie' se `falls.prone`.
  Danos que o jogo já usa: flip que falhou = 2 fixo; afogamento = 2 PV a cada 3 s; armas 1d4–1d8; queda = 1d6 a cada 10 pés
  (≈3 m) a partir de 10 pés, máx. 20d6 (`FALL_DEFAULTS`, shared/falls.js:6).
- Teclas (`engine/keys.js`): as 26 letras já têm dono em `DEFAULT_BINDS` (26-95); F1/F2 fixas; F3/F5/F6/F10-F12 reservadas;
  F4/F7/F8/F9 usadas; dígitos, Tab, - = \ ; ' / usados. Existe `ALIASES` (98-107; ex. `veh.enter → interact`). `_key` (367-386)
  dispara TODAS as ações que casam, na ordem de registro; handler que devolve `true` faz `preventDefault`, e o Interagir do
  thirdPerson.js (104-118) considera a tecla tomada (não abre a porta).
- Não há controle de toque/mobile no projeto (grep: só `touch-action:none` no CSS): nada a adaptar para celular.
- O "🧗 Escalar" do botão direito no tabuleiro (`climbFrom`, climb.js:627-647) continua igual em todos os itens.

---

## 1. Itens

### 2.2a — Escalar só com botão explícito, com aviso na tela

**Causa [PROVADO]**: três gatilhos automáticos agarram a parede sem pedido (y9_f2b_climb.mjs, muro isolado de 3 m, teste de
Escalar forçado a passar — `out/y9f2b/climb2.json`):

| gatilho | onde | prova |
|---|---|---|
| andar (W) contra a face por 0,45 s | movement.js:422 → climb.js:602-623 (`push`) | **A: escalou em 679 ms** só andando |
| Espaço de frente para a face | movement.js:93 (`tryClimb({jump:true})`, alcance 0,95 m) | **B: escalou em 109 ms** com Espaço a 0,45 m |
| no ar, indo contra a face | movement.js:407 (`push … air:true`) | **C: corrida + Espaço → escalou em 1119 ms** (depende do instante do choque: escalou em 2 de 3 rodadas — climb2 1119 ms, climb3 1140 ms, climb4 não) |
| tecla própria | não existe | **D: `act.climb` inexistente, sem aviso**; `y9_f2b_keys_node.mjs` → `existe:false` (exit 1) |

Na 1ª rodada (dado não forçado, parede de casa) A também escalou em 2137 ms e rolou sozinho "Escalar: Atletismo (CD 14)"
no chat (`f2b-climb-A.png`).

**Medição que decide a tecla [PROVADO]** (`y9_f2b_fkey.mjs`, vila seed 7 — `fkey_village.json`): em 220 pontos escaláveis de
parede de casa (boneco a 0,45 m, de frente), **o F já está tomado em 64,5%** pelo aviso do thirdPerson.js (porta/janela/objeto a
até 2,1 m): "Abrir a janela" 61, "Levantar (Força)" 41, "Abrir a porta" 20, armários/cômodas 11, fogo 3, cama/cadeira 3, NPC 1.
Ou seja: F "só quando nada mais usa o F" esconderia o Escalar em 2 de cada 3 paredes de casa. (2ª rodada, `fkey_village2.json`:
mesmos 64,5%; só 7 dos 220 pontos ficam a ≤ 0,6 m de uma porta.)

**Tecla (decisão do dono; escolhido o padrão marcado):**
1. **[ESCOLHIDO] `F` (alias de Interagir) com PRIORIDADE para escalar quando o boneco ENCARA a parede** — perto (≤ 0,6 m) e de
   frente (cos ≥ 0,85, ~32°). Aí o aviso é "F — 🧗 Escalar" e o aviso de porta/janela/objeto some (1 linha no thirdPerson.js). Para
   abrir a janela/porta ou pegar o objeto do lado, basta virar para ele (sai do "de frente" e o aviso dele volta). Janela/porta bem
   à frente já não é escalável hoje (`findClimbable` pula a face com vão na frente, climb.js:216-218), então "de frente para a janela"
   continua sendo "Abrir a janela". Escada e veículo continuam com prioridade sobre escalar.
2. Outra letra: as 26 já têm dono; trocar a tecla de outra ação (rádio G, pesca P…) mexe em hábitos e em outros blocos. Descartada.
3. Tecla não-letra: Backquote é o push-to-talk fixo; CapsLock/ContextMenu são ruins no navegador. Descartada.
4. `Shift+Espaço` / `Shift+F`: brigam com correr + pular / correr + interagir. Descartadas.

**Correção:**
1. `public/js/engine/keys.js`, ALIASES (98-107), acrescentar:
   `'act.climb': 'interact',          // V9 (2.2a): Escalar = Interagir (F), só de frente para parede/objeto escalável (o aviso mostra)`
2. `public/js/actions/climb.js`:
   - Cabeçalho, linhas 6-7: trocar "empurrar contra a parede (≈0,4 s) ou Espaço de frente para ela agarra" por
     "V9 (2.2a): de frente para a parede aparece '🧗 F — Escalar'; só a tecla Escalar (= Interagir) agarra, nunca andar/pular".
   - Trocar `tryClimb` (600-623) por (manter `FAIL_CD`):
     ```js
     const RESTING_POSES = new Set(['sit', 'sit_floor', 'lie', 'sleep']);
     /** V9 (2.2a): face que a tecla Escalar agarraria agora (de frente; no ar só no pulo, alcance menor) — ou null. */
     function climbTarget(app, v) {
       const e = v.e, J = B.jumps.get(e.id);
       if (B.climbs.has(e.id) || inVehicle(e) || e.mountId || e.carry?.id || B.carriers.has(e.id) || B.scripts.has(e.id)) return null;
       if (e.pose === 'swim' || RESTING_POSES.has(e.pose || '') || app.scenes.isDead?.(e)) return null;
       if (J && (J.fall || J.t < 0.12)) return null;              // caindo não agarra (igual a antes)
       if ((FAIL_CD.get(e.id) || 0) > performance.now()) return null;
       const f = e.facing || 0, air = !!J;
       // "encarando": perto e de frente (no chão 0,6 m e ~32°; no ar 0,55 m e ~45°)
       return findClimbable(app, v.displayPos.toArray(), { dir: [Math.cos(f), Math.sin(f)], reach: air ? 0.55 : 0.6, minFacing: air ? 0.7 : 0.85, air, doorMargin: 0.6 });
     }
     function tryClimb(app, v) { const face = climbTarget(app, v); return face ? startClimb(app, v, face, { air: B.jumps.has(v.e.id) }) : false; }
     ```
   - `findClimbable` (197): nova opção `doorMargin = 0.25` na desestruturação; linha 218 vira
     `if (ops.some(o => { const m = o.kind === 'door' ? doorMargin : 0.25; return f.t > o.t0 - m && f.t < o.t1 + m && o.bottom < p[1] + 1.2; })) continue; // V9 (2.2a): porta perto = F abre a porta`
     (`openingsFor` já devolve `kind`, sceneManager.js:688; botão direito e testes antigos seguem com 0,25.)
   - `installClimb` (775-796): `B.hooks.tryClimb = v => tryClimb(app, v);` e acrescentar o aviso + a tecla:
     ```js
     // V9 (2.2a): aviso "F — 🧗 Escalar" (estilo .tp-hint) e a tecla Escalar (alias de Interagir), só de frente para a face
     app.keys?.register?.('act.climb', { label: 'Escalar (de frente para parede/objeto escalável)', group: 'Personagem' });
     const hint = h('div.tp-hint.climb-hint'); hint.style.display = 'none'; (app.viewport || document.body).append(hint);
     // escada e veículo têm prioridade; porta/janela/objeto/token NÃO (o thirdPerson.js cede quando este aviso aparece)
     const otherHint = () => document.querySelector('.stairs-hint')?.style.display === '' || !!document.querySelector('.veh-hint.on');
     const mine = () => { const c = app.cameras, v = c.mode === 'follow' && !c.spectate ? c.followTarget : null;
       return v && app.interaction.canControl(v.e) && !v.e.vehicleId ? v : null; };
     let hT = 0, hKey = '', hFace = null;
     app.frameHooks.push(dt => {
       if ((hT += dt) < 0.15) return; hT = 0;
       const v = mine();
       if (!v || otherHint()) { hFace = null; hKey = ''; }
       else { const p = v.displayPos, k = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${(v.e.facing || 0).toFixed(2)},${B.jumps.has(v.e.id)}`;
              if (k !== hKey) { hKey = k; hFace = climbTarget(app, v); } }   // parado e virado para o mesmo lado: não recalcula
       if (hFace) { hint.textContent = `${app.keys?.label('act.climb') || 'F'} — 🧗 Escalar`; hint.style.display = ''; }
       else hint.style.display = 'none';
     });
     app.keys?.on('act.climb', () => { const v = mine(); if (!v || otherHint()) return false; hKey = ''; return !!tryClimb(app, v); });
     ```
     (`h` já vem de ../ui/dom.js, linha 16; `.tp-hint` tem CSS em app.css:430 — sem CSS novo.)
   - `public/js/engine/thirdPerson.js:73` (1 linha; **combinar com o arquiteto 2.3e**, que mexe no Interagir em 3ª pessoa):
     `const stairsShown = document.querySelector('.stairs-hint')?.style.display === '' || document.querySelector('.climb-hint')?.style.display === ''; // V9 (2.2a): encarando parede escalável, o F é Escalar`
     (com isso `cur = null` e o F do thirdPerson não faz nada; não há disputa: o aviso de escalar não depende do aviso do thirdPerson.)
3. `public/js/actions/movement.js`, remover os três gatilhos:
   - linha 93: apagar `if (B.hooks.tryClimb?.(v, { jump: true })) return true;`; comentário da linha 91 vira
     "V9 (2.2a): perto de uma janela aberta/quebrada → pula por ela (escalar só pela tecla Escalar)".
   - linhas 406-407: apagar o comentário "no ar, indo contra uma parede escalável: agarra" e a chamada `B.hooks.tryClimb?.(…air:true)`.
   - linha 422: apagar `if (ctx.dir && B.hooks.tryClimb?.(v, { push: ctx.dt, dir: ctx.dir })) …`.

**Efeitos:** F escala quando o boneco encara a parede (perto e de frente); no resto continua sendo Interagir. Espaço e W nunca agarram. Montaria/veículo/nado/sentado/morto:
sem aviso nem escalada. Mestre e jogador iguais (cada um no token seguido). Soltar continua em C/Ctrl e U (`act.exit`).

**Aceite:** `y9_f2b_keys_node.mjs` exit 0 (`existe:true`, alias de `interact`, tabela limpa). `y9_f2b_climb.mjs` A, B, C, D = PASS
(A: 1,5 s de W contra o muro → `climbed:false`; B: Espaço a 0,45 m → `jumped:true, climbed:false`; C: corrida + Espaço →
`climbed:false`; D: `prompt` com "Escalar" num elemento `*hint*` visível, `keys` = ['KeyF'] e F escala em ≤ 800 ms). Com `OLD=1`,
A–D FAIL. 0 erros de página. `MIN_CLIMB_PCT=95 MAP=village y9_f2b_fkey.mjs`: `escalar_visivel` PASS (≥ 95% dos pontos a mais de
0,6 m de porta mostram "Escalar" — `climbShownFarPct`; antes: 0%, e 64,5% com o F de outra coisa). Perto de porta (`nearDoor`)
o esperado é `doorKept` ≈ `nearDoor` (F continua "Abrir a porta").

### 2.2b — Objetos baixos (chafariz, mesa, mureta, carro): Espaço pula em cima, nunca escala

**Causas:**
1. **[PROVADO]** Espaço de frente para qualquer face escalável agarra em vez de pular (movement.js:93; teste B do 2.2a). Vale
   para tudo cuja face sobe ≥ 1,0 m acima dos pés (`findClimbable`, climb.js:203). Resolvido pelo 2.2a.
   Teste E com objetos reais dos geradores lado a lado (`out/y9f2b/climb3.json` e `climb4.json`, iguais, W + Espaço a 1,1 m do objeto): **chafariz
   (escalou em 154 ms), poço coberto vv-well (120 ms) e banca do mercador (136 ms) ESCALARAM em vez de pular [PROVADO]**; o muro
   de trincheira e a mureta sintética de 1,1 m têm `findClimbable` = sim a 0,95 m (Espaço perto deles agarraria, como no teste B).
2. **[ESTÁTICO]** `ledgeTop` (movement.js:136-151) recusa SEMPRE parede (linha 146:
   `if (k === 'wall' || k === 'door' || k === 'window') return null;`). No teste o personagem (pulo de 1,285 m) passou por cima da
   mureta de 1,1 m sem tocar nela, então isto NÃO se reproduziu com ele; mas um personagem de pulo baixo (0,55–1,0 m pela ficha,
   skills.js:72-88) bate na mureta e não sobe, e paredes de 1,3–1,5 m não são subidas por ninguém.
3. **[PROVADO, mapa city]** o chafariz `pack:mall-fountain` (assetPack2.js:737-743) tem borda de 0,45 m (raio 1,5) e coluna
   alta no meio, mas a face de escalada vem da CAIXA visual (`propFace`, climb.js:174-196): 4 faces "escaláveis" com ar na altura
   do peito (`ceiling_city.json`, `airBy["pack:mall-fountain"] = 4`). O colisor também é a caixa inteira (`collider:'box'`, topo =
   topo da coluna), então a borda não pode ser subida pelo pulo (`ledgeTop`: `s.top > feetY + MANTLE` → null).
4. Mesa, carro, caixote **já funcionam [PROVADO]**: mesa cirúrgica (topo 0,96) e ambulância (1,03/2,04) terminam em cima
   (`climb.json`); sedã (0,86/1,37) em cima (`climb2.json`/`climb3.json`); mesa de restaurante (0,79) e caixote (0,30) são pulados por
   cima (`climb3.json`). Sem mudança para eles.

**Correção:**
1. 2.2a (fim do Espaço → escalar).
2. `movement.js`, junto de MANTLE (linha 133-134): `const LOW_WALL = 1.5; // V9 (2.2b): parede até 1,5 m de altura = mureta, o pulo passa por cima`
   e as linhas 145-146 viram
   `const ent = s.id ? app.store.entity(s.id) : null, k = ent?.kind;`
   `if ((k === 'wall' && (ent.render === false || s.top - s.bottom > LOW_WALL)) || k === 'door' || k === 'window') return null; // V9 (2.2b): mureta visível = pulável; barreira invisível nunca`
   (as barreiras invisíveis `render:false` — ubDecor "Colisão do pódio/mureta" e as bordas de mapa que o 2.1a criar — continuam
   sem dar para subir; avisar o coordenador/2.1a.)
   Paredes não são "chão" (`surfaces` só tem prop/model/terrain): o pulo passa por cima da mureta e cai do outro lado.
3. Chafariz e objetos vazados: 2.2c item 2 (face sem malha atrás não é escalável → sem "Escalar" no chafariz).
4. **Opcional, só com acordo do arquiteto 2.1 (dono de colisão):** colisor em anel para dar para pular na borda do chafariz —
   def `mall-fountain` ganha `segments(e, root)` (anel de 16 lados r=1,5 topo 0,45 + quadrado 0,5 m da coluna) e
   `entities/propView.js:381` usa o contorno próprio também com `collider:'box'` quando a primitiva declarar `ownBox: true`.
   Sem isso o chafariz segue um bloco sólido (não sobe, mas também não escala do nada). Fora da ordem do §3.

**Efeitos:** mureta de jardim, muro de trincheira e parapeito baixo passam a ser pulados (pular do parapeito alto dá dano pelo
2.2d — escolha do jogador). Portas/janelas iguais.

**Aceite:** `y9_f2b_climb.mjs` E = PASS: nenhum objeto escala com W+Espaço (chafariz, poço, banca: `climbed:false`); objeto com
topo ≤ 1,7 m termina em cima de um dos degraus (|y − topo| ≤ 0,3) ou passou por cima (z final além do objeto); muretas idem.
Com `OLD=1`: E FAIL (chafariz/poço/banca escalam).

### 2.2c — Sem "teto fantasma" no raycast da escalada; hitbox de casa não faz escalar do nada

**Causas:**
1. **[PROVADO, mapa village]** `ceilingAt` (climb.js:277-291) usa, além do raycast, o CONTORNO do telhado gerado
   (`e.footprint` = AABB no mundo do retângulo girado + beiral de 0,5 m, generators.js:1294-1300) e põe o teto na altura do BEIRAL
   (`e.position[1]`) em qualquer ponto dessa caixa. Em telhado de duas águas, na empena o telhado real fica bem mais alto que o
   beiral; em casa girada a AABB cobre área sem telhado. Em 675 faces escaláveis da vila (seed 7): **39 tetos fantasmas, todos
   "telhado (caixa do footprint)"** — ex.: parede de topo 2,70 m parada a 2,03 com NENHUMA malha acima ("Telhado de palha",
   rot −0,23); "Telhado do alpendre" (rot 0,06) barrando 11 pontos a 3,19 em faces de 3,89 (`ceiling_village.json`). No mapa city
   (sem telhados gerados): 0 fantasmas em 4140 faces (`ceiling_city.json`).
   **[ESTÁTICO]** o laço do raycast aceita qualquer objeto com `visible !== false` (Line/Points com limiar de 1 m, malha de material
   invisível) — não apareceu nos dois mapas medidos, mas é a mesma porta para fantasma.
2. **[PROVADO]** "hitbox faz escalar do nada": `propFace` (climb.js:174-196) cria a face da CAIXA visual; objeto vazado/irregular
   tem face onde só há ar. Faces escaláveis com a malha > 0,6 m atrás da face na altura do peito: **village 82** (vv-bridge 24,
   market-stall 20, bed-medieval 14, market-clutter 8, fireplace 6, vv-forge 4, vv-well 4, tavern-bar 2) e **city 177**
   (sink-bathroom 75, checkout-counter 28, kitchen-cabinet 16, clothes-rack 12, hosp-xray-arm 8, bus-stop 6, wardrobe-modern 6,
   hosp-ct 6, mall-fountain 4, kiosk 4, lib-fountain 4…). Ex.: a banca do mercador deixa escalar o ar debaixo do toldo.
   A ponte vv-bridge desliga o raycast das malhas de propósito (villageProps.js:166): lá a medida é falso-positivo, e com a correção
   a lateral da ponte deixa de ser escalável (aceitável: é corrimão). Paredes de colisão invisíveis (`render:false`, ex. "Colisão do
   pódio") já valem 0 em `climbValue` (climb.js:38): não são causa.

**Correção (climb.js):**
1. `ceilingAt` (277-291), virar `export function ceilingAt(...)` (mesma assinatura) e:
   ```js
   // V9 (2.2c): mesmo filtro do teste (ceilHonest em y9_f2b_ceiling.mjs), menos `colorWrite` — o SHADOW_ONLY do corte conta
   const solidMat = o => [].concat(o.material || []).every(m => m && m.visible !== false && !(m.transparent && (m.opacity ?? 1) < 0.05));
   const chainVis = o => { for (; o; o = o.parent) if (!o.visible && !o.userData?.lotHidden) return false; return true; };
   const ownerView = (app, o) => { for (; o; o = o.parent) { const id = o.userData?.entityId; if (id) return app.scenes.view(id); } return null; };
   const okHit = o => {
     if (!o.isMesh || o.isLine || o.isPoints || o.isSprite || o.userData?.helper || !solidMat(o)) return false;
     if (chainVis(o)) return true;                       // visível (ou escondida só porque o lote estático a desenha)
     const ov = ownerView(app, o); return !!(ov?.e?.roof || ov?._shadowOnly);   // telhado/andar cortado pela visão continua teto
   };
   for (const h of hits) if (okHit(h.object)) { best = h.point.y; break; }
   // telhado gerado SEM malha carregada: o contorno vale como antes; com malha, o raycast acima já mediu a altura real
   for (const v of app.scenes.viewsOf('prop')) { const e = v.e, f = e.roof && e.footprint; if (!f || v.content) continue; /* linhas 286-289 iguais */ }
   ```
   (`solidMat`, `chainVis` e `ownerView(app, o)` ficam no topo do módulo, junto do `_rc` — `app` NÃO é global em climb.js, por isso
   `ownerView` recebe `app`; `okHit` fica DENTRO de `ceilingAt`, onde `app` existe. `solidMat` é reusado pelo `meshBehind`.)
   Hoje o laço pula `h.object.visible === false`; o novo só aceita malha escondida quando ela é de telhado ou de objeto cortado
   pelo andar (`_shadowOnly`) ou do lote estático (`lotHidden`) — peça alternativa escondida dentro de objeto (malha "inteira"
   guardada depois de destruir, parte trocada) continua NÃO sendo teto. Estados de "escondido" conferidos no código:
   corte por andar/telhado (`engine/levels.js:23-40`, `setShadowOnly`) troca o material por `SHADOW_ONLY` (material visível,
   `colorWrite:false`) ou põe `visible=false` — os dois passam no `okHit`; o recorte por oclusão (d23a5e3, `engine/occlusion.js`)
   só pula o desenho no quadro, não mexe em visible/material/camada; o lote estático usa `visible=false + lotHidden` (passa);
   o aquecimento de shader (`sceneManager._hideUntilWarm`, até 2,5 s) e o LOD da cidade (`mods/cityLod.js`) escondem por CAMADA —
   por isso **acrescentar `_rc.layers.enableAll();` logo depois de `const _rc = new THREE.Raycaster()` (climb.js:258)** e o mesmo no
   raio do `meshBehind`. O implementador confere com o boneco dentro de
   uma casa da vila (telhado cortado) que a escalada interna ainda para no forro.
2. `findClimbable` (198-231): o raio só roda numa face de objeto que JÁ passou nos testes baratos (alcance, altura, ponta, de frente) —
   nunca um raio por objeto a 25 m (o aviso do 2.2a recalcula a cada 0,15 s com o boneco andando; cozinha/hospital têm dezenas de
   objetos). `consider` (199) ganha um 3º parâmetro e, antes da última linha (205):
   ```js
   const consider = (f, cv, pv = null) => {                  // pv = vista do objeto (só props)
     /* linhas 200-204 iguais */
     if (pv && !meshBehind(pv, f, p)) return;                // V9 (2.2c): caixa de objeto vazado = ar (1 raio, só em face já aprovada)
     if (!best || f.dist < best.dist) { f.cv = cv; best = f; }
   };
   ```
   e no laço de props (228): `consider(propFace(app, v, p), cv, v);`. Não pendurar a vista na face (`f.prop = v`): a face vai para
   `B.climbs` e os testes antigos devolvem a face pelo `ev` (serializar a vista do THREE quebraria). Paredes não fazem raio. Com
   ```js
   const _rh = new THREE.Raycaster(), _rd = new THREE.Vector3(), _ro2 = new THREE.Vector3();
   /** V9 (2.2c): a malha do objeto está logo atrás da face (≤ 0,6 m) na altura do peito? Caixa de objeto vazado = ar. */
   function meshBehind(v, f, p) {
     const y = Math.min(Math.max(p[1], f.bottom) + 1.2, f.top - 0.1);       // peito (mesma altura do teste)
     _rh.set(_ro2.set(p[0], y, p[2]), _rd.set(-f.nx, 0, -f.nz)); _rh.far = Math.max(0, f.dist) + 0.6;
     return _rh.intersectObject(v.content, true).some(h => h.object.isMesh && solidMat(h.object));   // mesmo filtro do teste C
   }
   ```
   (paredes não mudam; custo = 1 raycast num objeto só, e o aviso do 2.2a só recalcula quando o boneco mexe.)
3. `public/js/mods/actions.js`: importar `ceilingAt` na linha 21 e expor perto da linha 343
   `ceilingAt: (x, z, y, far = 4) => ceilingAt(app, {}, x, z, y, far), // V9 (2.2c): teste y9_f2b_ceiling` — o teste usa a função real
   quando ela existe (senão a cópia fiel).

**Efeitos:** escalar fachada de casa da vila não para mais no nada abaixo da empena; continua parando no beiral/andar real.
Objetos vazados (banca, arara, pia de parede, chafariz) deixam de mostrar "Escalar". Botão direito usa o mesmo `findClimbable`.

**Aceite** (`y9_f2b_ceiling.mjs`; linha de base em `ceiling_village2.json` / `ceiling_city2.json`):
- `A_sem_fantasma` PASS (phantom = 0) **e** `A_mantem_tetos` PASS (bloqueios legítimos preservados: vila 160 de 160; cidade 1387) —
  "sem teto nenhum" não passa.
- `A2_telhado_escondido` PASS (`lostHidden` = 0): com os telhados escondidos pelo teste (metade `visible=false`, metade material
  "só sombra" como levels.js) a escalada continua parando neles. No código atual: vila 39 perdidos (pior caso, com `visible=false`;
  no jogo o corte troca o material e o código atual aguenta), cidade 0.
- `C_sem_face_no_ar` PASS (airFaces = 0) **sem filtrar demais**: rodar com `MIN_PROP_FACES` e `MIN_SOLID_FACES`
  (vila: `MIN_PROP_FACES=132 MIN_SOLID_FACES=48`; cidade: `MIN_PROP_FACES=1300 MIN_SOLID_FACES=608`; ~3–5% de folga sobre
  218−82=136 / 1519−177=1342 porque a altura do raio do plano e do teste diferem um pouco) → `C_nao_filtra_demais` e
  `C_mantem_solidos` PASS (armários, estantes, cômodas, geladeiras, armários de hospital, caixotes continuam escaláveis; antes:
  vila 218 faces/51 maciças, cidade 1519/640).
- Com `OLD=1` na vila: A FAIL (39), C FAIL (82). `y9_f2b_climb.mjs` D continua escalando o muro.

### 2.2d — Dano de queda que cresce com a altura

**Comportamento atual [PROVADO]** (`y9_f2b_fall.mjs`, ficha dnd5e com 300 PV, regra padrão da mesa — `fall.json`):

| caso | hoje | dano |
|---|---|---|
| pular de lajes de 3,5 / 6,5 / 10,5 / 15 m | cai (chat "caiu de 4,6 / 7,6 / 11,6 / 16,1 m") | **0 em todas** |
| andar para fora da laje de 6,5 m | **teleporta para o chão** (`airSeen:false`, nenhuma queda) | 0 |
| soltar da parede a 6 m (Ctrl) | cai | 0 |
| pulo e andar de 6,5 m com `falls.any = true` ligado à mão | igual | **0** |

Três causas: (1) `FALL_DEFAULTS.any = false` (shared/falls.js:6 e 21): só "sem fôlego" e "falhou no Escalar" machucam;
(2) o pulo voluntário cria o salto SEM `fall:true` (movement.js:100) e `onLanded` sai na hora com `!fall` (climb.js:720) — nem
com `any` ligado o pulo de um telhado machuca; (3) andar para fora da borda nunca vira queda: o núcleo
(`interaction.js:1083`) cola a altura no chão de baixo.

**Valores (decisão do dono; escolhido o padrão marcado):**
- **[ESCOLHIDO] limite seguro 3 m (10 pés); 1d6 a cada 3 m (10 pés); máx. 20d6** — a regra que o jogo já tem (D&D/T20).
  3,5 m → 1d6 (média 3,5); 6,5 m → 2d6 (7); 10,5 m → 3d6 (10,5); 15 m → 4d6 (14). Coerente com flip 2 e armas 1d4–1d8.
- **[ESCOLHIDO] "qualquer queda alta" (`any`) ligada por padrão, com migração.** A janela 🤕 Dano de queda grava sempre o objeto
  inteiro (climb.js:756), e a caixa "any" nascia desmarcada: mesa em que o mestre só apertou Aplicar tem `any:false` gravado sem
  ter escolhido. Por isso: configuração gravada SEM versão conta como "any ligado"; a janela passa a gravar `v: 2` e, daí em diante,
  vale o que o mestre marcou. Conferido em 2026-12-21: nenhuma das 35 salas em `data/rooms/` desta cópia tem `falls` gravado (todas
  pegam o padrão novo); a migração é seguro para salas de outra cópia do projeto.
- Altura do pulo voluntário = da DECOLAGEM ao pouso (o próprio pulo não machuca: pulo de 4 m do mestre no plano = 0).

**Correção:**
1. `public/js/shared/falls.js`: linha 6 `any: false` → `any: true`; linha 21 `any: f.any === true` →
   `any: Number(f.v) >= 2 ? f.any === true : true, // V9 (2.2d): gravação antiga (sem v) = ligado; a janela grava v:2`;
   nota "V9 (2.2d)" no comentário das linhas 4-5. `climb.js:756` (`read()` do `fallDialog`): acrescentar `v: 2` ao objeto.
   O `room.settings` grava `changes.falls` inteiro sem lista branca (handlers.js:1296), então `v` chega ao servidor.
   O servidor importa este arquivo: **reiniciar o servidor**.
   Testes antigos que gravam `falls` (grep em tools/qa/tests): `v5d_climb.mjs:67` grava `any:false` sem `v` — com a migração vira
   ligado, mas nenhum caso dele depende disso (C = sem fôlego, já machuca; D = cai de baixo, 0 dados; E não cai): passa igual.
   `v5d_falldialog.mjs` só confere `minFt`/`on` (o `v: 2` a mais não muda). Nenhum teste precisa de ajuste.
2. `movement.js:100` (`jump`): acrescentar `y0: v.displayPos.y` no objeto do `B.jumps.set`.
3. `movement.js:192`: `const drop = J.fall ? J.top - y : Math.max(0, (J.y0 ?? J.top) - y); // V9 (2.2d): pulo = da decolagem ao pouso`.
4. `climb.js:720` (`onLanded`): tirar `!fall ||` (pulo voluntário também é queda; quem decide continua `hurt || cfg.any`) e
   acrescentar `|| app.scenes.isDead?.(e)` (corpo caindo é do 2.3b: `deathState`/`deathFall.js` levam o ragdoll ao chão; sem dano
   nem "caiu de X m" em cadáver). Manter o parâmetro `fall` na assinatura. A causa enviada segue 'fall' (o servidor recusa se `any` estiver desligado — server/mods/falls.js:44).
5. Andar para fora da borda — `movement.js`, no gancho (394-423), no lugar da linha 422 (que o 2.2a apaga):
   ```js
   // V9 (2.2d): andou para fora de uma borda alta (laje, telhado, muro): vira queda de verdade (com dano), não "teleporte"
   if (ctx.dir) {
     const prevY = ctx.yFn, fromY = v.targetPos.y;
     ctx.yFn = y => {
       if (prevY) y = prevY(y);
       const step = (ctx.speed || 0) * (ctx.dt || 0);              // passo horizontal deste quadro
       if (fromY - y <= Math.max(WALK_DROP, 1.5 * step) || B.jumps.has(id) || app.scenes.isDead?.(v.e)) return y;   // borda de verdade, não ladeira num quadro lento
       const d = ctx.dir, sp = ctx.speed;
       B.jumps.set(id, { vy: 0, vx: d.x * sp, vz: d.z * sp, y: fromY, t: 0, top: fromY, fall: true, hurt: false, walkOff: true });
       return fromY;                         // este quadro anda na altura da borda; o próximo já é queda (stepJump)
     };
   }
   ```
   com `const WALK_DROP = 0.9; // V9 (2.2d)` junto de MANTLE (linha 133), e no ramo `if (J)` do mesmo gancho (linha ~404):
   `if (J.walkOff) { clearTimeout(app.interaction._followCommit); J.walkOff = false; }` (o temporizador de 250 ms do núcleo não grava
   posição no meio do ar). Mesma regra no `stepMove` agachado (51-58): `if (from[1] - y > WALK_DROP && !B.jumps.has(v.e.id)) { startFall(app, v, { vx: dir.x * speed, vz: dir.z * speed }); return; }`
   antes do `place` (mesma regra `max(WALK_DROP, 1.5 × passo)`). Degrau/escada/rampa descem < 0,3 m por quadro; num quadro lento
   (CPU limitada) o passo cresce e o limite junto — só borda de verdade dispara.

**Efeitos:** PV sai de `data.pv.value` (os 5 sistemas) ou `stats.hp`; PV 0 segue o fluxo de morte atual (morrer escalando é do
2.3b). Montaria/veículo: `onLanded` já ignora (`vehicleId/mountId`). Mestre e jogador: cada um no token que controla; NPC andando
pelo servidor não passa por aqui. Recarregar a página escalando (climb.js:793) passa a poder dar dano se estava alto.

**Aceite:** `y9_f2b_fall.mjs`: `J_progressivo` PASS (dano de cada laje entre n e 6n, n = 1/2/3/4), `W_queda_e_dano` PASS (andar para
fora de 6,5 m: `airSeen:true`, dano 2–12), `L_dano` PASS (soltar a 6 m = 19,7 pés → 1d6: 1–6), `P_sem_dano` PASS (pulo de 2 m no
plano = 0). Com `OLD=1` + servidor antigo: J/W/L FAIL (como hoje).

### 2.2e — Flip que falhou ou queda em ladeira: rola ladeira abaixo e toma dano

**Comportamento atual [PROVADO]** (`y9_f2b_roll.mjs`, laje inclinada de 31,5° — `roll.json`): flip falho na ladeira → **parado**
(0 m), 2 de dano, deitado; queda de 4 m na ladeira → **parado**, 0 de dano; no plano, igual. Não existe lógica de inclinação nem
de rolamento (grep em actions/, mods/, engine/). O visual do flip é `P.flip` (poses.js:422-434) + animações de boneco `flip`/`flip_fail`.

**Valores (decisão do dono; escolhido o padrão marcado):** **[ESCOLHIDO]** rola se a inclinação no ponto de pouso for ≥ 20° e
(o flip falhou OU a queda foi ≥ 2 m). Dano do rolamento = **1d4 a cada 3 m rolados (mín. 1d4 a partir de 1 m; máx. 4d4)**, somado
aos dados da queda (se a queda valer pela regra) e aos 2 do flip (se houve flip). Para quando a ladeira fica < 10° e a velocidade
< 0,4 m/s, ou bate em algo, ou após 5 s / 15 m; numa borda (> 0,9 m de desnível) vira queda; ao entrar na água para (o nado assume).

**Correção:**
1. Arquivo NOVO `public/js/actions/roll.js` (≈130 linhas, comentários "V9 (2.2e)"), importa de `./util.js` (B, r3, synth),
   `./movement.js` (place, runScript, startFall, commitNow), `./poses.js` (showBubble), `../shared/falls.js`:
   - `slopeAt(app, x, y, z, id)`: 4 amostras `surfaceHeightAt(x±0.5, z, y+1.2, id)` e `(x, z±0.5)`; amostra com |h − y| > 1,2 usa o
     centro; devolve `{ deg, dx, dz }` (ladeira abaixo, normalizado).
   - `B.hooks.rollCheck = (v, { at, drop, flipFail, fall, hurt })`: só token que eu controlo, sem veículo/montaria, sem água em `at`
     (`app.water?.world?.query(x, z, y)`); se `slopeAt(...).deg < 20` ou !(flipFail || drop >= 2) → false; senão `startRoll` → true.
   - `startRoll`: `runScript(app, id, { update, end, noCommit: true })` (movement.js:283). Velocidade inicial `clamp(1.5 + 0.4*drop, 1.5, 5)`,
     aceleração `9.81*(sin θ − 0.35*cos θ)` (atrito 0,35: abaixo de ~19° freia), direção = ladeira abaixo recalculada a cada 0,1 s,
     passo com `app.physics.constrain(e, from, to)` e `y = surfaceHeightAt(to, y + 0.6)`, `place(app, view, x, y, z, facing)` a cada
     quadro (os outros clientes veem pelo `sendDrag`). Parar: regras acima; se `from.y − y > 0.9` → `startFall` e encerra.
   - No fim (`end`): `B.suppressStand.add(id)`; `app.socket.request('climb.fall', { sceneId, id, cause: 'roll', from: flipFail ? 'flip' : (hurt || 'fall'), height: r3(drop), rolled: r3(metros), position, facing })`;
     na resposta, número flutuante `-dano`, poeira `dust-impact` e 🤕 (igual a `onLanded`, climb.js:728-736); sem dano → `commitNow`.
   - Visual para todos: no início `app.playFx({ type: 'act.roll', id, dur })`; `app.registerFx('act.roll', fx => { const v = app.scenes.view(fx.id); if (v?.act) v.act.roll = { t: 0, dur: fx.dur, rate: 9 }; })`.
   - `export function installRoll(app)`, chamado em `mods/actions.js` logo depois de `installClimb(app)` (linha 290).
2. `movement.js`, pouso em `stepJump` (196-199): antes de flipLanded/landed,
   `if (B.hooks.rollCheck?.(v, { at, drop, flipFail: !!J.flipFail, fall: !!J.fall, hurt: J.hurt || false })) reported = true; else reported = …(código atual)`.
3. `poses.js`:
   - linha 249, antes do `P.flip`: `else if (P.roll && !P.teleport) w = 'flip'; // V9 (2.2e): rolando ladeira abaixo (encolhido)`.
   - junto do bloco `P.flip` (422-434), bloco `P.roll` sem alocação: eixo = UP × direção do corpo = `(sin f, 0, −cos f)` num vetor
     de módulo novo `_rollAx`; ângulo `R.rate * min(R.t, R.dur)`; mesma correção de centro do corpo do flip; `if (R.t >= R.dur) { P.roll = null; P.land = 1; }`.
4. `server/mods/falls.js`:
   - linha 34: aceitar `'roll'` na lista de causas.
   - ramo novo depois do `if (cause === 'flip')`: anti-repetição de 1,5 s (`last`); `from` ∈ fall|flip|stamina|check (senão 'fall');
     `ok = cfg.on && (from !== 'fall' || cfg.any)`; 2 do flip só se `from === 'flip'` e o aviso `flip.start` for válido (mesmo mapa
     `flips`, marca `used`); dados da queda `ok && from !== 'flip' ? fallDice(cfg, height) : 0` (d`cfg.die`); dados do rolamento
     `rolled = clamp(Number(msg.rolled) || 0, 0, 20)`, `n = ok && rolled >= 1 ? min(4, max(1, ceil(rolled / 3))) : 0` d4; dano 0 →
     `{ ok: false }`. O resto (PV da ficha, prone, posição) é o caminho atual (linhas 51-89).
     (Correção do item 5 abaixo: com `from === 'flip'` os dados da queda TAMBÉM entram, pela regra `cfg.on && cfg.any`.)
   - chat (91-94): `🤸 **Nome** rolou ${rolled} m ladeira abaixo e sofreu **${damage}** de dano (${rolls.join(' + ')}).`
5. Flip falho de um lugar alto não pode machucar MENOS que um pulo comum (hoje: telhado de 10 m + flip falho = 2; pulo comum = 3d6):
   - `movement.js:198`: `J.flipFail ? !!B.hooks.flipLanded?.(v, { at, drop }) : …` (drop = decolagem → pouso, 2.2d).
   - `moveFlip.js:56` (`flipLanded`, linha 51): `height: r3(Math.max(1, drop || 0))` no lugar de `height: 1` (assinatura `(v, { at, drop })`).
   - `server/mods/falls.js`, ramo `cause === 'flip'` (37-42): depois de validar o aviso, somar os dados da queda
     `const fd = cfg.on && cfg.any ? fallDice(cfg, height) : 0;` → `rolls = [FLIP_DAMAGE, ...fd × 1d${cfg.die}]`, `dice = fd`; o chat do
     flip mostra o total. No ramo 'roll', `from === 'flip'` também soma os dados da queda (mesma regra `cfg.on && cfg.any`).
   - No plano e de pulo comum (drop < 3 m) nada muda: 2 de dano.

**Efeitos:** ficha: mesmo campo `pv`/`stats.hp`. Montaria/veículo: não rola. Água: não começa e para ao entrar. PV 0: fluxo de
morte atual. Token PNG/modelo gira pela camada de pose como no flip. 0 programa de shader novo (só rotação de grupo).

**Aceite:** `y9_f2b_roll.mjs`: `A_rola` PASS (flip falho a 31,5°: desce ≥ 1,5 m e dano > 2), `B_rola` PASS (queda de 4 m na ladeira:
desce ≥ 1,5 m), `C_plano_parado` e `D_plano_parado` PASS (no plano move < 0,4 m; D dano = 2). Servidor reiniciado.

### 2.2f — Sair da água pulando na margem; nunca ficar preso no rio/lago

**Causas [PROVADO]** (`y9_f2b_water.mjs`, mapas gerados de verdade; rastro de 180 ms do nadador — `water_med2.json`,
`water_med6.json`, `water_jp2/jp4/jp5.json`):
1. **A regra de saída é relativa aos PÉS do nadador** (swim.js:146-149: `if (land - p.y > 1.75)` recusa). Boiando, os pés ficam em
   `nível − 0,74·altura` (world.js:98; boneco de 2,2 m → 1,63 m abaixo da água), então qualquer margem mais de ~0,12–0,17 m acima da
   água é "alta demais". No fosso do castelo japonês (mureta de pedra 0,42 m acima da água, assetsJpTerrain.js:253, `bankBuf` h = 0,42) o nadador
   **ficou parado 5 s na borda com W e com Espaço** (2 amostras: `(19,51; 22,01)` e `(38,05; 36,61)`, `swim:true` no fim);
   varredura (igual em 3 rodadas — jp2, jp4, jp5): 26 de 30 pontos de borda do fosso e 8 dos 10 pontos alcançáveis do lago de
   carpas não dão saída.
2. **A margem é medida por BAIXO da borda** (raio a partir de `pés + 1,9 m` ≈ nível + 0,3 m): a borda mais alta que isso não é
   vista e o raio acha o leito escavado fora do polígono da água. O nadador sai 3,8 m ABAIXO da água: no fosso medieval vai para
   y = −5,24 e **anda 12 m por baixo da cidade** sem voltar (`f2b-water-...por_baixo.png`; rastro `[12.97,-5.24,…] … [4.45,-5.24,…]`);
   nos outros pontos do mesmo fosso também passa um quadro a −5,24 e só volta por sorte (o raio de baixo não acha nada → y = 0).
   No lago de carpas, vadeando, sai pelo leito a y = −1,32 e anda 5 m por baixo do gramado (terreno a 0,01).
3. **Espaço na água só sobe** (movement.js:83: `jump()` devolve false com pose 'swim'; swim.js:126 `rising` só diminui o mergulho):
   não existe "pular para fora". Vadeando, o Espaço é um pulo comum a partir do leito (1,3 m abaixo da borda) e não alcança.
4. Vadeando, o `ctx.yFn` do gancho (swim.js:108-117) devolve a altura do núcleo quando sai do polígono (raio dos pés + 0,6 m),
   que também passa por baixo da borda (mesma causa 2).

**Valores (decisão do dono; escolhido o padrão marcado):** **[ESCOLHIDO]** margem até **0,35 m** acima da água: sai andando (W);
até **1,3 m** acima da água: sai **pulando (Espaço)** de frente para ela, a até ~1 m; acima de 1,3 m ou com parede/árvore na borda:
não sai ali (aviso "margem alta demais"), mas nunca vai para baixo do mapa. (Hoje o limite automático varia com a altura do token:
0,17 m para boneco de 2,2 m, 0,57 m para token de 1,6 m.)

**Correção (`public/js/water/swim.js`; ≈80 linhas, comentários "V9 (2.2f)"):**
1. Importar `import { B } from '../actions/util.js';` e `import { runScript, place } from '../actions/movement.js';` (movement.js não
   importa nada de water/: sem ciclo). Constantes: `const EXIT_AUTO = 0.35, EXIT_MAX = 1.3;`.
2. `bankAhead(e, p, dx, dz, level)`: para k em [0,25; 0,45; 0,65; 0,85; 1,05] m à frente: pula ponto ainda fundo
   (`world.tokenWater(e, x, z, p.y)?.depth > 0.35`); `land = surfaceHeightAt(x, z, level + EXIT_MAX + 0.3, e.id)` (raio de CIMA);
   pula vão (`land < level − 1.0`: leito escavado fora do polígono — no fosso medieval −5,24 com nível 0,15; o "Rio" do mesmo mapa
   tem terra seca a −0,40 logo fora do polígono e ela tem que continuar valendo, por isso 1,0 m e não menos);
   `land − level > EXIT_MAX` → `{ high: true }`; colisão com corpo
   curto (`{ ...e, collider: { ...e.collider, height: 0.5 } }`) de `[p.x, land+0.05, p.z]` a `[x, land+0.05, z]` bloqueada → null
   (parede/árvore); senão `{ x, z, land }`.
3. `startExit(v, b)`: `runScript` no molde de `vaultThrough` (windows.js:48-101): destino = ponto da margem + 0,3 m para dentro,
   `ey = surfaceHeightAt(destino, b.land + 0.6)`, duração `min(1.0, 0.45 + (ey − y)·0.18)` s, arco que sobe até `ey + 0.25` aos 60% e
   assenta; `view.act.vault = 0.15` a cada quadro (animação de pulo de janela já existente); `extra: { pose: null, dive: null }` no
   objeto do roteiro (o `tickScripts` grava posição + pose numa mensagem, movement.js:306) e `end()` zera `s.fSwim`/`s.dive`.
4. Gancho de nado (`followHook`, 91-178; `ctx.handled = true` na linha 122): logo depois de `if (busy(e)) return;` → `if (B.scripts.has(e.id)) return;` (saindo da água:
   o gancho de ações assume). No ramo `if (!tw2)` (146-150), trocar o teste de altura por:
   `const b = dir ? bankAhead(e, p, dir.x, dir.z, tw.level) : null;`
   `if (b && !b.high && b.land - tw.level <= EXIT_AUTO) { startExit(v, b); return; }` (sai andando, suave, sem passar pelo vão)
   `tx = p.x; tz = p.z;` (fica boiando na borda; com `b.high`, toast "🏊 Margem alta demais — procure um lugar mais baixo." no máx.
   a cada 5 s).
5. Ramo de vadear (108-117): calcular o ponto previsto; se `world.query` lá for null (saindo da água):
   `land = surfaceHeightAt(tx, tz, tw.level + EXIT_MAX + 0.3, e.id)`; se `land − p.y > 0.6` → `ctx.handled = true` (não anda por baixo
   da borda; o aviso pede Espaço); senão `ctx.yFn = () => land`. Pular o ramo se `B.jumps.has(e.id)`.
6. Espaço = sair: `B.hooks.waterExit = v => { … }` instalado no `installSwim`: só token na água (`world.query` nos pés), sem roteiro/pulo,
   **só perto da superfície** (`(v._wst?.dive || 0) < 0.15` — mergulhado, Espaço continua sendo subir);
   `b = bankAhead(facing)`; `b.high` → toast e devolve `e.pose === 'swim'`; com margem → `startExit` e true; sem margem → false.
   Em `movement.js`, logo depois da linha 82 (`const v = …`) e antes da 83:
   `if (v && v === follow && !inVehicle(v.e) && app.interaction.canControl(v.e) && B.hooks.waterExit?.(v)) return true; // V9 (2.2f)`.
7. Aviso: elemento `div` com classe `tp-hint swim-hint` (mesmo CSS), atualizado a cada 0,2 s para o token seguido na água:
   `"${app.keys.label('move.jump')} — 🏊 Sair da água"` quando `bankAhead(facing)` acha margem alcançável que não sai andando.
   (Nadando não há aviso de escalar — `climbTarget` recusa a pose 'swim' —, então os dois avisos nunca aparecem juntos.)

**Efeitos:** tecla: Espaço ganha "sair da água" só de frente para a margem; mergulhar/subir iguais. Montaria/veículo/barco: `busy(e)`
já tira o gancho; `jump()` com veículo não chega ao gancho. Sem dano. Mestre e jogador iguais. A correnteza continua arrastando.
Resíduo (token que JÁ está sob o mapa por causa antiga): é do 2.1b ("y nunca abaixo do terreno + última posição válida").

**Aceite:** `y9_f2b_water.mjs` com `MAP=medieval-city` e `MAP=japan-feudal`: `B_sai_sempre` PASS — toda borda alcançável (≤ 1,3 m,
sem parede) termina FORA da água, de pé na margem e nunca abaixo dela (`under:false`, y ≥ nível − 0,1); borda isenta (alta demais ou
parede) pode ficar na água, mas nunca `under`. Com `OLD=1`: FAIL (resultado "antes" no §5).

---

## 2. Arquivos que o plano altera (para o coordenador evitar conflito)

| arquivo | itens | tamanho | sobreposição com outros blocos |
|---|---|---|---|
| public/js/actions/climb.js | 2.2a (tryClimb/climbTarget, `doorMargin` em findClimbable l. 197/218, installClimb), 2.2c (ceilingAt, meshBehind), 2.2d (l. 720 onLanded, l. 756 `v: 2` no fallDialog) | ~80 linhas | **2.3b (morrer escalando)** mexe em letGo/tickClimb — este plano NÃO toca nelas |
| public/js/actions/movement.js | 2.2a (93/407/422), 2.2b (146), 2.2d (100/192/gancho/stepMove), 2.2e (196-199), 2.2f (82-83) | ~40 linhas | **2.1b/2.1c** (altura no andar): o `ctx.yFn` do walk-off usa o mesmo `surfaceHeightAt` do núcleo; combinar a ordem |
| public/js/engine/keys.js | 2.2a | 1 linha (ALIASES) | 2.3e (interagir em 3ª pessoa) se mexer em atalhos |
| public/js/engine/thirdPerson.js | 2.2a | 1 linha (`stairsShown`, linha 73 na cópia atual) | **2.3e já mexeu neste arquivo** (working tree: +1 linha 54 `app.thirdPerson`, `isDead` na 75) — a linha do 2.2a é independente; aplicar por cima |
| public/js/actions/roll.js (NOVO) | 2.2e | ~130 linhas | — |
| public/js/actions/poses.js | 2.2e | ~15 linhas | — |
| public/js/shared/falls.js | 2.2d | 2 linhas (padrão `any` + migração `v`) | importado pelo servidor — reiniciar |
| server/mods/falls.js | 2.2e (roll + flip soma a queda) | ~30 linhas | 2.3b, se mexer em morte por queda |
| public/js/mods/moveFlip.js | 2.2e (altura no flip falho) | 1 linha | — |
| public/js/mods/actions.js | 2.2c (expor ceilingAt), 2.2e (installRoll) | 3 linhas | qualquer bloco que registre ações |
| public/js/water/swim.js | 2.2f | ~80 linhas | 2.3g (pesca) é outro arquivo (fishing.js) |
| (opcional) engine/assetPack2.js + engine/entities/propView.js | 2.2b chafariz | ~15 linhas | **2.1 (colisão)** — só com acordo |

NÃO altera: interaction.js, sceneManager.js, app.js, handlers.js, audio.js, vfx.js (compartilhados).
"Encostar o pé" (2.1f) e "morrer escalando" (2.3b) ficam com os outros arquitetos.

## 3. Ordem (menor risco e maior impacto primeiro) e comandos

1. **2.2a + 2.2b + 2.2c** juntos (climb.js, movement.js 93/145-146/407/422, keys.js, thirdPerson.js:73, mods/actions.js) →
   `node tests/y9_f2b_keys_node.mjs`; `y9_f2b_climb.mjs`; `y9_f2b_fkey.mjs` (MIN_CLIMB_PCT=95); `MAP=village` e `MAP=city
   y9_f2b_ceiling.mjs` (com MIN_PROP_FACES/MIN_SOLID_FACES).
2. **2.2f** (swim.js + movement.js:82-83) → `y9_f2b_water.mjs` (medieval-city e `MAP=japan-feudal`).
3. **2.2d** (falls.js, movement.js 100/192 + walk-off + stepMove, climb.js:720) → reiniciar o servidor → `y9_f2b_fall.mjs`; repetir climb.
4. **2.2e** (roll.js, poses.js, movement.js 196-199, server/mods/falls.js, mods/actions.js) → reiniciar o servidor → `y9_f2b_roll.mjs`;
   repetir fall.
Cada passo: o teste do passo PASSA; com `OLD=1` FALHA; 0 erros de página; os testes anteriores do bloco continuam PASS.
No fim: regressão curta dos testes antigos que passam por estes caminhos — `v5d_climb.mjs`, `x5_a2_stamina.mjs`,
`x5_d1_escape.mjs` (usam `app.actions.climbStart`, não o empurrão), `x5_a2_flip.mjs` (flip no plano: 0 dados de queda),
`v6_jump.mjs` (y0 do pulo), `v5d_falldialog.mjs` (janela de queda com `v: 2`), `v5s_swim.mjs` (Espaço na água; com o 2.2f, Espaço na margem sai), `y9_f2c_death.mjs` (2.3b, morrer
escalando) — e 0 compilação de shader no quadro do jogo (nada aqui cria material/programa novo).

## 4. Riscos e decisões do dono

Decisões tomadas pelo padrão mais sensato (o dono autorizou; revisar no fim):
1. Tecla de escalar = **F (Interagir)**, com prioridade para escalar quando o boneco encara a parede (≤ 0,6 m, de frente); escada e
   veículo continuam na frente.
2. Queda: **limite 3 m; 1d6 a cada 3 m; máx. 20d6; "qualquer queda alta" ligada por padrão**, com migração: gravação antiga
   (sem `v`) passa a valer ligada, porque a caixa nascia desmarcada; quem quiser desligar marca de novo na janela (grava `v:2`).
   Nesta cópia nenhuma sala tem `falls` gravado.
3. Rolamento: **≥ 20°; 1d4 a cada 3 m rolados (máx. 4d4)** + dados da queda + 2 do flip.
4. Água: **sai andando até 0,35 m acima da água; pulando (Espaço) até 1,3 m**.
5. Chafariz com colisor de anel (pular na borda): opcional, depende do arquiteto 2.1.

Riscos:
- Encarando a parede ao lado de uma janela/objeto, o F escala; para abrir/pegar é preciso virar para o alvo (mudança de hábito
  pequena; o aviso mostra o que o F vai fazer). "Levantar (Força)" (41 dos pontos medidos) é do 2.3f — avisar o arquiteto 2.3.
- Porta: a margem de abertura do `findClimbable` é só 0,25 m; de frente para a parede a 0,3 m do batente, o F escalaria em vez de
  "Abrir a porta" (20 dos 220 pontos medidos eram porta). Mitigação incluída no 2.2a: `findClimbable` ganha `doorMargin` e o
  `climbTarget` usa 0,6 m só para PORTA (janela segue com 0,25: de frente para a parede ao lado da janela o F escala; virar para a
  janela volta "Abrir a janela"). Botão direito segue com 0,25.
- `meshBehind` usa raycast na malha: objeto com raycast desligado (ponte vv-bridge) deixa de ser escalável pela lateral.
- `ceilingAt` passa a aceitar malha escondida pelo objeto (telhado cortado) e recusar material invisível: conferir a escalada por
  dentro de casa da vila com o corte de telhado ligado.
- Walk-off: emendas/buracos de piso alto que hoje "teleportam" para baixo passam a ser queda (com dano se > 3 m) — mesmo destino.
- 2.2d muda o padrão das mesas antigas: queda de telhado/varanda passa a machucar onde ninguém abriu a janela de queda.
- 2.2f: o vão entre o polígono da água e a margem (leito escavado) é pulado pelo roteiro de saída; se o vão for maior que ~1 m o
  nadador fica na borda (com aviso) em vez de sair — nunca por baixo.
- Não verificado: GM em Ultra (nada de shader aqui); outro cliente vendo rolamento/saída da água (fx + sendDrag; os testes usam
  um cliente); NPCs (não passam por estes ganchos).

---

## 5. Evidências "antes" (código atual = HEAD) e o que ficou sem reproduzir

| teste | arquivo de saída | resultado no código atual |
|---|---|---|
| y9_f2b_keys_node.mjs | (stdout) | exit 1 — `act.climb` não existe |
| y9_f2b_climb.mjs | climb2/3/4.json, f2b-climb-A.png | A FAIL (W escala em 0,5–2,1 s), B FAIL (Espaço escala em ≤ 0,11 s), C FAIL em 2 de 3, D FAIL (sem tecla/aviso), E FAIL (chafariz, poço, banca escalam; mesa, carro, caixote, muretas OK) |
| y9_f2b_fkey.mjs MAP=village | fkey_village.json, fkey_village2.json | informativo e estável (2 rodadas): 488 pontos escaláveis de parede, 220 testados, F tomado em 64,5%, "Escalar" visível 0%; 7 pontos a ≤ 0,6 m de porta (todos com "Abrir a porta") — a margem de porta do 2.2a tira ~3% dos pontos |
| y9_f2b_ceiling.mjs MAP=village | ceiling_village.json, ceiling_village2.json | A FAIL (39 fantasmas, todos do contorno do telhado), A_mantem_tetos PASS (160), A2 FAIL (39), C FAIL (82 faces no ar) |
| y9_f2b_ceiling.mjs MAP=city | ceiling_city.json, ceiling_city2.json | A PASS (0 fantasmas em 4140 faces), A2 PASS, C FAIL (177 faces no ar) |
| y9_f2b_fall.mjs | fall.json | J/W/L FAIL (0 de dano em 3,5–15 m; andar para fora teleporta), P PASS |
| y9_f2b_roll.mjs | roll.json, f2b-roll-A.png | A/B FAIL (não rola), C/D PASS |
| y9_f2b_water.mjs (medieval-city) | water_med2/med4/med6.json | FAIL — fosso do portão, lado da torre: nadador vai a y = −5,24 e anda 12 m sob a cidade (rastro em med6). Atenção: med5 passou, provavelmente porque os objetos ainda não tinham carregado [SUSPEITA]; o teste agora espera ≥ 97% dos objetos (med6: 1108/1108) |
| y9_f2b_water.mjs MAP=japan-feudal | water_jp2/jp4/jp5.json | FAIL estável — fosso do castelo: preso na borda (W e Espaço, 2 pontos); lago de carpas: sai pelo leito a −1,32 com o gramado (0,01) por cima (`under` em 2–3 pontos) |

Sem reproduzir / não verificado:
- 2.2b mureta: com o personagem de teste (pulo 1,285 m) a mureta de 1,1 m é pulada sem tocar; a recusa de parede do `ledgeTop`
  ficou só [ESTÁTICO] (vale para pulo de ficha baixo e paredes de 1,3–1,5 m).
- 2.2c "Line/Points/material invisível como teto": [ESTÁTICO]; não apareceu na vila nem na cidade.
- Mapas não medidos no teto: medieval, japan, war, cyber (só village e city). Água: só medieval-city e japan-feudal (city e outros
  com água grande não carregaram no tempo do teste com a CPU limitada a 50%).
- Nada foi testado com dois clientes (outro jogador vendo o rolamento/saída da água) nem com o GM em Ultra.
