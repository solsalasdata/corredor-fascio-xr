import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useEscena } from '../../store/useEscena';

const BASE = `${import.meta.env.BASE_URL}ar/`;
const DRACO = `${BASE}vendor/draco/`;
const url = (e: 'actual' | 'propuesta') => `${BASE}maqueta-${e}.glb`;

/** Adelanta la descarga de la maqueta para que aparezca apenas se abre la sesión. */
export const precargarMaqueta = () => { useGLTF.preload(url('propuesta'), DRACO); useGLTF.preload(url('actual'), DRACO); };

function Modelo({ estado, visible }: { estado: 'actual' | 'propuesta'; visible: boolean }) {
  const { scene } = useGLTF(url(estado), DRACO);
  // Copia propia, apoyada en y = 0 (la barranca queda por debajo del nivel de la vereda en el archivo).
  const obj = useMemo(() => {
    const o = scene.clone();
    o.position.y = -new THREE.Box3().setFromObject(o).min.y;
    return o;
  }, [scene]);
  return <primitive object={obj} visible={visible} />;
}

/** La maqueta del celular (1:200, 70 cm de largo) se muestra al doble: entra en una mesa y se ve el detalle. */
const ESCALA = 2;
const ALTO = 0.75, DISTANCIA = 1.05;

/**
 * Realidad mixta en cualquier lugar: la avenida como una maqueta a la altura de una mesa, delante de quien usa los
 * lentes. Se agarra y se mueve con el gatillo o pellizcando; el tamaño y el giro se cambian desde el menú.
 */
export function MaquetaMesa() {
  const estado = useEscena((s) => s.estado);
  const escala = useEscena((s) => s.escalaMaqueta);
  const giro = useEscena((s) => s.giroMaqueta);
  const cam = useThree((s) => s.gl.xr.getCamera());
  const g = useRef<THREE.Group>(null);
  const ubicada = useRef(false);
  const agarre = useRef<{ id: number; resto: THREE.Vector3 } | null>(null);

  useEffect(precargarMaqueta, []);

  // Primer cuadro con la cabeza ubicada: se apoya adelante, a la altura de una mesa.
  useFrame(() => {
    const o = g.current;
    if (!o || ubicada.current || cam.position.lengthSq() === 0) return;
    const yaw = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ').y;
    o.position.set(cam.position.x - Math.sin(yaw) * DISTANCIA, Math.max(0.3, Math.min(ALTO, cam.position.y - 0.45)), cam.position.z - Math.cos(yaw) * DISTANCIA);
    o.rotation.y = yaw;
    ubicada.current = true;
  });

  const local = (v: THREE.Vector3) => g.current!.parent!.worldToLocal(v.clone());
  return (
    <group ref={g}>
      {/* Media vuelta: adelante quedan la parada y el Ascensor, y las casas de enfrente hacen de fondo. */}
      <group rotation={[0, Math.PI + THREE.MathUtils.degToRad(giro), 0]} scale={ESCALA * escala}>
        <Modelo estado="propuesta" visible={estado !== 'actual'} />
        <Modelo estado="actual" visible={estado === 'actual'} />
        {/* Zona para agarrar: una caja invisible del tamaño de la maqueta */}
        <mesh
          position={[0, 0.1, 0]}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.target as unknown as Element).setPointerCapture(e.pointerId);
            agarre.current = { id: e.pointerId, resto: g.current!.position.clone().sub(local(e.point)) };
          }}
          onPointerMove={(e) => {
            if (agarre.current?.id !== e.pointerId) return;
            g.current!.position.copy(local(e.point)).add(agarre.current.resto);
          }}
          onPointerUp={() => { agarre.current = null; }}
          onPointerCancel={() => { agarre.current = null; }}
        >
          <boxGeometry args={[0.7, 0.2, 0.3]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}
