import * as THREE from 'three';
import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import { propuestaConfig } from '../../config/propuestaConfig';
import { useEscena } from '../../store/useEscena';
import { FUENTE_BOLD } from '../util/fuentes';
import { solicitarXR, useSolicitudXR } from './xrStore';
import { alinearAqui, girarModelo } from './ajusteAR';

const P = propuestaConfig.paletaCampana;

export function Boton({ x, y, w, h = 0.1, texto, activo, onClick, color = P.primario }: { x: number; y: number; w: number; h?: number; texto: string; activo?: boolean; onClick: () => void; color?: string }) {
  const [hover, setHover] = useState(false);
  return (
    <group position={[x, y, 0]}>
      <mesh
        onClick={(e) => { e.stopPropagation(); onClick(); }}
        onPointerOver={() => setHover(true)}
        onPointerOut={() => setHover(false)}
      >
        <boxGeometry args={[w, h, 0.014]} />
        <meshBasicMaterial color={activo ? color : hover ? '#2b4a75' : '#16335a'} toneMapped={false} />
      </mesh>
      <Text font={FUENTE_BOLD} fontSize={Math.min(0.026, h * 0.3)} maxWidth={w * 0.9} textAlign="center" color="#ffffff" anchorX="center" anchorY="middle" position={[0, 0, 0.009]}>
        {texto}
      </Text>
    </group>
  );
}

const yawDe = (q: THREE.Quaternion) => new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
const DIST = 0.6, BAJO = 0.5;

/**
 * Sigue a la cabeza con demora (como los menús del sistema del Quest): se queda quieto mientras se mira
 * alrededor y se reacomoda adelante, a la altura del pecho, cuando la persona camina o se da vuelta.
 */
function SigueCabeza({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const cam = useThree((s) => s.gl.xr.getCamera());
  const meta = useRef({ pos: new THREE.Vector3(), yaw: 0, siguiendo: true });
  const ubicarMeta = () => {
    const yaw = yawDe(cam.quaternion);
    meta.current.yaw = yaw;
    meta.current.pos.set(cam.position.x - Math.sin(yaw) * DIST, cam.position.y - BAJO, cam.position.z - Math.cos(yaw) * DIST);
  };
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || cam.position.lengthSq() === 0) return;
    const m = meta.current;
    const yaw = yawDe(cam.quaternion);
    const dYaw = Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y));
    const dx = cam.position.x - g.position.x, dz = cam.position.z - g.position.z;
    if (Math.abs(dYaw) > 0.9 || Math.hypot(dx, dz) > 1.3 || Math.abs(cam.position.y - BAJO - g.position.y) > 0.35) m.siguiendo = true;
    if (!m.siguiendo) return;
    ubicarMeta();
    const k = 1 - Math.exp(-dt * 4);
    g.position.lerp(m.pos, k);
    const d = Math.atan2(Math.sin(m.yaw - g.rotation.y), Math.cos(m.yaw - g.rotation.y));
    g.rotation.y += d * k;
    if (g.position.distanceTo(m.pos) < 0.02 && Math.abs(d) < 0.02) m.siguiendo = false;
  });
  useEffect(() => { meta.current.siguiendo = true; }, []);
  return <group ref={ref}>{children}</group>;
}

/**
 * Panel espacial flotante (Meta Quest 3 / 3S): queda frente al usuario a la altura del pecho y se opera
 * apuntando con los controles Touch Plus o tocándolo / pellizcando con las manos. Se puede achicar a una
 * pastilla «Menú» para que no tape la vista.
 */
