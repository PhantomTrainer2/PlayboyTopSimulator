// V7 (X3, 42): oficina mecânica tradicional — 🏠 estabelecimento 'garage'. Galpão com porta de garagem, elevador de
// carro (plataforma), armários de ferramenta, caixas empilhadas e dois mecânicos NPC (role 'mechanic', uniforme de
// serviceOutfits.js: camisa azul, calça cargo e boné). O carro em reparo ainda não aparece (sem entidade própria). Os mecânicos consertam o veículo do jogador por veh.maint.hire (pago).
// Só dados (sem THREE): usa assemble/Builder/createEntity, como as outras lojas. garageKind(cyber) é reaproveitado
// pela garagem cyberpunk (build/cyberGarage.js).
import { makeRng, bySize, Builder, r3 } from '../engine/generators.js';
import { assemble, registerEstablishment } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { serviceMedia } from '../characters/serviceOutfits.js';

const TITLES = ['Oficina do Zé', 'Auto Center Dourado', 'Mecânica Ponte Velha', 'Oficina Rápida Sul', 'Oficina Central'];

/** Gerador de oficina. cyber = true troca o letreiro, a luz e os NPCs (ver build/cyberGarage.js). */
export function garageKind({ cyber = false } = {}) {
  return (o, R) => {
    const W = bySize(o, [14, 17, 20]), D = bySize(o, [14, 17, 20]);
    const title = cyber ? R.pick(['Garagem Cromo Neon', 'Ponto Zero Motors', 'Chrome & Circuito']) : R.pick(TITLES);
    const rooms = [{ x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2, type: 'stockroom', storefront: true }];
    const base = assemble({ ...o, style: 'modern' }, R, {
      W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 3.6 }, title, shopName: title, signColor: cyber ? '#00e5ff' : '#ffd23f',
    }, { title });
    const B = new Builder({});
    B.ents = base.entities;
    const hx = W / 2 - 1.8, hz = -D / 2 + 1.6; // canto do fundo (bancadas e armários)
    // elevador de carro: plataforma de concreto no centro da oficina (o carro sobe sobre ela)
    B.prop('floor', 0, 0.02, 0, 0, { name: 'Elevador de carro', collider: 'none', surface: 'stone', params: { w: 2.4, d: 5, thickness: 0.14, material: 'concrete', color: cyber ? '#3c4150' : '#7d848d' } });
    // bancadas e ferramentas
    B.item('tool-cabinet', -hx, 0, hz, 0, {});
    B.item('tool-cabinet', -hx + 1.2, 0, hz, 0, {});
    B.item('crate-wood', hx, 0, hz, 0, {});
    B.item('crate-wood', hx - 0.9, 0, hz, 0, {});
    B.item('crate-wood', hx, 0, hz + 0.9, 0, {});
    B.item('crate-wood', -hx, 0, -hz - 0.4, 0, {});
    if (cyber) {
      // diagnóstico holográfico e letreiro de neon (só props que já existem)
      B.item('hologram', 0, 1.8, -2.4, 0, {});
      B.item('neon-anim', -W / 2 + 0.6, 2.4, 0, 0, {});
    }
    // dois mecânicos NPC: um em cada lado do elevador, de frente para a porta
    const R2 = makeRng(`garage-${o.seed ?? 1}-${title}`);
    const mech = (x, z, name) => {
      const seed = Math.floor(R2.next() * 1e9);
      B.push(createEntity('token', {
        name, position: [r3(x), 0.02, r3(z)], facing: r3(Math.PI / 2), disposition: 'neutral', level: 0,
        npc: { role: 'mechanic', seed, ...(cyber ? { era: 'cyberpunk' } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
        ...(cyber ? {} : { media: serviceMedia('mechanic', seed, name) }),
      }));
    };
    const names = cyber ? ['Bolt', 'Nyx'] : ['Seu Antônio', 'Dona Lúcia', 'Tiãozinho'];
    mech(-1.6, 0.6, names[0]);
    mech(1.6, -0.6, names[1]);
    if (!cyber) B.note?.(0, -D / 2 + 0.6, { name: 'Oficina', title, text: 'Cheiro de óleo e borracha. Chegue perto de um mecânico com o seu token e clique no carro (ou no motor, com o capô aberto) para contratar o conserto.', icon: '🔧', hidden: false });
    if (cyber) base.scene = { ...base.scene, environment: { sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.55, fog: { enabled: true, color: '#1b2236', density: 0.014, height: 5, falloff: 0.25, noise: 0.5 } } };
    return base;
  };
}

registerEstablishment({
  id: 'garage', label: 'Oficina mecânica', icon: '🔧',
  desc: 'Galpão com porta de garagem, elevador de carro, armários de ferramenta, caixas empilhadas e dois mecânicos',
  fn: garageKind(), modernOnly: true,
});
