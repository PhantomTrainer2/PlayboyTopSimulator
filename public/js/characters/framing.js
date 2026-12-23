// V8 P-PIPE (4.1a) — auto-enquadramento por receita. O quadro do personagem deixa de ser fixo (1,25 × 0,9 do corpo): cada receita (e,
// só quando precisa, cada animação) ganha um quadro que CABE o desenho nas 8 direções — o centauro (cauda, patas, mão da frente), a
// Vanguarda (ombreiras, mochila, armas) e poses largas (pular, esquivar, conjurar) não são mais cortados na borda.
//
// Regras que mantêm a mesa estável:
//  - A ESCALA NO MUNDO não muda: a malha do token cresce junto com o quadro (dollMedia.js troca a geometria) e os pés ficam no mesmo
//    ponto de ancoragem; o humano padrão continua do mesmo tamanho na tela. Só o recorte (e o tamanho da textura) acompanha o desenho.
//  - A extensão é medida na pose (juntas 3D + folgas por peça, projetadas nas 8 direções) de TODOS os quadros da animação — não por
//    quadro — e o quadro só cresce em degraus (largura de 0,1, altura de 0,05 do corpo): sem tremor entre quadros/direções.
//  - Piso = quadro padrão (BASE). Receita "comum" (sem armadura, arma longa, item nas costas, chapéu/cabelo volumoso, cavalo…) fica no
//    BASE nas animações comuns sem custo nenhum; as demais pedem a análise (alguns ms, uma vez por receita, em cache por chave).
//  - O quadro-base da receita cobre as animações comuns (andar, correr, falar, ataques…) para a textura não ser refeita a cada troca de
//    animação; só as poses fora do comum (pescar, cair, rolar…) pedem um quadro maior na hora.
//  - Só quem passa `auto: true` ao paintFrame usa isto (FrameService/worker, renderFrame, bestiário); criador/folhas/miniaturas mantêm
//    o quadro de antes, exatamente (eles posicionam sobreposições com FRAME.*).
import { solve, app, sc3, add3, sub3, lerp3 } from './rig.js';
import { frameData, ANIMS, resolveAnim } from './anims.js';
import { WEAPON_INFO, outfitById } from './catalog.js';
import { centaurPoints } from './paint/centaur.js';
import { CREATURE_DATA } from './creatures/spec.js'; // V9 (3.3): quadro por família de criatura

/** Interruptores (testes A/B): frame = enquadramento por receita; cel = acabamento cel-shading (painter.js / util.js); tokenShadow = sombra de contato no token em cena. */
export const PP = { frame: true, cel: true, tokenShadow: false };
if (typeof globalThis !== 'undefined' && globalThis.__ppOff) { PP.frame = false; PP.cel = false; }

/** Quadro padrão (unidades de altura do corpo): altura, largura e folga embaixo (cabe a sombra de contato). */
export const BASE = { u: 1.3, w: 1.0, g: 0.075 };
/** Quadro de antes da V8 (criador/folhas/miniaturas e comparação A/B). */
export const OLD = { u: 1.25, w: 0.9, g: 0.025 };

const STEP_W = 0.1, STEP_U = 0.05, STEP_G = 0.025, G_MAX = 0.8;
const specOf = (u, w, g) => ({ u, w, g, aspect: w / u, key: u.toFixed(2) + 'x' + w.toFixed(2) + 'g' + g.toFixed(3) });
export const BASE_SPEC = specOf(BASE.u, BASE.w, BASE.g);
export const OLD_SPEC = specOf(OLD.u, OLD.w, OLD.g);
// V9 (3.3): criaturas têm quadro fixo por família (o desenho cabe nele em todas as animações: y9_f3c_nucleo_folha)
const _creature = new Map();
function creatureSpec(family) {
  let s = _creature.get(family);
  if (!s) { const c = CREATURE_DATA[family].spec; _creature.set(family, s = specOf(c.u, c.w, c.g)); }
  return s;
}

const TH8 = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);
const CS = TH8.map(Math.cos), SN = TH8.map(Math.sin);

