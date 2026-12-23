# Plano F3C — Fase 3, seção 3.3 (todos os monstros: 4+ direções reais e idle vivo)

Diagnóstico e plano do arquiteto (2026-12-22, HEAD 126c3ed). Nada foi alterado em `public/` nem `server/`; este arquivo é a única
gravação no repositório. **[FATO]** = lido no código ou medido; **[HIPÓTESE]** = ainda sem prova.

## 0. Resumo
- **Causa raiz (uma só) [FATO]**: a mídia de token `monster` (bestiário, 50 monstros) pinta UMA textura por tipo e só a espelha.
  `public/js/dnd/monsterArt.js:32-50` (`paintMonster`: boneco sempre com `theta: -0.5, anim: 'idle', frame: 0`, linha 38; feras com
  pintor 2D de vista única) e `public/js/mods/bestiary.js:188-235` (`tick` ignora `e.facing`, vira o plano para o lado em que anda e
  "respira" com 1,2% de escala). O Troll da ponte (`build/medieval.js:1042`), os dragões, lobos, ursos, guardas `cavaleiro` do castelo e
  todos os acampamentos usam essa mídia.
- Os monstros de terror, terror procedural e guerra JÁ têm 8 direções, idle, andar e correr (mídia `doll`), mas **atacam com soco/chute
  humano** (`characters/horrorAnims.js:253-271` não trata `atk_*`). Montarias já são 3D com idle/andar/atacar.
- **Solução**: (1) os 26 monstros humanoides passam a usar o `DollController` que já existe (8 direções, idle, andar, atacar); (2) os
  outros 24 (21 feras + Troll, Ogro e Gigante da colina) ganham um pintor de criaturas novo, `characters/creatures/*`, com peças em 3D
  projetadas para o ângulo da câmera, rodando nos MESMOS workers e no MESMO cache; (3) asas e caudas dos bonecos passam a se mexer;
  (4) conserto do ataque do terror; (5) teste automático por monstro + folha de contato.
- **Provado por protótipo** (navegador real): Troll, dragão e lobo com 8 direções, idle, andar e atacar. Código nos Anexos A e B:
  é o ponto de partida obrigatório dos pacotes 2 e 3.
- Ficha, id e mídia salvos não mudam (`{type:'monster', id, v:1}`): mesas antigas abrem já com os monstros novos, sem migração.

## 1. Inventário completo (C1)
Contagem por script Node sobre `dnd/monsters.js`, `horror/spec.js`, `build/warCreatures.js` e `generateMap` (44 tipos de mapa,
tamanho médio, sementes 1-3). "Dir." = direções realmente desenhadas hoje.

### 1a. Bestiário — mídia `monster` (50) — TODOS com defeito
| Grupo | Monstros | Hoje | Dir. | Idle | Andar | Atacar | Falta |
|---|---|---|---|---|---|---|---|
| Humanoides, 26 | goblin, hobgoblin, bugbear, kobold, orc, gnoll, bandido, cultista, homem-lagarto, drow, cavaleiro, zumbi, carnical, mumia, espectro*, fantasma*, vampiro, lich, lobisomem, minotauro, harpia, gargula, diabrete, diabo-barbado, quasit, vrock | 1 quadro do boneco em 3/4 | 1 (+espelho) | escala 1,2% (*paira ±6 cm) | desliza | plano inclina/avança | tudo → **D** (DollController) |
| Gigantes, 3 | **troll**, ogro, gigante-colina | idem | 1 | idem | idem | idem | tudo → **C** família `brute` |
| Dragões, 4 | filhote-dragao-vermelho, dragao-vermelho-jovem, serpe, hidra | pintor 2D de perfil | 1 | idem | idem | idem | tudo → **C** `dragon` |
| Quadrúpedes, 7 | cao-infernal, lobo, lobo-atroz, urso-pardo, urso-coruja, rato-gigante, basilisco | 2D de perfil | 1 | idem | idem | idem | tudo → **C** `quadruped` |
| Artrópode/alado, 2 | aranha-gigante, morcego-gigante* | 2D frontal | 1 | idem | idem | idem | tudo → **C** `arthro` |
| Amorfos/espíritos, 7 | olho-flutuante*, mimico, cubo-gelatinoso, elemental-fogo, -agua, -terra, -ar* | 2D frontal | 1 | idem | idem | idem | tudo → **C** `amorph` |
| Esqueleto, 1 | esqueleto | 2D frontal | 1 | idem | idem | idem | tudo → **C** `skeleton` |

Onde aparecem [FATO, por execução]: `medieval-city` cavaleiro 5, **troll 1**, lobo 4-5, urso-pardo 1 e um acampamento sorteado (kobold 8 +
filhote de dragão + rato; ou orc 8 + ogro + lobo atroz; ou gnoll 9); `monster-camp` gnoll 14 + lobo 2, ogro 1 + orc 13 + lobo-atroz 2,
bugbear 6 + goblin 8 + lobo-atroz 2; desenho do mestre (`build/fromDrawing.js:1066`); baús (mimico) e caixões (vampiro)
(`server/mods/containers.js:125,130`); criador, arrastar e menu do chão (`mods/bestiary.js`, `mods/creative.js:697`).

### 1b. Terror e guerra — mídia `doll` com `recipe.horror`
| Grupo | Quantos | Dir. | Idle | Andar/correr | Atacar | Falta |
|---|---|---|---|---|---|---|
| Predefinidos de terror (`horror/spec.js` PRESETS): carrasco, acougueiro, sem_rosto, noiva, rastejante, mae_aranha, serpente, massa, sem_cabeca, gemeos, anjo, caixa, pescoco, cao, enxame | 15 | 8 | sim | sim | soco/chute humano | ataque próprio (pacote 7) |
| Projeto livre / sorteado (`hxSpawn`: horror-village 9-11 por mapa, horror-city 7-10, horror 0-1) | 9 corpos | 8 | sim | sim | idem | idem |
| Guerra (`build/warCreatures.js`): 5 war_* + 7 de facção (3-5 por mapa de guerra) | 12 | 8 | sim | sim | idem | idem |

### 1c. Já 3D (360°)
| Item | Idle | Andar | Atacar | Falta |
|---|---|---|---|---|
| Montarias `vehicles/mounts.js`: horse, donkey, camel, wolf, bear, elephant, mammoth | sim | sim | sim | nada |
| 6 props "Monstro: …" `build/assetsHorror.js:205-318` (crawler, tall, flesh, hanged, dog, wrapped) | **sim** (`tick`) | não anda (é prop) | não ataca | nada (decoração; ver Decisão 3) |
| Fauna `build/castleAssets.js:670-743` (cow, sheep, deer, boar, rabbit, chicken), `dog-jp`, `dng-rat`, `koi` | sim | — | — | nada |
| `cat-jp`, `crows` (assetsAsia.js:645,751), `cy-cat`, `cy-rat` (cyberBlockAssets.js:280,293), `h3-crow` (horrorProps3.js:231) | **não** | — | — | bichos de ambiente parados: Decisão 2 |

Imagens enviadas pelo mestre (`image`, `spritesheet`, `sequence`, `model`) não passam por nada disto e **não mudam**.

## 2. Opções e escolha (C2)
| Opção | Prós | Contras | |
|---|---|---|---|
| A. Mais vistas fixas pintadas à mão (4 × quadros) | simples | 24 criaturas × 4 vistas × ~60 quadros desenhados à mão; vistas incoerentes | não |
| B. Modelos 3D como as montarias | 360° contínuo | `tokenView.js:456` só aceita mídia com `texture`; 1 esqueleto por cópia; estilo destoa dos bonecos; olho, cubo e elementais não cabem | não |
| **C. Peças 3D projetadas e pintadas (como centauro e aranha do terror), nos workers e cache existentes** | 8 vistas coerentes por construção; 1 receita por monstro; 0 shader; mesmo custo de um boneco | pintor novo (~1.900 linhas) | **recomendada** |
Para os 26 humanoides a opção C já existe pronta (`DollController`): é só ligar.

## 3. Contrato do núcleo (congelado; ninguém muda sem voltar ao arquiteto)

### 3.1 Arquivos novos em `public/js/characters/creatures/`
- `data/<família>.js` — **um arquivo de dados puros por família** (sem import), dono exclusivo do pacote da família:
```js
export default { family: 'quadruped',
  spec: { u: 1.30, w: 2.0, g: 0.06, top: 1.05, deadDir: 2 },  // quadro em alturas do corpo (1 un = size[1]/1,25 m); top = topo da cabeça (placa do nome)
  ids: { lobo: { ready: false, bulk: 1, asym: { notch: true } }, … } }; // ready vira true quando o bicho está pronto; asym = detalhes ◆ (o teste desliga só eles)
```
  Valores iniciais de `spec` (u / w / g / top / deadDir): dragon 1,35/2,3/0,06/1,10/2 · hydra 1,35/2,0/0,06/1,15/2 · quadruped 1,30/2,0/0,06/1,05/2 · brute 1,35/1,6/0,06/1,05/0 ·
  spider 1,25/2,0/0,06/0,95/0 · bat 1,30/2,2/0,06/0,95/0 · eye 1,30/1,4/0,06/1,15/0 · mimic 1,30/1,5/0,06/1,05/0 · cube 1,25/1,5/0,06/1,05/0 · elemental 1,35/1,5/0,06/1,15/0 · skeleton 1,30/1,2/0,06/1,03/0.
  (Valem estes; os `spec` do Anexo B — 2,2, 1,9 e 1,5 — são os do protótipo, mais justos.) `top` do troll: 1,05 depois de corrigida a altura.
- `spec.js` — só AGREGA os `data/*.js` (import direto, sem ciclo com `catalog.js`/`framing.js`) e traz:
```js
export const CREATURE_ANIMS = { // entram em ANIMS (anims.js)
  cr_idle:   { frames: 16, fps: 7,  loop: true, phase: true },   cr_walk:    { frames: 16, fps: 14, loop: true, speed: 1.2 },   // phase: sem ela a alcateia respira em uníssono (dollMedia.js tick só soma a fase dos nomes humanos)
  cr_run:    { frames: 12, fps: 18, loop: true, speed: 3.2 },    cr_attack:  { frames: 14, fps: 20, contact: 0.45 },
  cr_attack2:{ frames: 16, fps: 20, contact: 0.5 },              cr_hurt:    { frames: 8,  fps: 16 },
  cr_death:  { frames: 12, fps: 14, hold: true, side: true },    cr_dead:    { frames: 1,  fps: 1, loop: true, lying: true, side: true } };
export function creatureFor(m) { … }       // família do monstro pelo ID se ids[id].ready, senão null
export function creatureRecipe(m) { … }    // { v:1, creature:'<família>', id, cores de m.art (ou de data para troll/ogro/gigante), body:{ height: m.height/1.25 }, face:{ expression:'neutral' } }
export function normalizeCreature(o) { … } // só esses campos: família conhecida, id [a-z-]{1,40}, cores /^#[0-9a-f]{6}$/i, altura 0,2-8; ordem de chaves fixa (a chave do cache é o JSON)
export function creatureAnimFor(name) { … }
```
  Os detalhes (`bulk`, `asym`…) NÃO vão na receita: o pintor busca por `r.id` em `data`. Assim `normalizeCreature` não muda a cada bicho novo.
- `core.js` — a caneta (`Pen`) do Anexo A, limpa e comentada.
- `index.js` — `PAINTERS = { dragon, hydra, quadruped, … }` e `paintCreature(ctx, r, opts)` (`theta, anim, frame, W, H`; `opts.plain` apaga `asym`, só para teste).
- Pintores: `dragon.js` (+hydra), `brute.js`, `quadruped.js`, `arthro.js` (spider, bat), `amorph.js` (eye, mimic, cube, elemental), `skeleton.js`. O pacote 2 cria TODOS os
  arquivos de pintor e de dados, já importados e registrados, com `ready: false` e pintor vazio: quem não está pronto **continua com a arte antiga** (boneco parado ou pintor 2D),
  sem bicho provisório na mesa. Cada pacote só mexe nos seus dois arquivos e liga `ready`.
- `../creatureMedia.js` — `CreatureController extends DollController` (3.3).

### 3.2 Assinatura de um pintor de família
`paint(pen, r, { t, ph, frame, anim, det, blink })` onde `t` 0..1, `ph = t·2π`, `det` 0/1/2 (LOD <300, 300-559, ≥560 px). Eixos do corpo:
**+x = lado ESQUERDO do bicho, +y = cima, +z = frente**; 1 un = altura do corpo; chão em y = 0. Só usa `pen.add/chain/poly/cone/eye/membrane`
(peças entram com profundidade e são ordenadas) e nunca lê `theta` para trocar de desenho: detalhes que somem num lado usam
`pen.facing(normal)`. Proibido `Math.random`/relógio (o mesmo quadro tem que sair igual em qualquer worker) e alfa parcial no corpo.
Todo ciclo fecha (`f(0) = f(1)`): só senos de `ph`, `2ph`, `3ph`.

