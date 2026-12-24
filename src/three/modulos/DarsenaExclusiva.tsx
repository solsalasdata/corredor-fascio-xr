import { useMemo } from 'react';
import * as THREE from 'three';
import { T, tramos, sobreCalle } from '../../config/trazado';
import { PLAZA_ASCENSOR } from '../escena/AscensorUrbano';
import { CRUCES_FASCIO } from './Accesibilidad';
import { X_DETENIDO, X_DETENIDO_SECUNDARIA } from '../util/ciclos';
import { restarHuecos } from '../util/piezas';
import { planoMundo } from '../util/geometria';
import { materiales, registrarExtra } from '../util/materiales';
import { texTextoVial } from '../util/texturas';
import { Caja } from '../escena/Elementos';
import { mergeSimple } from '../escena/Calle';
import { CANTEROS, Canteros } from './Canteros';

export const LARGO_DARSENA = 18;

function Leyenda({ x, texto, color, z }: { x: number; texto: string; color?: string; z: number }) {
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ map: texTextoVial(texto, color), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4 });
    registrarExtra('propuesta', m);
    return m;
  }, [texto, color]);
  return (
    <group position={[x, 0.009, z]} rotation={[0, Math.PI / 2, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <planeGeometry args={[2.8, 3.2]} />
      </mesh>
    </group>
  );
}

/** Recuadro de dársena de 18 m centrado en el colectivo detenido, con borde de andén accesible. */
function Darsena({ xc }: { xc: number }) {
  const m = materiales('propuesta');
  // Carril norte: z0 = línea de carril, z1 = cordón norte (Z negativo).
  const z0 = -(T.anchoCarril + 0.12), z1 = -T.cordonPropuesta;
  const zc = (z0 + z1) / 2, ancho = z0 - z1;
  const xa = xc - LARGO_DARSENA / 2, xb = xc + LARGO_DARSENA / 2;
  const zigzag = useMemo(() => {
    const items: { x: number; rot: number }[] = [];
    for (let x = xa + 0.5; x < xb - 0.5; x += 1) items.push({ x, rot: items.length % 2 ? 0.9 : -0.9 });
    return items;
  }, [xa, xb]);
  return (
    <group>
      <Caja p={[xa, 0.008, zc]} s={[0.2, 0.01, ancho - 0.1]} m={m.pinturaAmarilla} sombra={false} />
      <Caja p={[xb, 0.008, zc]} s={[0.2, 0.01, ancho - 0.1]} m={m.pinturaAmarilla} sombra={false} />
      <Caja p={[xc, 0.008, z1 + 0.2]} s={[xb - xa, 0.01, 0.15]} m={m.pinturaAmarilla} esc={1.5} sombra={false} />
      {zigzag.map((zz, i) => (
        <Caja key={i} p={[zz.x, 0.008, z0 - 0.45]} s={[1.25, 0.01, 0.13]} m={m.pinturaAmarilla} rot={[0, zz.rot, 0]} sombra={false} />
      ))}
      <Leyenda x={xc + 2} z={zc - 0.25} texto="PARADA" color="#e8b10c" />
      <Leyenda x={xb + 2.2} z={zc} texto="ESCOLAR" />
      <Caja p={[xc, T.alturaCordon + 0.003, z1 - 0.075]} s={[xb - xa, 0.008, 0.15]} m={m.pinturaAmarilla} esc={1.5} sombra={false} />
      <Caja p={[xc, T.alturaCordon / 2, z1 + 0.004]} s={[xb - xa, T.alturaCordon, 0.01]} m={m.pinturaAmarilla} esc={1.5} sombra={false} />
    </group>
  );
}

/** Carril exclusivo coloreado sobre el cordón NORTE (sentido Este → Oeste) + dársenas de ambas paradas. */
export function DarsenaExclusiva() {
  const m = materiales('propuesta');
  const zc = -(T.anchoCarril + 0.12 + T.cordonPropuesta) / 2, ancho = T.cordonPropuesta - T.anchoCarril - 0.12;
  const carril = useMemo(
    () => tramos('norte').flatMap(([a, b]) => restarHuecos({ x0: a, x1: b, z0: 0, z1: 1 }, [...CRUCES_FASCIO.map((c) => ({ x0: c.x0 - 0.8, x1: c.x1 + 0.8, z0: -1, z1: 2 })), { x0: PLAZA_ASCENSOR.x0, x1: PLAZA_ASCENSOR.x1, z0: -1, z1: 2 }])).filter((r) => r.x1 - r.x0 > 1),
    [],
  );
  const geos = useMemo(() => carril.map((r) => planoMundo(r.x1 - r.x0, ancho, 4)), [carril, ancho]);
  // Separadores viales bajos (amarillos) y tachas reflectivas sobre la línea que delimita el carril exclusivo.
  const [geoSep, geoTachas] = useMemo(() => {
    const sep: THREE.BufferGeometry[] = [], tac: THREE.BufferGeometry[] = [];
    for (const r of carril) {
      for (let x = r.x0 + 1.2; x < r.x1 - 1; x += 3) {
        if (CANTEROS.some(([a, b]) => x + 2.2 > a && x - 1 < b)) continue;
        const g = new THREE.BoxGeometry(1.1, 0.09, 0.16); g.translate(x, 0.045, 0); sep.push(g);
        const t = new THREE.BoxGeometry(0.14, 0.035, 0.14); t.translate(x + 1.5, 0.018, 0); tac.push(t);
      }
    }
    return [mergeSimple(sep), mergeSimple(tac)];
  }, [carril]);
  const leyendas = [-125, -100, -50, 30, 52, 80, 125, 150].filter((x) => !sobreCalle(x - 2, x + 2, 'norte') && (x < PLAZA_ASCENSOR.x0 - 2 || x > PLAZA_ASCENSOR.x1 + 2) && !CRUCES_FASCIO.some((c) => x + 2 > c.x0 && x - 2 < c.x1));
  return (
    <group name="darsena-exclusiva">
      {carril.map((r, i) => (
        <mesh key={i} geometry={geos[i]} position={[(r.x0 + r.x1) / 2, 0.003, zc]} material={m.asfaltoBus} receiveShadow />
      ))}
      <mesh geometry={geoSep} position={[0, 0, -T.anchoCarril]} material={m.pinturaAmarilla} castShadow />
      <mesh geometry={geoTachas} position={[0, 0, -T.anchoCarril]} material={m.ledCalido} />
      {leyendas.map((x) => (
        <Leyenda key={x} x={x} z={zc} texto="SOLO BUS" />
      ))}
      <Canteros />
      <Darsena xc={X_DETENIDO} />
      <Darsena xc={X_DETENIDO_SECUNDARIA} />
    </group>
  );
}
