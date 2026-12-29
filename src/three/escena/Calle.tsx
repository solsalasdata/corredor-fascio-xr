import { useMemo } from 'react';
import * as THREE from 'three';
import { T, MEDIO_LARGO, CALLES, bordes, tramos, sobreCalle, NOMBRE_AVENIDA, LINEA_BUS, LINEA_GENERAL, Z_CARRIL_CENTRAL, Z_CARRIL_SUR } from '../../config/trazado';
import { restarHuecos, type Rect } from '../util/piezas';
import { PLAZA_ASCENSOR } from './AscensorUrbano';
import { planoMundo } from '../util/geometria';
import { useMat } from '../util/materiales';
import { texNombreVial } from '../util/texturas';
import { propuestaConfig } from '../../config/propuestaConfig';
import { Bloque, Caja, Cartel, Luminaria } from './Elementos';

/** Tramos de vereda a lo largo de la avenida, interrumpidos por la calle transversal. */
export const TRAMOS_X: [number, number][] = tramos('sur');

/** Vereda norte (balcón sobre la barranca): tramos entre calles, sin la explanada del Ascensor. */
export const veredaNorte = (z1: number, huecos: Rect[] = []) =>
  tramos('norte').flatMap(([x0, x1]) => restarHuecos({ x0, x1, z0: -T.lineaFachada, z1 }, [{ x0: PLAZA_ASCENSOR.x0, x1: PLAZA_ASCENSOR.x1, z0: -T.lineaFachada - 1, z1: z1 + 1 }, ...huecos]));

/** Líneas discontinuas en X a una coordenada Z (evita la intersección). */
export function LineaVial({ z, ancho = 0.12, trazo = 3, hueco = 5, m, desde = -MEDIO_LARGO, hasta = MEDIO_LARGO }: { z: number; ancho?: number; trazo?: number; hueco?: number; m: THREE.Material; desde?: number; hasta?: number }) {
  const geo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    const paso = trazo + hueco;
    for (let x = desde; x < hasta; x += paso) {
      const x1 = Math.min(x + trazo, hasta);
      if (sobreCalle(x, x1, z < 0 ? 'norte' : 'sur', 0.5)) continue;
      const g = new THREE.PlaneGeometry(x1 - x, ancho);
      g.rotateX(-Math.PI / 2);
      g.translate((x + x1) / 2, 0, 0);
      geos.push(g);
    }
    return mergeSimple(geos, true);
  }, [ancho, trazo, hueco, desde, hasta, z]);
  return <mesh geometry={geo} position={[0, 0.006, z]} material={m} receiveShadow />;
}

/** Cruce peatonal tipo cebra (franjas a lo largo de X, cruzando en Z). */
export function Cebra({ x0, x1, z0, z1, m }: { x0: number; x1: number; z0: number; z1: number; m: THREE.Material }) {
  const geo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    for (let z = z0 + 0.3; z + 0.5 <= z1; z += 1) {
      const g = new THREE.PlaneGeometry(x1 - x0, 0.5);
      g.rotateX(-Math.PI / 2);
      g.translate((x0 + x1) / 2, 0, z + 0.25);
      geos.push(g);
    }
    return mergeSimple(geos, true);
  }, [x0, x1, z0, z1]);
  return <mesh geometry={geo} position={[0, 0.007, 0]} material={m} receiveShadow />;
}

/** Senda peatonal que cruza una calle transversal (franjas a lo largo de Z, cruzando en X). */
export function CebraX({ x0, x1, z0, z1, m }: { x0: number; x1: number; z0: number; z1: number; m: THREE.Material }) {
  const geo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    for (let x = x0 + 0.3; x + 0.5 <= x1; x += 1) {
      const g = new THREE.PlaneGeometry(0.5, z1 - z0);
      g.rotateX(-Math.PI / 2);
      g.translate(x + 0.25, 0, (z0 + z1) / 2);
      geos.push(g);
    }
    return mergeSimple(geos, true);
  }, [x0, x1, z0, z1]);
  return <mesh geometry={geo} position={[0, 0.007, 0]} material={m} receiveShadow />;
}

