# Plano da Fase 3 (V8) — pacotes, decisões e arquivos

Texto: `CLAUDE V5 - UPDATE.txt` linhas 43-100 (Adendo 4: A4.1–A4.4) e 209-231 (Fase 3: 3.1–3.4). Itens em tools/qa/v8/items.txt.
As imagens do adendo não vieram: seguir o texto do documento.

Pacotes (arquivos disjuntos):
- **S (Céu + Luz + Horizonte + Qualidade)**: 3.1a, 3.1b, 3.3a. Dono: engine/sky.js, engine/environment.js, engine/renderer.js,
  ui/panels/{lightingPanel,settingsPanel,scenePanel(seções céu/clima/névoa)}.js, shared/entities.js (defaults environment.*),
  build/{themes,themeCity,themeWar,warMaps,towers,monsterCamp,city}.js (só o bloco environment), novos engine/vistaRing.js,
  ui/panels/skyPanel.js.
- **F (Névoa de guerra + grade)**: 3.2, 3.3b. Dono: engine/vision.js, actions/vision.js, engine/postfx.js (AtmosphereShader FoW),
  novos ui/panels/fowPanel.js, mods/smartGrid.js; edições mínimas: app.js (seletor 416-419), sceneManager.js (GridShader),
  mods/nature.js (linha ~464 da opacidade da grade), scenePanel.js (só a seção Visão).
- **V (Vegetação + chão)**: A4.1–A4.4, 3.3c, 3.4. Dono: engine/nature.js, engine/wind.js, engine/terrain.js, proceduralTextures.js,
  particles.js, assetPack.js (bush/fern/reeds), build/flowerField.js, mods/flowerfield.js, build/{relief,medievalRelief,themeFeudal}.js,
  novos build/floraArchetypes.js, engine/ivy.js, mods/floraFx.js, mods/ivy.js. Implementa uniforms da grade no terreno lendo
  `app.smartGrid` (contrato com F).

## Decisões fechadas
- Sombras: CONTINUA PCFShadowMap (regra do projeto; no r186 PCFSoft vira PCF e invalida o pré-aquecimento). Suavidade por
  shadow.radius/normalBias. bias −0,0005. Registrar como desvio intencional.
- mapSize do sol segue o preset: baixa 1024, média 2048, alta 4096, ultra 4096 (recria o RT só ao mudar o preset).
- Elevação do sol: máximo padrão 45° (luz oblíqua 35–45° no meio do dia), ajustável pelo mestre (env.sunElevationMax).
- Hemisfério de dia #7da2cc (céu) / #4a3f35 (chão), interpolado para noite/clima como hoje.
- FogExp2 NÃO é adotado (mudaria a variante de todos os shaders): a névoa continua no pós-processo, com padrões por bioma
  (cor/densidade/altura coerentes) — registrar como desvio intencional.
- Presets de qualidade ganham `grassDensity` (média 0,6 / alta 1 / ultra 1,6) e `grassRadius` (média 60 / alta 80 / ultra 100),
  também em FX_KEYS/fillFxDefaults para presets salvos herdarem; V consome.
- Grade inteligente: opacidade base 0,05 fora de construção/combate; nítida (opacidade da cena) num raio ~6 m sob o cursor e ao redor
  do token selecionado; normal em modo construção (ferramentas de construção/desenho ativas) e combate ativo. Só uniforms.
- Névoa de guerra: estilos por uniform (sem define novo); o estilo DoF usa pass pré-compilado no carregamento/ócio.
- Vegetação: 10–14 draw calls para toda a flora (anel de poucos InstancedMesh por camada/arquétipo em volta da câmera); zero esferas/
  cones em árvores/flores; zonas cromáticas por ruído (nunca confete).
