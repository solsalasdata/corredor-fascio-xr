import type * as THREE from 'three';
import { useMemo } from 'react';
import { T, CALLES, bordes, tramos } from '../../config/trazado';
import { planoMundo } from '../util/geometria';
import { materiales } from '../util/materiales';
import type { Rect } from '../util/piezas';
import { Caja } from '../escena/Elementos';

/** Franja (en Z) de las sendas que cruzan las calles transversales por la vereda sur. */
export const SENDA_TRANSVERSAL = { z0: 8.9, z1: 10.9 } as const;
export const SENDA_LAMADRID = SENDA_TRANSVERSAL;

/** Sendas que cruzan Av. Fascio (en X), una por esquina: Senador Pérez (E), Lamadrid (E, hacia el Ascensor) y Balcarce (O). */
export const CRUCES_FASCIO: { x0: number; x1: number; calle: string }[] = CALLES.map((c) => {
  const [a, b] = bordes(c);
  return c.id === 'balcarce' ? { x0: a - 3.5, x1: a - 0.5, calle: c.id } : { x0: b + 0.5, x1: b + 3.5, calle: c.id };
});
/** Cruce principal: desde la esquina de Lamadrid hacia la explanada del Ascensor Urbano. */
export const RAMPA = { ...CRUCES_FASCIO[1], z0: T.cordonPropuesta, z1: T.cordonPropuesta + 1.5 };

const rampasFascio: Rect[] = CRUCES_FASCIO.map((c) => ({ x0: c.x0, x1: c.x1, z0: T.cordonPropuesta, z1: T.cordonPropuesta + 1.5 }));
/** Rampas a ambos lados de cada cruce de calle transversal (vereda sur). */
export const RAMPAS_TRANSVERSALES: { r: Rect; baja: '+x' | '-x' }[] = CALLES.flatMap((c) => {
  const [a, b] = bordes(c);
  const { z0, z1 } = SENDA_TRANSVERSAL;
  return [
    { r: { x0: a - 1.5, x1: a, z0, z1 }, baja: '+x' as const },
    { r: { x0: b, x1: b + 1.5, z0, z1 }, baja: '-x' as const },
  ];
});
export const HUECOS_RAMPAS: Rect[] = [...rampasFascio, ...RAMPAS_TRANSVERSALES.map((x) => x.r)];
/** Rampas sobre la vereda norte (cruces de Senador Pérez y Balcarce; Lamadrid llega a la explanada). */
export const HUECOS_NORTE: Rect[] = CRUCES_FASCIO.filter((c) => c.calle !== 'lamadrid').map((c) => ({ x0: c.x0, x1: c.x1, z0: -T.cordonPropuesta - 1.5, z1: -T.cordonPropuesta }));

/** Guía y alerta podotáctil hasta el punto de ascenso (coordenadas locales del refugio). */
export function AccesoParada() {
  // Vereda de ancho actual: alerta junto al cordón (punto de ascenso) y guía paralela al cordón.
  const zGuia = T.cordonPropuesta + 0.95;
  return (
    <group>
      <Solado x0={-2.65} x1={-0.65} z0={T.cordonPropuesta + 0.15} z1={zGuia - 0.2} alerta />
      <Solado x0={-6} x1={-2.65} z0={zGuia - 0.2} z1={zGuia + 0.2} />
      <Solado x0={-0.65} x1={6} z0={zGuia - 0.2} z1={zGuia + 0.2} />
    </group>
  );
}

function Solado({ x0, x1, z0, z1, alerta = false, girar = false }: { x0: number; x1: number; z0: number; z1: number; alerta?: boolean; girar?: boolean }) {
  const m = materiales('propuesta');
  const w = x1 - x0, d = z1 - z0;
  const geo = useMemo(() => (girar ? planoMundo(d, w, 0.4) : planoMundo(w, d, 0.4)), [w, d, girar]);
  return (
    <mesh geometry={geo} position={[(x0 + x1) / 2, T.alturaCordon + (alerta ? 0.009 : 0.006), (z0 + z1) / 2]} rotation={[0, girar ? Math.PI / 2 : 0, 0]} material={alerta ? m.podoAlerta : m.podoGuia} receiveShadow />
  );
}

