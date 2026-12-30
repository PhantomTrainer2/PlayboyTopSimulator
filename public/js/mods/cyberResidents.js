// V9 (F7): os moradores de janela (bustos de caixa e esfera criados no cliente perto da câmera) foram removidos: nada é
// desenhado, nenhum material é compilado e nada roda por quadro.
export function install(app) {
  // estatísticas zeradas: medições e testes antigos que leem app.moradoresCyber.stats continuam funcionando
  app.moradoresCyber = { get stats() { return { active: 0, slots: 0, sceneId: null }; } };
}
