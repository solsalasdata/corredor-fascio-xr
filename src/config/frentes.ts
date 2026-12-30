import { LAMADRID, MEDIO_LARGO, T, bordes, tramos } from './trazado';

/** Frentes relevados de la vereda sur (900 al 1098): los usa la escena para modelarlos y la interfaz para elegirlos. */

export type Detalle = 'marquesina' | 'rejas' | 'columnas' | 'historica' | 'arcos' | 'institucional' | 'balcones' | 'gastro';

/** Alturas (m) de planta baja, pisos altos y parapeto. */
export const ALTO_PB = 4.2, ALTO_PISO = 3.1, ALTO_PARAPETO = 0.6;

export interface Lote { n: number; ancho: number; pisos: number; color: string; rubro?: string; detalle?: Detalle; toldo?: string }

/**
 * Secuencia relevada en Street View, de Este (Balcarce) a Oeste (Senador Pérez).
 * `n` = numeración municipal, `ancho` = frente en metros (se ajusta al largo real de la cuadra).
 * Sin `rubro` el lote es una vivienda (planta baja con puerta y rejas).
 */
const CUADRA_900: Lote[] = [
  { n: 900, ancho: 14, pisos: 1, color: '#d9d2c4', rubro: 'ALMACÉN', detalle: 'marquesina' },
  { n: 912, ancho: 9, pisos: 0, color: '#d8cfc0', detalle: 'rejas' },
  { n: 918, ancho: 8, pisos: 0, color: '#c9b9a3', detalle: 'rejas' },
  { n: 926, ancho: 9, pisos: 1, color: '#e2ddd3', detalle: 'rejas' },
  { n: 934, ancho: 13, pisos: 1, color: '#f1eee8', detalle: 'columnas' },
  { n: 944, ancho: 9, pisos: 0, color: '#cfc6b8', detalle: 'rejas' },
  { n: 954, ancho: 9, pisos: 1, color: '#c7a98b', detalle: 'rejas' },
  { n: 962, ancho: 10, pisos: 1, color: '#b9b3aa', rubro: 'FARMACIA' },
  { n: 972, ancho: 10, pisos: 1, color: '#e6e1d6', detalle: 'rejas' },
  { n: 978, ancho: 8, pisos: 0, color: '#a89482', detalle: 'rejas' },
  { n: 986, ancho: 16, pisos: 1, color: '#e4dccb', detalle: 'historica' },
];
const CUADRA_1000: Lote[] = [
  { n: 1020, ancho: 14, pisos: 0, color: '#e0d3b8', detalle: 'arcos' },
  { n: 1030, ancho: 9, pisos: 1, color: '#cfc6b8', detalle: 'rejas' },
  { n: 1036, ancho: 12, pisos: 3, color: '#d7d9da', rubro: 'OFICINAS', detalle: 'balcones' },
  { n: 1042, ancho: 16, pisos: 1, color: '#3f6fa3', detalle: 'institucional' },
  { n: 1054, ancho: 9, pisos: 0, color: '#d8cfc0', detalle: 'rejas' },
  { n: 1062, ancho: 10, pisos: 1, color: '#b9b3aa', rubro: 'LIBRERÍA' },
  { n: 1076, ancho: 15, pisos: 0, color: '#8a6a52', rubro: 'RESTAURANTE', detalle: 'gastro', toldo: '#9c4f36' },
  { n: 1090, ancho: 10, pisos: 1, color: '#e2ddd3', detalle: 'rejas' },
  { n: 1098, ancho: 18, pisos: 0, color: '#c9c2b4', rubro: 'KIOSCO · DESPENSA' },
];

export interface Frente extends Lote { /** Centro del frente en X. */ x: number; alto: number; cuadra: 900 | 1000 }

/** Reparte los lotes de cada cuadra entre las calles, de Este a Oeste, ajustados al largo real. */
export const FRENTES: Frente[] = tramos('sur').flatMap(([p, q]) => {
  const v = T.veredasTransversales, a = p > -MEDIO_LARGO ? p + v : p, b = q < MEDIO_LARGO ? q - v : q;
  const cuadra = a > LAMADRID.x && a < 50 ? CUADRA_900 : b < bordes(LAMADRID)[0] + 1 && b > -80 ? CUADRA_1000 : null;
  if (!cuadra) return [];
  const k = (b - a) / cuadra.reduce((t, l) => t + l.ancho, 0);
  let x = b;
  return cuadra.map((l) => {
    const ancho = l.ancho * k;
    x -= ancho;
    return { ...l, x: x + ancho / 2, ancho, alto: ALTO_PB + l.pisos * ALTO_PISO + ALTO_PARAPETO, cuadra: cuadra === CUADRA_900 ? 900 as const : 1000 as const };
  });
});