### 3.3 Pontos de encaixe (verificados)
| Arquivo:linha | Mudança |
|---|---|
| `characters/catalog.js:699` `normalize` | 1ª linha: `if (input?.creature) return normalizeCreature(input);` |
| `characters/painter.js:37` `prepare` | depois do `normalize`: se `r.creature`, `P = { r, key, D: { creature: true }, symmetric: false }` (sem `measure`) e guarda no cache igual |
| `characters/painter.js:94` `paintFrame` | depois do `const { r, D } = P`: `if (r.creature) return paintCreature(ctx, r, opts);`. **`frames.js` e `worker.js` não mudam**: os dois só chamam `prepare`/`paintFrame`/`solidify` do painter |
| `characters/framing.js:250,275` `frameSpec`/`idleSpec` | `if (P?.r?.creature) return creatureSpec(P.r.creature)` (memo de `specOf(u, w, g)`) antes do teste do terror |
| `characters/anims.js:561` (antes de `export const ANIMS`) | `for (const [k, d] of Object.entries(CREATURE_ANIMS)) A[k] = { ...d, pose: () => P({}) };` |
| `characters/dollMedia.js` `tick` | (a) `condAnim`, `aim.codeFor`, `_heldFor` e `_prewarmAttacks` só se `!this.recipe.creature`, e `expr = 'neutral'` fixo na criatura (a expressão entra na chave do quadro: `dead`/`pain` repintariam tudo à toa); (b) na escolha de direção, ANTES dos testes de `lying`: `if (def.side) dir = this.deadDir; else if (def.lying && def.prone) …`; (c) `retimeShot` (abaixo) no ramo do terror; (d) `export`ar `service` e as constantes que a subclasse usa (`LODS` já vem de `frames.js`) |
| `characters/dollMedia.js` `_placeMesh` (fim) | `if (this.hover) { const k = this.hover * (1 - this.lie); mesh.position.y += k + 0.06 * Math.sin(this.hoverT * 1.7 + this.phase) * (k > 0 ? 1 : 0); }` e somar `k` em `plateTop`; `hoverT += dt` no `tick`. `hover = 0` por padrão (bonecos comuns iguais) |
| `characters/dollMedia.js` `_applyGeometry` | `const [w0, h0] = this._nominal || (this._nominal = this.nominal?.() || […atual])` — a criatura devolve `[size[1]*0.72, size[1]]`: a largura salva no token (1,5 × altura no dragão, `dnd/build.js:229`) é a do desenho antigo e deformaria o novo |
| `engine/tokenAnimator.js:139` | `const rig = !!(view.custom?.controller?.handLocal || view.custom?.controller?.paintedBody);` (corpo pintado faz o golpe; o plano não gira nem inclina) |
| `mods/bestiary.js:186-238` | mídia nova (abaixo) |
| `dnd/monsterArt.js:15-50` | `artFrame`/`artAspect`/`paintMonster`: 1º `creatureFor(m)` → `paintCreature` com `theta: -0.6, anim: 'cr_idle', frame: 0` e aspecto `spec.w/spec.u`; depois o boneco; por fim os pintores 2D antigos. Os antigos (l.115-447) só são apagados no pacote 8, quando todos estiverem `ready` |
| `dnd/monsters.js`, `dnd/build.js` | **não mudam** por causa das criaturas: a família é escolhida pelo ID; troll, ogro e gigante mantêm `art.doll` (reserva e aspecto 0,72 dos tokens) |

`CreatureController`: `handLocal = null` (campo da instância; `handAnchor.js:103`, `inkTrail.js:363` e o tokenAnimator testam a existência),
`paintedBody = true`, `get isDoll() { return false; }` (conversar, urinar, gestos de necessidade não chamam animação humana),
`handlesPose: p => p === 'dead'`, `_offsets → { seat: 0, anchor: 0, top: SPEC.top }`, `_refreshRecipe` curto (registra a receita, sem
armas/roupa/lanterna), `_chooseLod` limitado a 448 px, ou 768 para as 4 mais perto (6b), `deadDir` da família. A morte é tratada **antes** do `super`: o ramo de morto do boneco compara `curAnim` com
`'death'`/`'dead'` e nunca chegaria a `cr_dead`:
```js
_chooseAnim(dt) {
  const v = this.view, down = this.app.arms?.animator?.state?.get?.(v.e.id)?.down?.target === 1;
  if (v.animState === 'death' || v.e.pose === 'dead' || down) {
    this.air = null; this.local = null;
    const d = ANIMS.cr_death, dying = this.curAnim === 'cr_death';
    if (this.curAnim === 'cr_dead' || !this.everDrawn || (dying && this.clock >= d.frames / d.fps)) return { anim: 'cr_dead', down };
    return { anim: 'cr_death', down };
  }
  const h = super._chooseAnim(dt), to = creatureAnimFor(h.anim);
  return { ...h, anim: to, t: h.t == null || ANIMS[to].loop ? undefined : retimeShot(h.anim, to, h.t) };
}
```
`retimeShot(de, para, t)` (nova, exportada por `dollMedia.js`, pacote 1): remapeia em DOIS trechos, porque os contatos humanos variam (medidos em Node: `atk_spear` 0,23, `atk_dagger` 0,31,
`atk_kick`/`atk_sword`/`atk_blunt` 0,38, `atk_heavy` 0,41, `atk_jab_cross` 0,45, `attack_overhead`/`atk_blunt_smash` 0,54) e `syncRate` alinha o contato HUMANO ao impacto. Com `u = t/dur(de)`, `c0 = contato(de) ?? 0.45`, `c1 = contato(para) ?? c0`:
`v = u < c0 ? u/c0*c1 : c1 + (u-c0)/(1-c0)*(1-c1)`; devolve `v * dur(para)`. Tradução dos nomes:

| Vem do boneco | Vira |
|---|---|
| idle, talk, sit, crouch, demais poses | `cr_idle` |
| walk*, sneak, crouch_walk, climb, swim, drunk | `cr_walk` |
| run*, dodge | `cr_run` |
| `attack_overhead`, `cast`, `shoot`, `atk_kick` | `cr_attack2` |
| demais `attack_*`, `atk_*`, `punch`, `slap`, `grab`, `throw`, `gk_*` | `cr_attack` |
| `hurt`, `hurt_back`, `hurt_l`, `hurt_r`, `stagger`, `gkv_*` | `cr_hurt` |
| `death*` / `dead*` (inclui `dead_prone`, `dead_water`, `death_sit`…) | `cr_death` / `cr_dead` |
| `jump`, `fall`, `land`, `flip*`, `get_up` | `cr_idle` quadro 0 (o pulo já é do token) |

Mídia `monster`:
```js
build(view, media) {
  const m = monsterById(media.id) || MONSTERS[0], cr = creatureFor(m), doll = !cr && m.art?.doll;   // pacote 1: sem a linha do `cr`
  if (!cr && !doll) return legacyMonster(view, m);                                               // código de hoje, até o pacote 8
  const ctl = cr ? new CreatureController(app, view, { recipe: creatureRecipe(m) }) : new DollController(app, view, { recipe: dollRecipe(doll, m.name) });
  ctl.hover = m.float ? 0.35 : 0;
  return { texture: ctl.tex, isMonster: true, isDoll: !!doll, controller: ctl, poses: doll ? DOLL_POSES : ['dead'],
    handlesPose: p => ctl.handlesPose(p), tick: (v, dt, t, cam) => ctl.tick(v, dt, t, cam), dispose: () => ctl.dispose() };
}
```
`artFor`/`thumbCanvas`/`app.bestiary.texture|ready|thumb|warm` continuam (miniaturas do criador e aquecimento; `warm` usa o mesmo material
dos tokens). `spawn` (bestiary.js:104-134) passa a criar o monstro **virado para a câmera** (`facing: Math.atan2(cam.z - z, cam.x - x)`; hoje sai sempre 0, e as costas apareceriam ao acaso).
Quem grava `facing` já não olha a mídia (`engine/interaction.js:492` arrastar, `:1095` andar, `levels.js:318`, `combat.js:291`): os monstros já viram sozinhos em jogo. O tamanho da placa do nome passa a vir de `applyPlate` do controlador.

Morte: o plano já é deitado por `actions/poses.js:355` (`animDown`) — a criatura só pinta `cr_death` → `cr_dead` (olhos fechados, sem
respirar, membros soltos). `deadDir` escolhe a vista que faz sentido deitada (quadrúpede de lado; bípede de costas).

## 4. Aparência por família (o executor não inventa: segue esta lista)
Regras de TODAS: contorno escuro na cor da peça, 3 tons (sombra à direita, base, luz em cima à esquerda) como no Anexo A; olhos com
piscada em 1 quadro do idle; **pelo menos um detalhe assimétrico** (marcado ◆) para esquerda ≠ espelho da direita; topo em repouso
entre 1,05 e 1,25 un; nada encosta na borda do quadro. Idle: respiração no tronco (raio ±3-4%) + pelo menos DOIS movimentos secundários
visíveis (cauda, asa, cabeça, orelha, mandíbula, chama…), amplitude ≥ 0,03 un.

**`brute` — Troll (prioridade 1; Anexo B `brute`)**. Verde, corcunda acima e atrás da cabeça, cabeça baixa projetada à frente, braços até o
joelho com garras, pernas curtas e tortas, pança pendurada, tanga rasgada com fivela de caveira, verrugas.
Frente: narigão caído, olhos amarelos fundos sob sobrancelha única, duas presas subindo da mandíbula, orelhas longas para os lados,
pança clara. Costas: corcunda com tufos de musgo, dreads caindo, verrugas, tanga de trás; nenhum traço do rosto. Lado: perfil em "?":
corcunda → pescoço curto → nariz comprido; braço pendurado à frente do corpo. ◆ orelha direita rasgada, fivela fora do centro **e, obrigatório (o protótipo reprovou sem isto), marca grande nas laterais: placa de musgo com cogumelos no ombro e braço
esquerdos, e cicatriz de três garras no flanco direito** (cada uma ≥ 1% da silhueta de perfil).
Idle: peito enche, cabeça balança farejando (±0,22 rad), braços pendulam, orelha treme. Andar: gingado lateral ±3,5% com braços alternados.
`cr_attack`: ergue o braço esquerdo acima da cabeça e rasga para baixo; `cr_attack2`: os dois braços juntos.
**Ogro**: pele ocre, sem corcunda (`hump: 0.4`), pança 1,35×, careca com tufo, presas pequenas, `club: true` (clava de tronco com 3 cravos na
mão esquerda, apoiada no ombro no idle), ◆ avental de couro com alça só num ombro. **Gigante da colina**: pele rosada, `hump: 0.2`, cabeça
pequena, barba castanha, túnica até a coxa, clava maior; ◆ alça e bolsa no quadril direito.

**`dragon` — Dragão vermelho jovem (prioridade 1; Anexo B `dragon`)**. Quatro patas, pescoço em S, cauda longa com ponta em pá, crista dorsal,
asas de couro com 3 dedos + polegar com garra, barriga amarela em placas.
Frente: peito de placas, cabeça triangular com dois pares de chifres, asas em V. Costas: crista e raiz da cauda em primeiro plano, asas vistas por
trás, sem barriga. Lado: S do pescoço, cauda atrás, asa dobrada sobre o dorso. ◆ chifre esquerdo quebrado, cicatriz no olho esquerdo, asa
direita rasgada. Idle: respira, cauda ondula (onda viajante), asas abrem/fecham ±5%, cabeça olha para os lados, brasa no canto da boca.
Andar: trote diagonal de 4 patas. `cr_attack`: pescoço dá o bote e a boca abre; `cr_attack2`: asas abertas e sopro de fogo na boca (dentro do quadro).
**Filhote**: mesma família, `head: 1.35, bulk: 0.9`, pescoço 0,75×, asas 0,7×, chifres curtos, olhos 1,3×; ◆ um chifre só começando.
**Serpe**: verde-oliva, SEM patas da frente (as asas são os braços: dedo da asa apoia no chão ao andar), 2 pernas de ave, cauda com
ferrão em gancho erguido acima do dorso; ◆ ferrão pendendo para a esquerda. `cr_attack`: mordida; `cr_attack2`: cauda passa por cima e ferroa.
**Hidra** (`hydra`): corpo de lagarto baixo e largo, 4 patas, cauda curta, 5 pescoços saindo em leque do peito (alturas 1,2/1,05/0,95/0,85/0,8;
x = −0,42…0,42), cada cabeça com fase própria (`ph + i·1,3`). Frente: leque de 5 cabeças; costas: nucas e crista; lado: cabeças
escalonadas em profundidade. ◆ uma cabeça (a 4ª) com o olho cego e branco. `cr_attack`: 2 cabeças mordem; `cr_attack2`: as 5 em sequência (atraso 0,06).

**`quadruped`** (Anexo B `wolf`, parametrizado por `body`):
- **Lobo**: cinza, peito e focinho claros, cauda caída peluda; ◆ orelha esquerda rasgada. Idle: respiração, rabo, orelhas, língua. Ataque: bote e mordida.
- **Lobo atroz**: 1,25× mais largo no peito, juba eriçada na nuca (8 placas), presas de fora; ◆ cicatriz clara no ombro direito.
- **Cão infernal**: preto, magro, costelas marcadas, rachaduras laranja no corpo, chamas (3 línguas opacas) na nuca e na ponta da cauda, olhos acesos;
  ◆ rachadura grande só no flanco esquerdo. `cr_attack2`: sopro de fogo.
- **Urso-pardo**: corpo pesado (raio 1,45×), corcova no ombro, cabeça larga, orelhas redondas, cauda curta, patas com garras longas; ◆ mancha clara no peito
  puxada para um lado. Idle: balança a cabeça e fareja. `cr_attack`: patada com a pata esquerda; `cr_attack2`: ergue o tronco (apoio nas traseiras) e desce.
- **Urso-coruja**: corpo do urso com penas em degraus no peito e ombros, disco facial de coruja, bico, olhos frontais enormes, tufos;
  ◆ um tufo maior. Idle: cabeça gira ±0,6 rad (coruja). Ataques: bico / patada.
- **Rato gigante**: corpo em gota, costas arqueadas, orelhas grandes rosadas, incisivos, cauda nua e longa em S; ◆ orelha mordida. Idle: focinho treme (3ph), cauda.
- **Basilisco**: lagarto baixo, **8 patas** curtas, cabeça larga com crista, 2 fileiras de espinhos, cauda grossa, olhos verdes acesos com brilho pulsante;
  ◆ um espinho quebrado na fileira esquerda. Andar: onda de patas (4 pares defasados 0,25) com o corpo serpenteando.

