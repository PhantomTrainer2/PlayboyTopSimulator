// Fontes dos letreiros editáveis (V5, pedido 53). Só fontes do sistema (nada de CDN): cada opção tem uma
// lista de alternativas para Windows/Linux/macOS. `params.font` do objeto guarda o id ('' = fonte original).
export const SIGN_FONTS = [
  { id: '', label: 'Original do objeto' },
  { id: 'sans', label: 'Moderna', css: '"Segoe UI", Inter, Roboto, Arial, sans-serif' },
  { id: 'condensed', label: 'Condensada', css: '"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", "Segoe UI", sans-serif' },
  { id: 'serif', label: 'Clássica (serifa)', css: 'Georgia, Cambria, "Times New Roman", "DejaVu Serif", serif' },
  { id: 'medieval', label: 'Medieval (gótica)', css: '"Old English Text MT", "UnifrakturMaguntia", "Luminari", "Blackadder ITC", "Goudy Old Style", Georgia, serif' },
  { id: 'hand', label: 'Manuscrita', css: '"Segoe Script", "Brush Script MT", "Comic Sans MS", "URW Chancery L", cursive' },
  { id: 'mono', label: 'Máquina de escrever', css: '"Courier New", Consolas, "DejaVu Sans Mono", monospace' },
  { id: 'impact', label: 'Impacto', css: 'Impact, "Arial Black", "Haettenschweiler", sans-serif' },
];

/** Família CSS para o canvas do letreiro; sem fonte escolhida devolve a original do objeto. */
export function signFont(id, fallback) {
  if (!id) return fallback;
  return SIGN_FONTS.find(f => f.id === id)?.css || fallback;
}
