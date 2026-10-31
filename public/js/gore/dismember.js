// V5 (pacote R, pedido 96) — o mestre desmembra qualquer parte de qualquer token pelo botão direito, escolhendo o
// atacante (monstro/NPC com arma branca, garras ou o que corta): o atacante avança até o alvo, golpeia, o membro voa
// (pacote E: recorte da imagem + física + toco jorrando), o sangue corre no sentido do corte e a vítima reage conforme a
// parte — braço/mão: grito e recuo; perna: desaba; cabeça: o corpo fica de pé um instante jorrando e cai morto.
// Tudo pelos caminhos já sincronizados (mover token, fx de golpe, 'gore.limb' forçado do mestre, sangue).
import * as THREE from 'three';
import { h, openWindow, closeWindow, buildForm } from '../ui/dom.js';
import { PART_LABEL, PART_ICON, SEVER } from './config.js';
import { sideVector } from './spray.js';
import { LIMBS, limbCovered } from '../destruction/rules.js';
import { playTokenAnimation, animDuration, CONTACT } from '../engine/tokenAnimator.js';
import { tokenWeapon, killTarget } from '../engine/actionMode.js';
import { inkOf } from '../engine/weapons.js';
import { playGush } from './sounds.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const CUTTERS = /cortante|sangue/;

/** Arma do token serve para cortar? (lâmina; sem arma = garras/dentes naturais) */
export function cutterOf(app, e) {
  const def = tokenWeapon(app, e);
  if (!def) return { ok: true, label: 'garras / dentes', claws: true, def: null };
  const cut = def.kind === 'melee' && CUTTERS.test(def.damageType || '');
  return { ok: cut, label: def.name, claws: false, def };
}