**`arthro`** — **Aranha gigante**: abdômen grande atrás com ampulheta vermelha EM CIMA (vista de costas/lado) e fieiras, cefalotórax com 8 olhos e
quelíceras na frente, 8 patas com 3 juntas, joelhos acima do corpo. Frente: olhos e presas; costas: abdômen e marca; lado: 4 patas em leque.
◆ uma pata da frente mais curta (perdida e refeita). Idle: quelíceras abrem, 2 patas tateiam, abdômen pulsa. Andar: tetrápode alternado (pares 1-3 e 2-4).
`cr_attack`: ergue as 4 da frente e bate; `cr_attack2`: vira o abdômen por baixo (teia). **Morcego gigante** (paira): corpo peludo pequeno,
asas de 1 un cada batendo 2× por ciclo no idle e 3× ao andar, orelhas enormes, focinho de folha, pés pendurados; costas: pelo e asas por trás;
◆ furo na membrana direita. Ataque: mergulho com boca aberta.

**`amorph`** — **Olho Tirano** (paira): esfera com escamas, olho central enorme e boca dentada na FRENTE, 10 pedúnculos com olhinhos no topo; costas: só esfera
enrugada, placas e pedúnculos; lado: olho em meia-lua e dentes de perfil. ◆ um pedúnculo cortado. Idle: pedúnculos ondulam defasados, íris passeia,
pisca. `cr_attack`: mordida; `cr_attack2`: 3 pedúnculos esticam para a frente com a ponta acesa. **Mímico**: baú de madeira com ferragens; frente: tampa com
dentes, língua, fechadura; costas: dobradiças e tábuas; lado: tábuas e alça. ◆ alça só no lado direito, tábua rachada. Idle: tampa entreabre
(0-0,35 rad), língua sai e lambe, um olho aparece. Andar: saltinhos. Ataque: tampa escancara e dá o bote / pseudópode. **Cubo gelatinoso**: caixa
arredondada com 3 faces visíveis (tons por face), brilho na aresta; dentro: esqueleto, espada e escudo em posições 3D (mudam com o ângulo) pintados e
cobertos por uma camada da cor do cubo (**opaco**, sem alfa parcial). Idle: aresta superior ondula, objetos sobem e descem. ◆ os próprios objetos.
**Elementais** (4): tronco em V, cabeça, 2 braços longos, sem pernas (base em redemoinho; terra tem 2 pernas-pilar). *Fogo*: língua de chama
em 3 camadas (vermelho/laranja/amarelo), 9 pontas com fase própria, olhos brancos; ◆ chama do ombro esquerdo mais alta. *Água*: corpo azul com ondas,
crista de espuma, peixe girando dentro. *Terra*: 9 rochas com rachaduras acesas, musgo nas costas; ◆ cristal no ombro direito. *Ar*
(paira): espiral de 4 faixas opacas com vãos reais (o vento é o vazio), olhos claros, folhas girando em órbita. Frente tem olhos e boca; costas
têm espinhaço (chama/onda/musgo/faixas); lado tem o peito projetado à frente.

**`skeleton`** — **Esqueleto**: crânio (órbitas, nariz, dentes, mandíbula que bate), coluna, 7 pares de costelas em aro 3D, escápulas (só costas), bacia, membros com 2
ossos no antebraço, espada curta na mão direita, escudo redondo na esquerda com o verso de madeira visto de costas. ◆ costela quebrada do lado
direito. Idle: balança, mandíbula bate, cabeça cai de lado. Andar: passo arrastado. Ataque: corte / estocada. Morte: desmonta (peças caem em 12 quadros).

**Defeitos conhecidos do protótipo — corrigir ao portar** (vistos na folha): *Troll* — bola no pulso (ligar punho→palma com uma cadeia única, sem elipse solta);
tanga vira um fio de perfil (fazer 4 abas em volta da cintura, frente/costas/lados); topo em 0,97 un (subir corcunda e cabeça ~8%).
*Dragão* — de costas a barriga amarela aparece na raiz da cauda: normal da barriga da cauda = `[0, -0.88, 0.48]` (perpendicular ao eixo), não `[0, -1, -0.1]`; de frente um espinho do
pescoço fura o peito (o "+" no meio): só desenhar espinho dorsal com `pen.facing([0, 0.35, -0.94]) > -0.3`; joelho dianteiro inchado (0,058 → 0,045). *Lobo* — no contato do ataque o focinho encosta na borda (avanço do corpo 0,10 → 0,06); cotovelo dobrado demais (perna da frente: `a + b` = 1,01 × distância ombro-boleto) e
emenda clara entre pescoço e tronco (barriga do pescoço só até 60% do comprimento).

**Bonecos (26)** — ajustes de receita em `dnd/monsters.js` (silhueta): minotauro e diabo-barbado `feat.legs: 'goat'` (cascos; `kilt` continua);
nada mais muda. Asas e caudas ganham movimento: `paint/gear.js:790-801`: `const f = 0.35 * Math.sin(S.animT * TAU * (/walk|run|fly/.test(S.animName) ? 2 : 1))` e cada ponto
`v → [v[0] * (1 - f * 0.25), v[1] + f * Math.abs(v[0]) * 0.35, v[2] - f * Math.abs(v[0]) * 0.3]` (mesma conta de `paint/horror.js:602-612`);
`paint/race.js:346-348`: somar `0.05 * t * Math.sin(S.animT * TAU - t * 1.5)` em x (só se a animação é ciclo: `ANIMS[S.animName].loop`). Folga
das asas em `framing.js:67`: `wings`/`wings_demon` `[0, 0.26]` → `[0, 0.34]`.

**Terror (ataque; pacote 7, depois do 1)** — `characters/horrorAnims.js:267`: `if (ATTACK.has(anim) || /^atk_/.test(anim))` e, para o monstro armado sem corpo próprio, continua `hx_smash`;
`characters/horrorAnims.js:268`: `if (/^(hurt|hurt_back|hurt_l|hurt_r|stagger)$/.test(anim)) return 'hx_spasm';`. Prova em Node (hoje): `horrorAnimFor({body:'aranha'}, 'atk_jab_cross')` devolve
`atk_jab_cross`; `hurt_l` devolve `hurt_l`. No `tick` do `dollMedia.js` (pacote 1), a linha do `horrorAnimFor` passa a: `const a0 = ch.anim; ch.anim = horrorAnimFor(…); if (ch.anim !== a0 && ch.t != null) ch.t = retimeShot(a0, ch.anim, ch.t);`
— sem isso o `hx_lunge` (0,78 s) seria cortado pela duração do soco (0,58 s) e o `hx_smash` (contato 0,55) bateria fora do impacto.
Finalizações `gk_*` NÃO entram (coreografia sincronizada com a vítima, `gore/glory.js:262`).

## 5. Pacotes (C5)
Ordem: **1 → 2 → (3, 4, 5, 6 em paralelo) → 8**; o 7 entra depois do 1, em paralelo com o 2. Dentro de cada onda nenhum arquivo é de dois donos.

| # | Pacote | Arquivos (dono na sua onda) | Linhas | Depende |
|---|---|---|---|---|
| 1 | **26 humanoides vivos** (+ troll, ogro e gigante já com 8 direções como boneco, até o 2/3): mídia `monster` → `DollController`, `hover`, `retimeShot`, `nominal`, `facing` no spawn, A/B da horda | `mods/bestiary.js`, `characters/dollMedia.js` | ~120 | — |
| 2 | **Núcleo + Troll + dragão vermelho jovem** (Anexos A e B) e ligação do `CreatureController` | novos `characters/creatureMedia.js`, `characters/creatures/**` (todos os arquivos, os alheios vazios com `ready: false`); encaixes em `mods/bestiary.js`, `dollMedia.js` (guardas), `catalog.js`, `painter.js`, `framing.js:250,275`, `anims.js`, `engine/tokenAnimator.js`, `dnd/monsterArt.js` | ~900 | 1 |
| 3 | Filhote, serpe, hidra; ogro e gigante | `creatures/{dragon,brute}.js`, `creatures/data/{dragon,hydra,brute}.js` | ~380 | 2 |
| 4 | Quadrúpedes (7) | `creatures/quadruped.js`, `data/quadruped.js` | ~420 | 2 |
| 5 | Aranha, morcego, esqueleto | `creatures/{arthro,skeleton}.js`, `data/{spider,bat,skeleton}.js` | ~430 | 2 |
| 6 | Olho, mímico, cubo, 4 elementais | `creatures/amorph.js`, `data/{eye,mimic,cube,elemental}.js` | ~480 | 2 |
| 7 | Asas e caudas dos bonecos, cascos, ataque e dor do terror | `paint/gear.js`, `paint/race.js`, `characters/horrorAnims.js`, `dnd/monsters.js` (2 receitas); a linha `framing.js:67` vai com o pacote 2 | ~30 | 1 |
| 8 | Testes, folhas, regressão e limpeza (apagar pintores 2D e `legacyMonster`) | `tools/qa/tests/y9_f3c_*.mjs`, `dnd/monsterArt.js`, `mods/bestiary.js` | ~400 (−330) | todos |

O pacote 1 sozinho já resolve a queixa literal do Troll e de 29 monstros; o 2 entrega a silhueta nova do Troll e o dragão.

## 6. Desempenho (C3)
Base de comparação: `out/y9fim/v5w_perf.json` (10 monstros de terror): 7,63 ms por quadro no worker, 168,9 MB de cache, p50 7 / p95 8 ms, 0 programa novo.
(`out/y9f2fim/v5w_perf.json` é rodada ruidosa: não serve de base.)

### 6a. Pintura (medido no protótipo; thread principal, Edge, inclui `getImageData`; mediana de 40 quadros em 8 direções; duas rodadas)
| Quadro | Troll | Dragão | Lobo |
|---|---|---|---|
| 256 px | 6,3 e 7,8 ms | 8,1 e 9,8 ms | 5,9 e 6,9 ms |
| 448 px | 8,5 e 9,2 ms | 12,1 e 16,2 ms | 8,3 e 10,9 ms |
| 768 px | 11,6 e 12,8 ms | 19,2 e 22,9 ms | 13,4 e 19,9 ms |

p95 da rodada pior: 12 / 20 / 14,1 ms a 448. Referência: 7,63 ms médios por quadro dos bonecos de terror no worker — a criatura custa de 1 a 2 vezes um boneco. Roda nos workers: não ocupa o
quadro do jogo. **Limite por pacote**: mediana ≤ 20 ms a 448 px (hidra ≤ 28 ms).

### 6b. Memória de quadros (o worker recorta o retângulo pintado: `worker.js` `paintedBox`)
Por quadro a 448 px [FATO]: Troll 0,27-0,38 MB; Lobo 0,21-0,24 MB de frente e **0,87-0,90 MB de lado**; Dragão 0,48-0,60 MB parado/andando de frente e em 3/4, 0,80-0,89 de lado, 0,83-1,11 atacando.
Uma direção completa (idle 16 + andar 16 + atacar 14 = 46 quadros) de lado: Troll ~14 MB, Lobo ~41 MB, Dragão ~42 MB a 448 px; a 768 px (2,94×) o Dragão chega a **~120 MB**. Só parado: 1/3 disso.
Por isso: criatura em 768 px só para as **4 mais perto** (mesmo mecanismo de `_near`/`NEAR_MAX` do `dollMedia.js:35-36`, com conjunto próprio); as demais param em 448.
O orçamento é 384 MB com LRU: cabem as cenas dos mapas gerados (1 dragão, 5 lobos, 8 orcs) [HIPÓTESE pela conta acima]; o nível de 1152 px fica proibido para criatura. Quadros são compartilhados por todas as cópias do mesmo bicho
(a chave não tem o id do token).

### 6c. Hordas (o único risco real)
Hoje 50 goblins dividem 1 textura. Com `DollController` a PINTURA continua dividida (cache), mas cada token tem o próprio canvas e sobe a textura a cada troca de quadro (idle 8×/s).
**Medido** (2026-12-22, porta 3531, mesma rodada, ABAB; goblins parados em grade, todos à vista, 8 direções misturadas; "novo" = os mesmos goblins com a mídia `doll` e a receita
`dollRecipe`, isto é, o caminho que o pacote 1 passa a usar):

| | hoje: p50 / p95 / máx (ms) | novo: p50 / p95 / máx (ms) | texturas | programas novos |
|---|---|---|---|---|
| 50 goblins | 6,9 / 8,5 / 17,2 · 6,9 / 8,5 / 10,8 | 7,1 / 8,9 / 14,8 · 6,9 / 8,3 / 9,7 | 138 → 188 | 0 |
| 150 goblins | 9,4 / 12,3 / 14,7 · 9,5 / 12,2 / 14,2 | **12,4 / 16,3 / 19,7** · 9,3 / 12,5 / 15,9 | 238 → 388 | 0 |

Leitura: com 50 não há diferença (o quadro está preso nos 144 Hz da tela: só prova que cabe). Com 150, a média das duas rodadas dá +1,4 ms na mediana e +2,2 ms no p95, mas a **1ª rodada
sozinha ficou +3 / +4 ms** e a 2ª empatou: há ruído, por isso o teste final usa 3 rodadas. Cache total ao fim: 39 MB. Os 30 programas que aparecem na 1ª criação de monstros são de hoje
(primeiros tokens hostis da cena), não da mudança. **Não medido**: horda andando e preset Ultra.

**Limite (A/B na mesma rodada, ABABAB, média das 3 de cada lado, `y9_f3c_perf.mjs`, parado E andando)**: com 150 goblins à vista, p95 do quadro ≤ antigo + **4 ms** e mediana ≤ antigo + **2 ms**; com 50, p95 ≤ antigo + 2 ms.
Passou (é o que a medição acima indica) → não fazer nada. Estourou → implementar esta mitigação, e só esta (em `dollMedia.js`, ligada por `ctl.shared = true` só na mídia `monster`):
1. `POOL: Map<chave do quadro + espelho → { canvas, tex, refs, t0 }>`. Em `_draw(e, flip)`: pega ou cria a entrada (canvas W×H do LOD, `blitFrame` uma vez, `needsUpdate` uma vez) e só troca as
   referências, como `_makeTexture` já faz: `mat.map`, `mat.emissiveMap`, `customDepthMaterial.map`, `customDistanceMaterial.map`, `view.tex`. Mesmo formato e mesmo espaço de cor → a variante do
   shader não muda (0 programa novo). `refs` sobe/desce; com 0 por 2 s, `dispose()`.
