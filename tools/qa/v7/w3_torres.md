# W3 — baús nas torres de dois andares (item 17)

## O que mudou
- `public/js/build/towers.js`
  - `chest()` aceita a opção `chests: true`, que devolve os baús mesmo com `loot: false`. Fogo e saque continuam cortados como antes.
  - `buildTower` repassa `chests` ao plano de construção.
  - Nova sala `tower-prison`: baú "do carcereiro" na parede da frente (longe da cela), com pão, moedas e algemas de reserva.
- `public/js/build/medieval.js` (`wallTower`): torres pequenas da muralha e de canto passam `chests: true`. Pessoas continuam só no portão.
- Nenhuma luz, shader, material ou geometria nova. `TOWER_MAX_FLOORS = 2` não mudou.
- Não editados: `city.js`, `castleAssets.js`.

## Antes e depois (Node, `tools/qa/tests/w3_torres_bau.mjs`, medieval-city medium)

| semente | torres de 2 andares | com baú (antes → depois) | entidades (antes → depois) | luzes reais |
|---|---|---|---|---|
| 1 | 30 | 12 → 30 | 3871 → 3889 (+0,46%) | 299 → 299 |
| 2 | 30 | 12 → 30 | 3967 → 3985 (+0,45%) | 312 → 312 |
| 3 | 34 | 10 → 34 | 4033 → 4057 (+0,60%) | 326 → 326 |

Ficam sem baú: nenhuma torre de dois andares. Os baús que faltavam eram das torres pequenas da muralha, cortadas por `loot: gate`, e das prisões.

## Desenho (`w3_draws.mjs`, medieval-city medium, semente 2, câmera MID, qualidade média)
- Antes: mediana 704 chamadas, média 991,6, 288 programas.
- Depois: mediana 702 chamadas, média 988,6, 269 programas.
- Sem programa de shader novo. A média oscila entre execuções (máximo 1743 → 1739). A câmera MID nem sempre enquadra uma torre de muralha, então a medida é indireta; a regra de +3% de chamadas está cumprida com folga nessa cena.

## Regressão (navegador, um por vez, run.mjs)
- `v7y3_tower`: pass (true).
- `v8w2_C_towers` (semente 1): pass (true).

## Não feito
- Gente nas torres pequenas da muralha: não adicionada. Cada token é uma entidade e um desenho a mais, e o comentário de `medieval.js` (V8-W2 C2) já fixava esse corte. O item 17 não exige gente.
- Baú no topo (posto de vigia): não adicionado; cada torre já tem um baú no térreo.
- Luz nova: nenhuma.

## Como rodar
```
node tools/qa/tests/w3_torres_bau.mjs            # compara com tools/qa/out/w3/torres_bau_base.json
BASE=1 node tools/qa/tests/w3_torres_bau.mjs     # regrava a linha de base (antes da edição)
```
