// V9 (3.3): controlador das criaturas (monstros que não são gente). É o DollController — mesmas 8 direções, cache, workers, fila,
// nitidez e texturas divididas — com as animações cr_*, o quadro da família e sem o que é de gente (arma, roupa, lanterna, gestos).
import * as THREE from 'three';
import { DollController, retimeShot, prefs, QUALITY_MAX } from './dollMedia.js';
import { LODS } from './frames.js';
import { ANIMS } from './anims.js';
import { FRAME, limbsKey } from './painter.js';
import { CREATURE_DATA, creatureAnimFor } from './creatures/spec.js';

const LOD_MID = LODS[2], LOD_BIG = LODS[3]; // 448 px para a multidão; 768 px só para as BIG_MAX primeiras que pedem (memória dos quadros)
const BIG_MAX = 4, _big = new Set();
const _v = new THREE.Vector3();

export class CreatureController extends DollController {
  /** Sem mão que segura arma: handAnchor, o rastro da lâmina e o TokenAnimator testam a existência do método. */
  handLocal = null;
  /** O corpo pintado faz o golpe: o TokenAnimator não gira nem inclina o plano. */
  paintedBody = true;

  get isDoll() { return false; } // conversar, gestos de necessidade etc. não chamam animação humana
  handlesPose(p) { return p === 'dead'; }

  get creature() { return CREATURE_DATA[this.base.creature]; }
  get deadDir() { return this.creature.spec.deadDir; }
  /** Medida de referência da malha: a largura salva no token é a do desenho antigo (dragão 1,5 × altura) e deformaria o novo. */
  nominal() { const h = this.view.e.size?.[1] || 2.2; return [h * 0.72, h]; }

  _refreshRecipe() {
    this.recipe = this.base;
    this.rk = this.svc.register(this.recipe);
    this.prep = this.svc.prep(this.rk);
    this.armed = null; this.armedJob = null; this.noWeapons = false; this.weaponCat = 'unarmed';
    this.flash = ''; this.flashHand = null;
    this.limbs = limbsKey(this.view.e.limbs); // o pintor da criatura desenha a perda
    this.flags = '-' + (this.limbs ? '|L' + this.limbs : '');
    this.offsets.clear();
    this.dirty = false;
    this.drawnKey = '';
  }

  _offsets() { return this._off || (this._off = { seat: 0, anchor: 0, top: this.creature.spec.top }); }

  _chooseAnim(dt) {
    const v = this.view, down = this.app.arms?.animator?.state?.get?.(v.e.id)?.down?.target === 1;
    // a morte vem antes do boneco: o ramo de morto dele só conhece 'death'/'dead'
    if (v.animState === 'death' || v.e.pose === 'dead' || down) {
      this.air = null; this.local = null;
      const d = ANIMS.cr_death, dying = this.curAnim === 'cr_death';
      if (this.curAnim === 'cr_dead' || !this.everDrawn || (dying && this.clock >= d.frames / d.fps)) return { anim: 'cr_dead', down };
      return { anim: 'cr_death', down };
    }
    const h = super._chooseAnim(dt), to = creatureAnimFor(h.anim);
    return { ...h, anim: to, t: h.t == null || ANIMS[to].loop ? undefined : retimeShot(h.anim, to, h.t) };
  }

  tick(view, dt, t, camera) {
    super.tick(view, dt, t, camera);
    // membro perdido: o desenho já vem sem ele; o recorte genérico de destruction/wounds.js (feito para arte de uma vista só) é desligado
    const u = view.mesh?.material?.userData?.cutOnU;
    if (u && u.value) u.value = 0;
  }

  /** O corpo é mais largo que alto (cauda, asas): a folga do "está na tela" acompanha o quadro da família. */
  _onScreen(view, camera) {
    if (!view.root.visible || !camera.isPerspectiveCamera) return view.root.visible;
    const sp = this.creature.spec, h = view.e.size?.[1] || 2.2, r = Math.max(1, h * Math.max(0.75, sp.w / FRAME.units / 2 + 0.2)), p = view.displayPos;
    _v.set(p.x, p.y + h / 2, p.z).applyMatrix4(camera.matrixWorldInverse);
    const z = -_v.z;
    if (z < -r) return false;
    const tv = Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1), th = tv * camera.aspect;
    return Math.abs(_v.x) <= Math.max(0, z) * th + r * Math.sqrt(1 + th * th) && Math.abs(_v.y) <= Math.max(0, z) * tv + r * Math.sqrt(1 + tv * tv);
  }

  /** Como a do boneco (mesma conta de px e histerese de descida), mas sem o nível de 1152 px e com vagas próprias para 768. */
  _chooseLod(view, camera, dt) {
    const h = (view.e.size?.[1] || 2.2) * (this.spec.u / FRAME.units);
    const vh = (this.app.engine?.renderer?.domElement?.height || 900) * (this.app.engine?.nextRatio || 1);
    let px;
    if (camera.isPerspectiveCamera) px = h / (2 * Math.max(0.3, camera.position.distanceTo(view.displayPos)) * Math.tan(camera.fov * Math.PI / 360)) * vh;
    else px = h * (camera.zoom || 1) * vh / Math.max(0.01, camera.top - camera.bottom);
    this.px = px;
    let want = Math.min(LODS.find(L => L >= px * 1.05) || LOD_BIG, LOD_BIG, QUALITY_MAX[prefs.quality] || LOD_BIG);
    if (want > LOD_MID && (_big.has(this) || _big.size < BIG_MAX) && this._onScreen(view, camera)) _big.add(this);
    else { _big.delete(this); want = Math.min(want, LOD_MID); }
    if (want > this.lod) return want; // sobe na hora
    if (want < this.lod) {
      if (this.lodWant !== want) { this.lodWant = want; this.lodT = 0; }
      this.lodT += dt;
      if (this.lodT > 0.8) return want; // desce com atraso (evita pisca-pisca)
    } else this.lodT = 0;
    return this.lod;
  }

  /** Acima de 448 px cada uma usa o próprio canvas: o POOL guarda o quadro inteiro (um dragão a 768 px = 4 MB por quadro). */
  _draw(e, flip) {
    if (this.lod <= LOD_MID) return super._draw(e, flip);
    const shared = this.shared;
    this.shared = false;
    super._draw(e, flip);
    this.shared = shared;
  }

  dispose() { _big.delete(this); super.dispose(); }
}