/** Animações cobertas pelo quadro-base da receita (as demais pedem quadro próprio só se passarem do base). */
const COMMON = ['idle', 'walk', 'run', 'sneak', 'crouch', 'crouch_walk', 'talk', 'sit', 'hurt', 'death', 'dead', 'attack_slash', 'attack_thrust', 'attack_overhead', 'shoot', 'cast', 'jump', 'fall', 'land', 'drunk', 'wave', 'point'];

// ---------------------------------------------------------------- tabelas por peça (medidas no desenho: x5_pp_items)
// [acima da cabeça/topo, raio extra] em unidades do corpo, em relação ao corpo nu (idle, 8 direções). Peça fora da tabela: padrão.
const ITEM_EXT = {
  hair: {
    bald: [0, 0], shaved: [0, 0], buzz: [0, 0], crew: [0.01, 0], messy: [0.01, 0.01], sidepart: [0.01, 0], slick: [0.01, 0], undercut: [0.05, 0.01],
    spiky: [0.05, 0.01], mohawk: [0.07, 0], fauxhawk: [0.05, 0], curly_short: [0.02, 0.02], afro: [0.05, 0], afro_puff: [0.08, 0], cornrows: [0, 0],
    pixie: [0.01, 0], mullet: [0.01, 0.01], bob: [0.02, 0.01], bob_side: [0.02, 0.01], shoulder: [0.02, 0.02], long: [0.01, 0.02],
    long_bangs: [0.02, 0.02], long_wavy: [0.01, 0.03], long_curly: [0.02, 0.08], very_long: [0.01, 0.01], club_spiky: [0.05, 0.02],
    club_curtain: [0.02, 0.01], club_wolf: [0.05, 0.02], emo: [0.02, 0.01], ponytail: [0.01, 0], ponytail_bangs: [0.01, 0], high_ponytail: [0.01, 0],
    bun: [0.02, 0], topknot: [0.06, 0], manbun: [0.03, 0], twinbuns: [0.04, 0], pigtails: [0.01, 0.02], braid: [0.01, 0], twinbraids: [0.01, 0],
    boxbraids: [0.01, 0.02], dreads_short: [0.01, 0.01], dreads: [0.02, 0.03], dreads_tied: [0.01, 0.01], hime: [0.01, 0.02], chonmage: [0.06, 0],
    samurai_long: [0.01, 0], cyber_undercut: [0.01, 0], textured: [0.01, 0.01], side_swept: [0.02, 0.01], medium_wavy: [0.02, 0.02],
    curly_medium: [0.02, 0.03], pompadour: [0.05, 0], receding_short: [0.01, 0], balding: [0.01, 0], afro_short: [0.05, 0], ponytail_low: [0.01, 0],
    half_up: [0.02, 0.02], long_layered: [0.01, 0.03], bob_wavy: [0.01, 0.01], wolf: [0.02, 0.02], bun_messy: [0.01, 0], curtain_short: [0.01, 0.01],
    low_bun: [0.01, 0], kid_bowl: [0.01, 0], side_braid: [0.01, 0],
  },
  hat: {
    cap: [0.01, 0.08], cap_back: [0.01, 0.02], beanie: [0.02, 0.03], fedora: [0.04, 0.05], cowboy: [0.06, 0.08], tophat: [0.12, 0.03],
    beret: [0.03, 0.01], bucket: [0.02, 0.04], straw: [0.02, 0.1], police_cap: [0.01, 0.08], wizard: [0.2, 0.06], witch: [0.23, 0.09],
    hood: [0.05, 0.03], bandana: [0.01, 0.01], headband: [0, 0], helmet_knight: [0.02, 0.01], helmet_open: [0.02, 0.02], helmet_viking: [0.09, 0.02],
    helmet_tactical: [0.02, 0.03], crown: [0, 0.01], tiara: [0, 0.01], hijab: [0.05, 0.02], turban: [0.03, 0.04], hood_beak: [0.05, 0.02],
    war_helmet: [0.02, 0.02], war_helmet_officer: [0.02, 0.02], panama: [0, 0.04], touca: [0.02, 0.03], led_headband: [0, 0.02],
    chef_hat: [0.12, 0.03], baker_hat: [0.02, 0.03], surgical_cap: [0.01, 0.03], head_bandage: [0, 0.03], kabuto: [0.09, 0.02], jingasa: [0.01, 0.08],
    hachimaki: [0, 0], vg_helm: [0.04, 0.03], sc_helm: [0.08, 0.02], rn_helm: [0.17, 0.02],
  },
  back: {
    cape: [0, 0], cloak_hood: [0, 0], backpack: [0, 0], quiver: [0, 0], wings: [0, 0.34], wings_demon: [0, 0.34], wings_fairy: [0, 0.18],
    power_pack: [0, 0.03], sashimono: [0.14, 0], vg_pack: [0, 0.06], sc_exhaust: [0.14, 0.02],
  },
  shoulders: {
    pauldrons: [0, 0.01], pauldrons_big: [0, 0.02], leather_pads: [0, 0], war_pauldrons: [0, 0.03], fur_mantle: [0, 0.01], sode: [0, 0.01],
    cyber_pads: [0, 0.01], vg_pauldrons: [0, 0.19], sc_pauldron: [0, 0.04], rn_pauldrons: [0, 0.04],
  },
  neck: {
    stethoscope: [0, 0], arm_sling: [0, 0], pendant: [0, 0], chain: [0, 0], amulet: [0, 0], choker: [0, 0], pearls: [0, 0], dogtags: [0, 0],
    cross: [0, 0], scarf: [0, 0], bowtie: [0, 0], tie: [0, 0], neckerchief: [0, 0], vg_emblem: [0, 0], sc_bolts: [0, 0], rn_runes: [0, 0],
  },
};
const DEF_EXT = { hair: [0.03, 0.02], hat: [0.08, 0.05], back: [0.06, 0.1], shoulders: [0.04, 0.1], neck: [0, 0.01] };
const itemExt = (slot, id) => (id && id !== 'none' ? (ITEM_EXT[slot][id] || DEF_EXT[slot]) : null);

