import * as THREE from 'three';
import { aleatorio } from '../util/geometria';
import { lienzo } from '../util/texturas';

let cache: THREE.CanvasTexture | null = null;
/** Cielo nocturno despejado (panorama dibujado, sin descarga): azul profundo, estrellas y resplandor de la ciudad en el horizonte. */
export function cieloNoche() {
  if (cache) return cache;
  const r = aleatorio(31);
  const t = new THREE.CanvasTexture(lienzo(2048, 1024, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    ([[0, '#0b1730'], [0.3, '#13264a'], [0.43, '#27406a'], [0.485, '#54506a'], [0.5, '#6b5a62'], [0.53, '#1a1c22'], [1, '#101216']] as const).forEach(([p, c]) => g.addColorStop(p, c));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const alt = Math.asin(r()), y = h * (0.5 - alt / Math.PI); // repartidas parejo en la cúpula
      const lum = Math.pow(r(), 5), velo = Math.min(1, alt / 0.5); // cerca del horizonte las tapa la ciudad
      const s = 0.8 + lum * 1.5;
      ctx.fillStyle = `rgba(${225 + r() * 30},${230 + r() * 20},255,${(0.18 + 0.8 * lum) * velo})`;
      ctx.fillRect(r() * w, y, s / Math.max(0.25, Math.cos(alt)), s);
    }
  }));
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return (cache = t);
}
