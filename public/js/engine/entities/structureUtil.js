// Utilitários compartilhados pelas views de parede, porta e janela.

/** Comprimento, ângulo e ponto médio de um segmento a→b no plano XZ ([x, z]). */
export function segFrame(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.max(0.01, Math.hypot(dx, dz));
  const angle = Math.atan2(dz, dx);
  return { len, angle, mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2 };
}

/** Marca todas as malhas como clicáveis da entidade. */
export function tagPick(obj, id) {
  obj.traverse(o => { if (o.isMesh) o.userData.entityId = id; });
}