// ---------------------------------------------------------------- medidas da receita (independem da animação)
const PAD = { head: 0.68, outline: 0.012, trunk: 0.02 };
// X9: folgas da calibragem V9 (cabeça/mão/pé/cabelo). As animações de horror (hx_*) pintam outras criaturas (quadro próprio OLD, fora da calibragem) e mantêm as folgas antigas.
const PAD_OLD = { head: 0.58, headTop: 0.02, hand: 0.01, toe: 0.02, sway: 0 };
const PAD_CAL = { head: PAD.head, headTop: 0.06, hand: 0.05, toe: 0.03, sway: 1 };

function recipeBulk(P) {
  const r = P.r, D = P.D;
  const acc = r.acc || {}, cl = r.clothes || {}, feat = r.feat || {};
  const wid = (o) => (o && o.id && o.id !== 'none' ? o.id : '');
  let armed = null; // empunhadura da receita (mesma regra de painter.armedKind, sem importá-lo)
  { const w = (r.weapons || []).find(x => x.mount === 'hand'); const k = w && WEAPON_INFO[w.type]?.kind; if (w) armed = k === 'gun' ? (['rifle', 'shotgun', 'smg', 'crossbow', 'heavycrossbow', 'plasma_rifle', 'grenade_launcher', 'fuzil_projeteis', 'plasma_pesado', 'lanca_chamas', 'rifle_longo'].includes(w.type) ? 'gun2' : 'gun') : k === 'bow' ? 'bow' : k === 'pole' ? 'pole' : 'blade'; }
  const hat = itemExt('hat', wid(acc.hat)), hair = itemExt('hair', r.hair?.style);
  // X9: cabelo que pende/balança (rabo, trança, longo, dreads...) passa do raio medido parado quando a cabeça se inclina (vomitar, levantar, tremer); só na análise, não conta para `plain`
  const hairSway = /pony|braid|pigtail|dread|hime|long|mullet|wolf/.test(r.hair?.style || '') ? 0.065 : 0.04;
  const head = [hat && hair && hair[0] > 0.04 ? hat[0] + hair[0] : Math.max(hat ? hat[0] : 0, hair ? hair[0] : 0), // V8: crista/penacho alto aparece por cima do capacete
     Math.max(hat ? hat[1] : 0, hair ? hair[1] : 0)]; // [topo, raio]
  const back = itemExt('back', wid(acc.back)), neck = itemExt('neck', wid(acc.neck));
  const shId = wid(cl.shoulders), shDef = shId ? outfitById('shoulders', shId) : null;
  const shExt = itemExt('shoulders', shId);
  const armorDef = wid(cl.armor) ? outfitById('armor', wid(cl.armor)) : null;
  const weapons = [];
  for (const w of r.weapons || []) { const i = WEAPON_INFO[w.type]; if (i) weapons.push({ type: w.type, mount: w.mount, len: i.len, kind: i.kind }); }
  const hornUp = feat.horns && feat.horns !== 'none' ? 0.09 : 0;
  const tail = feat.tail && feat.tail !== 'none' && feat.legs !== 'horse';
  return {
    smoke: wid(acc.back) === 'sc_exhaust' ? 0.38 : 0,
    pack: wid(acc.back) === 'vg_pack' || wid(acc.back) === 'sc_exhaust' ? Math.max(0.9, (r.body?.height || 1.76) / 1.76) : 0, packId: wid(acc.back), // X9: mochila-reator / escapamentos (paint/war.js drawFactionBack): escala do corpo
    head, hairSway, back, neck, shExt, shSize: shDef?.g?.size || 1, shId, loose: armorDef?.g?.loose || 0, weapons, armed, hornUp, tail, ears: feat.ears && feat.ears !== 'none' ? 0.03 : 0,
    horse: feat.legs === 'horse', hm: D.hm,
    // receita comum = nenhum volume extra: o quadro-base é o padrão sem análise
    plain: feat.legs !== 'horse' && !shId && !(back && back[1] > 0.06) && !weapons.some(w => w.kind === 'shield' || w.len > 0.5 || w.mount === 'offhand') && !(armorDef?.g?.loose > 0.5) && D.hm < 2.0 && !hornUp && !tail &&
      !(head[0] > 0.06 || head[1] > 0.045),
  };
}

