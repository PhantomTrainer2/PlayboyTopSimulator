# Plano da Fase 4 (V8) — personagens 2D, centauro, Guerras Futuristas

Texto: `CLAUDE V5 - UPDATE.txt` Adendo itens 1 e 2 (A1, A2a, A2b; ~linhas 15-42) e Fase 4 (~235-260). Imagens não vieram: seguir o texto.
Pipeline: o personagem 2D é um rig 3D projetado e pintado por quadro (characters/rig.js measure/solve → painter.js paintFrame,
cache em memória por hash da receita em frames.js; sem cache persistente → mudar o pintor não exige versão).

Pacotes (arquivos disjuntos; ordem):
- **P-FACE (A1 + A2a)** — agora. Dono: characters/catalog.js (SÓ FACE_PRESETS/V3 846-921 e o bloco de normalização do rosto
  ~719-731), characters/paint/{head,headV3,toonFace,hair,hairV3,accessories}.js; costura pescoço-ombro: rig.js SÓ a linha neckW
  e paint/body.js SÓ drawNeck.
- **P-BODY (A2b + 4.1b + 4.1c)** — depois do P-FACE. Dono: characters/rig.js, paint/body.js, paint/race.js, paint/clothes.js,
  paint/gear.js, dnd/races.js (centauro), catalog.js (região de corpo/raça). Não mudar a QUANTIDADE de níveis do torso
  (índices fixos em body/clothes/gear/horror).
- **P-PIPE (4.1a + 4.1d)** — depois do P-BODY (mexe em painter.js/util.js que todos importam). Dono: characters/painter.js,
  frames.js, dollMedia.js, worker.js, paint/util.js, dnd/monsterArt.js, mods/bestiary.js, dnd/artWorker.js.
- **P-WAR (4.2)** — depois do pacote S da Fase 3 (S edita blocos environment de themeWar/warMaps). Dono: characters/warOrders.js,
  novo characters/warFactions.js, paint/war.js, build/warCreatures.js, build/themeWar.js, build/warMaps.js, engine/assetStatues.js,
  horror/spec.js + paint/horror.js (só visuais das criaturas). Token de 2,4 m depende do enquadramento do P-PIPE.

## Decisões
- A1: força dos presets reduzida a 25–35% do desvio atual (remapear hw/fh/jaw/chin para 1,0) e razão efetiva largura/altura do
  crânio limitada a 0,76–0,94 (no normalizador e com guarda final no head.js); orelhas, linha do cabelo e pescoço seguem a largura
  da maxila; sem emenda pescoço-ombro.
- 4.1a: auto-enquadramento por receita (extensão máxima medida sobre as 8 direções, não por quadro → sem tremor), com aspecto
  por receita onde preciso (centauro, Vanguarda); orçamento de memória do FrameService respeitado.
- 4.1c: 5,5 cabeças é o alvo do estilo toon padrão (headH ×~1,28); conferir chapéus/cabelo/horror/import.
- 4.1d: contorno externo #181412 2,5–3 px no LOD grande (escala por LOD), interno 1 px 40% mais escuro que a cor base, 3 tons
  (base, sombra fria ~35%, luz de recorte/especular), sombra de contato elíptica sob os pés no quadro.
- 4.2: 5 facções novas (nomes exatos do documento) com 2D (receitas/pintura) e estátuas 3D; as 5 cores de Ordem da Vanguarda são
  lista própria da facção (não substituem WAR_ORDERS).
