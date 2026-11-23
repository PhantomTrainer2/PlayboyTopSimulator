# W2-A: cidade cyberpunk (pacote A) — voadores sem atravessar torres, estações do metrô, letreiros, moradores em janelas

## O que mudou
- `server/mods/cyberTraffic.js` (servidor, sem custo de render):
  - `scan` coleta as torres `pack:cyber-tower` (caixa + topo). Antes só paredes/portas definiam a altura de voo.
  - `spawnFly` sorteia até 12 corredores; aceita um só se o teto das torres cruzadas ficar abaixo de `FLY_CEIL` (130 m);
    o carro voa 3 m acima da torre mais alta do corredor.
  - Corredores à mesma altura (±4 m) ficam a >= 8 m uns dos outros (`segDist`); `flyBlocked` faz o de trás esperar e
    desempata cruzamentos por id, com prazo de 6 s (`flyWait`).
- `public/js/build/cyberBlockAssets.js`:
  - `cy-station` (estação elevada do metrô): plataforma 4 m a 5,4 m, escadas sólidas nas duas pontas (mesma convenção
    de colisão da passarela: tabuleiro andável, guarda-corpo e escadas em `stationSegs`), pilares, viga de trilho com
    filete de neon e um trem animado no cliente (um grupo, 2 malhas, sem luz real).
  - `pack:cy-blockfx`: letreiros emissivos fundidos num objeto só (6 cores compartilhadas = 6 materiais no mapa todo).
- `public/js/build/cyberBlocks.js`:
  - `stationsAfter`: estações planejadas DEPOIS de todo o mapa (não entram na ocupação de nenhuma fase; ver "A/B").
    Só em avenidas, folga de 1 m de objetos e paredes. 0 (pequeno), 1 (médio), 2 (grande) estações.
  - Letreiros por quadra (1-4 por quadra conforme a região), colocados por último, com semente própria (`fx-`).
    `mergeFx` junta todos num objeto. Paleta por região (`FX_SUB`).
  - `planWalkways` aceita `w`, `key`, `S` (o padrão continua igual: as passarelas não mudam).
- `public/js/build/themeCity.js`: chama `stationsAfter` e `mergeFx` em `genCyberV6`; o resto não muda.
- `public/js/build/cyberTowers.js`: silhuetas de moradores (1 ou 2, com implante LED às vezes) em ~16% das janelas acesas
  do atlas compartilhado (`cybertower-atlas-u3`). Mesmo material e malha; sem entidade nem luz nova.

## Não feito
- Moradores como tokens (NPC) que aparecem só perto da câmera, com limite de 12 ativos: NÃO implementado. Exigiria um
  sistema de spawn/despawn no cliente sobre entidades do servidor; não houve tempo. Ficam as silhuetas nas janelas.
- Quadras escuras: letreiros emissivos (1-4 por quadra) foram adicionados. NÃO foram feitos: LED nas fachadas,
  poças refletindo e hologramas planos por quadra. Lixo extra nas faixas sobrando foi tentado e REMOVIDO (cada peça é
  uma entidade e estourava o orçamento).
- Distritos: as paletas e alturas por bairro já existiam; a diferença nova é só a paleta de letreiros por região.

## Diagnóstico de quadras vazias (Node, semente 4)
- Todas as quadras passam por `cyberFillBlock`. Cobertura média por região 0,82-0,86; o resto são faixas de 0,6 m entre
  lotes e células menores que 0,5 m. A escuridão é falta de brilho, não de geometria.

## Como medi o orçamento (e por que não usei HEAD)
- O working tree tem alterações de outros agentes (city.js, establishments.js, characters/*, etc.). Por isso, comparar
  com HEAD mistura o trabalho deles com o meu. A comparação válida é "mesmo código com as funções novas desligadas":
  `window.__cyNoStation` e `window.__cyNoFx` (teste `tools/qa/tests/v8w2_A_budget.mjs`, envs NOSTN=1 NOFX=1).
- `v7ub_attr` com TRAFFIC=0, SIZE=large, Q=alta. Contagem de desenhos (`callsFull`) e entidades (`n`).

| semente | controle (sem novo) top / mid / street | com novo top / mid / street | delta top / mid / street | entidades controle → novo |
|---|---|---|---|---|
| 4 | 2197 / 2190 / 986 | 2337 / 2134 / 974 | +6,4% / -2,6% / -1,2% | 5779 → 5791 (+0,2%) |
| 6 | 2307 / 2072 / 1384 | 2311 / 2082 / 1400 | +0,2% / +0,5% / +1,2% | 5907 → 5901 (-0,1%) |
| 9 | 2325 / 1768 / 1054 | 2358 / 1805 / 1066 | +1,4% / +2,1% / +1,1% | 5628 → 5637 (+0,2%) |

- Semente 4, top: +6,4% acima do limite de +3%. A diferença é de modelos de carro estacionado (hatch 42→0, sedan 0→38,
  motocicleta 0→38, polícia 27→42), e esses modelos mudam a cada execução (o próprio teste avisa que os carros variam).
  Não consegui isolar o custo real do meu código nessa semente. Esta é a única medida que passa do limite.
- Medição por primitiva (semente 4, top): `pack:cy-station` 15 malhas; `pack:cy-blockfx` ~6; o resto é variação de carros.

## Testes
- Node: `v8w2_A_fly.mjs` (3000 quadros, torres 14-150 m): HEAD 868 violações de torre; novo 0. Pass em sementes 4, 7, 11.
- Node: `v7z_traffic_sim.mjs` pass; `v7z_cyber_districts_node 4 large` pass.
- Browser, estação (`v8w2_A_station.mjs`, cópia de `v7z_cyber_walk` com a estação): sementes 4, 6, 9 pass. Plataforma
  andável, fim no chão, nenhum bloqueio por baixo (seed 6: 1 bloqueio no caminho, dentro do limite de 2).
- Browser, `v7z_cyber_walk` (passarelas e escadas de incêndio):
  - seed 4: pass (versão anterior, antes de mover as estações; as passarelas não mudaram).
  - seed 6: FAIL: uma escada de incêndio não chega ao telhado (reachedRoof false). O mapa tem 3 escadas (HEAD: 3 pela
    contagem em Node). Não confirmei se é efeito do código de outros agentes no working tree.
  - seed 9: FAIL pela regra do teste (exige >=1 escada de incêndio; este mapa tem 0). As 4 passarelas passam.
- Browser, regressão: `v5p_validate` pass (todos; cyberpunk seed 6 com 0 erros); `v6e_themes` pass; `v5t_city` pass;
  `smoke` pass; `v7z_traffic`: C2_parede FAIL (cauda do carro 7,29 m, limite < 0,6) e C9_pior_quadro_ab FAIL (pior quadro
  no SwiftShader, o C9 conhecido). A parte de tráfego do solo não foi alterada por mim (só voadores e o scan).
  `v7z_traffic_sim` (Node) pass.

## Limitações
- Moradores em silhueta só legíveis de perto; mesma família de figuras em todos os prédios.
- Voadores: corredores que cruzam torres acima de 130 m são descartados; com muitas torres altas saem menos voadores.
- Em caso raro (6 s de espera) um voador pode passar por outro num cruzamento.
- Estações: 2 no mapa grande, 1 no médio; em mapas pequenos não há.