// V9: haste em repouso (mesma condição de gear.poleRest)
const poleAtRest = (A, w, anim) => w.kind === 'pole' && !A.blade && !/attack|atk_|gk_|gkv_|hs_|war_|shoot|cast|throw|dea[dt]|fall|lie|sleep|land|get_up|flip/.test(anim);

// direção da arma na mão (mesma regra de gear.handHeld/offHand; V9: haste fora de golpe = gear.poleRest, diagonal para a frente)
function heldDir(A, w, J, grip, anim) {
  const kind = w.kind;
  if (poleAtRest(A, w, anim)) {
    const up = Math.max(0, Math.min(0.9, (1.17 - grip[1]) / (w.len * 1.14)));
    return add3(sc3(app(J.levels[3].R, [0, 0, 1]), Math.sqrt(1 - up * up)), [0, up, 0]);
  }
  let d = A.blade ? A.blade.slice() : app(A.Rw, kind === 'gun' ? [0, -0.15, 1] : kind === 'pole' ? [0, -1, 0.15] : [0, -0.35, 1]);
  if (kind === 'pole' && !A.blade) d = sc3(d, -1);
  return sc3(d, 1 / (Math.hypot(d[0], d[1], d[2]) || 1));
}

/**
 * Extensão do desenho de UMA animação: { half (meia-largura máx. nas 8 direções), top (altura máx. acima do pé), bot (mais baixo que o pé, ≤ 0) }.
 * Amostra até 8 quadros e as empunhaduras possíveis (a da receita e sem arma; nas animações de combate também as outras).
 */
