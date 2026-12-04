// Pacote P (pedido 47): personagem a partir de PNG. Mídia de token 'puppet' (boneco 3D gerado da imagem, 8 lados,
// mesmas animações dos personagens do criador), assistente de importação (recorte do fundo, esqueleto com juntas
// arrastáveis, prévia, ajustes, costas, acessórios do catálogo) e os pontos de entrada:
// botão "Importar PNG" no criador (app.characters.creatorExtensions) e item no botão direito do token/chão.
import { registerMediaType, registerTokenAddon } from '../engine/entities/tokenView.js';
import { PuppetController, PUPPET_POSES, puppetTokenSize, prefs, savePrefs, QUALITY_MAX } from '../characters/import/puppetMedia.js';
import { puppetService, peekService } from '../characters/import/service.js';

let wizardMod = null;
const loadWizard = async () => (wizardMod ||= await import('../characters/import/wizard.js'));

export function install(app) {
  const open = async (opts = {}) => (await loadWizard()).openImportWizard(app, opts);
  app.charImport = {
    open,
    tokenSize: puppetTokenSize,
    service: () => puppetService(),
    stats: () => peekService()?.info() || { models: 0, frames: 0, MB: 0, worker: false, local: false, avgFrameMs: 0, loads: 0, avgLoadMs: 0, queue: 0 },
    /** Aplica uma mídia 'puppet' pronta a um token (respeita app.perms.canCustomize). */
    async applyToToken(tokenId, media) {
      const st = app.store;
      const e = st.entity(tokenId);
      if (!e) throw new Error('token não encontrado');
      if (app.perms?.canCustomize && !app.perms.canCustomize(e)) throw new Error('Aparência travada pelo mestre');
      return st.updateEntity(tokenId, { media, size: puppetTokenSize(media), collider: { ...(e.collider || {}), radius: 0.25, height: +(media.height || 1.75).toFixed(2) } });
    },
  };

  registerMediaType('puppet', {
    build(view, media) {
      const ctl = new PuppetController(app, view, media);
      return {
        texture: ctl.tex,
        tick: (v, dt, t, camera) => ctl.tick(v, dt, t, camera),
        dispose: () => ctl.dispose(),
        controller: ctl,
        isPuppet: true,
        poses: PUPPET_POSES,
        handlesPose: p => PUPPET_POSES.includes(p),
      };
    },
  });

  // mesmo contrato da 'doll': anim sincronizada (token.anim) e roupa/arma mudando
  registerTokenAddon({
    update(view, e, changes) {
      const ctl = view.custom?.controller;
      if (!ctl?.isPuppet || !changes) return;
      const keys = Object.keys(changes);
      if (keys.some(k => k.startsWith('equipped') || k.startsWith('limbs'))) ctl.markDirty();
    },
  });

  // fila de quadros do worker — 1× por quadro (barato: só despacha mensagens)
  app.frameHooks.push(() => { peekService()?.pump(); });

  // botão no criador de personagens (pacote A); se a lista ainda não existe, tenta de novo depois
  const ext = { icon: '🖼️', label: 'Importar PNG', title: 'Personagem a partir de um PNG de corpo inteiro', onClick: ctx => { open({ tokenId: ctx?.tokenId || null, actorId: ctx?.actorId || null, onDone: () => ctx?.close?.() }); } };
  const addExt = () => { const L = app.characters?.creatorExtensions; if (Array.isArray(L)) { if (!L.includes(ext)) L.push(ext); return true; } return false; };
  if (!addExt()) { let n = 0; const iv = setInterval(() => { if (addExt() || ++n > 40) clearInterval(iv); }, 250); }

  // botão direito: token (criar/editar a partir de PNG) e chão (se o criador não tiver o botão)
  app.contextMenuProviders.push(({ entity, point }) => {
    const st = app.store;
    if (!st?.state || st.isSpectator) return [];
    if (entity) {
      if (entity.kind !== 'token' || !st.ownsEntity(entity)) return [];
      if (app.perms?.canCustomize && !app.perms.canCustomize(entity)) return [];
      const isP = entity.media?.type === 'puppet';
      return [{ icon: '🖼️', label: isP ? 'Editar personagem de PNG' : 'Personagem a partir de PNG', action: () => open({ tokenId: entity.id }) }];
    }
    if (!point || Array.isArray(app.characters?.creatorExtensions)) return [];
    if (!st.isGM) return []; // V8 (1.3a): só o mestre cria personagem novo (o servidor também recusa)
    return [{ icon: '🖼️', label: 'Novo personagem a partir de PNG aqui', action: () => open({ position: point.toArray() }) }];
  });

  app.settingsSections.push({
    title: '🖼️ Personagens de PNG',
    render(el) {
      const row = (label, input) => { const d = document.createElement('label'); d.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0'; const s = document.createElement('span'); s.textContent = label; s.style.flex = '1'; d.append(s, input); return d; };
      const q = document.createElement('select');
      for (const [v, l] of [['low', 'Baixa (rápida)'], ['medium', 'Média'], ['high', 'Alta']]) { const o = document.createElement('option'); o.value = v; o.textContent = l; o.selected = prefs.quality === v; q.append(o); }
      q.onchange = () => { prefs.quality = q.value; savePrefs(); };
      const info = document.createElement('div');
      info.style.cssText = 'font-size:12px;opacity:.7;margin-top:6px';
      const upd = () => { if (!info.isConnected) return; const s = app.charImport.stats(); info.textContent = `Bonecos: ${s.models} · quadros em cache: ${s.frames} (${s.MB} MB) · média ${s.avgFrameMs} ms/quadro · montagem média ${s.avgLoadMs} ms · ${s.worker ? 'worker WebGL2' : s.local ? 'thread principal' : 'ainda não iniciado'}`; setTimeout(upd, 1000); };
      el.append(row('Qualidade (resolução máx. ' + QUALITY_MAX[prefs.quality] + ' px)', q), info);
      upd();
    },
  });
}
