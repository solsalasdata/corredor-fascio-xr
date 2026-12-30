import { FRENTES, type Frente } from './frentes';
import { LAMADRID, T } from './trazado';
import type { Vec3, Waypoint } from './propuestaConfig';

/**
 * Lugares que se pueden elegir tocándolos en la escena o desde el panel «Lugares»: se ilumina su contorno y la cámara
 * vuela hasta ahí. El enlace `?view=3d&vista=<id>` abre el visor directamente en uno (p. ej. `vista=casa-1042`).
 */
export interface Lugar extends Waypoint {
  tipo: 'parada' | 'ascensor' | 'cuadra' | 'casa';
  /** Desde dónde se mira en modo Caminar. */
  aPie: Vec3;
  /** Volumen que se toca: [x0, x1, y0, y1, z0, z1]. Las cuadras se eligen solo desde el panel. */
  caja?: [number, number, number, number, number, number];
  frente?: Frente;
  datos: string[];
  /** Foto 360° más cercana (id de `tomas360.ts`). */
  foto360: string;
}

const F = T.lineaFachada;
const enX = (cuadra: Frente['cuadra']) => {
  const f = FRENTES.filter((q) => q.cuadra === cuadra);
  return (Math.min(...f.map((q) => q.x - q.ancho / 2)) + Math.max(...f.map((q) => q.x + q.ancho / 2))) / 2;
};
const minusculas = (t: string) => t[0] + t.slice(1).toLowerCase();
const uso = (f: Frente) => (f.rubro ? minusculas(f.rubro) : f.detalle === 'institucional' ? 'Edificio institucional' : f.detalle === 'historica' ? 'Casona de esquina' : 'Vivienda');

const casas: Lugar[] = FRENTES.map((f) => {
  const d = Math.max(f.ancho * 0.95, f.alto * 1.3) + 3.5;
  return {
    id: `casa-${f.n}`, tipo: 'casa', titulo: `Av. Fascio ${f.n}`, corto: String(f.n), modoSugerido: 'orbital', frente: f,
    posicion: [f.x - d * 0.36, 2.6 + f.alto * 0.4, F - d * 0.93], objetivo: [f.x, f.alto * 0.48, F],
    aPie: [f.x - 4, 0, -T.cordonPropuesta - 0.8],
    caja: [f.x - f.ancho / 2, f.x + f.ancho / 2, 0, f.alto, F - 0.95, F + T.profundidadManzana],
    datos: [uso(f), f.pisos ? `Planta baja y ${f.pisos} ${f.pisos > 1 ? 'pisos' : 'piso'}` : 'Una planta', `Cuadra del ${f.cuadra}`],
    foto360: f.cuadra === 1000 ? 'cuadra-1000' : f.x > 75 ? 'balcarce' : 'cuadra-900',
  };
});

const cuadra = (n: Frente['cuadra'], entre: string): Lugar => {
  const x = enX(n);
  return {
    id: `cuadra-${n}`, tipo: 'cuadra', titulo: `Cuadra del ${n}`, corto: `Cuadra del ${n}`, modoSugerido: 'orbital',
    posicion: [x - 16, 30, -46], objetivo: [x, 1, 9], aPie: [x - 30, 0, -T.cordonPropuesta - 0.8],
    datos: [entre, `${FRENTES.filter((f) => f.cuadra === n).length} frentes modelados`], foto360: `cuadra-${n}`,
  };
};

export const LUGARES: Lugar[] = [
  {
    id: 'lugar-parada', tipo: 'parada', titulo: 'Parada inteligente', corto: 'Parada', modoSugerido: 'orbital',
    posicion: [7.5, 3.1, -0.6], objetivo: [0, 1.5, -10.4], aPie: [5.5, 0, -5.2], caja: [-5.6, 5.4, 0, 3.1, -11.4, -9.3],
    datos: ['Techo solar, banco de madera y pantalla de arribos', 'Dársena exclusiva de 18 m'], foto360: 'parada',
  },
  {
    id: 'lugar-ascensor', tipo: 'ascensor', titulo: 'Ascensor Urbano 2', corto: 'Ascensor', modoSugerido: 'orbital',
    posicion: [LAMADRID.x + 2.5, 4.4, -5.5], objetivo: [LAMADRID.x - 1, 2.6, -21], aPie: [LAMADRID.x + 3, 0, -11], caja: [LAMADRID.x - 6.5, LAMADRID.x + 3.2, 0, 5.4, -31, -12],
    datos: ['Explanada, pórtico y torre', 'A 10 m de la parada'], foto360: 'ascensor',
  },
  cuadra(900, 'Entre Balcarce y Gral. Lamadrid'),
  cuadra(1000, 'Entre Gral. Lamadrid y Av. Senador Pérez'),
  ...casas,
];

export const lugarPorId = (id: string | null | undefined) => LUGARES.find((l) => l.id === id) ?? null;
/** Casa de al lado: `paso` 1 = hacia el Oeste (numeración creciente), −1 = hacia el Este. */
export const casaVecina = (id: string, paso: 1 | -1) => casas[casas.findIndex((c) => c.id === id) + paso] ?? null;
export const casasDe = (n: Frente['cuadra']) => casas.filter((c) => c.frente!.cuadra === n);