export function animExtent(P, name, maxN = 8, restTip = 1) {
  const D = P.D, B = P.bulk || (P.bulk = recipeBulk(P));
  const def = ANIMS[resolveAnim(name)];
  const out = { half: 0, top: 0, bot: 0 };
  if (!def) return out;
  const n = def.frames, ns = Math.min(n, maxN);
  const armedList = [null];
  if (B.armed) armedList.push(B.armed);
  if (/attack|atk_|gk_|shoot|cast|aim/.test(name)) for (const k of ['blade', 'gun2']) if (!armedList.includes(k)) armedList.push(k);
  const pts = [];
  const K = name.startsWith('hx_') ? PAD_OLD : PAD_CAL;
  const add = (p, pad) => { pts.push(p[0], p[1], p[2], pad); };
  const o = out;
  const hair = B.head;
  for (const armed of armedList) {
    for (let s = 0; s < ns; s++) {
      const fr = def.loop ? Math.floor(s * n / ns) : (ns === 1 ? 0 : Math.round(s * (n - 1) / (ns - 1)));
      const fd = frameData(name, fr, { armed, D });
      const J = solve(D, fd.pose);
      pts.length = 0;
      // cabeça (chapéu/cabelo/chifres/orelhas) e pescoço
      add(J.head, Math.max(D.headH, D.headW) * K.head + hair[1] + B.hairSway * K.sway + B.ears + PAD.outline);
      { // V8: o topo (cabelo/chapéu/chifres) segue o eixo da cabeça (pescoço → cabeça), não a vertical do mundo
        const ax = sub3(J.head, J.neckTop), an = Math.hypot(ax[0], ax[1], ax[2]) || 1, hu = D.headH * 0.5 + Math.max(hair[0], B.hornUp);
        add([J.head[0] + ax[0] / an * hu, J.head[1] + ax[1] / an * hu, J.head[2] + ax[2] / an * hu], K.headTop);
        add([J.head[0], J.head[1] + hu, J.head[2]], K.headTop);
      }
      add(J.neckTop, D.neckW * 0.8);
      for (let i = 0; i < J.levels.length; i++) { const L = J.levels[i]; add(L.c, L.hw + PAD.trunk + PAD.outline + B.loose * 0.012 + (B.back && i >= 2 && i <= 6 ? B.back[1] : 0)); }
      if (B.back) { // V8: a mochila/escapamento sobe pelo eixo do tronco (pelve → pescoço) e para trás
        const L = J.levels[1], ax = sub3(J.neckTop, J.P0), an = Math.hypot(ax[0], ax[1], ax[2]) || 1;
        add([L.c[0] + ax[0] / an * B.back[0], L.c[1] + ax[1] / an * B.back[0], L.c[2] + ax[2] / an * B.back[0]], 0.03 + B.back[1] * 0.5);
        add([L.c[0], L.c[1] + B.back[0], L.c[2]], 0.03);
        if (B.smoke) add([L.c[0] + ax[0] / an * B.back[0], J.neckTop[1] + B.smoke, L.c[2] + ax[2] / an * B.back[0]], 0.04); // fumaça sobe na vertical do mundo
      }
      if (B.pack) { // X9: peças presas ao nível 3 por trás (paint/war.js drawFactionBack): dobrando o tronco sobem/avançam além do eixo do tronco
        const L3 = J.levels[3], k = B.pack, c0 = add3(L3.c, app(L3.R, [0, -0.02, -(L3.zb + 0.07 * k)]));
        for (const sd of [-1, 1]) {
          if (B.packId === 'vg_pack') { // reator: caixa 0,3×0,34 + dois exaustores esféricos em cima
            add(add3(c0, app(L3.R, [sd * 0.1 * k, 0.2 * k, -0.01 * k])), 0.06 * k + PAD.outline);
            add(add3(c0, app(L3.R, [sd * 0.15 * k, -0.17 * k, 0.07 * k])), 0.02 + PAD.outline);
          } else { // escapamento: boca em (±0,13; 0,24) e fumaça sobe na VERTICAL DO MUNDO (~0,2 acima da boca)
            const m = add3(c0, app(L3.R, [sd * 0.13 * k, 0.24 * k, -0.03 * k]));
            add(m, 0.03 * k + PAD.outline);
            add([m[0], m[1] + 0.2 * k, m[2]], 0.05 * k);
          }
        }
      }
      add(J.P0, D.HW * 1.1 + PAD.trunk);
      if (B.loose > 0.5) add([J.P0[0], J.P0[1] - 0.28, J.P0[2]], D.HW * 1.3 + PAD.trunk); // V8: túnica longa: a barra pende ~0,28 corpo abaixo do quadril (agachado/encolhido passa do chão)
      for (const A of [J.armL, J.armR]) {
        add(A.S, D.armW * 1.4 + PAD.outline + (B.shId ? Math.max(B.shExt ? B.shExt[1] : 0, D.armW * 1.1 * B.shSize + 0.01 * B.shSize - D.armW * 0.4) + 0.04 * B.shSize : 0)); // X9: +0,04·escala (a ombreira passa da calibragem por ~0,06 na vista de frente)
        add(A.E, D.armW * 1.25 + PAD.outline + (B.shId ? D.armW * 0.5 * B.shSize : 0));
        add(A.W, D.foreW * 1.2 + PAD.outline);
        add(A.T, D.hand * 0.75 + PAD.outline + K.hand);
      }
      for (const Lg of [J.legL, J.legR]) {
        add(Lg.H, D.thighW * 0.95);
        add(Lg.K, D.kneeW * 1.3 + PAD.outline);
        add(Lg.A, D.ankleW * 1.4 + PAD.outline);
        add(Lg.toe, D.footW * 1.1 + K.toe + PAD.outline);
        add(Lg.heel, D.footW + 0.012 + PAD.outline);
      }
      // armas: na mão direita/esquerda (sempre desenhadas), escudo, e as montadas nas costas/cintura
      for (const w of B.weapons) {
        if (w.mount === 'hand' || w.mount === 'offhand') {
          const A = w.mount === 'hand' ? J.armR : J.armL;
          const grip = lerp3(A.W, A.T, 0.45);
          if (w.kind === 'shield') { add(grip, w.len * 0.85 + 0.03); add(add3(grip, [0, 0, 0.12]), w.len * 0.7); continue; }
          const dir = heldDir(A, w, J, grip, fd.name);
          const rest = poleAtRest(A, w, fd.name);
          add(add3(grip, sc3(dir, w.len * (rest ? restTip : 1) + 0.04)), 0.035);
          add(add3(grip, sc3(dir, -0.1)), 0.03);
          if (rest) add(add3(grip, sc3(dir, -w.len * 0.35)), 0.03); // V9: o conto passa atrás da mão
          if (A.gripBack) add(add3(grip, sc3(dir, -(A.gripBack + 0.05))), 0.03);
        } else if (w.mount === 'back') {
          const L3 = J.levels[3];
          const c = add3(L3.c, app(L3.R, [0, 0, -(L3.zb + 0.03)]));
          add(c, w.len * 0.95 + 0.03);
        } else {
          const L8 = J.levels[8];
          add(add3(L8.c, app(L8.R, [-(L8.hw + 0.02), 0, 0.01])), w.len + 0.04);
        }
      }
      if (/^fish/.test(name)) { const A = J.armR; add(add3(A.W, [0, 0.55, 0]), 0.03); add(add3(A.W, [0, 0.35, 0]), 0.62); } // V8: vara de pescar (ponta sobe/projeta ~0,5)
      if (B.tail) add(add3(J.P0, app(J.Rp, [0, -0.06, -0.38])), 0.07);
      if (B.horse) { // centauro: corpo equino (barril, patas, cauda) na pose desta animação/fase
        const c = centaurPoints(J, D, fd.pose, fd.name, fd.t);
        for (const p of c.body) add(p, 0.03 + PAD.outline);
        for (const p of c.xbb) add(p, 0.065);
        for (const p of c.tail) add(p, 0.07);
      }
      for (let i = 0; i < pts.length; i += 4) {
        const x = pts[i], y = pts[i + 1], z = pts[i + 2], pad = pts[i + 3];
        for (let d = 0; d < 8; d++) { const h = Math.abs(x * CS[d] - z * SN[d]) + pad; if (h > o.half) o.half = h; }
        if (y + pad > o.top) o.top = y + pad;
        if (y - pad < o.bot) o.bot = y - pad;
      }
    }
  }
  return out;
}

