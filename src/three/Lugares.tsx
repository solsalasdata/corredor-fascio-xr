import * as THREE from 'three';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { casasDe, LUGARES, lugarPorId, type Lugar } from '../config/lugares';
import { useEscena, type Estado } from '../store/useEscena';
import { aristasDeFrente } from './escena/Fachadas';

/** Color del contorno: por encima de 1 para que el resplandor (bloom) lo haga brillar. */
const COLOR = new THREE.Color(0.25, 1.9, 3.4);

/** Aristas vivas de las piezas de un objeto de la escena, en coordenadas de mundo. */
function aristasDeObjeto(raiz: THREE.Object3D, out: number[]) {
  const a = new THREE.Vector3();
  raiz.updateWorldMatrix(true, true);
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.geometry.type === 'PlaneGeometry') return;
    const e = new THREE.EdgesGeometry(m.geometry, 40), p = e.attributes.position;
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); out.push(a.x, a.y, a.z); }
    e.dispose();
  });
}

function aristasDe(l: Lugar, escena: THREE.Object3D, estado: Estado): number[] {
  const out: number[] = [];
  const sumar = (nombre: string) => { const o = escena.getObjectByName(nombre); if (o) aristasDeObjeto(o, out); };
  if (l.tipo === 'casa') { out.push(...aristasDeFrente(l.frente!.n)); sumar(`rasgos-${l.frente!.n}`); }
  if (l.tipo === 'cuadra') for (const c of casasDe(l.id === 'cuadra-900' ? 900 : 1000)) out.push(...aristasDeFrente(c.frente!.n));
  if (l.tipo === 'parada') sumar(estado === 'actual' ? 'refugio-existente' : 'refugio-inteligente');
  if (l.tipo === 'ascensor') ['totem', 'portico', 'torre'].forEach((n) => sumar(`ascensor-contorno-${n}`));
  return out;
}

/** Contorno luminoso: líneas de grosor fijo en pantalla y, más tenue, lo que queda detrás de árboles o autos. */
function Contorno({ lugar, elegido }: { lugar: Lugar; elegido: boolean }) {
  const escena = useThree((s) => s.scene);
  const estado = useEscena((s) => s.estado);
  const nacio = useRef(-1);
  const grupo = useMemo(() => {
    const puntos = aristasDe(lugar, escena, estado);
    if (!puntos.length) return null;
    const geo = new LineSegmentsGeometry().setPositions(puntos);
    const fina = lugar.tipo === 'cuadra' ? 0.6 : 1;
    const linea = (depthTest: boolean, linewidth: number) => {
      const o = new LineSegments2(geo, new LineMaterial({ linewidth: linewidth * fina, transparent: true, depthTest, depthWrite: false, opacity: 0 }));
      o.material.color.copy(COLOR);
      o.renderOrder = 9;
      o.raycast = () => {};
      return o;
    };
    const g = new THREE.Group();
    g.add(linea(true, 2.6), linea(false, 1.3));
    return g;
  }, [lugar, escena, estado]);
  useEffect(() => () => {
    for (const o of (grupo?.children ?? []) as LineSegments2[]) { o.geometry.dispose(); o.material.dispose(); }
  }, [grupo]);
  useFrame(({ clock }) => {
    if (!grupo) return;
    if (nacio.current < 0) nacio.current = clock.elapsedTime;
    const t = clock.elapsedTime - nacio.current;
    // aparece rápido; si quedó elegido, tras el vuelo baja para dejar ver la fachada
    const nivel = Math.min(1, t * 5) * (elegido ? 0.5 + 0.5 * THREE.MathUtils.clamp((4 - t) / 1.2, 0, 1) : 1);
    const [delante, detras] = grupo.children as LineSegments2[];
    delante.material.opacity = nivel;
    detras.material.opacity = nivel * 0.22;
  });
  return grupo && <primitive object={grupo} />;
}

const cajaDe = ([x0, x1, y0, y1, z0, z1]: NonNullable<Lugar['caja']>) => ({
  centro: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] as const, medidas: [x1 - x0, y1 - y0, z1 - z0] as const,
});

/** Volúmenes invisibles que se tocan, contorno del que está bajo el mouse y del elegido, y su nombre. */
export function Lugares() {
  const elegido = useEscena((s) => s.lugar);
  const resaltado = useEscena((s) => s.resaltado);
  const oculto = useEscena((s) => s.modoRender || s.vistaTecnica || s.modoNav === 'recorrido');
  const { setResaltado, irAWaypoint } = useEscena.getState();
  const [tocables] = useState(() => LUGARES.filter((l) => l.caja).map((l) => ({ l, ...cajaDe(l.caja!) })));
  useEffect(() => () => { setResaltado(null); document.body.style.cursor = ''; }, [setResaltado]);
  if (oculto) return null;
  const actual = lugarPorId(elegido), sobre = resaltado === elegido ? null : lugarPorId(resaltado);
  return (
    <group name="lugares" userData={{ noExportarAR: true }}>
      {tocables.map(({ l, centro, medidas }) => (
        <mesh
          key={l.id}
          visible={false}
          position={centro as unknown as THREE.Vector3Tuple}
          onPointerMove={(e) => { e.stopPropagation(); if (e.pointerType === 'mouse' && !e.buttons) { setResaltado(l.id); document.body.style.cursor = 'pointer'; } }}
          onPointerOut={() => { if (useEscena.getState().resaltado === l.id) setResaltado(null); document.body.style.cursor = ''; }}
          onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); irAWaypoint(l.id); }}
        >
          <boxGeometry args={medidas as unknown as [number, number, number]} />
        </mesh>
      ))}
      {actual && <Contorno key={actual.id} lugar={actual} elegido />}
      {sobre && <Contorno key={sobre.id} lugar={sobre} elegido={false} />}
      {sobre?.caja && (
        <Html position={[(sobre.caja[0] + sobre.caja[1]) / 2, sobre.caja[3] + 0.9, sobre.caja[4]]} center zIndexRange={[0, 0]} style={{ pointerEvents: 'none' }}>
          <div className="lugar-etiqueta">{sobre.titulo}</div>
        </Html>
      )}
    </group>
  );
}
