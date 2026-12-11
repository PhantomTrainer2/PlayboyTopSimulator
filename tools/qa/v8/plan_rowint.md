# Plano: casas geminadas com interior e moradores (D3b) — "sobrado oco" (arquiteto, 2026-12-10)

Pedido do dono: casas com interior e moradores ("vida") sem perder muita performance.
Protótipo funcional (Node) em tools/qa/out/proto_rowint/js/build/ (CRLF; repo é LF). NUNCA copiar proto_rowint/js/build/cityKit.js (stub de material só p/ Node). Aplicar trechos, não arquivos inteiros.

Decisões (padrão aceito): 100% das geminadas abertas (pula se g > 0,55); 1 morador garantido por casa + família com a sobra do orçamento; luz/fogo em ~1 a cada 5 (as com fumaça).

Passo 0 — linha de base (tools/qa): `LEGACY=1 node tests/x5_d3b_sig.mjs out/rowint/sig_legacy_antes.json`; navegador (servidor `powershell -ExecutionPolicy Bypass -File server.ps1 3386`): `STEPS=runs,ab SIZES=medium,large node run.mjs http://localhost:3386 tests/x5_d3b_medcity.mjs out/rowint/x5_antes` (guardar runs[].programs e ab.*.new.far/near).
Passo 1 — public/js/build/towers.js:155: `function fuseDecor(` → `export function fuseDecor(`.
Passo 2 — medievalCity.js:137-138: `const re = it('city-rowhouse', …mesmos args…);` e `X.rowList.push({ x: o2.cx, z: o2.cz, th, W, D, F, e: re });`.
Passo 3 — novo public/js/build/rowInteriors.js (LF) = proto rowInteriors.js (92 linhas) com: (a) `top.footprint` com margem de beiral 0,4 m (minX: r3(min-0.4), maxX: r3(max+0.4), idem z); (b) um só comentário na linha `door.lodKeep = true; door.hostProp = true;`. Exporta ROW_STAIR, rowFloorLift(terr, rel, h, Y), buildRowInterior(h, { g, lit, uid, itemBox }).
Passo 4 — cityBuildings.js: após linha 32 (`const key = …`): `if (p.open) return rowOpen(p, key);` (proto l.33; a fechada fica byte a byte igual). Na def city-rowhouse antes de `}, [8, 9.5, 1, 'Casa geminada']);` (l.91): `segments: (e, root) => rowOpenSegments(e, root),` (proto l.93). Antes de `registerCity();` (l.339): bloco "SOBRADO" do proto (l.341-482: ROW_T, rowDims, rowTimber, rowOpen, rowOpenSegments, defs city-rowhouse-top, city-rowhouse-floor, city-rowhouse-stairs). Acrescentar cache em rowOpenSegments (sem alocar a cada rebuildSegments):
```js
const ROW_SEGS = new WeakMap();
// no início, após root.updateMatrixWorld(true):
const m = root.matrixWorld.elements, key = `${m.join(',')}|${p.w}|${p.d}|${p.jet}|${p.g}|${p.seed}`;
const c = ROW_SEGS.get(e); if (c && c.key === key) return c.segs;
// no fim:
ROW_SEGS.set(e, { key, segs: out }); return out;
```
Passo 5 — validate.js:120: `if (!onWall(op))` → `if (!op.hostProp && !onWall(op))`.
Passo 6 — medieval.js (trechos do proto medieval.js): l.42 `import { buildRowInterior, rowFloorLift } from './rowInteriors.js';`; após o `}` que fecha `if (rel) {…fitMedievalRelief…}` (l.1277) o bloco do proto l.1279-1295 (RS = makeRng(`${o.seed}-sobrados`), lit = rowList.filter((_, i) => i % 5 === 2).slice(0, [4,6,8][si]), laço pulando g > 0,55, PS = new People(RS, ents, Math.max(list.length, P.max - P.n)), populateRows, X.sobrados = { open, closed, residents, lit }); l.1291 `npcs: P.n + (PS ? PS.n : 0), tokens: tokens.length + (PS ? PS.n : 0),`; l.1294 `sobrados: X.sobrados || null,` em mon; antes de `/** Moradores, fregueses…` (l.1326) a função populateRows do proto (l.1344-1363).
Passo 7 — Node: sig LEGACY idêntico ao de antes; x5_d3b_medcity_node PASS; v8w2_C_drawbridge_node 20/20; `node out/proto_rowint/p1.mjs repo small:1: medium:3: large:4:round` (det=true, terreno-acima-do-piso max < 0, porCasa min=1, large s4 round inHouses ≥ 60, npcs 210); `node out/proto_rowint/p5.mjs repo` 0 erros.
Passo 8 — navegador (um por vez, sem QA_NOLOCK): v5t2_city (todos os checks, inHouses ≥ 30), v7y2_city, x5_d3b_towers, x5_d3b_medcity completo (out/rowint/x5_depois).
Aceite: tudo acima passa; ratioCallsFar ≤ 1,2 (esperado médio ~1320–1380, grande ~1650–1750); programas: 0 a mais após andar perto de casa acesa; fotos dentro (2 andares) e da casa de maior g; porta abre/fecha, sobe/desce escada, sem atravessar paredes/guarda-corpo; de longe a fachada fechada; contar rebuildSegments em ~10 s parado na cidade grande. Saída pré-aprovada se o interior ficar escuro: vidros internos numa malha GLOW na peça de piso (hdrMat já existe; some além de 26 m).
Riscos: AABB do topo em casas giradas pega calçada (modo 'hide'); patamar da escada a 0,25 m da parede; mais bonecos na carga; hash MON do sig muda (só LEGACY precisa ficar igual); geminadas passam a bloquear visão/luz/som.
Ticket à parte: localRect (cityKit.js:49-57) ignora o Y do objeto → city-tradehall (cityBuildings.js:127-130) e peças de cityAssets.js:81-84/139-144 perdem colisão em platôs altos.