export function installDismember(app) {
  const st = app.store;
  const sid = () => st.viewSceneId;
  app.gore = app.gore || {};

  // jorro contínuo do toco (todos os clientes)
  app.registerFx('gore.gush', fx => {
    const v = app.scenes.view(fx.id);
    if (!v || app.settings?.destrHideBlood) return;
    const hgt = v.e.size?.[1] ?? 1.7;
    let left = fx.dur || 1.5, t = 0;
    playGush(app, v.displayPos.toArray(), fx.n || 1);
    const o = new THREE.Vector3(), d = new THREE.Vector3();
    const hook = dt => {
      left -= dt; t += dt;
      if (t > 0.1) {
        t = 0;
        o.set(v.displayPos.x, v.displayPos.y + hgt * (fx.at ?? 0.85), v.displayPos.z);
        app.gore?.spurt?.(o, d.set((Math.random() - 0.5) * 0.6, 1.3, (Math.random() - 0.5) * 0.6).normalize(), 0.45 * (fx.n || 1));
      }
      if (left <= 0) { const i = app.frameHooks.indexOf(hook); if (i >= 0) app.frameHooks.splice(i, 1); }
    };
    app.frameHooks.push(hook);
  });

  /** Executa: atacante golpeia `part` do alvo. */
  async function strike(attackerId, targetId, part, { style = '' } = {}) {
    if (!st.isGM) return app.toast('Só o mestre desmembra pelo menu.', 'error');
    const av = app.scenes.view(attackerId), tv = app.scenes.view(targetId);
    if (!av || !tv) return;
    const T = SEVER[part] || SEVER.armR;
    const reach = 1.25;
    let dir = new THREE.Vector3(tv.displayPos.x - av.displayPos.x, 0, tv.displayPos.z - av.displayPos.z);
    let dist = dir.length();
    if (dist < 1e-3) dir.set(1, 0, 0); else dir.normalize();
    const rT = Math.max(0.3, (tv.e.size?.[0] ?? 1) * 0.3);
    // investida até ficar ao alcance
    if (dist - rT > reach) {
      const stop = tv.displayPos.clone().addScaledVector(dir, -(rT + 0.75));
      const from = av.displayPos.toArray();
      let to = [stop.x, app.scenes.surfaceHeightAt?.(stop.x, stop.z, from[1] + 0.6, attackerId) ?? from[1], stop.z];
      try { to = app.physics.constrain(av.e, from, to).pos || to; } catch { /* sem física */ }
      try { await st.moveToken(attackerId, to.map(n => +n.toFixed(3)), Math.atan2(dir.z, dir.x)); } catch (err) { app.toast(err.message, 'error'); return; }
      await sleep(Math.min(1200, 260 + dist * 120));
    }
    const f = Math.atan2(tv.displayPos.z - av.displayPos.z, tv.displayPos.x - av.displayPos.x);
    st.updateEntity(attackerId, { facing: +f.toFixed(3) }).catch(() => { });
    dir = new THREE.Vector3(Math.cos(f), 0, Math.sin(f));
    const cut = cutterOf(app, av.e);
    const anim = style === 'overhead' ? 'attack-overhead' : style === 'thrust' ? 'attack-thrust' : T.a;
    const dur = animDuration(anim);
    playTokenAnimation(app, attackerId, anim, { targetId });
    app.playFx({ type: 'weapon', act: 'swing', tokenId: attackerId, style: anim === 'attack-overhead' ? 'overhead' : anim === 'attack-thrust' ? 'thrust' : 'slash', dur, sound: cut.def?.fx?.sound || (cut.claws ? 'whoosh' : 'sword'), trail: cut.claws ? '#ff9a9a' : cut.def?.fx?.trail || '#ffffff', ink: inkOf(cut.def), targetPoint: tv.displayPos.clone().add(new THREE.Vector3(0, (tv.e.size?.[1] ?? 1.7) * T.at, 0)).toArray(), contact: CONTACT[anim] * dur });
    await sleep(CONTACT[anim] * dur * 1000);
    const from = av.displayPos.toArray();
    const hgt = tv.e.size?.[1] ?? 1.7;
    const pt = [tv.displayPos.x, tv.displayPos.y + hgt * T.at, tv.displayPos.z];
    app.gore?.noteHit?.(targetId, from, true);
    try { await app.socket.request('gore.limb', { sceneId: sid(), tokenId: targetId, limbs: [part], from, force: true, power: 1.35 }); }
    catch (err) { app.toast(err.message, 'error'); return; }
    const cv = sideVector({ x: dir.x, z: dir.z }, T.cut);
    app.blood?.hit?.(targetId, { from, point: pt, type: 'cortante', amount: part === 'head' ? 2.2 : 1.6, cut: [cv.x, cv.z] });
    app.playFx({ type: 'gore.gush', id: targetId, at: part === 'head' ? 0.86 : T.at, dur: part === 'head' ? 1.6 : part.startsWith('hand') ? 0.8 : 1.2, n: part === 'head' ? 1.3 : 0.8 });
    // reação da vítima
    if (T.react === 'die') {
      await sleep(1300);
      await killTarget(app, targetId, av.e.name);
    } else if (T.react === 'fall') {
      playTokenAnimation(app, targetId, 'hit-heavy', { targetId: attackerId, color: '#ff2a2a' });
      await sleep(420);
      const x = st.entity(targetId);
      if (x && !app.scenes.isDead(x)) await st.updateEntity(targetId, { pose: 'lie', furniture: null, anim: { name: 'lie', t: Date.now() }, expression: 'pain' }).catch(() => { });
    } else {
      playTokenAnimation(app, targetId, 'hit-heavy', { targetId: attackerId, color: '#ff2a2a' });
      st.updateEntity(targetId, { expression: 'pain' }).catch(() => { });
      setTimeout(() => { const x = st.entity(targetId); if (x?.expression === 'pain' && !app.scenes.isDead(x)) st.updateEntity(targetId, { expression: null }).catch(() => { }); }, 4500);
    }
    app.postChat?.({ type: 'system', text: `🪓 **${av.e.name || 'Atacante'}** arrancou ${PART_LABEL[part].toLowerCase()} de **${tv.e.name || 'alvo'}**${cut.claws ? ' com as garras' : cut.def ? ` com ${cut.def.name}` : ''}.` })?.catch?.(() => { });
    return true;
  }

  function dialog(targetId) {
    const t = st.entity(targetId);
    if (!t) return;
    const tv = app.scenes.view(targetId);
    const parts = LIMBS.filter(l => !t.limbs?.[l] && !limbCovered(t.limbs, l) && (l !== 'head' || true));
    if (!parts.length) return app.toast('Não sobrou nada para arrancar.', 'info');
    const dist = v => (tv ? v.displayPos.distanceTo(tv.displayPos) : 0);
    const cands = app.scenes.tokens().filter(v => v.e.id !== targetId && v.root.visible && !app.scenes.isDead(v.e)).sort((a, b) => dist(a) - dist(b));
    if (!cands.length) return app.toast('Nenhum atacante na cena (crie um monstro ou NPC).', 'error');
    const opt = v => { const c = cutterOf(app, v.e); return [v.e.id, `${c.ok ? (c.claws ? '🐾' : '🗡️') : '🔨'} ${v.e.name || 'Token'} — ${c.label}${c.ok ? '' : ' (não corta: vira golpe bruto)'} · ${dist(v).toFixed(1)} m`]; };
    const sel = app.interaction.selectedEntities?.().find(e => e.kind === 'token' && e.id !== targetId);
    const firstCut = cands.find(v => cutterOf(app, v.e).ok);
    const o = { part: parts.includes('armR') ? 'armR' : parts[0], attacker: sel?.id || firstCut?.e.id || cands[0].e.id, style: '' };
    const form = buildForm(o, [
      { path: 'part', label: 'Parte do corpo', type: 'select', options: parts.map(l => [l, `${PART_ICON[l] || '🦴'} ${PART_LABEL[l]}`]) },
      { path: 'attacker', label: 'Quem executa (monstro / NPC)', type: 'select', options: cands.slice(0, 40).map(opt) },
      { path: 'style', label: 'Golpe', type: 'select', options: [['', 'Automático (pela parte)'], ['slash', '🗡️ Lateral'], ['overhead', '🪓 De cima'], ['thrust', '🤺 Estocada']] },
    ], (p, v) => { o[p] = v; });
    const wid = 'gore-dismember-' + targetId;
    openWindow(wid, {
      title: `🪓 Desmembrar — ${t.name || 'token'}`, width: 400,
      content: h('div', form,
        h('div.hint', 'O atacante avança, golpeia e a parte voa (com o toco jorrando). Perna: o alvo desaba. Cabeça: o corpo fica de pé um instante e cai morto. Funciona em qualquer token (o desmembramento automático em combate continua sendo ligado por token).'),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '8px' } },
          h('button', { onclick: () => closeWindow(wid) }, 'Cancelar'),
          h('button.primary', { 'data-qa': 'gore-go', onclick: () => { closeWindow(wid); strike(o.attacker, targetId, o.part, { style: o.style }); } }, '🪓 Executar'))),
    });
  }

  app.gore.dismemberDialog = dialog;
  app.gore.strike = strike;
  return { strike, dialog };
}