export function PanelVR() {
  const s = useEscena();
  const solicitud = useSolicitudXR((st) => st.solicitud);
  const textoModo = (modo: 'VR' | 'AR', texto: string) =>
    solicitud?.modo !== modo ? texto : solicitud.estado === 'fallida' ? `Reintentar ${modo}` : `Abriendo ${modo}…`;
  const mesa = s.enAR && s.vistaAR === 'mesa';
  // Con la maqueta delante el menú arranca achicado: abierto la taparía.
  const [abierto, setAbierto] = useState(!mesa);
  useEffect(() => setAbierto(!mesa), [mesa]);
  const A = 0.4, B = 0.262;
  const noche = () => s.setHorario(s.horario === 'noche' ? propuestaConfig.escena.horarioInicial : 'noche');
  if (!abierto) {
    return (
      <SigueCabeza>
        <group rotation={[-0.6, 0, 0]} position={[0, -0.05, 0]}>
          <Boton x={0} y={0} w={0.2} h={0.07} texto="Menú" onClick={() => setAbierto(true)} />
        </group>
      </SigueCabeza>
    );
  }
  return (
    <SigueCabeza>
    <group rotation={[-0.6, 0, 0]} scale={0.8}>
      <mesh position={[0, 0, -0.012]}>
        <boxGeometry args={[0.9, 0.62, 0.01]} />
        <meshBasicMaterial color={P.oscuro} transparent opacity={0.86} toneMapped={false} />
      </mesh>
      <Text font={FUENTE_BOLD} fontSize={0.026} color="#fff" anchorX="center" position={[-0.075, 0.265, 0.008]} renderOrder={2}>{propuestaConfig.hud.titulo} · {propuestaConfig.hud.lugar}</Text>
      <Boton x={0.37} y={0.265} w={0.14} h={0.05} texto="Ocultar" onClick={() => setAbierto(false)} />
      {/* 1 · Estado */}
      <Boton x={-0.205} y={0.18} w={A} texto="Estado Actual" activo={s.estado === 'actual'} color={P.alerta} onClick={() => s.setEstado('actual')} />
      <Boton x={0.205} y={0.18} w={A} texto="Propuesta de Sol" activo={s.estado === 'propuesta'} onClick={() => s.setEstado('propuesta')} />
      {/* 2 · Realidad mixta / VR */}
      <Boton x={-0.205} y={0.065} w={A} texto={textoModo('AR', 'Modo Realidad Mixta (AR)')} activo={s.enAR} onClick={() => { if (!s.enAR) void solicitarXR('AR'); }} />
      <Boton x={0.205} y={0.065} w={A} texto={textoModo('VR', 'Modo VR Completo')} activo={!s.enAR} onClick={() => { if (s.enAR) void solicitarXR('VR'); }} />
      {/* 3 · VR: iluminación. Realidad mixta: maqueta sobre la mesa o parada a tamaño real (la luz del lugar es la real). */}
      {s.enAR ? (
        <>
          <Boton x={-0.274} y={-0.05} w={B} texto="Maqueta en la mesa" activo={mesa} onClick={() => s.setVistaAR('mesa')} />
          <Boton x={0} y={-0.05} w={B} texto="Parada a tamaño real" activo={!mesa} onClick={() => s.setVistaAR('real')} />
          {mesa
            ? <Boton x={0.274} y={-0.05} w={B} texto="Girar maqueta" onClick={() => s.girarMaqueta(45)} />
            : <Boton x={0.274} y={-0.05} w={B} texto="Noche" activo={s.horario === 'noche'} onClick={noche} />}
        </>
      ) : (
        <>
          <Boton x={-0.205} y={-0.05} w={A} texto={s.horario === 'dia' ? 'Día · Sol' : 'Día · Nublado'} activo={s.horario !== 'noche'} onClick={() => s.setHorario(s.horario === 'nublado' ? 'dia' : s.horario === 'dia' ? 'nublado' : propuestaConfig.escena.horarioInicial)} />
          <Boton x={0.205} y={-0.05} w={A} texto="Noche" activo={s.horario === 'noche'} onClick={noche} />
        </>
      )}
      {/* 4 · VR: vehículos y saltos rápidos. Realidad mixta: tamaño de la maqueta, o calzar el modelo con la calle real. */}
      {!s.enAR ? (
        <>
          <Boton x={-0.274} y={-0.165} w={B} texto={s.vehiculos ? 'Ocultar Vehículos' : 'Ver Vehículos'} activo={!s.vehiculos} onClick={() => s.setVehiculos(!s.vehiculos)} />
          <Boton x={0} y={-0.165} w={B} texto="Parada Educativa" activo={s.waypoint?.id === 'refugio'} onClick={() => s.irAWaypoint('refugio')} />
          <Boton x={0.274} y={-0.165} w={B} texto="Ascensor Urbano 2" activo={s.waypoint?.id === 'ascensor'} onClick={() => s.irAWaypoint('ascensor')} />
        </>
      ) : mesa ? (
        <>
          <Boton x={-0.205} y={-0.165} w={A} texto="Más chica" onClick={() => s.escalarMaqueta(1 / 1.25)} />
          <Boton x={0.205} y={-0.165} w={A} texto="Más grande" onClick={() => s.escalarMaqueta(1.25)} />
        </>
      ) : (
        <>
          <Boton x={-0.31} y={-0.165} w={0.195} texto="Girar 5° izq." onClick={() => girarModelo(5)} />
          <Boton x={-0.103} y={-0.165} w={0.195} texto="Alinear aquí" onClick={() => alinearAqui()} />
          <Boton x={0.103} y={-0.165} w={0.195} texto="Girar 5° der." onClick={() => girarModelo(-5)} />
          <Boton x={0.31} y={-0.165} w={0.195} texto={s.vehiculos ? 'Ocultar Colectivo' : 'Ver Colectivo'} activo={!s.vehiculos} onClick={() => s.setVehiculos(!s.vehiculos)} />
        </>
      )}
      <Text font={FUENTE_BOLD} fontSize={0.013} color="#9fb3c8" anchorX="center" maxWidth={0.84} textAlign="center" position={[0, -0.262, 0.008]}>
        {mesa
          ? 'Agarrá la maqueta con el gatillo o pellizcando y movela adonde quieras · caminá alrededor para verla de cerca'
          : s.enAR
          ? 'En la avenida: parate en el medio del refugio actual, mirando por la vereda hacia el Ascensor, y tocá «Alinear aquí» · girá de a 5° hasta que el cordón coincida'
          : 'Señalá el piso y apretá el gatillo (o pellizcá) para ir a ese lugar · Joystick izq.: caminar · der.: girar'}
      </Text>
    </group>
    </SigueCabeza>
  );
}