2. Fase do idle em 4 degraus para os `shared` (`phase = (hash % 4) * ciclo / 4`): no máximo 8 direções × 4 fases de texturas vivas, qualquer que seja o tamanho da horda.
3. O token com roupa, arma equipada ou membro perdido tem `flags` próprias → chave própria: continua certo sem caso especial.

Regras: nenhuma variante nova de material (a mídia usa o mesmo `MeshStandardMaterial` + `alphaTest` de hoje; proibido `transparent`, inclusive
no cubo, no ar e no fantasma); `warm()` continua antes do primeiro token; 1 pintura síncrona por quadro no máximo (já é regra do `DollController`).

## 7. Testes e aceite (C4)
Todos em `tools/qa`, servidor próprio `powershell -File server.ps1 <PORTA>`, `node run.mjs http://localhost:<PORTA> tests/<x>.mjs out/<pasta>`.
`OLD=1` = `routeSwap(page, {}, ['mods/bestiary.js', 'dnd/monsterArt.js', 'dnd/monsters.js', 'characters/dollMedia.js', 'characters/horrorAnims.js', 'engine/tokenAnimator.js'])`
(tests/v6d_lib.mjs:29; com os commits novos já feitos, trocar `HEAD` por `126c3ed`): **tem que FALHAR**.

1. `y9_f3c_views.mjs` — para CADA monstro de `app.bestiary.list()` + 15 predefinidos de terror + 12 de guerra (a lista vem do código: monstro novo entra
   sozinho): cria o token real, câmera fixa, gira `facing` em 0/90/180/270°, espera o desenho pronto (`controller.drawnKey` estável **ou**, na versão antiga sem `controller`, `await app.bestiary.ready(id)`) e lê o canvas de `view.mesh.material.map`.
     A versão antiga tem que falhar por "vistas iguais", nunca por tempo esgotado.
   - `dif(A,B)` = fração de pixels (sobre a união das duas silhuetas, reduzidas a 128 px) com diferença de cor > 24 ou só um pintado.
   - frente×costas, frente×lados e costas×lados ≥ **0,20** (o cubo gelatinoso ≥ 0,06). Protótipo: menor valor 0,28 (Troll, frente×costas), demais 0,38-0,89. Hoje: 0 (mesma imagem).
   - assimetria (24 criaturas): a luz é fixa à esquerda da tela, então comparar esquerda × espelho da direita passa mesmo sem detalhe nenhum. Prova certa: a MESMA vista pintada com e
     sem `asym` (`opts.plain`) difere em ≥ **0,004** em pelo menos uma das laterais. Medido: o espelho dá 0,5921 com detalhe e 0,5914 sem (não prova nada); o detalhe
     sozinho dá Dragão 0,011/0,025 (passa), Lobo 0,005/0,003 (passa raspando) e **Troll 0/0,002 (REPROVA: precisa do ◆ extra da seção 4)**. O espelho fica só como número no relatório.
2. `y9_f3c_idle.mjs` — token parado, câmera fixa, 6 amostras em quadros diferentes do idle: diferença média entre quadros ≥ **0,05** e máxima ≥ 0,10 no canvas
   (protótipo: Troll 0,23/0,33, Dragão 0,39/0,53, Lobo 0,14/0,21)
   (hoje 0: a textura nunca muda, só a escala do plano). Dois tokens iguais não ficam no mesmo quadro (fase). Morto: chega a `cr_dead` (criatura) / `dead*` (boneco), 0 de mudança em 2 s, e a vista **não
   muda ao girar a câmera**. Fora da tela: congela.
3. `y9_f3c_move.mjs` — andar troca `curAnim` para `walk`/`cr_walk`/`hx_*` com ≥ 6 quadros distintos; `app.arms.animator.play(id,'attack-thrust')` e `animal.attack` (tecla R)
   mostram `cr_attack`/`atk_*`/`hx_lunge|hx_smash`, com o quadro de contato a ±1 quadro do impacto; nenhum monstro de terror em `atk_*`.
4. `y9_f3c_frame.mjs` — protótipo de folha pura (sem mesa): todas as criaturas × 8 direções × todos os quadros de todas as `cr_*` em 256 px: nenhum pixel na borda
   do quadro, topo em repouso 1,05-1,25 un, pés a ±0,02 un do chão; grava a **folha de contato por família** (`out/<pasta>/f3c_<familia>.png`: 4 direções ×
   idle a/b, andar a/b, atacar preparação/contato, morto).
5. `y9_f3c_perf.mjs` — A/B na mesma rodada (ABABAB) com 50 e 150 goblins, parados e andando, e 1 de cada criatura andando; `renderer.info.programs` não cresce; critérios na seção 6.
6. `y9_f3c_saved.mjs` — importa uma cena salva com tokens `{type:'monster', id, v:1}` com `size` antigo (dragão `[4.5, 3]`), id desconhecido e ficha: abre, desenha,
   proporção do desenho certa (largura/altura do corpo ±3% da folha), imagem do mestre idêntica pixel a pixel antes/depois.
Regressão: `v5u_art`, `v5u_ui`, `v5u_hitch`, `v5u_progs`, `v5u_dnd`, `x5_a2_animals`, `x5_pp_monster`, `v5w_perf`, `v5w_paint`, `v5t2_camp`, `y9_npc_check`, `y9_f2c_death`, `y9_f2_vila_custo`.
`v5u_art`/`x5_pp_monster` leem a textura compartilhada: ajustar o que conferem, sem afrouxar.
**Aceite visual (olho humano)**: a folha de cada família vai para o dono; critérios objetivos: dá para dizer qual é a frente em cada vista, o bicho é reconhecível em
silhueta preta a 128 px, nada cortado, nenhuma emenda entre membro e tronco.

## 8. Arquivos compartilhados que este plano toca (avisar os planos 3.1 NPCs e 3.2 veículos)
`characters/dollMedia.js`, `characters/painter.js`, `characters/catalog.js`, `characters/framing.js`, `characters/anims.js`, `characters/paint/gear.js`, `characters/paint/race.js` — edições
de 1 a 15 linhas; **o plano 3.1 (NPCs) provavelmente mexe nos mesmos: fazer os pacotes 1, 2 e 7 em sequência com ele, nunca ao mesmo tempo**.
O `plano_F3P.md` (pacote C) troca 1 linha do `dollMedia.js:569` (`_chooseLod`, `nextRatio`): **ele entra antes do pacote 1 daqui**. O `plano_F3B.md` não toca nenhum arquivo deste plano.
Números de linha = HEAD 126c3ed; outros agentes já têm mudanças locais em `engine/interaction.js` (só citado aqui, não alterado).
`engine/tokenAnimator.js` (1 linha). Não toca `app.js`, `sceneManager.js`, `engine/audio.js`, `engine/vfx.js`, `tokenView.js`, `vehicles/*`, `build/*` nem o servidor.

## 9. Riscos
- **Hordas** (médio): hoje 50 goblins = 1 textura; depois, 1 canvas por token. Limite e mitigação fechada na seção 6.
- **Monstro humanoide vira boneco de verdade** (médio): `combat.js`, `actions/social.js`, `needs/client.js`, `vehicles/manager.js:1224,1288`, `actions/footsteps.js:328` passam a tratá-lo como
  personagem (senta, segura arma equipada, toca passo no quadro certo). É melhora, mas muda comportamento: cobrir com a regressão.
- **Tamanho aparente** (baixo): o corpo agora ocupa a altura do token menos a folga do quadro; `y9_f3c_frame` trava o topo em 1,05-1,25 un.
- **Estilo entre famílias** (médio): 4 executores pintando em paralelo. Mitigação: `core.js` faz contorno e tons; ninguém usa `ctx` direto para volumes.
- **Cache de 384 MB** (médio) com muitas criaturas grandes de perto: ver seção 6.

## 10. Decisões do dono
1. **Troll, ogro e gigante como criatura** (recomendado) perdem a arma *equipada* pintada na mão (como já é hoje); ogro e gigante levam a clava no próprio desenho. Alternativa: deixá-los como boneco humano.
2. **Bichos de ambiente parados** (`cat-jp`, `crows`, `cy-cat`, `cy-rat`, `h3-crow`; até ~55 por mapa): não são monstros e hoje são fundidos em lote; animar custa uma chamada de desenho
   por bicho. Recomendação: fora da 3.3; se quiser, animar só os 8 mais perto.
3. **6 props "Monstro: …"** já respiram e são 3D, mas são caixas simples e não atacam. Recomendação: manter como decoração (o gerador usa tokens de terror de verdade quando `opts.tokens` não é falso).

## 11. Não verificado
- [HIPÓTESE] Nenhuma emenda visível entre bonecos de monstro e a mídia nova quando o mestre troca nome/ficha com o token aberto (a mídia só é refeita se `media`, `size` ou `billboard` mudam: `tokenView.js:299`).
- [HIPÓTESE] Montar/dirigir com monstro humanoide (`vehicles/manager.js:1224,1288`) fica melhor com o boneco: não testei.
- [HIPÓTESE] Comportamento do monstro `float` deitado/morto (o `hover` cai a 0 com `lie`): conferir na folha de mortos.
- Os quadros `w` iniciais (3.1) foram medidos só para troll, dragão e lobo; os demais são estimativa e o `y9_f3c_frame.mjs` é quem manda (ajustar em degraus de 0,1).
- Linhas por pacote são estimativa a partir do protótipo (núcleo 105, dragão 90, lobo 55, troll 60 linhas densas; no estilo do projeto, ~2,5×).
- Não medi o iGPU/preset Ultra com criaturas; repetir `y9_f3c_perf` com `Q=ultra` (o mestre joga no Ultra).