const BASE_N = +(globalThis.__ppBaseN || 8); // V8: amostras por animação na análise do quadro-base (custo ~ proporcional)
const up = (v, st) => Math.ceil(v / st - 1e-6) * st;

/** Quadro que cabe uma extensão (quantizado) com o piso BASE. */
export function specFromExtent(e, floor = BASE_SPEC) {
  const w = Math.max(floor.w, up(2 * e.half + 0.06, STEP_W));
  const g = Math.min(G_MAX, Math.max(floor.g, up(-e.bot + 0.012, STEP_G))); // o que passa do pé fica sob o piso: a folga não cresce sem limite
  const u = Math.max(floor.u, up(e.top + g + 0.04, STEP_U));
  return specOf(+u.toFixed(3), +w.toFixed(3), +g.toFixed(3));
}
/** Animação fora do conjunto comum: folga extra (cada uma é rara; o custo de um quadro um pouco maior é desprezível). */
const padExt = (e, d) => ({ half: e.half + d, top: e.top + d, bot: e.bot - d });
const maxSpec = (a, b) => (a.key === b.key ? a : specOf(Math.max(a.u, b.u), Math.max(a.w, b.w), Math.max(a.g, b.g)));

const _F = new Map(); // chave da receita → { base, anim: Map } (independe do LRU de painter.prepare)

