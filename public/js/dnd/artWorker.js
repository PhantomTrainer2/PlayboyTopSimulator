// Worker que pinta a arte dos monstros (V5, pedido 65): OffscreenCanvas → ImageBitmap (transferido, sem cópia).
// Mantém a thread principal livre — o 1º monstro de cada tipo não trava o quadro.
import { paintMonster } from './monsterArt.js';
import { monsterById } from './monsters.js';

self.onmessage = e => {
  const { key, id, W, H } = e.data || {};
  try {
    const m = monsterById(id);
    if (!m) throw new Error('monstro desconhecido: ' + id);
    const c = new OffscreenCanvas(W, H);
    paintMonster(c.getContext('2d'), m, W, H);
    const bmp = c.transferToImageBitmap();
    self.postMessage({ key, bmp }, [bmp]);
  } catch (err) {
    self.postMessage({ key, err: String(err && err.stack || err) });
  }
};