/** Poste nomenclador con los nombres de ambas calles. */
function Nomenclador({ x, z, transversal }: { x: number; z: number; transversal: string }) {
  const m = useMat();
  const c = propuestaConfig.calles;
  return (
    <group position={[x, T.alturaCordon, z]}>
      <mesh position={[0, 1.6, 0]} material={m.aceroOscuro} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 3.2, 8]} />
      </mesh>
      {[0, Math.PI].map((r) => (
        <Cartel key={'a' + r} texto={c.avenida} ancho={1.9} alto={0.24} position={[0, 2.95, 0]} rotation={[0, r, 0]} fondo="#1d5a8a" />
      ))}
      {[Math.PI / 2, -Math.PI / 2].map((r) => (
        <Cartel key={'t' + r} texto={transversal} ancho={1.5} alto={0.24} position={[0, 3.25, 0]} rotation={[0, r, 0]} fondo="#1d5a8a" />
      ))}
    </group>
  );
}

/** Nombre de calle pintado sobre la calzada. `giro` = 0 se lee mirando al norte; π/2 corre a lo largo de la transversal. */
function NombreVial({ texto, x, z, giro = 0, alto = 1.5 }: { texto: string; x: number; z: number; giro?: number; alto?: number }) {
  const { mat, aspecto } = useMemo(() => {
    const { t, aspecto } = texNombreVial(texto);
    return { aspecto, mat: new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }) };
  }, [texto]);
  return (
    <mesh position={[x, 0.008, z]} rotation={[-Math.PI / 2, 0, giro]} material={mat} receiveShadow>
      <planeGeometry args={[alto * aspecto, alto]} />
    </mesh>
  );
}

/** Fusiona geometrías no indexadas/indexadas simples en una sola. */
/** Une geometrías simples. `uvMundo` = UV en metros (cada 2,5 m) para texturas que no deben estirarse. */
export function mergeSimple(geos: THREE.BufferGeometry[], uvMundo = false): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (uvMundo) uv.push(p.getX(i) / 2.5, p.getZ(i) / 2.5);
      else uv.push(u.getX(i), u.getY(i));
    }
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off); // geometrías sin índice (p. ej. IcosahedronGeometry)
    off += p.count;
    g.dispose();
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

export const xLibre = (x: number, lado: 'sur' | 'norte', margen = 2.5) => !sobreCalle(x - margen, x + margen, lado) && (lado === 'sur' || x < PLAZA_ASCENSOR.x0 - margen || x > PLAZA_ASCENSOR.x1 + margen);

/** Flecha de sentido único pintada en el carril (apunta hacia −X, de Balcarce a Senador Pérez). */
function Flecha({ x, z, m }: { x: number; z: number; m: THREE.Material }) {
  return (
    <group position={[x, 0.007, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.9, 0, 0]} material={m} receiveShadow><planeGeometry args={[3, 0.22]} /></mesh>
      {[0.55, -0.55].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, r]} position={[-0.75, 0, r * 0.62]} material={m} receiveShadow><planeGeometry args={[1.4, 0.22]} /></mesh>
      ))}
    </group>
  );
}

/** Elementos comunes a ambos estados: calzada de sentido único, calles transversales, estacionados (cada estado dibuja sus veredas). */
const LUZ = {
  roja: new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#ff2a1f', emissiveIntensity: 2.2 }),
  apagada: new THREE.MeshStandardMaterial({ color: '#23201c', roughness: 0.6 }),
  verde: new THREE.MeshStandardMaterial({ color: '#35d06a', emissive: '#22c05a', emissiveIntensity: 2.2 }),
};

