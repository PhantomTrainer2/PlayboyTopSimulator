// V9 (F7): os pedestres planos das calçadas (billboards instanciados, "bonecos de papel") foram removidos: nada é desenhado,
// nenhum programa é compilado e nada roda por quadro. A gente das ruas do cyberpunk são os tokens reais gerados no mapa.
// Os ajustes salvos na sala (settings.cyberAtmos.walk / walk_int) continuam aceitos pelo servidor e são ignorados aqui.
export function install(app) {
  // estatísticas zeradas: medições e testes antigos que leem app.cyberPedestrians.stats continuam funcionando
  app.cyberPedestrians = { get stats() { return { on: false, count: 0, max: 0, rings: 0, perimeterM: 0, msPerFrame: 0, programs: 0, sceneKey: '' }; } };
}
