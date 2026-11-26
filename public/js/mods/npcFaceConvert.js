// W3 (rostos): ação do mestre "Converter NPCs desta cena para o rosto clássico".
// Fica em ⚙️ Ajustes (seção só do mestre). O servidor (server/mods/npcFaceConvert.js) escolhe os tokens e recalcula os rostos;
// aqui só se pede a contagem, confirma e registra o "antes" para o Ctrl+Z.
import { h, confirm } from '../ui/dom.js';

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');

  async function convert() {
    const sceneId = st.viewSceneId;
    try {
      const { count } = await app.socket.request('npc.faceConvert', { sceneId, dryRun: true });
      if (!count) { app.toast('Nenhum NPC com rosto anime nesta cena.'); return; }
      const ok = await confirm(`Converter ${count} NPC${count > 1 ? 's' : ''} para o rosto clássico?`,
        'Os rostos anime destes NPCs viram o rosto clássico (mesmo tipo de rosto). Corpo, roupa, cabelo e cor ficam como estão. Personagens de jogador não mudam. Dá para desfazer com Ctrl+Z.');
      if (!ok) return;
      const res = await app.socket.request('npc.faceConvert', { sceneId });
      if (res?.count && res.prev?.length) {
        // registra o "antes" no histórico (Ctrl+Z desfaz a conversão toda de uma vez)
        st._record({ type: 'update', sceneId: res.sceneId || sceneId, prev: res.prev });
        app.toast(`${res.count} rosto${res.count > 1 ? 's' : ''} convertido${res.count > 1 ? 's' : ''} (Ctrl+Z desfaz).`);
      }
    } catch (err) { toastErr(err); }
  }

  app.settingsSections.push({
    title: '🎭 Rostos dos NPCs (anime → clássico)', gm: true,
    render(el) {
      el.append(
        h('div.hint', 'Troca o rosto anime dos NPCs desta cena pelo rosto clássico. Só NPCs: personagens de jogador, modelos 3D e rostos já clássicos ficam como estão.'),
        h('button', { onclick: convert }, '🎭 Converter NPCs desta cena para o rosto clássico'),
      );
    },
  });
}