---
# Anexo A — núcleo de referência (protótipo que RODOU no navegador)
Portar para `public/js/characters/creatures/core.js` com nomes e comentários do projeto. Imports: `../rig.js` e `../paint/util.js`.
Truque do volume: cada peça é uma cadeia de elipses projetadas; o contorno é a mesma cadeia inflada pintada antes, a base e o brilho são a cadeia reduzida e deslocada
para a luz. Por isso as vistas são coerentes sem desenhar cada uma.
```js
// protótipo F3C — núcleo: peças 3D projetadas por θ, ordenadas por profundidade, cel-shading em 3 tons
import { makeProjector, add3, sub3, sc3, lerp3 } from '../rig.js';
import { mix, shade, rgba, deepen, clamp, lerp, rng, makeCanvas } from '../paint/util.js';
export { add3, sub3, sc3, lerp3, mix, shade, rgba, deepen, clamp, lerp, rng };
export const TAU = Math.PI * 2;
const HN = 14, CA = [], SA = [];
for (let i = 0; i < HN; i++) { CA.push(Math.cos(i / HN * TAU)); SA.push(Math.sin(i / HN * TAU)); }
/** Catmull-Rom 3D com raio [hw, hh]. */
export function spline(P, n) {
  const out = [], m = P.length;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) * (m - 1), k = Math.min(m - 2, Math.floor(u)), f = u - k;
    const a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(m - 1, k + 2)];
    const q = []; for (let j = 0; j < 5; j++) q.push(j < 3 ? 0.5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f) : lerp(b[j], c[j], f));
    out.push(q);
  }
  return out;
}
/** IK de 2 ossos em 3D (bend = direção para onde a junta aponta). */
export function ik(h, f, a, b, bend) {
  let v = sub3(f, h), d = Math.hypot(...v) || 1e-6; const D = clamp(d, Math.abs(a - b) + 1e-4, (a + b) * 0.999);
  const u = sc3(v, 1 / d), x = (a * a + D * D - b * b) / (2 * D), y = Math.sqrt(Math.max(0, a * a - x * x));
  const k = bend[0] * u[0] + bend[1] * u[1] + bend[2] * u[2]; let n = sub3(bend, sc3(u, k)); const nl = Math.hypot(...n) || 1; n = sc3(n, 1 / nl);
  return { k: add3(add3(h, sc3(u, x)), sc3(n, y)), f: add3(h, sc3(u, D)) };
}
export class Pen {
  constructor(ctx, { theta, W, H, spec, detail }) {
    this.ctx = ctx; this.pr = makeProjector(theta); this.theta = theta; this.parts = []; this.detail = detail;
    const k = Math.min(H / spec.u, W / spec.w); this.k = k; this.px = 1 / k; this.lw = Math.max(1.1 / k, 0.0045); this.ox = W / 2; this.oy = H - spec.g * k; this.W = W; this.H = H;
    this.view = this.pr.view; this.bb = null;
  }
  facing(n) { return n[0] * this.view[0] + n[2] * this.view[2]; }
  add(p, fn, bias = 0) { this.parts.push({ d: (typeof p === 'number' ? p : this.pr(p).d) + bias, fn, i: this.parts.length }); }
  // elipse projetada de cada amostra (seção: hw no eixo x do bicho, hh na vertical, hz ao longo ≈ hw)
  _ell(q, yaw = 0, grow = 0, sc = 1, dx = 0, dy = 0) { const p = this.pr(q); const rx = Math.max(q[3], q[4] * 0.6) * 0.3 + q[3] * 0.7; return { x: p.x + dx * q[4], y: p.y + dy * q[4], rx: Math.max(1e-4, rx * sc + grow), ry: Math.max(1e-4, q[4] * sc + grow) }; }
  _chainPath(E) {
    const c = this.ctx; c.beginPath();
    if (E.length === 1) { c.ellipse(E[0].x, E[0].y, E[0].rx, E[0].ry, 0, 0, TAU); return; }
    for (let i = 0; i < E.length; i++) { const a = E[i]; c.moveTo(a.x + a.rx, a.y); c.ellipse(a.x, a.y, a.rx, a.ry, 0, 0, TAU); if (i) hullPair(c, E[i - 1], a); }
  }
  /** Volume: cadeia de elipses. o: { joint (n amostras sem contorno no começo), jointEnd, belly:{color,n(i)->normal}, tex, gloss } */
  chain(Q, col, o = {}) {
    const c = this.ctx, n = Q.length, dark = rgba(deepen(col, 0.8), 1);
    const g = i => { let k = 1; if (o.joint) k = Math.min(k, clamp((i - o.joint) / 2, 0, 1)); if (o.jointEnd) k = Math.min(k, clamp((n - 1 - i - o.jointEnd) / 2, 0, 1)); return this.lw * k; };
    this._chainPath(Q.map((q, i) => this._ell(q, 0, g(i)))); c.fillStyle = dark; c.fill();
    const base = Q.map(q => this._ell(q)); this._chainPath(base);
    c.save(); c.clip('nonzero');
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const e of base) { x0 = Math.min(x0, e.x - e.rx); x1 = Math.max(x1, e.x + e.rx); y0 = Math.min(y0, e.y - e.ry); y1 = Math.max(y1, e.y + e.ry); }
    const sh = mix(shade(col, -0.42), '#1d1424', 0.22);
    c.fillStyle = sh; c.fillRect(x0, y0, x1 - x0, y1 - y0);
    this._chainPath(Q.map(q => this._ell(q, 0, 0, 0.84, -0.13, -0.2))); c.fillStyle = col; c.fill();
    if (o.belly) { const B = []; const flush = () => { if (B.length > 1) { this._chainPath(B); c.fillStyle = o.belly.color; c.fill(); if (this.detail > 0) { c.strokeStyle = rgba(deepen(o.belly.color, 0.5), 0.45); c.lineWidth = this.px; for (const e of B) { c.beginPath(); c.ellipse(e.x, e.y - e.ry * 0.3, e.rx, e.ry * 0.9, 0, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke(); } } } B.length = 0; };
      Q.forEach((q, i) => { const nn = o.belly.n(i / (n - 1)); if (this.facing(nn) + Math.max(0, -nn[1]) * 0.55 < 0.08) { flush(); return; } const p = [q[0] + nn[0] * q[3] * 0.5, q[1] + nn[1] * q[4] * 0.62, q[2] + nn[2] * q[3] * 0.5, q[3] * 0.66, q[4] * 0.6]; B.push(this._ell(p)); }); flush();
      // sombra por cima da barriga (lado oposto à luz)
      c.globalAlpha = 0.35; c.fillStyle = sh; c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); this._subChain(Q.map(q => this._ell(q, 0, 0, 0.86, -0.12, -0.18))); c.fill('evenodd'); c.globalAlpha = 1; }
    this._chainPath(Q.map(q => this._ell(q, 0, 0, 0.42, -0.36, -0.46))); c.fillStyle = rgba(mix(col, '#fff3e2', 0.5), 0.34 + (o.gloss || 0) * 0.3); c.fill();
    if (o.tex && this.detail > 0) o.tex(c, { x0, x1, y0, y1 }, base, Q);
    c.restore();
  }
  _subChain() { }
  /** Triângulo/placa/garra/dente: polígono 3D chapado com contorno. */
  poly(P3, col, { line = 0.8, light = 0 } = {}) { const c = this.ctx, P = P3.map(this.pr); c.beginPath(); c.moveTo(P[0].x, P[0].y); for (let i = 1; i < P.length; i++) c.lineTo(P[i].x, P[i].y); c.closePath(); c.fillStyle = light ? mix(col, '#fff3e2', light) : col; c.fill(); if (line) { c.strokeStyle = rgba(deepen(col, 0.8), 0.95); c.lineWidth = this.lw * line; c.stroke(); } }
  cone(P3, r0, col, n = 6) { const Q = spline(P3.map((p, i) => [...p, lerp(r0, r0 * 0.12, i / (P3.length - 1)), lerp(r0, r0 * 0.12, i / (P3.length - 1))]), n); this.chain(Q, col, { gloss: 0.3 }); }
  /** Olho num ponto 3D com normal: achata de lado e some por trás. */
  eye(p, nrm, r, iris, { slit = false, glow = 0, closed = 0, white = null } = {}) {
    const f = this.facing(nrm); if (f < 0.12) return; const c = this.ctx, q = this.pr(p), sx = clamp(f * 1.15, 0.35, 1);
    if (glow) { const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.2); g.addColorStop(0, rgba(iris, 0.75 * glow)); g.addColorStop(1, rgba(iris, 0)); c.fillStyle = g; c.fillRect(q.x - r * 3.3, q.y - r * 3.3, r * 6.6, r * 6.6); }
    const h = r * 0.9 * (1 - closed * 0.88);
    c.beginPath(); c.ellipse(q.x, q.y, r * sx, h, 0, 0, TAU); c.fillStyle = white || iris; c.fill(); c.strokeStyle = '#140c10'; c.lineWidth = this.lw * 0.9; c.stroke();
    if (closed > 0.6) return; if (white) { c.beginPath(); c.ellipse(q.x, q.y, r * 0.6 * sx, h * 0.6, 0, 0, TAU); c.fillStyle = iris; c.fill(); }
    c.beginPath(); c.ellipse(q.x, q.y, (slit ? 0.2 : 0.36) * r * sx, h * 0.8 * (white ? 0.5 : 1), 0, 0, TAU); c.fillStyle = '#0c0a0a'; c.fill(); c.beginPath(); c.arc(q.x - r * 0.3 * sx, q.y - h * 0.35, r * 0.2, 0, TAU); c.fillStyle = 'rgba(255,255,255,.85)'; c.fill();
  }
  /** Membrana (asa): ossos + borda recortada; col escurece pelo lado visto. */
  membrane(root, wrist, tips, back, col, bone, r) {
    const c = this.ctx, pr = this.pr, W = pr(wrist), pts = [pr(root), W]; const T = [...tips, back];
    c.beginPath(); c.moveTo(pts[0].x, pts[0].y); c.lineTo(W.x, W.y); let last = null;
    T.forEach((t, i) => { const p = pr(t); if (!i) c.lineTo(p.x, p.y); else { const m = { x: (p.x + last.x) / 2, y: (p.y + last.y) / 2 }; c.quadraticCurveTo(lerp(m.x, W.x, 0.32), lerp(m.y, W.y, 0.32), p.x, p.y); } last = p; }); c.closePath();
    const u = sub3(tips[0], wrist), v = sub3(back, wrist), nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0], nl = Math.hypot(nx, ny, nz) || 1; const lit = Math.abs(ny / nl) * 0.35 + 0.65 * Math.abs((nx * this.view[0] + nz * this.view[2]) / nl);
    const c1 = mix(shade(col, -0.35), col, lit); const L = pr(tips[tips.length >> 1]);
    const g = c.createLinearGradient(W.x, W.y, L.x, L.y + 1e-4); g.addColorStop(0, mix(c1, '#fff3e2', 0.16)); g.addColorStop(0.55, c1); g.addColorStop(1, mix(shade(c1, -0.3), '#1d1424', 0.2));
    c.fillStyle = g; c.fill(); c.strokeStyle = rgba(deepen(col, 0.85), 1); c.lineWidth = this.lw * 1.4; c.lineJoin = 'round'; c.stroke();
    const q = (p, a) => [...p, a, a];
    for (const t of tips) this.chain(spline([q(wrist, r * 0.7), q(add3(lerp3(wrist, t, 0.5), [0, 0.012, 0]), r * 0.45), q(t, r * 0.12)], 7), bone, {});
  }
  /** Pinta tudo por profundidade. */
  flush() { const c = this.ctx; c.save(); c.setTransform(this.k, 0, 0, this.k, this.ox, this.oy); c.lineJoin = 'round'; c.lineCap = 'round'; this.parts.sort((a, b) => a.d - b.d || a.i - b.i); for (const p of this.parts) p.fn(); c.restore(); this.parts.length = 0; }
}
function hullPair(c, a, b) { // casco convexo de duas elipses por amostragem (sentido único: união 'nonzero')
  const P = []; for (let i = 0; i < HN; i++) { P.push([a.x + CA[i] * a.rx, a.y + SA[i] * a.ry], [b.x + CA[i] * b.rx, b.y + SA[i] * b.ry]); }
  P.sort((p, q) => p[0] - q[0] || p[1] - q[1]); const H = []; const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (const p of P) { while (H.length > 1 && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); } const t = H.length + 1;
  for (let i = P.length - 2; i >= 0; i--) { const p = P[i]; while (H.length >= t && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); } H.pop();
  c.moveTo(H[0][0], H[0][1]); for (let i = 1; i < H.length; i++) c.lineTo(H[i][0], H[i][1]); c.closePath();
}
// texturas em ladrilho (cacheadas)
const TILES = new Map();
export function tile(kind, col, S = 48) { const key = kind + col; let t = TILES.get(key); if (t) return t; const cv = makeCanvas(S, S), c = cv.getContext('2d', { willReadFrequently: true }); const r = rng(77);
  if (kind === 'scales') { c.strokeStyle = rgba(deepen(col, 0.7), 0.5); c.lineWidth = 1.6; for (let y = 0; y <= S; y += 8) for (let x = (y / 8 % 2) * 6 - 6; x < S + 8; x += 12) { c.beginPath(); c.arc(x, y - 3, 6, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke(); } }
  else { for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, l = 5 + r() * 7; c.strokeStyle = rgba(r() < 0.5 ? shade(col, -0.45) : mix(col, '#ffffff', 0.35), 0.5); c.lineWidth = 1.2; for (const [ox, oy] of [[0, 0], [S, 0], [0, S], [-S, 0], [0, -S]]) { c.beginPath(); c.moveTo(x + ox, y + oy); c.lineTo(x + ox - l * 0.5, y + oy + l); c.stroke(); } } }
  TILES.set(key, cv); return cv; }
export function texFill(pen, kind, col, size = 0.1, alpha = 1, anchor = [0, 0, 0]) { return (c, b) => { const pat = c.createPattern(tile(kind, col), 'repeat'); const s = size / 48, a = pen.pr(anchor); pat.setTransform(new DOMMatrix([s, 0, 0, s, a.x, a.y])); c.globalAlpha = alpha; c.fillStyle = pat; c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); c.globalAlpha = 1; }; }
export const step4 = (t, off, duty, A, lift) => { const u = (((t + off) % 1) + 1) % 1; if (u < duty) return { z: A * (1 - 2 * u / duty), y: 0 }; const s = (u - duty) / (1 - duty), e = s * s * (3 - 2 * s); return { z: A * (-1 + 2 * e), y: lift * Math.sin(Math.PI * s) }; };
export const bell = (t, a, b, c) => (t < a ? 0 : t < b ? ((x) => x * x * (3 - 2 * x))((t - a) / (b - a)) : t < c ? 1 - ((x) => x * x * (3 - 2 * x))((t - b) / (c - b)) : 0);
```

