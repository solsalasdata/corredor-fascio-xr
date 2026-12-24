import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Object3D } from 'three';
import { useEscena } from '../../store/useEscena';
import { fotosListas } from '../util/fotos';
import { fusionar, type Fusion } from './fusion';

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** ¿Alguna pieza nueva sigue «creciendo» desde el suelo (ver `Aparecer`)? Unirla a mitad de camino la dejaría aplastada. */
function creciendo(scene: Object3D) {
  let hay = false;
  scene.traverse((o) => { if (o.userData.creciendo) hay = true; });
  return hay;
}

/**
 * Prepara la escena para los lentes: une las piezas en pocas mallas antes de entrar a la sesión y las muestra solo
 * mientras dura. `ar` llega desde la escena para rehacerse recién cuando la calle ya se desmontó. Se rehace si cambia lo que hay montado (módulos, o el paso entre VR y realidad mixta).
 */
export function FusionXR({ ar }: { ar: boolean }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const enXR = useEscena((s) => s.enXR);
  const modulos = useEscena((s) => s.modulos);
  const vehiculos = useEscena((s) => s.vehiculos);
  const estado = useEscena((s) => s.estado);
  const horario = useEscena((s) => s.horario);
  const vistaTecnica = useEscena((s) => s.vistaTecnica);
  const fusion = useRef<Fusion | null>(null);
  const cuadros = useRef(0);
  /** Pide redibujar el mapa de sombras durante unos cuadros (queda fijo el resto de la sesión). */
  const refrescarSombras = () => { cuadros.current = 3; };

  useEffect(() => {
    if (vistaTecnica) return;
    let vigente = true;
    const preparar = async () => {
      await fotosListas();
      do await pausa(200); while (vigente && creciendo(scene));
      if (!vigente) return;
      const raices: Object3D[] = [];
      scene.traverse((o) => { if (o.userData.fusion) raices.push(o); });
      const f = fusionar(raices);
      fusion.current = f;
      const st = useEscena.getState();
      f.verEstacionados(st.vehiculos);
      f.activar(st.enXR);
      refrescarSombras();
      st.setEscenaLista(true);
      if (import.meta.env.DEV) console.info(`Lentes: ${f.piezas} piezas → ${f.mallas} mallas`);
    };
    void preparar();
    return () => {
      vigente = false;
      fusion.current?.deshacer();
      fusion.current = null;
      useEscena.getState().setEscenaLista(false);
    };
  }, [scene, ar, modulos, vistaTecnica]);

  useEffect(() => { fusion.current?.activar(enXR); }, [enXR]);
  useEffect(() => { fusion.current?.verEstacionados(vehiculos); }, [vehiculos]);
  useEffect(refrescarSombras, [enXR, vehiculos, estado, horario]);

  // Sombras fijas en la sesión: el sol no se mueve y redibujarlas en cada cuadro cuesta tanto como otra escena.
  useFrame(() => {
    gl.shadowMap.autoUpdate = !enXR;
    if (!enXR || cuadros.current <= 0) return;
    cuadros.current--;
    gl.shadowMap.needsUpdate = true;
  });
  useEffect(() => () => { gl.shadowMap.autoUpdate = true; }, [gl]);
  return null;
}
