# Modelo 3D pronto (GLB) para personagens

Além do personagem procedural (o padrão, que continua igual), o mestre pode usar um **modelo 3D pronto** de
um arquivo `.glb` (ou `.vrm`, que é um GLB). O modelo aparece no token, anda, gira para a direção do movimento,
pode ser selecionado e arrastado como qualquer outro token, projeta sombra e chega a todos os jogadores.

## Como usar

1. Abra o criador de personagens (ou o botão direito do token ➜ **Trocar por modelo 3D**, ou do chão ➜
   **Novo personagem com modelo 3D aqui**).
2. Clique em **📦 Modelo 3D pronto**. A janela **Modelos 3D da mesa** lista os modelos da mesa.
3. Mestre: clique em **📦 Importar modelo (.glb)** e escolha o arquivo. Ele é analisado, ajustado e enviado.
4. Clique em **Usar** ao lado do modelo. Ele vai para o token escolhido, para a ficha, ou cria um token novo.
5. Para tirar um modelo da mesa, o mestre clica em 🗑 (os tokens que o usam passam a mostrar um bloco cinza).

## Regras

- **Formatos:** `.glb` e `.vrm`. Arquivos `.gltf` com arquivos separados (texturas ou dados em outros arquivos)
  não são aceitos: o arquivo precisa estar inteiro dentro de um só `.glb`.
- **Tamanho:** até **25 MB** por arquivo. Até **10 modelos por mesa**.
- **Triângulos:** acima de **100 mil** o mestre recebe um aviso (pode pesar em PCs mais fracos). Acima de
  **300 mil** o arquivo é recusado.
- **Ajustes automáticos:** câmeras e luzes que vêm no arquivo são removidas; texturas maiores que 2048 px são
  reduzidas para 2048 px; o modelo é centralizado e apoiado no chão; a altura do token é a estatura do modelo
  (se as unidades forem estranhas, o token usa 1,75 m).
- **Animações:** se o modelo tiver clipes com nomes como `Idle`, `Walk`, `Run`, `Attack`, `Death` (ou os nomes em
  português: parado, andar, correr, atacar, morrer), o token usa essas animações. Sem clipes, o token faz um
  balanço leve ao andar.
- **Jogadores:** só o mestre importa e remove. Jogadores podem usar os modelos da mesa nos próprios personagens.

## Limitações conhecidas

- Na primeira vez que um modelo aparece em cada computador, há uma pausa até os efeitos visuais dele ficarem
  prontos. A importação já pré-prepara o modelo, mas em computadores sem placa de vídeo essa pausa ainda pode ser
  de alguns segundos.
- Sem clipe de "morto", o token não deita; ele só fica parado.
- Modelos com recursos que a conversão não preserva (materiais muito específicos) podem aparecer um pouco diferentes
  do arquivo original. Os testes foram feitos com modelos de teste gerados pelo projeto, não com modelos de terceiros.
