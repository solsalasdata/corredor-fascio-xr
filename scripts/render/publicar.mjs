// Convierte las salidas de render.py a los WebP que usa la web (public/render y la imagen de las portadas).
// Uso: node scripts/render/publicar.mjs <carpeta de día> [carpeta de noche]   (convierte lo que encuentre)
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const pub = resolve(import.meta.dirname, '../../public');
const [dia, noche] = process.argv.slice(2);
if (!dia) throw new Error('Falta la carpeta con los renders de día');
const puntos = ['parada', 'aire', 'ascensor', 'cuadra-900', 'cuadra-1000', 'balcarce'];
/** origen (sin .png), destino (sin .webp), calidad, ¿tiene versión nocturna? */
const TABLA = [
  ['portada', 'img/campana/portada', 80, true],
  ['portada-movil', 'img/campana/portada-movil', 80, true],
  ['render-anden', 'render/render-anden', 82, false],
  ['render-parada', 'render/render-parada', 82, false],
  ...puntos.map((p) => [`360-${p}`, `render/360-${p}`, 74, true]),
  ['360-parada-izq', 'render/parada-360-izq', 74, false],
  ['360-parada-der', 'render/parada-360-der', 74, false],
];
for (const [carpeta, sufijo] of [[dia, ''], [noche, '-noche']]) {
  if (!carpeta) continue;
  for (const [de, a, quality, conNoche] of TABLA) {
    const origen = resolve(carpeta, `${de}.png`);
    if (!existsSync(origen) || (sufijo && !conNoche)) continue;
    const imagen = sharp(origen);
    if (sufijo && de.startsWith('portada')) imagen.linear(1.45, 3); // detrás del título la noche se veía demasiado cerrada
    const { size } = await imagen.webp({ quality, effort: 6, smartSubsample: true }).toFile(resolve(pub, `${a}${sufijo}.webp`));
    console.log(`✓ ${a}${sufijo}.webp · ${Math.round(size / 1024)} KB`);
  }
}
