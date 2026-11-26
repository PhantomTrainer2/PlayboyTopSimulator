# W3 polimento: pré-compilação dos pedestres, altura do campo de flores, rótulos 'Pegar'

Data: 2026-11-25. Servidor de teste: porta 3871 (PID do listener, parado ao fim). Um teste de navegador por vez (lock).

## 1. Pedestres: pré-compilação ao carregar a cena cyber
- Código: `public/js/mods/cyberPedestrians.js`. Ao montar a lista da cena (com walks, ajuste ligado) chama `preWarm(key)`:
  um `InstancedMesh` fantasma com a MESMA geometria e o MESMO material, fora da cena, passado a `app.scenes.warmObject`.
- O mesh só entra na cena depois da compilação (`S.ready`), com teto de 4 s para não travar a mesa.
- Teste novo: `tools/qa/tests/v9_pedestres_progs.mjs` (observador de quadros; primeiro quadro com pedestre = F;
  programas novos entre F-1 e F+3).
  - Q=media: F=171, 0 programas novos no primeiro aparecimento (pedestre visível em 60 quadros seguintes).
  - Q=ultra: F=184, 0 programas novos no primeiro aparecimento.
  - Limitação: não há linha de base sem o warm para comparar o número (o controle é o próprio zero no F).
- `v9_pedestres_browser.mjs` MODE=full (Q=ultra): sem erro de página; moradores +75 draw calls perto (25 m);
  pedestres 45 com densidade 0.2 e 60 com 1.0 (teto); 60/60 se movem e ficam no anel da calçada e fora dos eixos das ruas;
  desligado de novo: 0 mesh na cena e programas sem pedestre.
- `v7z_cyber_walk` (Q padrão): PASS, sem erro de página.

## 2. Campo de flores: altura do terreno por flor
- `public/js/build/flowerField.js`: `buildFlowerFieldGeometry(p, origin)` amostra o terreno em cada flor pelo gancho
  `setFlowerHeightSource`. Sem gancho (sem terreno na cena) o campo continua plano. Mantidos 1 malha, 1 draw call e teto 4000.
- `public/js/mods/flowerfield.js`: ajusta o gancho com a view do terreno (`app.scenes.viewsOf('terrain')[0].surfaceHeightAt`),
  a mesma função que a grama e as manchas de flor usam. Não usa o raycast geral (4000 raios por campo seria caro).
- Limitação: a altura é amostrada quando a view do prop é criada. Se o terreno chegar depois, o campo fica plano até ser recriado.
- `tools/qa/tests/w3_flores.mjs`:
  - Q padrão: PASS. delta de desenhos = 4 = campos em vista; programas novos = 0.
  - Q=ultra: 1 programa novo (não 4). Ele aparece na criação do campo e continua no cache depois de apagar o campo
    (`newKeysAfterDelete`). É o material vcol(0.9,0) do campo (MeshStandardMaterial com cor por vértice), que a cena base não usa.
    Não é shader novo do campo: `propView` já pré-compila o conteúdo com `warmObject` antes de mostrar a malha.
    O critério `programsNew === 0` do teste reprova em Q=ultra por causa desse programa; restou a dúvida de as manchas
    de flor do terreno usarem o mesmo programa (a cena de teste não tem manchas, então não dá para medir daqui).
  - Limitação do teste: a conta de vértices de base usa `y == 0`, válida só quando não há terreno sob o campo (cena de teste plana).

## 3. Rótulos 'Pegar' (doorlocks.js, nature.js)
- `tools/qa/tests/w3_rotulos.mjs` (medição): para chave caída, fruta caída, livro caído (controle) e caixa:
  rótulo = primeiro `interactLabelProviders` que responde; ação = `defaultActionFor`.
  - Chave: "Pegar Chave de latão" -> `() => pickUp(e)` (doorlocks).
  - Fruta: "Pegar maçã" -> `() => pickDropped(e)` (nature).
  - Livro: "Ler “Livro de teste”" -> `() => readDropped(e, it)` (books).
  - Resultado: sem divergência. Nenhuma alteração em doorlocks.js nem nature.js.
- Porta trancada (leitura, não medida): rótulo "Destrancar com a chave e abrir" (doorlocks, só para quem tem a chave)
  e a ação E é `interactWith('toggle')` (doorsClient) -> servidor `trancas.js` devolve `key-open` para quem tem a chave.
  Coerentes. Medição com jogador não foi feita.

## Arquivos
- public/js/mods/cyberPedestrians.js, public/js/build/flowerField.js, public/js/mods/flowerfield.js
- tools/qa/tests/v9_pedestres_progs.mjs (novo), tools/qa/tests/w3_rotulos.mjs (novo)

## Correções depois da revisão (mesma data)
- Campo girado: a amostragem gira o offset local pelo `rotation[1]` da entidade (`buildFlowerFieldGeometry(p, origin, yaw)`).
- Campo movido ou girado: a chave de reconstrução do `propView` inclui posição e rotação só para `flowerfield`
  (demais props não mudam). Cada movimento reconstrói a malha e refaz o warm. Custo por arraste não medido.
- Após essas correções: `w3_flores` Q padrão PASS (delta 4 = 4 em vista, 0 programas novos).

## Pendências (não feitas nesta rodada)
- Relevo: não há teste com terreno em relevo. Não foi medido `max |y_base − (terrainAt − oy)|`, nem mover/girar/recarregar
  com relevo, nem a ordem das views (terreno chegando depois do campo deixa o campo plano até recriar).
- Q=ultra: a dona do programa extra (cacheKey vs `renderer.properties.get(vcol)`) e o zero entre F−1 e F+3 não foram medidos.
  Até lá, o número 1 vale como "1 programa de material do campo, pré-compilado na criação", não como prova de dono.
- Pedestres: prova só pelo zero no F, sem controle com o warm desligado.
- Rótulos: medido com mestre sem token perto. O rótulo do `stow.js` só aparece com token atuante; com ele, a chave e a fruta
  podem ter outro rótulo "Pegar … · B guarda na mochila" (mesma ação de mochila, pelo pickUp). Não medido com token.
  Porta trancada: só por leitura.
