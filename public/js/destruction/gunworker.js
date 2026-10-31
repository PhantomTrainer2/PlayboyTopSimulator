// Web Worker que renderiza os sons das armas (gunsynth.js é JS puro) fora da thread principal:
// nenhum quadro trava enquanto os tiros, recargas e explosões são sintetizados.
import { renderSound } from './gunsynth.js';

self.onmessage = e => {
  const { id, name, opts } = e.data || {};
  try {
    const d = renderSound(name, opts || {});
    self.postMessage({ id, d }, [d.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