# Anexo B — famílias de referência (dragão, lobo, troll)
`ANIM` vira `CREATURE_ANIMS`; `spec` vai para `data/<família>.js`; `attack` → `cr_attack`; faltam `cr_run` (andar com fase mais aberta), `cr_attack2`, `cr_hurt`, `cr_death`, `cr_dead`.
```js
import { Pen, TAU, spline, ik, add3, sub3, sc3, lerp3, mix, shade, rgba, deepen, clamp, lerp, texFill, step4, bell } from './core.js';
export const ANIM = { idle: { frames: 24, fps: 8, loop: true }, walk: { frames: 16, fps: 14, loop: true }, attack: { frames: 14, fps: 20, loop: false, contact: 0.45 } };
const q = (p, a, b = a) => [p[0], p[1], p[2], a, b];
function legs(pen, R, st, col, defs) {
  const { t, anim, bob } = st;
  for (const L of defs) for (const s of [1, -1]) {
    const i = L.fore ? (s > 0 ? 0 : 1) : (s > 0 ? 2 : 3), off = [0.75, 0.25, 0, 0.5][i];
    const stp = anim === 'walk' ? step4(t, off, 0.68, L.A || 0.09, L.lift || 0.06) : { z: 0, y: 0 }; let fz = 0, fy = 0; if (anim === 'attack' && L.fore && st.paw && s > 0) { fz = 0.2 * st.paw; fy = 0.16 * st.paw; }
    const hip = add3(L.hip, [0, bob, 0]); hip[0] *= s; const foot = [L.foot[0] * s, L.r[3] * 0.9 + stp.y + fy, L.foot[2] + stp.z + fz];
    const an = add3(foot, [0, L.heel, L.fore ? -0.012 : -0.045]); // boleto/jarrete
    const J = ik(hip, an, L.a, L.b, L.fore ? [0.15 * s, 0, -1] : [0.2 * s, 0, 1]);
    const c = col, toe = add3(foot, [0, -L.r[3] * 0.25, L.toe]);
    const d = (pen.pr(J.k).d + pen.pr(hip).d) / 2;
    pen.add(d, () => {
      const Q = spline([q(hip, L.r[0], L.r[0] * 1.15), q(J.k, L.r[1]), q(an, L.r[2]), q(foot, L.r[3])], 14);
      pen.chain(spline([q(add3(foot, [0, 0, -0.01]), L.r[3] * 1.05, L.r[3] * 0.9), q(toe, L.r[3] * 1.15, L.r[3] * 0.7)], 4), c, {});
      if (R.claw) for (const k of [-1, 0, 1]) { const b = add3(toe, [k * L.r[3] * 0.75, 0, L.r[3] * 0.7]); pen.cone([b, add3(b, [0, 0.004, L.r[3] * 0.6]), add3(b, [0, -L.r[3] * 0.5, L.r[3] * 1.15])], L.r[3] * 0.3, R.claw, 4); }
      pen.chain(Q, c, { joint: L.fore ? 2 : 2, tex: R.tex?.(pen, 0.5) });
    });
  }
}
// ---------------------------------------------------------------- dragão
export const dragon = {
  spec: { u: 1.3, w: 2.2, g: 0.06 },
  paint(ctx, R, { theta, anim, frame, W, H }) {
    const A = ANIM[anim], t = A.loop ? frame / A.frames : frame / (A.frames - 1), ph = t * TAU, det = H >= 300 ? 1 : 0;
    const pen = new Pen(ctx, { theta, W, H, spec: dragon.spec, detail: det });
    const walk = anim === 'walk', hit = anim === 'attack' ? bell(t, 0.12, 0.45, 1) : 0, wind = anim === 'attack' ? bell(t, 0, 0.18, 0.4) : 0;
    const br = Math.sin(ph) * (walk ? 0.4 : 1), bob = walk ? 0.012 * Math.sin(ph * 2) : 0.006 * br, Z = 0;
    const col = R.color, belly = R.belly, tex = (p, a) => texFill(p, 'scales', col, 0.075, a, [0, 0.5, 0]);
    const st = { t, anim, bob, paw: 0 };
    const P = (x, y, z, a, b) => [x, y + bob, z + Z, a, b ?? a];
    // tronco
    const K = R.bulk || 1, body = spline([P(0, 0.45, -0.32, 0.085 * K, 0.1 * K), P(0, 0.47, -0.18, 0.125 * K, 0.135 * K), P(0, 0.485, 0, 0.13 * K * (1 + 0.04 * br), 0.145 * K * (1 + 0.04 * br)), P(0, 0.51, 0.15, 0.135 * K * (1 + 0.03 * br), 0.16 * K), P(0, 0.56, 0.25, 0.09 * K, 0.11 * K)], 16);
    pen.add([0, 0.48, Z - 0.03], () => pen.chain(body, col, { belly: { color: belly, n: u => (u > 0.85 ? [0, -0.5, 0.87] : [0, -0.98, 0.2]) }, tex: tex(pen, 0.9), gloss: 0.3 }));
    // cauda (onda viajante)
    const sw = walk ? 0.09 : 0.055, tail = []; for (let i = 0; i <= 6; i++) { const u = i / 6; tail.push(P(Math.sin(ph - u * 3.2) * sw * u * 1.8 + 0.1 * hit * u * Math.sin(u * 3), 0.46 - 0.34 * u + 0.12 * u * u * (1 + 0.5 * Math.sin(ph - u * 2)), -0.3 - 0.62 * u, lerp(0.085 * K, 0.012, Math.pow(u, 0.8)), lerp(0.095 * K, 0.012, Math.pow(u, 0.8)))); }
    const tq = spline(tail, 18), te = tq[17], tp = tq[14];
    pen.add(tq[7], () => { pen.chain(tq, col, { joint: 2, belly: { color: belly, n: () => [0, -1, -0.1] }, tex: tex(pen, 0.8) }); });
    { const dir = sub3(te, tp), l = Math.hypot(dir[0], dir[1], dir[2]) || 1, u = sc3(dir, 1 / l); const b = te.slice(0, 3); pen.add(te, () => { for (const [ox, oy] of [[0.045, 0], [0, 0.045]]) pen.poly([add3(b, sc3(u, -0.02)), add3(add3(b, sc3(u, 0.03)), [ox, oy, 0]), add3(b, sc3(u, 0.12)), add3(add3(b, sc3(u, 0.03)), [-ox, -oy, 0])], R.wing); }, 0.02); }
    // espinhos dorsais (cauda + tronco + pescoço)
    const spikes = (Q, i0, i1, s0, s1, stp = 2) => { for (let i = i0; i < i1; i += stp) { const a = Q[i], b = Q[Math.min(Q.length - 1, i + 1)]; const s = lerp(s0, s1, (i - i0) / Math.max(1, i1 - i0)), up = a[4] * 0.9; const dir = sub3(b, a), l = Math.hypot(dir[0], dir[1], dir[2]) || 1, u = sc3(dir, 1 / l); let n = [0, 1, 0]; const k = u[1]; n = sub3(n, sc3(u, k)); const nl = Math.hypot(...n) || 1; n = sc3(n, 1 / nl); const c0 = add3(a.slice(0, 3), sc3(n, up)), flip = Q.back ? 1 : -1; pen.add(add3(c0, [0, 0, 0]), () => { pen.poly([add3(add3(c0, sc3(u, -s * 0.55)), [0.008, 0, 0]), add3(add3(c0, sc3(n, s)), sc3(u, flip * -s * 0.55)), add3(add3(c0, sc3(u, s * 0.55)), [-0.008, 0, 0])], R.spike || R.wing, {}); if (Math.abs(pen.view[0]) < 0.5) pen.poly([add3(c0, [s * 0.3, 0, 0]), add3(c0, sc3(n, s)), add3(c0, [-s * 0.3, 0, 0])], R.spike || R.wing, {}); }, 0.015); } };
    body.back = true; spikes(body, 2, 14, 0.055, 0.07); tq.back = false; spikes(tq, 2, 15, 0.055, 0.03);
    // pescoço em S e cabeça
    const nod = 0.02 * Math.sin(ph + 0.8), look = anim === 'idle' ? 0.05 * Math.sin(ph) : 0;
    const hx = look * 1.2, hy = 0.94 + nod - 0.22 * hit + 0.05 * wind, hz = 0.4 + 0.3 * hit - 0.1 * wind;
    const neck = spline([P(0, 0.55, 0.2, 0.1 * K, 0.12 * K), P(0, 0.66, 0.31, 0.07 * K, 0.08 * K), P(hx * 0.4, 0.8 - 0.1 * hit, 0.31 + 0.2 * hit - 0.05 * wind, 0.056, 0.062), P(hx, hy - 0.02, hz - 0.03, 0.05, 0.054)], 12);
    neck.back = true; const nd = neck[6];
    pen.add([nd[0], nd[1], nd[2]], () => pen.chain(neck, col, { joint: 2, jointEnd: 1, belly: { color: belly, n: () => [0, -0.35, 0.94] }, tex: tex(pen, 0.8) }));
    spikes(neck, 2, 11, 0.055, 0.04);
    dragonHead(pen, R, [hx, hy + bob, hz + Z], { yaw: look * 5 + 0, pitch: -0.12 + 0.25 * hit, jaw: anim === 'attack' ? hit : 0.06 + 0.05 * Math.max(0, br), blink: anim === 'idle' && frame === 19 ? 1 : 0, s: R.head || 1, fire: hit });
    // asas
    const spread = clamp((walk ? 0.32 : 0.36) + 0.04 * br + 0.6 * hit + 0.35 * wind, 0, 1), flap = walk ? 0.05 * Math.sin(ph * 2) : 0.05 * Math.sin(ph);
    for (const s of [1, -1]) {
      const V = (x, y, z) => [x * s, y + bob, z + Z], e = spread;
      const root = V(0.07, 0.62, 0.12), elbow = V(lerp(0.17, 0.33, e), lerp(0.8, 0.86, e) + flap, lerp(-0.02, 0.04, e)), wrist = V(lerp(0.2, 0.52, e), lerp(0.98, 1.12, e) + flap * 2, lerp(0.02, 0.12, e));
      const tips = [V(lerp(0.26, 0.92, e), lerp(0.8, 1.05, e) + flap * 3, lerp(-0.42, -0.05, e)), V(lerp(0.25, 0.88, e), lerp(0.62, 0.72, e) + flap * 2, lerp(-0.45, -0.2, e)), V(lerp(0.22, 0.66, e), lerp(0.5, 0.52, e) + flap, lerp(-0.36, -0.24, e))];
      if (s < 0 && R.torn) tips[1] = lerp3(tips[1], wrist, 0.3); // asa direita rasgada
      const back = V(0.09, 0.52, -0.12); const c = lerp3(wrist, tips[1], 0.35);
      pen.add([c[0] * 1.6, c[1], c[2]], () => { pen.membrane(elbow, wrist, tips, back, R.wing, shade(col, -0.12), 0.026); pen.chain(spline([q(root, 0.036), q(elbow, 0.028), q(wrist, 0.022)], 9), col, { joint: 1 }); pen.cone([wrist, add3(wrist, [0.01 * s, 0.04, 0.02]), add3(wrist, [0.02 * s, 0.06, 0.055])], 0.012, R.horn, 4); });
    }
    legs(pen, { claw: R.horn, tex: p => tex(p, 0.6) }, { ...st, paw: 0 }, col, [
      { fore: true, hip: [0.095 * K, 0.47, 0.17 + Z], foot: [0.12 * K, 0, 0.19 + Z], a: 0.21, b: 0.22, heel: 0.06, r: [0.07, 0.045, 0.034, 0.04], toe: 0.05 },
      { fore: false, hip: [0.1 * K, 0.45, -0.2 + Z], foot: [0.13 * K, 0, -0.17 + Z], a: 0.22, b: 0.21, heel: 0.1, r: [0.095, 0.058, 0.036, 0.042], toe: 0.055 }]);
    pen.flush();
  },
};
export function dragonHead(pen, R, O, { yaw = 0, pitch = 0, jaw = 0, blink = 0, s = 1, fire = 0 }) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), col = R.color;
  const V = (x, y, z) => { const y1 = y * cp - z * sp, z1 = y * sp + z * cp; return [O[0] + (x * cy + z1 * sy) * s, O[1] + y1 * s, O[2] + (-x * sy + z1 * cy) * s]; };
  const N = (x, y, z) => sub3(V(x, y, z), O).map(v => v / s);
  const D = pen.pr(V(0, 0, 0.09)).d, jo = jaw * 0.6;
  const JV = (x, y, z) => V(x, y * Math.cos(jo) - z * Math.sin(jo) - 0.028, z * Math.cos(jo) + y * Math.sin(jo) - 0.01);
  const sub = []; const add = (p, fn, b = 0) => sub.push({ d: pen.pr(p).d + b, fn });
  const Q = (p, a, b) => [...p, a * s, b * s];
  // chifres (o esquerdo lascado quando R.brokenHorn)
  for (const k of [1, -1]) { const L = k > 0 && R.brokenHorn ? 0.5 : 1; add(V(k * 0.05, 0.08, -0.1), () => pen.cone([V(k * 0.035, 0.045, -0.02), V(k * 0.06, 0.09, -0.09 * L), V(k * 0.075, lerp(0.09, 0.12, L), -0.2 * L)], 0.02 * s, R.horn, 7)); add(V(k * 0.07, 0, -0.06), () => pen.cone([V(k * 0.05, 0.0, -0.02), V(k * 0.085, -0.01, -0.07), V(k * 0.1, 0.01, -0.12)], 0.013 * s, R.horn, 5)); }
  add(JV(0, -0.02, 0.1), () => { pen.chain(spline([Q(JV(0, 0, 0), 0.036, 0.026), Q(JV(0, 0, 0.09), 0.03, 0.018), Q(JV(0, 0.004, 0.175), 0.018, 0.012)], 8), mix(col, R.belly, 0.35), { joint: 1 }); for (const k of [1, -1]) for (let i = 0; i < 3; i++) { const z = 0.09 + i * 0.032; if (jaw > 0.1) pen.poly([JV(k * 0.022, 0.012, z - 0.008), JV(k * 0.02, 0.04, z), JV(k * 0.022, 0.012, z + 0.008)], '#f1ead8', { line: 0.4 }); } }, -0.01);
  if (jaw > 0.2) add(V(0, -0.02, 0.08), () => { pen.chain(spline([Q(V(0, -0.02, 0.02), 0.03, 0.03 * jaw + 0.01), Q(JV(0, 0.02, 0.12), 0.02, 0.02)], 5), '#5a1016', {}); if (fire > 0.35 && R.breath) { const c = pen.ctx, p = pen.pr(V(0, -0.03, 0.15)); const r = 0.11 * fire * s, g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, 'rgba(255,248,200,.95)'); g.addColorStop(0.4, rgba(R.breath, 0.8)); g.addColorStop(1, rgba(R.breath, 0)); c.fillStyle = g; c.fillRect(p.x - r, p.y - r, 2 * r, 2 * r); } }, -0.005);
  add(V(0, 0.015, 0.06), () => {
    for (const k of [1, -1]) for (let i = 0; i < 4; i++) { const z = 0.08 + i * 0.03; pen.poly([V(k * 0.026, -0.016, z - 0.009), V(k * 0.025, -0.045, z), V(k * 0.026, -0.016, z + 0.009)], '#f1ead8', { line: 0.4 }); }
    pen.chain(spline([Q(V(0, 0.012, -0.045), 0.045, 0.045), Q(V(0, 0.022, 0.015), 0.052, 0.05), Q(V(0, 0.008, 0.09), 0.034, 0.03), Q(V(0, 0.004, 0.15), 0.031, 0.026), Q(V(0, 0, 0.185), 0.022, 0.018)], 12), col, { joint: 1, gloss: 0.4, tex: texFill(pen, 'scales', col, 0.05, 0.8, V(0, 0, 0)) });
    for (const k of [1, -1]) {
      pen.eye(V(k * 0.044, 0.034, 0.038), N(k * 0.86, 0.1, 0.5), 0.0165 * s, R.eye, { slit: true, glow: 0.5, closed: blink });
      if (pen.facing(N(k * 0.7, 0, 0.7)) > 0) { pen.poly([V(k * 0.05, 0.062, 0.0), V(k * 0.056, 0.056, 0.055), V(k * 0.04, 0.046, 0.075)], shade(col, -0.3), { line: 0.5 }); const p = pen.pr(V(k * 0.016, 0.018, 0.185)); pen.ctx.beginPath(); pen.ctx.ellipse(p.x, p.y, 0.006 * s, 0.0045 * s, 0, 0, TAU); pen.ctx.fillStyle = '#1a0a08'; pen.ctx.fill(); }
    }
    if (R.scar && pen.facing(N(1, 0, 0.2)) > 0.1) { const a = pen.pr(V(0.05, 0.06, 0.03)), b = pen.pr(V(0.045, -0.01, 0.06)), c = pen.ctx; c.strokeStyle = '#e8a090'; c.lineWidth = pen.lw * 1.3; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }
  }, 0.01);
  sub.sort((a, b) => a.d - b.d); pen.add(D, () => { for (const p of sub) p.fn(); }, 0.03);
}
// ---------------------------------------------------------------- quadrúpede peludo (lobo)
export const wolf = {
  spec: { u: 1.2, w: 1.9, g: 0.06 },
  paint(ctx, R, { theta, anim, frame, W, H }) {
    const A = ANIM[anim], t = A.loop ? frame / A.frames : frame / (A.frames - 1), ph = t * TAU, det = H >= 300 ? 1 : 0;
    const pen = new Pen(ctx, { theta, W, H, spec: wolf.spec, detail: det }), col = R.color, belly = R.belly;
    const walk = anim === 'walk', hit = anim === 'attack' ? bell(t, 0.12, 0.45, 1) : 0, wind = anim === 'attack' ? bell(t, 0, 0.18, 0.4) : 0;
    const br = Math.sin(ph), bob = (walk ? 0.014 * Math.sin(ph * 2) : 0.004 * br) - 0.05 * wind, Z = -0.02 + 0.1 * hit;
    const P = (x, y, z, a, b) => [x, y + bob, z + Z, a, b ?? a], fur = (p, a = 0.8) => texFill(p, 'fur', col, 0.16, a, [0, 0.6, 0]);
    const body = spline([P(0, 0.62, -0.42, 0.08, 0.1), P(0, 0.62, -0.3, 0.12, 0.14), P(0, 0.61, -0.08, 0.11 * (1 + 0.03 * br), 0.135 * (1 + 0.05 * br)), P(0, 0.61, 0.16, 0.135 * (1 + 0.03 * br), 0.185), P(0, 0.67, 0.3, 0.11, 0.15)], 16);
    pen.add([0, 0.6, Z - 0.05], () => pen.chain(body, col, { belly: { color: belly, n: u => (u > 0.8 ? [0, -0.6, 0.8] : [0, -1, 0.1]) }, tex: fur(pen) }));
    const sw = walk ? 0.12 : 0.09, tl = []; for (let i = 0; i <= 4; i++) { const u = i / 4; tl.push(P(Math.sin(ph * (walk ? 1 : 2) - u * 2) * sw * u, 0.66 - 0.3 * u - 0.05 * u * u, -0.44 - 0.3 * u + 0.05 * u * u, 0.03 + 0.05 * Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.1)), 0.03 + 0.05 * Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.1)))); }
    const tq = spline(tl, 12); pen.add(tq[6], () => pen.chain(tq, col, { joint: 1, tex: fur(pen) }));
    const hy = 0.9 + 0.012 * Math.sin(ph + 1) - 0.12 * hit - 0.08 * wind, hz = 0.5 + 0.16 * hit - 0.05 * wind, look = anim === 'idle' ? 0.05 * Math.sin(ph) : 0;
    const neck = spline([P(0, 0.67, 0.24, 0.13, 0.17), P(0, 0.79, 0.37, 0.105, 0.125), P(look * 0.8, hy - 0.02, hz - 0.03, 0.08, 0.09)], 9);
    pen.add(neck[5], () => { pen.chain(neck, col, { joint: 3, jointEnd: 1, belly: { color: belly, n: () => [0, -0.5, 0.86] }, tex: fur(pen) }); });
    head(pen, [look, hy + bob, hz + Z], look * 6);
    legs(pen, { claw: '#2a2420', tex: p => fur(p, 0.6) }, { t, anim, bob, paw: 0 }, col, [
      { fore: true, hip: [0.085, 0.56, 0.2 + Z], foot: [0.085, 0, 0.22 + Z], a: 0.25, b: 0.25, heel: 0.08, r: [0.075, 0.042, 0.032, 0.036], toe: 0.045, A: 0.12 },
      { fore: false, hip: [0.09, 0.58, -0.32 + Z], foot: [0.09, 0, -0.34 + Z], a: 0.25, b: 0.23, heel: 0.15, r: [0.1, 0.055, 0.03, 0.036], toe: 0.05, A: 0.12 }]);
    pen.flush();
    function head(pen, O, yaw) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), pi = 0.1 * hit, cp = Math.cos(pi), sp = Math.sin(pi); const V = (x, y, z) => { const y1 = y * cp - z * sp, z1 = y * sp + z * cp; return [O[0] + x * cy + z1 * sy, O[1] + y1, O[2] - x * sy + z1 * cy]; }; const N = (x, y, z) => sub3(V(x, y, z), O);
      const jaw = anim === 'attack' ? hit : 0.05 + 0.1 * Math.max(0, br), jo = jaw * 0.6, JV = (x, y, z) => V(x, y * Math.cos(jo) - z * Math.sin(jo) - 0.045, z * Math.cos(jo) + y * Math.sin(jo) + 0.03), sub = [], add = (p, fn, b = 0) => sub.push({ d: pen.pr(p).d + b, fn }), blink = anim === 'idle' && frame === 15 ? 1 : 0;
      for (const k of [1, -1]) add(V(k * 0.06, 0.1, -0.03), () => { const cut = k > 0 && R.notch ? 0.72 : 1; const tw = 0.012 * Math.sin(ph * 2 + k); pen.chain(spline([q(V(k * 0.052, 0.05, -0.02), 0.036, 0.03), q(V(k * 0.064 + tw * 0.5, 0.06 + 0.08 * cut, -0.026), 0.024, 0.03), q(V(k * 0.075 + tw, 0.06 + 0.15 * cut, -0.03), 0.005, 0.006)], 7), col); if (pen.facing(N(0.3 * k, 0, 1)) > 0.1) pen.poly([V(k * 0.036, 0.065, 0.008), V(k * 0.073 + tw, 0.06 + 0.115 * cut, 0), V(k * 0.083, 0.055, 0.006)], mix(col, '#c98a7a', 0.45), { line: 0 }); });
      add(JV(0, 0, 0.07), () => { pen.chain(spline([q(JV(0, 0, 0), 0.04, 0.026), q(JV(0, 0, 0.09), 0.028, 0.016), q(JV(0, 0, 0.14), 0.018, 0.012)], 6), belly, { joint: 1 }); if (jaw > 0.3) { pen.chain(spline([q(JV(0, 0.012, 0.02), 0.022, 0.01), q(JV(0, 0.015, 0.12), 0.016, 0.008)], 4), '#c0506a'); for (const k of [1, -1]) pen.poly([JV(k * 0.02, 0.01, 0.12), JV(k * 0.019, 0.045, 0.125), JV(k * 0.018, 0.01, 0.135)], '#f4efe2', { line: 0.4 }); } }, -0.01);
      add(V(0, 0, 0.05), () => {
        for (const k of [1, -1]) if (jaw > 0.12) pen.poly([V(k * 0.028, -0.03, 0.14), V(k * 0.026, -0.075, 0.15), V(k * 0.022, -0.03, 0.165)], '#f4efe2', { line: 0.4 });
        pen.chain(spline([q(V(0, 0.01, -0.05), 0.085, 0.085), q(V(0, 0.02, 0.02), 0.088, 0.08), q(V(0, -0.005, 0.09), 0.05, 0.048), q(V(0, -0.012, 0.15), 0.036, 0.034), q(V(0, -0.01, 0.185), 0.027, 0.026)], 12), col, { joint: 1, tex: fur(pen, 0.7), belly: { color: belly, n: u => (u > 0.5 ? [0, -0.8, 0.6] : [0, -1, 0]) } });
        const c = pen.ctx, n = pen.pr(V(0, 0.004, 0.205)); if (pen.facing(N(0, 0, 1)) > -0.2) { c.beginPath(); c.ellipse(n.x, n.y, 0.018, 0.014, 0, 0, TAU); c.fillStyle = '#141010'; c.fill(); c.beginPath(); c.arc(n.x - 0.006, n.y - 0.005, 0.004, 0, TAU); c.fillStyle = 'rgba(255,255,255,.6)'; c.fill(); }
        for (const k of [1, -1]) pen.eye(V(k * 0.052, 0.036, 0.068), N(k * 0.72, 0.1, 0.68), 0.0155, R.eye, { glow: R.fire ? 0.8 : 0.15, closed: blink });
      }, 0.01);
      sub.sort((a, b) => a.d - b.d); pen.add(pen.pr(V(0, 0, 0.06)).d, () => { for (const p of sub) p.fn(); }, 0.03);
    }
  },
};
export const RECIPES = {
  'dragao-vermelho-jovem': { fam: dragon, color: '#a8261e', belly: '#e0a040', wing: '#7a1a14', horn: '#e2d6bc', eye: '#ffcf6a', breath: '#ff7a1e', scar: true, brokenHorn: true, torn: true },
  lobo: { fam: wolf, color: '#7a7a78', belly: '#c9c4b8', eye: '#e0c040', notch: true },
};
// ---------------------------------------------------------------- brutamontes (troll)
export const brute = {
  spec: { u: 1.3, w: 1.5, g: 0.06 },
  paint(ctx, R, { theta, anim, frame, W, H }) {
    const A = ANIM[anim], t = A.loop ? frame / A.frames : frame / (A.frames - 1), ph = t * TAU, det = H >= 300 ? 1 : 0;
    const pen = new Pen(ctx, { theta, W, H, spec: brute.spec, detail: det }), col = R.color, belly = R.belly;
    const walk = anim === 'walk', hit = anim === 'attack' ? bell(t, 0.2, 0.45, 1) : 0, wind = anim === 'attack' ? bell(t, 0, 0.22, 0.45) : 0;
    const br = Math.sin(ph), sway = walk ? 0.035 * Math.sin(ph) : 0.012 * Math.sin(ph), bob = walk ? 0.014 * Math.cos(ph * 2) : 0.006 * br, lean = 0.1 * hit - 0.05 * wind;
    const P = (x, y, z, a, b) => [x + sway * clamp((y - 0.4) * 2, 0, 1.4), y + bob * clamp((y - 0.2) * 3, 0, 1), z + lean * clamp((y - 0.35) * 2, 0, 1.4), a, b ?? a];
    const wart = (Q, seed, n) => (c, b, E) => { let h = seed; for (let i = 0; i < n; i++) { h = (h * 16807) % 2147483647; const u = h / 2147483647; h = (h * 16807) % 2147483647; const v = h / 2147483647 * TAU; const e = Q[Math.floor(u * (Q.length - 1))]; const nn = [Math.cos(v), 0.2, Math.sin(v)]; if (pen.facing(nn) < 0.15) continue; const p = pen.pr([e[0] + nn[0] * e[3] * 0.86, e[1] + 0.02, e[2] + nn[2] * e[3] * 0.86]); const r = 0.008 + 0.008 * u; c.beginPath(); c.ellipse(p.x, p.y, r * clamp(pen.facing(nn), 0.4, 1), r, 0, 0, TAU); c.fillStyle = R.spot; c.fill(); c.beginPath(); c.arc(p.x - r * 0.3, p.y - r * 0.35, r * 0.35, 0, TAU); c.fillStyle = rgba('#fff3e2', 0.35); c.fill(); } };
    // tronco: bacia estreita → pança caída → corcunda alta atrás da cabeça
    const body = spline([P(0, 0.4, -0.01, 0.115, 0.1), P(0, 0.5, 0.045, 0.155 * (1 + 0.03 * br), 0.12), P(0, 0.63, 0.015, 0.165 * (1 + 0.02 * br), 0.13), P(0, 0.78, -0.04, 0.2, 0.13 * (1 + 0.04 * br)), P(0, 0.87, -0.05, 0.15, 0.09)], 16);
    pen.add([0, 0.62, -0.02], () => pen.chain(body, col, { belly: { color: belly, n: () => [0, -0.1, 0.99] }, tex: wart(body, 71, 26) }));
    // musgo/tufos na corcunda (só de costas/lado) e tanga
    for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.045, b = P(x, 0.9 - Math.abs(i - 3) * 0.012, -0.13); pen.add(b, () => pen.poly([add3(b, [-0.028, 0, 0.01]), add3(b, [0.004 * i, 0.05, -0.02]), add3(b, [0.028, 0, 0.01]), add3(b, [0.01, -0.075, -0.045]), add3(b, [-0.012, -0.05, -0.04])], R.hair, {}), 0.02); }
    for (const z of [1, -1]) pen.add([0, 0.36, 0.125 * z], () => { const f = 0.012 * Math.sin(ph + z); pen.poly([P(-0.11, 0.44, 0.1 * z), P(0.11, 0.44, 0.1 * z), P(0.1, 0.27 + f, 0.115 * z), P(0.045, 0.3, 0.12 * z), P(0.01, 0.24 - f, 0.125 * z), P(-0.05, 0.29, 0.12 * z), P(-0.095, 0.26 + f, 0.115 * z)], R.cloth, {}); });
    pen.add([0, 0.44, 0.0], () => { const p = [-1, 1].map(s => pen.pr(P(0.0, 0.445, 0))); pen.chain([P(0, 0.45, 0, 0.145, 0.022)], shade(R.cloth, -0.25)); for (const s of [1]) { const b = P(0.03, 0.44, 0.135); if (pen.facing([0, 0, 1]) > 0.1) { const q0 = pen.pr(b); pen.ctx.fillStyle = '#e8dfc8'; pen.ctx.beginPath(); pen.ctx.ellipse(q0.x, q0.y, 0.026, 0.03, 0, 0, TAU); pen.ctx.fill(); pen.ctx.fillStyle = '#1a1210'; for (const e of [-0.009, 0.009]) { pen.ctx.beginPath(); pen.ctx.arc(q0.x + e, q0.y - 0.003, 0.006, 0, TAU); pen.ctx.fill(); } } } }, 0.02);
    // pernas curtas e tortas
    for (const s of [1, -1]) { const st = walk ? step4(t, s > 0 ? 0 : 0.5, 0.62, 0.12, 0.05) : { z: s > 0 ? 0.03 : -0.02, y: 0 }; const hip = P(0.085 * s, 0.4, 0), an = [0.115 * s, 0.075 + st.y, st.z - 0.01], J = ik(hip, an, 0.185, 0.175, [0.45 * s, 0, 1]), toe = [0.135 * s, 0.03 + st.y, st.z + 0.085];
      pen.add(J.k, () => { pen.chain(spline([q(hip, 0.085), q(J.k, 0.062), q(an, 0.05)], 9), col, { joint: 2, jointEnd: 0, tex: wart(spline([q(hip, 0.085), q(J.k, 0.062), q(an, 0.05)], 9), 31 + s, 6) }); });
      pen.add([toe[0], 0.05, toe[2]], () => { pen.chain(spline([q([0.112 * s, 0.045 + st.y, st.z - 0.04], 0.045, 0.042), q(toe, 0.06, 0.032)], 5), col, {}); for (const k of [-1, 0, 1]) { const b = add3(toe, [k * 0.036, -0.004, 0.045]); pen.chain([q(b, 0.021)], col); pen.chain([q(add3(b, [0, 0.006, 0.014]), 0.012, 0.009)], R.claw); } }); }
    // braços até o joelho; o esquerdo (x>0) bate de cima para baixo
    for (const s of [1, -1]) { const sw = walk ? 0.13 * Math.sin(ph + (s > 0 ? Math.PI : 0)) : 0.015 * Math.sin(ph + s), sh = P(0.2 * s, 0.77, -0.015); let hand = P((0.31 + 0.01 * br) * s, 0.29 + 0.01 * br, 0.07 + sw);
      if (s > 0 && anim === 'attack') hand = lerp3(lerp3(hand, P(0.27, 1.0, -0.1), wind), P(0.12, 0.3, 0.42), hit); else if (anim === 'attack') hand = lerp3(hand, P(-0.3, 0.42, 0.18), Math.max(hit, wind));
      const J = ik(sh, hand, 0.27, 0.27, [0.75 * s, -0.1, -0.7]), H0 = J.f; const Q = spline([q(sh, 0.085, 0.09), q(lerp3(sh, J.k, 0.5), 0.066), q(J.k, 0.05), q(lerp3(J.k, H0, 0.45), 0.064), q(H0, 0.045)], 15); const D = sub3(H0, J.k), dl = Math.hypot(...D), u = sc3(D, 1 / dl);
      pen.add(J.k, () => pen.chain(Q, col, { joint: 2, tex: wart(Q, 13 + s, 9) }), 0.02);
      pen.add(add3(H0, sc3(u, 0.05)), () => { const palm = add3(H0, sc3(u, 0.04)); for (const k of [-1.2, -0.4, 0.4, 1.2]) { const side = [0.028 * k * (Math.abs(u[1]) > 0.6 ? 0.45 : 1), 0, 0.03 * k * (Math.abs(u[1]) > 0.6 ? 1 : 0.2)], f0 = add3(palm, side), f1 = add3(add3(f0, sc3(u, 0.055)), [-0.012 * s, 0, 0.014]), f2 = add3(add3(f1, sc3(u, 0.035)), [-0.02 * s, 0, 0.008]); pen.chain(spline([q(f0, 0.018), q(f1, 0.014), q(f2, 0.011)], 5), col); pen.cone([f2, add3(f2, sc3(u, 0.028)), add3(add3(f2, sc3(u, 0.05)), [-0.02 * s, 0, 0])], 0.011, R.claw, 4); } pen.chain([q(palm, 0.05, 0.048)], col); }, 0.03); }
    // cabeça baixa, projetada à frente: narigão, queixo, presas, orelhas longas
    const nod = 0.012 * Math.sin(ph + 0.9), yaw = anim === 'idle' ? 0.22 * Math.sin(ph) : 0, O = P(0, 0.845 + nod - 0.05 * hit, 0.165 + 0.04 * hit), cy = Math.cos(yaw), sy = Math.sin(yaw), V = (x, y, z) => [O[0] + x * cy + z * sy, O[1] + y, O[2] - x * sy + z * cy], N = (x, y, z) => sub3(V(x, y, z), O), sub = [], add = (p, fn, b = 0) => sub.push({ d: pen.pr(p).d + b, fn }), jaw = anim === 'attack' ? Math.max(hit, wind * 0.6) : 0.12 + 0.1 * Math.max(0, br), blink = anim === 'idle' && frame === 13 ? 1 : 0;
    pen.add(P(0, 0.82, 0.06), () => pen.chain(spline([P(0, 0.8, 0.0, 0.1, 0.09), q(V(0, 0, -0.03), 0.075, 0.075)], 5), col, { joint: 1, jointEnd: 1 }));
    for (const k of [1, -1]) add(V(k * 0.12, 0.02, -0.03), () => { const w = 0.012 * Math.sin(ph * 2 + k), torn = k < 0 && R.tornEar; pen.poly([V(k * 0.07, 0.045, 0), V(k * 0.15, 0.07 + w, -0.03), ...(torn ? [V(k * 0.165, 0.045 + w, -0.035), V(k * 0.15, 0.035, -0.03)] : [V(k * 0.215, 0.05 + w, -0.055)]), V(k * 0.14, 0.005, -0.03), V(k * 0.07, -0.02, 0)], col); if (pen.facing([k * 0.3, 0, 0.95]) > 0) pen.poly([V(k * 0.085, 0.03, 0.004), V(k * 0.145, 0.052 + w, -0.024), V(k * 0.135, 0.018, -0.024)], mix(col, '#a05a4a', 0.4), { line: 0 }); });
    add(V(0, -0.075, 0.05), () => { const d = -0.075 - 0.05 * jaw; pen.chain(spline([q(V(0, d + 0.015, -0.01), 0.07, 0.04), q(V(0, d, 0.065), 0.066, 0.036)], 5), mix(col, belly, 0.4)); if (jaw > 0.25 && pen.facing(N(0, 0, 1)) > 0.1) { const a = pen.pr(V(0, -0.052 - 0.02 * jaw, 0.1)); pen.ctx.beginPath(); pen.ctx.ellipse(a.x, a.y, 0.045 * clamp(pen.facing(N(0, 0, 1)), 0.3, 1), 0.03 * jaw, 0, 0, TAU); pen.ctx.fillStyle = '#3a0e12'; pen.ctx.fill(); } for (const k of [1, -1]) if (pen.facing(N(k * 0.5, 0, 0.85)) > -0.1) pen.cone([V(k * 0.042, d + 0.02, 0.098), V(k * 0.05, d + 0.05, 0.11), V(k * 0.052, d + 0.085, 0.106)], 0.011, '#efe6cc', 5); }, 0.005);
    add(V(0, 0.01, 0.03), () => {
      pen.chain(spline([q(V(0, 0.02, -0.03), 0.085, 0.085), q(V(0, 0.012, 0.05), 0.084, 0.07)], 5), col, { joint: 0 });
      for (const k of [1, -1]) pen.eye(V(k * 0.038, 0.022, 0.123), N(k * 0.42, 0.05, 0.9), 0.0155, R.eye, { glow: 0.35, closed: blink });
      if (pen.facing(N(0, 0, 1)) > -0.35) pen.chain(spline([q(V(-0.066, 0.046, 0.1), 0.02, 0.017), q(V(0, 0.038, 0.128), 0.022, 0.018), q(V(0.066, 0.046, 0.1), 0.02, 0.017)], 7), shade(col, -0.14));
    }, 0);
    add(V(0, -0.02, 0.16), () => { if (pen.facing(N(0, 0, 1)) > -0.35) pen.chain(spline([q(V(0, 0.025, 0.12), 0.02), q(V(0, -0.005, 0.165), 0.026), q(V(0, -0.05, 0.185), 0.034, 0.03), q(V(0, -0.075, 0.17), 0.022, 0.02)], 9), mix(col, '#a05a4a', 0.18), { gloss: 0.5 }); }, 0.0);
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.026; add(V(x, 0.09, -0.05), () => { const l = 0.13 + 0.03 * (i % 3), w = 0.012 * Math.sin(ph + i); pen.chain(spline([q(V(x, 0.085, -0.02), 0.016), q(V(x * 1.7, 0.075, -0.085), 0.017), q(V(x * 2 + w, 0.07 - l, -0.105), 0.008)], 7), R.hair); }); }
    sub.sort((a, b) => a.d - b.d); pen.add(pen.pr(V(0, 0, 0.03)).d, () => { for (const p of sub) p.fn(); }, 0.03);
    pen.flush();
  },
};
RECIPES.troll = { fam: brute, color: '#5a7a4a', belly: '#8a9a68', spot: '#3a5a2a', hair: '#2e3a22', cloth: '#3a3020', claw: '#d8d0b0', eye: '#e0c040', tornEar: true };
```


