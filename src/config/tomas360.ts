/**
 * Fotos 360° encadenadas (`?view=render&toma=<id>`). Cada una se renderiza desde `pos` (las mismas posiciones que
 * `scripts/render/tomas.json`, toma `360-<id>`) y enlaza con las de `van`, que se ven como marcas dentro de la foto.
 */
export interface Toma360 {
  id: string;
  titulo: string;
  corto: string;
  pos: [number, number, number];
  /** Mirada inicial en radianes: giro 0 = Norte, positivo hacia el Oeste. */
  mira: [giro: number, altura: number];
  van: string[];
  /** Vista del 3D equivalente (`?view=3d&vista=…`). */
  lugar: string;
}

const O = Math.PI / 2;
export const TOMAS_360: Toma360[] = [
  { id: 'aire', titulo: 'Desde el aire', corto: 'Aire', pos: [-6, 34, 4], mira: [0.3, -0.82], van: ['cuadra-1000', 'ascensor', 'parada', 'cuadra-900', 'balcarce'], lugar: 'nodo' },
  { id: 'cuadra-1000', titulo: 'Cuadra del 1000', corto: 'Cuadra 1000', pos: [-73.5, 1.65, -9.7], mira: [-O * 1.6, 0.06], van: ['ascensor', 'aire'], lugar: 'cuadra-1000' },
  { id: 'ascensor', titulo: 'Ascensor Urbano 2', corto: 'Ascensor', pos: [-17, 1.8, -14], mira: [-0.25, 0.05], van: ['cuadra-1000', 'parada', 'aire'], lugar: 'lugar-ascensor' },
  { id: 'parada', titulo: 'La parada', corto: 'Parada', pos: [2, 1.65, -8.6], mira: [1.1, 0.02], van: ['ascensor', 'cuadra-900', 'aire'], lugar: 'lugar-parada' },
  { id: 'cuadra-900', titulo: 'Cuadra del 900', corto: 'Cuadra 900', pos: [52, 1.65, 9.7], mira: [O * 0.85, 0.06], van: ['parada', 'balcarce', 'aire'], lugar: 'cuadra-900' },
  { id: 'balcarce', titulo: 'Hacia Balcarce', corto: 'Balcarce', pos: [84, 1.65, -9.7], mira: [O * 1.5, 0.06], van: ['cuadra-900', 'aire'], lugar: 'cuadra-900' },
];

const porId = new Map(TOMAS_360.map((t) => [t.id, t]));
/** `360` es el identificador que usaban los enlaces compartidos antes de encadenar las fotos. */
export const toma360 = (id: string | null) => porId.get(id === '360' || !id ? 'parada' : id) ?? null;

/** Dirección (unitaria, ejes del modelo 3D) en la que se ve la marca de `b` desde `a`. A pie, a la altura de los pies. */
export function haciaToma(a: Toma360, b: Toma360): [number, number, number] {
  const suelo = b.id === 'aire' ? 30 : 0.9;
  const d = [b.pos[0] - a.pos[0], suelo - a.pos[1], b.pos[2] - a.pos[2]];
  if (b.id === 'aire') { // casi encima: se baja a unos 40° para que no haya que mirar al cenit
    const h = Math.hypot(d[0], d[2]) || 1, k = Math.max(1, (d[1] / 0.84) / h);
    d[0] *= k; d[2] *= k;
  }
  const l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}