/** Rampa que baja hacia la calzada. `baja`: lado por el que desciende. */
export function Rampa({ r, baja, mat }: { r: Rect; baja: '+x' | '-x' | '-z' | '+z'; mat?: THREE.Material }) {
  const m = materiales('propuesta');
  const hc = T.alturaCordon;
  const enX = baja === '+x' || baja === '-x';
  const largoPend = enX ? r.x1 - r.x0 : r.z1 - r.z0;
  const ancho = enX ? r.z1 - r.z0 : r.x1 - r.x0;
  const largo = Math.hypot(largoPend, hc);
  const ang = Math.atan2(hc, largoPend);
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  const rot: [number, number, number] = baja === '-z' ? [-ang, 0, 0] : baja === '+z' ? [ang, 0, 0] : baja === '+x' ? [0, 0, -ang] : [0, 0, ang];
  const s: [number, number, number] = enX ? [largo, 0.08, ancho] : [ancho, 0.08, largo];
  const lados: [number, number, number][] = enX ? [[cx, hc / 2 + 0.002, r.z0 - 0.046], [cx, hc / 2 + 0.002, r.z1 + 0.046]] : [[r.x0 - 0.046, hc / 2 + 0.002, cz], [r.x1 + 0.046, hc / 2 + 0.002, cz]];
  return (
    <group>
      <mesh position={[cx, hc / 2 - 0.04, cz]} rotation={rot} material={mat ?? m.hormigon} receiveShadow>
        <boxGeometry args={s} />
      </mesh>
      {lados.map((p, i) => (
        <Caja key={i} p={p} s={enX ? [largoPend + 0.008, hc, 0.1] : [0.1, hc, largoPend + 0.008]} m={m.pinturaAmarilla} sombra={false} />
      ))}
    </group>
  );
}

/** Baldosas podotáctiles y rampas en las 3 esquinas (Senador Pérez, Lamadrid y Balcarce). */
export function Accesibilidad() {
  const zGuia = 9.25;
  return (
    <group name="accesibilidad">
      {/* Líneas guía longitudinales en cada tramo de vereda */}
      {tramos('sur').map(([a, b], i) => (
        <Solado key={i} x0={a + 2.2} x1={b - 2.2} z0={zGuia - 0.2} z1={zGuia + 0.2} />
      ))}
      {HUECOS_NORTE.map((r, i) => (
        <group key={'n' + i}>
          <Rampa r={r} baja="+z" />
          <Solado x0={r.x0} x1={r.x1} z0={r.z0 - 0.6} z1={r.z0} alerta />
        </group>
      ))}
      {/* Rampas de los cruces de Av. Fascio */}
      {rampasFascio.map((r, i) => (
        <group key={'f' + i}>
          <Rampa r={r} baja="-z" />
          <Solado x0={r.x0} x1={r.x1} z0={r.z1} z1={r.z1 + 0.6} alerta />
          <Solado x0={r.x0 + 1.3} x1={r.x0 + 1.7} z0={r.z1 + 0.6} z1={zGuia - 0.2} girar />
        </group>
      ))}
      {/* Rampas de los cruces de calles transversales */}
      {RAMPAS_TRANSVERSALES.map(({ r, baja }, i) => (
        <group key={'t' + i}>
          <Rampa r={r} baja={baja} />
          <Solado x0={baja === '+x' ? r.x0 - 0.6 : r.x1} x1={baja === '+x' ? r.x0 : r.x1 + 0.6} z0={r.z0} z1={r.z1} alerta />
        </group>
      ))}
    </group>
  );
}