/** Semáforo de columna con brazo. `giro` orienta las ópticas (0 = miran hacia +X, de donde viene el tránsito de Fascio). */
function Semaforo({ x, z, giro = 0, brazo = 4.2, verde = false }: { x: number; z: number; giro?: number; brazo?: number; verde?: boolean }) {
  const m = useMat();
  const cabezal = (px: number, py: number) => (
    <group position={[px, py, 0]}>
      <Caja p={[0, 0, 0]} s={[0.26, 0.95, 0.3]} m={m.aceroOscuro} />
      {[0.3, 0, -0.3].map((dy, i) => (
        <mesh key={i} position={[0.14, dy, 0]} rotation={[0, 0, -Math.PI / 2]} material={i === 0 ? (verde ? LUZ.apagada : LUZ.roja) : i === 2 && verde ? LUZ.verde : LUZ.apagada}>
          <cylinderGeometry args={[0.1, 0.1, 0.03, 16]} />
        </mesh>
      ))}
    </group>
  );
  return (
    <group position={[x, T.alturaCordon, z]} rotation={[0, giro, 0]}>
      <mesh position={[0, 2.9, 0]} material={m.aceroOscuro} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 5.8, 10]} />
      </mesh>
      {brazo > 0 && <Caja p={[0, 5.7, brazo / 2]} s={[0.09, 0.09, brazo]} m={m.aceroOscuro} />}
      {brazo > 0 && cabezal(0, 5.25)}
      {brazo > 0 && <group position={[0, 0, brazo]}>{cabezal(0, 5.25)}</group>}
      {cabezal(0, 2.7)}
    </group>
  );
}

export function Calle() {
  const m = useMat();
  const H = T.medioAnchoCalzada;
  const F = T.lineaFachada;
  const v = T.veredasTransversales;
  const geoAv = useMemo(() => planoMundo(T.largoTramo, 2 * H, 4), [H]);
  return (
    <group name="calle-comun">
      <mesh geometry={geoAv} material={m.asfalto} receiveShadow />
      {CALLES.map((c) => (
        <group key={c.id}>
          <mesh position={[c.x, -0.002, (H + c.hastaZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={m.asfalto} receiveShadow>
            <planeGeometry args={[c.ancho, c.hastaZ - H]} />
          </mesh>
          {/* Veredas de la calle transversal (lado sur) */}
          {[bordes(c)[0] - v, bordes(c)[1]].map((x0) => (
            <Bloque key={x0} x={[x0, x0 + v]} y={[0, T.alturaCordon]} z={[F, c.hastaZ]} m={m.veredaVieja} esc={1.2} sombra={false} />
          ))}
          {/* Nomencladores en las esquinas */}
          <Nomenclador x={bordes(c)[0] - 0.4} z={F - 0.4} transversal={c.nombre} />
          <Nomenclador x={bordes(c)[1] + 0.4} z={F - 0.4} transversal={c.nombre} />
          {c.cruza && <Nomenclador x={bordes(c)[1] + 0.4} z={-H - 0.6} transversal={c.nombre} />}
        </group>
      ))}

      {/* Sentido único Este → Oeste en 3 carriles: 2 líneas blancas discontinuas + flechas en cada carril */}
      <LineaVial z={LINEA_GENERAL} m={m.pinturaBlanca} />
      <LineaVial z={LINEA_BUS} m={m.pinturaBlanca} />
      {[-100, -45, 40, 80, 150].flatMap((x) => [(LINEA_BUS - T.cordonPropuesta) / 2, Z_CARRIL_CENTRAL, Z_CARRIL_SUR].map((z) => <Flecha key={x + '_' + z} x={x} z={z} m={m.pinturaBlanca} />))}

      {/* Nombres de calle pintados sobre el asfalto */}
      {[-123, -72, 62, 135].map((x) => <NombreVial key={x} texto={NOMBRE_AVENIDA} x={x} z={Z_CARRIL_SUR} alto={2.3} />)}
      {CALLES.map((c) => <NombreVial key={'nv' + c.id} texto={c.nombre} x={c.x} z={H + 12} giro={Math.PI / 2} alto={2.4} />)}

      {/* Semáforos en Gral. Lamadrid y Av. Senador Pérez (Fascio corre de Este a Oeste) */}
      {CALLES.filter((c) => c.id !== 'balcarce').map((c) => (
        <group key={'sem' + c.id}>
          <Semaforo x={bordes(c)[1] + 3.6} z={-H - 0.45} />
          <Semaforo x={bordes(c)[1] + 0.5} z={F - 0.5} giro={-Math.PI / 2} brazo={0} verde />
        </group>
      ))}

      {/* Luminarias de sodio existentes en la vereda norte */}
      {[-125, -85, -45, 12, 55, 95, 140].filter((x) => xLibre(x, 'norte', 1)).map((x) => (
        <Luminaria key={x} position={[x, T.alturaCordon, -H - 0.5]} tipo="sodio" haciaZ={1} />
      ))}
    </group>
  );
}

export { NOMBRE_AVENIDA };
