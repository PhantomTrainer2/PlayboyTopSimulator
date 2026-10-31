# API de necessidades (`registerNeed`) — para os pacotes O (temperatura), Q (bexiga, intestino, nojo, sujeira) e outros

Base genérica do pacote N. Barras 0–100 por token simuladas **no servidor** (1×/s) pelo tempo de JOGO
(`dia do calendário × 24 + scene.environment.timeOfDay` da cena ativa). O cliente só desenha (HUD, animação).

## Arquivos
| Arquivo | O quê |
|---|---|
| `public/js/needs/registry.js` | `registerNeed`, `needList`, `needDef`, `needsCfg`, `needOn`, `needValue`, `tracked`, `activeThresholds`, `topThreshold`, `levelOf` + as 4 barras de fábrica (hunger, thirst, fatigue, stomach). Puro (cliente e servidor). |
| `public/js/needs/states.js` | estados com animação (`STATE_DEFS`, `stateDef`, `allStates`, `cleanStateDef`), `bodyMods(cfg, tok)` (junta estados + limiares → perna/braços/curvado/tremor/rosto/velocidade/animações de vez em quando/efeito de tela), `modsCode`. |
| `public/js/needs/nutrition.js` | `itemNutrition`, `propNutrition`, `heldNutrition`, `sheetItemNutrition`, `defaultNutrition`, `tempOf`, `scaleNutrition`, `nutritionText`. |
| `public/js/needs/rest.js` | `restPlan(actor, system, 'short'|'long', { comfy, mult, shortH })` e `effectiveData` (derivados da ficha no servidor). |
| `public/js/characters/conditionAnims.js` | animação composta `"<base>~<código>"` (boneco/PNG) e as de uma vez (sneeze, cough, yawn, retch, wipe_brow, growl). |
| `server/mods/needs.js` | simulação, descanso, consumo (estômago), handlers, `api.needs`. |
| `public/js/needs/client.js`, `ui.js`, `mods/needs.js` | corpo do token, HUD, janelas, menus, `app.needs`. |

## Registrar uma barra nova
Num módulo **compartilhado** (ex.: `public/js/needs/temperature.js`) importado pelo mod do cliente **e** pelo do
servidor (o registro é por processo/aba; quem importa primeiro registra):

```js
import { registerNeed } from './registry.js';
registerNeed({
  id: 'bladder',            // chave em token.needs (/^[\w-]{1,24}$/)
  label: 'Bexiga', icon: '🚽', color: '#e8d24a',
  order: 50,                // posição na HUD (fome 10, sede 20, cansaço 30, estômago 40)
  start: 10,                // valor de token novo
  rate: 8,                  // pontos por HORA DE JOGO (negativo desce); × multiplicador do mestre × velocidade geral
  sleepMul: 0.6,            // multiplicador da taxa dormindo (pose 'sleep')
  restMul: 1,               // multiplicador sentado/deitado acordado
  min: 0, max: 100,
  default: true,            // ligada nas mesas que nunca mexeram nela
  hud: 'always',            // 'always' | 'warn' (só aparece depois do 1º limiar) | 'gm' (só o mestre vê)
  capacity: false,          // true = barra de capacidade (o estômago: comer recusa acima do máximo)
  desc: 'Sobe com o tempo e ao beber; o banheiro zera.',
  thresholds: [
    // at = valor ≥ at; below = valor ≤ below (barras "bipolares", ex.: temperatura com 50 neutro)
    { at: 60, id: 'pee', label: 'Apertado', icon: '😬', warn: 'precisa ir ao banheiro', bubble: '🚽',
      mods: { leg: 'dizzy' }, speed: 0.95, expr: 'pain', shots: ['growl'], every: 20 },
    { at: 100, id: 'oops', label: 'Não segurou', icon: '💦', hpPerHour: 0, fx: { vignette: 0.4 },
      cond: { tormenta20: 'abalado' } },
  ],
  // opcional, SÓ no servidor: valor novo a cada passo do relógio (undefined = usa rate)
  tick({ value, hours, tok, room, scene, cfg, resting }) { return undefined; },
});
```

Campos do limiar: `label`, `icon`, `warn` (texto do aviso ao dono e ao mestre quando passa para cima),
`bubble` (balão para todos), `mods` (`leg: 'limp'|'limp2'|'dizzy'`, `arms: 'arm'|'belly'|'cold'|'hot'`, `weak: 0..1`,
`shiver: 0..1`), `speed` (multiplicador em 3ª pessoa), `expr` (pain, sick, tired, cold, hot, dizzy, disgusted, sad…),
`shots` + `every` (animações de uma vez, sincronizadas pelo relógio do servidor), `fx` (efeito de tela do DONO:
`drunk`, `vignette`, `saturation`, `grain`), `hpPerHour` (perde PV por hora de jogo), `cond` ({ sistema: condição }
aplicada como efeito `source: 'needs'` na ficha, ou no token sem ficha), `sev` (0..1, força da animação; padrão sobe
com o nível), `block`.

