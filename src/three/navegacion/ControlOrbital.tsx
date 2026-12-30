import * as THREE from 'three';
import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { useEscena } from '../../store/useEscena';
import type { Waypoint } from '../../config/propuestaConfig';
import { suave } from '../util/geometria';
import { VISTA_INICIAL, waypointPendiente } from './waypoints';

/** Modo 3: maqueta urbana orbital (arrastrar = girar, rueda/pinza = zoom). */
export function ControlOrbital() {
  const ref = useRef<OrbitImpl>(null);
  // Solo en desarrollo: acceso a la órbita para capturas automáticas de control visual.
  useEffect(() => { if (import.meta.env.DEV) (window as unknown as { __orbita?: OrbitImpl | null }).__orbita = ref.current; });
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  const tamano = () => get().size;
  const [objetivoEntrada] = useState(() => {
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const distancia = camera.position.equals(VISTA_INICIAL.pos)
      ? VISTA_INICIAL.pos.distanceTo(VISTA_INICIAL.objetivo)
      : 10;
    return camera.position.clone().addScaledVector(dir, distancia);
  });
  const anim = useRef<{ p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; k: number } | null>(null);
  const wp = useEscena((s) => s.waypoint);

  /** En pantallas verticales entra menos a los costados: a los lugares elegidos se los mira desde más lejos. */
  const destino = (w: Waypoint): [THREE.Vector3, THREE.Vector3] => {
    const pos = new THREE.Vector3(...w.posicion), obj = new THREE.Vector3(...w.objetivo);
    const { width, height } = tamano();
    if ('tipo' in w && width < height * 0.8) pos.sub(obj).multiplyScalar(1.45).add(obj);
    return [pos, obj];
  };
  const volar = (pos: THREE.Vector3, obj: THREE.Vector3) => {
    const c = ref.current;
    if (!c) return;
    anim.current = { p0: camera.position.clone(), p1: pos, t0: c.target.clone(), t1: obj, k: 0 };
  };

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = waypointPendiente();
    if (w) volar(...destino(w));
    else {
      c.target.copy(objetivoEntrada);
      c.target.y = Math.max(0.5, c.target.y);
    }
    c.update();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const w = waypointPendiente();
    if (w) volar(...destino(w));
  }, [wp]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dt) => {
    const a = anim.current, c = ref.current;
    if (!a || !c) return;
    a.k = Math.min(1, a.k + dt / 1.6);
    const e = suave(a.k);
    camera.position.lerpVectors(a.p0, a.p1, e);
    c.target.lerpVectors(a.t0, a.t1, e);
    c.update();
    if (a.k >= 1) anim.current = null;
  });

  return (
    <OrbitControls
      ref={ref}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minDistance={1.5}
      maxDistance={600}
      onStart={() => (anim.current = null)}
    />
  );
}
