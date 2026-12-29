/**
 * TRAZADO — Geometría real del tramo (en metros).
 * Av. Gdor. José María Fascio entre Av. Senador Pérez y Balcarce (San Salvador de Jujuy).
 * Sentido único de circulación: Este → Oeste (de Balcarce hacia Senador Pérez).
 *
 * Eje X: a lo largo de la avenida (+X = Este, hacia Balcarce).
 * Eje Z: transversal (−Z = Norte: balcón sobre la barranca que baja al río Grande, Ascensor Urbano
 *        y PARADAS — mano única Este → Oeste, puertas del colectivo a la derecha = cordón norte;
 *        +Z = Sur: vereda comercial).
 * El origen X = 0 es el centro de la parada principal.
 */
export const TRAZADO = {
  /** Largo total modelado (simétrico respecto del origen). */
  largoTramo: 500,
  /** Medio ancho de la calzada (de cordón a cordón = 2 × valor). */
  medioAnchoCalzada: 9,
  anchoCarril: 3.3,
  /** Línea de fachadas de la vereda sur. */
  lineaFachada: 11.5,
  /** Cordón de las veredas en la PROPUESTA (± desde el eje): se mantiene la línea de cordón actual,
   *  sin ensanche (pedido de Sol, 14-dic: vereda con la altura y el margen de hoy). */
  cordonPropuesta: 9,
  /** Altura del cordón existente (fotos del 14-dic: cordón de hormigón de ~18 cm). */
  alturaCordon: 0.18,
  /** Ancho de las veredas de las calles transversales. */
  veredasTransversales: 2.5,
  profundidadManzana: 14,
  alturaOjos: 1.65,
  paradaX: 0,
  /** Parada de apoyo en vereda norte, entre Gral. Lamadrid y Av. Senador Pérez (centro en X). */
  paradaSecundariaX: -80,
  /** Desnivel de la barranca al norte (m) y distancia horizontal del talud. */
  barranca: { desnivel: 22, talud: 32 },
} as const;

export interface CalleTransversal {
  id: 'senadorPerez' | 'lamadrid' | 'balcarce';
  nombre: string;
  /** Eje de la calle en X. */
  x: number;
  ancho: number;
  /** true = cruza la avenida y baja por la barranca; false = intersección en T (solo al sur). */
  cruza: boolean;
  /** Hasta qué Z llegan al sur la calzada y las veredas modeladas: ahí cruza la calle siguiente (sigue el mapa real). */
  hastaZ: number;
}

/** Calles transversales del tramo, de Oeste a Este. */
export const CALLES: CalleTransversal[] = [
  { id: 'senadorPerez', nombre: 'AV. SENADOR PÉREZ', x: -148, ancho: 14, cruza: true, hastaZ: 102 },
  { id: 'lamadrid', nombre: 'GRAL. LAMADRID', x: -18, ancho: 10, cruza: false, hastaZ: 73 },
  { id: 'balcarce', nombre: 'BALCARCE', x: 112, ancho: 10, cruza: true, hastaZ: 42 },
];

export const T = TRAZADO;
export const MEDIO_LARGO = TRAZADO.largoTramo / 2;
export const NOMBRE_AVENIDA = 'AV. GDOR. JOSÉ MARÍA FASCIO';

export const bordes = (c: CalleTransversal) => [c.x - c.ancho / 2, c.x + c.ancho / 2] as const;
export const LAMADRID = CALLES[1];
/** Esquinas de calle Lamadrid (compatibilidad con módulos existentes). */
export const ESQUINA_OESTE = bordes(LAMADRID)[0];
export const ESQUINA_ESTE = bordes(LAMADRID)[1];

/** Tramos de vereda continuos (en X) entre calles, para un lado de la avenida. */
export function tramos(lado: 'sur' | 'norte'): [number, number][] {
  const cortes = CALLES.filter((c) => lado === 'sur' || c.cruza).map(bordes);
  const out: [number, number][] = [];
  let x = -MEDIO_LARGO;
  for (const [a, b] of cortes) {
    if (a > x) out.push([x, a]);
    x = b;
  }
  if (x < MEDIO_LARGO) out.push([x, MEDIO_LARGO]);
  return out;
}
/** ¿El intervalo [x0, x1] cae sobre alguna calle transversal (con margen)? */
export function sobreCalle(x0: number, x1: number, lado: 'sur' | 'norte' = 'sur', margen = 0) {
  return CALLES.some((c) => (lado === 'sur' || c.cruza) && x1 > bordes(c)[0] - margen && x0 < bordes(c)[1] + margen);
}

/**
 * Sección vial: 3 carriles de sentido único Este → Oeste.
 * Carril 3 (norte, Z < LINEA_BUS): exclusivo de transporte público en la propuesta.
 * Carril 2 (central) entre LINEA_BUS y LINEA_GENERAL; carril 1 (sur, sobrepaso) entre LINEA_GENERAL y el cordón sur.
 */
export const LINEA_BUS = -TRAZADO.anchoCarril;
export const LINEA_GENERAL = (TRAZADO.cordonPropuesta - TRAZADO.anchoCarril) / 2;
/** Ejes de los carriles generales (centro y sur), para flechas y tránsito. */
export const Z_CARRIL_CENTRAL = (LINEA_BUS + LINEA_GENERAL) / 2;
export const Z_CARRIL_SUR = (LINEA_GENERAL + TRAZADO.cordonPropuesta) / 2;

/** Carril de colectivos sobre el cordón NORTE (Z negativo). */
export const Z_CARRIL_BUS = -(TRAZADO.cordonPropuesta - TRAZADO.anchoCarril / 2 - 0.1);

/** Tramo que se puede recorrer a pie: de Av. Senador Pérez a Balcarce, con media cuadra extra en cada punta. */
export const RECORRIDO_PEATON = [CALLES[0].x - 25, CALLES[2].x + 25] as const;