# Revisão do Opus principal (2026-12-22): vale sobre o texto acima
- Aceitos: a opção C, o contrato do núcleo, os pacotes e a Decisão 1 (Troll, ogro e gigante como criatura). Decisão 2: bichos de ambiente ficam fora da 3.3 (os corvos dos espantalhos são da Fase 4).
- **Decisão 3 NÃO aceita**: o pedido diz TODOS os monstros, e o próprio plano reconhece que os 6 props "Monstro: …" são caixas simples que não andam nem atacam. **Pacote 9** (depois do 8):
  a entrada do catálogo e os geradores passam a criar o token de terror equivalente (crawler → rastejante, tall → sem_rosto, flesh → massa, dog → cao); hanged e wrapped continuam como cenário
  (corpo pendurado/enrolado não anda), com o modelo refeito sem caixas e nome sem "Monstro:". Props já salvos abrem com o modelo novo e não somem. Medir desenhos antes e depois.
- Entrega visual: nenhum pacote é aceito sem o Opus principal olhar a folha de contato da família. Beleza e leitura contam tanto quanto o teste automático.
- Todo limite da seção 6 é critério de aceite; se estourar, reportar com números.
- **Arte (folha do protótipo vista por mim)**: dragão aprovado como direção; corrigir além da seção 4: patas da frente vistas de frente parecem dois tubos retos (dar ombro, cotovelo e pés com garras visíveis)
  e o peito precisa ser mais largo que o pescoço. Troll: ainda "de tubos". Exigido: braços e pernas com volume variável (ombro/bíceps/antebraço grossos, punho e joelho finos), mãos com palma e dedos antes das garras,
  tronco com peito + pança separados por uma dobra, corcunda claramente mais alta que a cabeça de frente e de lado, tom de pele com manchas, tanga presa à cintura (não ao joelho) em todas as vistas.
  Regra para TODAS as famílias: nenhum membro com espessura constante do início ao fim; toda articulação legível em silhueta preta.