/**
 * Quadro (altura u, largura w, folga g — unidades do corpo) de uma receita preparada (painter.prepare) numa animação.
 * Monstro de terror e interruptor desligado: quadro de antes (OLD). Receita comum: BASE nas animações comuns, sem análise.
 */
export function frameSpec(P, anim) {
  if (P?.r?.creature) return creatureSpec(P.r.creature); // V9 (3.3)
  if (!P || !PP.frame || P.r?.horror) return OLD_SPEC;
  const name = resolveAnim(anim || 'idle');
  let F = _F.get(P.key);
  if (!F) { F = { base: null, anim: new Map() }; if (_F.size > 600) _F.delete(_F.keys().next().value); _F.set(P.key, F); }
  let s = F.anim.get(name);
  if (s) return s;
  const B = P.bulk || (P.bulk = recipeBulk(P));
  if (!F.base) {
    if (B.plain) F.base = BASE_SPEC;
    else {
      let e = { half: 0, top: 0, bot: 0 };
      for (const a of COMMON) if (ANIMS[a]) { const x = animExtent(P, a, BASE_N); e = { half: Math.max(e.half, x.half), top: Math.max(e.top, x.top), bot: Math.min(e.bot, x.bot) }; }
      F.base = specFromExtent(e);
    }
  }
  s = COMMON.includes(name) ? F.base : maxSpec(F.base, specFromExtent(padExt(animExtent(P, name, 16), 0.03)));
  F.anim.set(name, s);
  return s;
}

/**
 * Quadro só da pose parada (idle) — para artes de UM quadro (bestiário): sem a folga das animações de ataque/pulo que o quadro-base cobre.
 * Interruptor desligado e criatura de horror: quadro de antes.
 */
export function idleSpec(P) {
  if (P?.r?.creature) return creatureSpec(P.r.creature); // V9 (3.3)
  if (!P || !PP.frame || P.r?.horror) return OLD_SPEC;
  let F = _F.get(P.key);
  if (!F) { F = { base: null, anim: new Map() }; if (_F.size > 600) _F.delete(_F.keys().next().value); _F.set(P.key, F); }
  if (F.idle) return F.idle;
  const B = P.bulk || (P.bulk = recipeBulk(P));
  F.idle = B.plain ? BASE_SPEC : specFromExtent(padExt(animExtent(P, 'idle', 8, 1.14), 0.03)); // V9: em repouso a ponta da haste vai até ~1,14·len
  return F.idle;
}

/** Transformação (k px por unidade, ox, oy) que ajusta o quadro `spec` num canvas W×H (pés centrados, folga embaixo). */
export function frameTransform(spec, W, H) {
  const k = Math.min(H / spec.u, W / spec.w);
  return { k, ox: W / 2, oy: H - spec.g * k };
}