`tick` com código só do servidor: registre a barra no módulo compartilhado (sem `tick`) e, no `server/mods/<seu>.js`,
registre de novo com o `tick`: `registerNeed({ ...needDef('temp'), tick })` (o registro com o mesmo id substitui).

Temperatura (O), exemplo de `tick` que segue o ambiente: `tick: ({ value, hours, scene, tok }) => { const alvo =
calorDoLugar(scene, tok); return value + (alvo - value) * Math.min(1, hours * 0.8); }` com limiares
`{ below: 25, label: 'Com frio', mods: { arms: 'cold', shiver: 1 }, expr: 'cold' }` e `{ at: 75, label: 'Com calor',
mods: { arms: 'hot' }, expr: 'hot', shots: ['wipe_brow'] }`.

## Dados
- `token.needs = { hunger, thirst, fatigue, stomach, <id>… }` — 1 casa decimal; gravado quando muda ≥ 0,5 ou troca de
  nível. **Só o servidor/mestre escreve** (o guarda recusa `needs`, `states`, `rest`, `needsOn`, `needsOff` de jogador).
- `token.states = { [id]: { s: 0..1, hot?, cold?, t } }` · `token.rest = { k: 'short'|'long', h0, done? }` ·
  `token.needsOn/needsOff` (mestre, por token).
- Mesa: `room.state.settings.needs = { on, npcs, speed, longH, shortH, maxJump, warn, conds, needs: { [id]: { on, rate } },
  states: { [id]: ajustes }, custom: { [id]: estado novo }, rest: { mult } }` (sempre leia com `needsCfg(settings)`).
- Rastreado = mesa ligada e (dono jogador **ou** "NPCs também" **ou** `needsOn`) e não `needsOff`. Morto congela.

## Servidor: `api.needs`
```js
api.needs.get(tok, 'bladder')                         // valor atual
api.needs.set(room, sceneId, tok, { values: { bladder: 0 }, add: { fatigue: 10 }, quiet })  // grava (com avisos)
api.needs.consume(room, sceneId, tok, { hunger, thirst, stomach, fatigue, temp }, { check: true })  // throw se o estômago não comporta
api.needs.canConsume(room, tok, nutri)                // mensagem de recusa ou null
api.needs.rest(room, sceneId, tok, 'long' | 'short', { instant })   // regras do sistema da mesa
api.needs.state(room, sceneId, tok, 'frio', 0.8)      // aplica estado (null = tira)
api.needs.cfg(room) · api.needs.clock(room) · api.needs.list() · api.needs.states(room) · api.needs.nutrition.*
```
Mensagens: `needs.cfg {changes}` (mestre), `needs.set {sceneId, tokenIds, values?, add?, on?, quiet?}` (mestre),
`needs.state {sceneId, tokenIds, id, s|null, hot?, cold?, clear?}` (mestre), `needs.rest {sceneId, tokenId,
kind: 'long'|'short'|'stop', now?}` (dono; `now` só mestre), `needs.advance {hours}` (mestre). Servidor → dono e mestre:
`{ t: 'needs.warn', tokenId, need, label, icon, text }`; fx `needs.bubble { id, emoji, text? }`.

Consumo já ligado ao estômago: itens do inventário (`api.itemHooks` food/fruit/drink/potion/ingredient; poção não é
barrada), itens da ficha (`actions.useItem`), comida na mão (cada `held.left` que diminui e o `actions.drop`
consumido), água do rio (`actions.drinkWater`), fruta do pé (`nature.tree` eat) e prato do mapa (`food.consume`).
Para um consumível novo (ex.: Q, "beber da torneira"): `api.needs.consume(room, sceneId, tok, { thirst: 20, stomach: 8 })`.

## Cliente: `app.needs`
`list()`, `cfg()`, `value(tokenOuId, id)`, `mods(tokenOuId)` (= `bodyMods`), `dialog(ids)` (janela do mestre),
`states()` (editor da mesa), `rest(id, kind, now)`, `block(tokenId, nutri)` / `biteBlock(tokenId, fração)` (pré-checagem
do estômago), `drawHud()`, `refresh()`, `registerNeed`. Animação: `app.condAnim(view, anim)` (chamado por
`dollMedia`/`puppetMedia`); `app.conditionsExtras.push((ref, { token, actor }) => elemento)` acrescenta seções na
janela "Condições…" do núcleo.