## Revisão do Opus após o F3C-1 (22/12): exigências novas para o pacote 7 (arte dos humanoides)
Vi as folhas `out/y9_f3c_vivos/folha_direcoes_*.png`: movimento e direções aprovados; arte NÃO. O pacote 7 passa a incluir (pintores `paint/race.js`, `paint/gear.js`, receitas em `dnd/monsters.js`):
- Goblin, hobgoblin, bugbear, orc: orelhas pontudas grandes visíveis de frente, lado e costas; goblin com nariz longo e corcunda leve, orc com mandíbula e presas; nada de "pessoa verde com cabelo de tigela".
- Focinho visível DE FRENTE (kobold, gnoll, homem-lagarto, lobisomem): volume, narinas e sombra embaixo; orelhas do lobisomem triangulares na lateral do crânio, não antenas.
- Cauda contínua, sem emenda; asas com dobras e membrana, não polígono rígido; haste longa (lança, cajado, glaive) passa na FRENTE da mão, nunca através do tronco de lado.
- Múmia com faixas; carniçal com costelas e pele rasgada; capuz deixa ver o rosto (ou o escuro com olhos) de lado.
- Mancha escura junto à cabeça em alguns mortos: achar a causa.
Aceite: folha antes × depois das 4 direções, vista por mim.

## Revisão do Opus após o F3C-2 (23/12): regras comuns dos pacotes 3 a 6
Referência de qualidade APROVADA: `out/y9_f3c_nucleo/troll_direcoes.png` e `dragao-vermelho-jovem_direcoes.png`. As famílias novas têm de ficar no mesmo nível (contorno, luz e sombra, volume variável, detalhes próprios).
- Contrato do núcleo (`creatures/core.js`, `spec.js`, `index.js`, `creatureMedia.js`) congelado: ninguém edita; quem precisar de algo relata. Cada pacote só mexe nos seus pintores e `data/*.js` e põe `ready: true` nas suas criaturas.
- Cada criatura: 8 direções reais, parado vivo (respiração + um gesto próprio), andar/correr (ou deslizar/voar), 2 golpes, dano, morte com pose PRÓPRIA (tombado, encolhido, desfeito), nunca a pose em pé girada.
- De frente, cada parte da cara se lê sem dúvida: olho é olho, narina é furo escuro pequeno na ponta do focinho, dentes brancos com contorno.
- Pintura a 448 px: mediana até 20 ms com o PC livre. Nada na borda do quadro. Folhas olhadas e refeitas antes de entregar.
- Testes: usar `y9_f3c_nucleo_folha.mjs` e `y9_f3c_nucleo.mjs` como modelo (ou por parâmetro), sem alterar o comportamento deles para troll e dragão.
Retoques que passam ao pacote 3 (dono de `brute.js` e `dragon.js`): dragão de frente (narinas parecem outro par de olhos; focinho sem volume; dentes viram riscos cinza; hastes das asas retas), cauda embolada em 3/4 de costas-esq, morto sem asas visíveis; troll: nariz de perfil parece tromba (encurtar, engrossar, ponta caída), dreads mais grossos, morto com pose própria.
