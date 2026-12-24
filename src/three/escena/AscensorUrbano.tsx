import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useEscena } from '../../store/useEscena';
import { useFrame } from '@react-three/fiber';
import { propuestaConfig } from '../../config/propuestaConfig';
import { T, CALLES, bordes, tramos, LAMADRID } from '../../config/trazado';
import { aleatorio, cajaMundo } from '../util/geometria';
import { texHormigonPeinado, texLadrilloVisto, texPasto, texPiedraBola } from '../util/texturas';
import { useMat } from '../util/materiales';
import { restarHuecos } from '../util/piezas';
import { RAMPA, Rampa } from '../modulos/Accesibilidad';
import { Bloque, Caja, Cartel } from './Elementos';
import { geoArbol, materialCorteza } from '../util/arboles';
import { conFoto } from '../util/fotos';

/**
 * ASCENSOR URBANO 2 — frente a la desembocadura de calle Gral. Lamadrid (vereda norte).
 * Explanada de hormigón con bolardos, tótem grafito, pórtico rojo terracota y torre que baja
 * por la barranca hacia calle Storni / B° Belgrano. El borde norte es un balcón abierto (sin edificios).
 */
export const PLAZA_ASCENSOR = { x0: LAMADRID.x - 12, x1: LAMADRID.x + 12, z0: -21, z1: -T.medioAnchoCalzada } as const;
const CX = LAMADRID.x + 3; // eje de la pasarela/pórtico
const Z_MURO = -T.lineaFachada - 0.2;
const { desnivel: DESNIVEL, talud: TALUD } = T.barranca;
const Z_PIE = Z_MURO - TALUD;

/** Cota del terreno al norte (balcón → talud → bajo de B° Belgrano). */
export function cotaNorte(z: number) {
  if (z >= Z_MURO) return 0;
  if (z <= Z_PIE) return -DESNIVEL;
  const k = (Z_MURO - z) / TALUD;
  return -DESNIVEL * (k * k * (3 - 2 * k));
}

function geoTalud(ancho: number, segX: number, ruido: number, semilla: number) {
  const g = new THREE.PlaneGeometry(ancho, 1, segX, 18);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const r = aleatorio(semilla);
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) + 0.5; // 0 = norte (pie), 1 = borde superior
    const z = Z_PIE + t * TALUD - 0.01;
    const n = t > 0.02 && t < 0.98 ? (r() - 0.5) * ruido : 0;
    p.setZ(i, z);
    p.setY(i, cotaNorte(z) + n);
  }
  // UV en metros de mundo (el pasto repite cada 6 m, sin estirarse a lo largo del talud)
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 6, p.getZ(i) / 6);
  g.computeVertexNormals();
  return g;
}

const tHormigonPeinado = texHormigonPeinado();
const tPiedraBola = texPiedraBola();
const tLadrilloVisto = texLadrilloVisto();
const tPasto = texPasto();
const tPastoBajo = (() => { const t = texPasto(52).map.clone(); t.repeat.set(900 / 12, 400 / 12); return t; })();

/** Pone el nombre de la clave a cada material (para reconocerlos al renderizar la escena en Blender). */
function nombrar<T extends Record<string, THREE.Material>>(mats: T, prefijo: string): T {
  for (const [k, m] of Object.entries(mats)) m.name ||= `${prefijo}-${k}`;
  return mats;
}

function useMaterialesLocales() {
  return useMemo(
    () => nombrar({
      grafito: new THREE.MeshStandardMaterial({ color: '#33363b', metalness: 0.35, roughness: 0.55 }),
      gris: new THREE.MeshStandardMaterial({ color: '#7f858c', metalness: 0.7, roughness: 0.4 }),
      terracota: new THREE.MeshStandardMaterial({ color: '#a4402c', roughness: 0.7, userData: { cambia: true } }),
      hormigonClaro: conFoto(new THREE.MeshStandardMaterial({ ...tHormigonPeinado, roughness: 0.9, bumpScale: 1.5 }), 'hormigon', { repite: 3 / 2.4, tinte: '#f4f0e8' }),
      piedra: conFoto(new THREE.MeshStandardMaterial({ ...tPiedraBola, roughness: 0.95 }), 'piedra', { repite: 1 }),
      ladrillo: conFoto(new THREE.MeshStandardMaterial({ ...tLadrilloVisto, roughness: 0.88, bumpScale: 2.5 }), 'ladrillo', { repite: 1 }),
      tronco: materialCorteza({ color: '#c8beb2' }),
      pasto: conFoto(new THREE.MeshStandardMaterial({ ...tPasto, roughness: 1, bumpScale: 2 }), 'pasto', { repite: 6 / 4 }),
      bajo: conFoto(new THREE.MeshStandardMaterial({ map: tPastoBajo, color: '#d9dccb', roughness: 1 }), 'pasto', { repite: [900 / 8, 400 / 8], tinte: '#d9dccb' }),
      led: new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#fff1d0', emissiveIntensity: 1.2 }),
      cono: new THREE.MeshBasicMaterial({ color: '#fff0d8', transparent: true, opacity: 0.028, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, visible: false }),
    }, 'ascensor'),
    [],
  );
}

/** Textura del tótem: logo circular arriba y "ASCENSOR URBANO" en letras blancas apiladas. */
function useTexturaTotem(texto: string) {
  return useMemo(() => {
    const W = 128, Hh = 1216;
    const c = document.createElement('canvas');
    c.width = W; c.height = Hh;
    const x = c.getContext('2d')!;
    x.fillStyle = '#33363b'; x.fillRect(0, 0, W, Hh);
    x.strokeStyle = '#ffffff'; x.lineWidth = 7;
    x.beginPath(); x.arc(W / 2, 80, 40, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#ffffff';
    x.beginPath(); x.moveTo(W / 2, 52); x.lineTo(W / 2 + 18, 76); x.lineTo(W / 2 - 18, 76); x.fill();
    x.beginPath(); x.moveTo(W / 2, 108); x.lineTo(W / 2 + 18, 84); x.lineTo(W / 2 - 18, 84); x.fill();
    x.font = '700 62px Inter, Arial, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const letras = texto.split('');
    const paso = (Hh - 200) / letras.length;
    letras.forEach((l, i) => l.trim() && x.fillText(l, W / 2, 170 + paso * (i + 0.5)));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.2, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0 });
  }, [texto]);
}

function Baranda({ desde, hasta, m }: { desde: [number, number]; hasta: [number, number]; m: THREE.Material }) {
  const dx = hasta[0] - desde[0], dz = hasta[1] - desde[1];
  const L = Math.hypot(dx, dz), ang = Math.atan2(-dz, dx);
  const n = Math.max(1, Math.round(L / 1.5));
  const y0 = T.alturaCordon;
  return (
    <group position={[desde[0], y0, desde[1]]} rotation={[0, ang, 0]}>
      {Array.from({ length: n + 1 }, (_, i) => (
        <Caja key={i} p={[(i * L) / n, 0.5, 0]} s={[0.05, 1, 0.05]} m={m} />
      ))}
      <Caja p={[L / 2, 1.0, 0]} s={[L, 0.06, 0.06]} m={m} />
      <Caja p={[L / 2, 0.55, 0]} s={[L, 0.03, 0.03]} m={m} />
    </group>
  );
}

function Farola({ x, z, haciaX = 1, m }: { x: number; z: number; haciaX?: 1 | -1; m: ReturnType<typeof useMaterialesLocales> }) {
  return (
    <group position={[x, T.alturaCordon, z]}>
      <Caja p={[0, 3, 0]} s={[0.14, 6, 0.14]} m={m.gris} />
      <Caja p={[haciaX * 0.9, 5.95, 0]} s={[1.8, 0.1, 0.12]} m={m.gris} />
      <Caja p={[haciaX * 1.6, 5.87, 0]} s={[0.6, 0.08, 0.28]} m={m.gris} />
      <Caja p={[haciaX * 1.6, 5.82, 0]} s={[0.5, 0.02, 0.22]} m={m.led} sombra={false} />
      <mesh position={[haciaX * 1.6, 2.9, 0]} material={m.cono}>
        <cylinderGeometry args={[0.2, 3.6, 5.8, 24, 1, true]} />
      </mesh>
    </group>
  );
}

/** Bosque instanciado (arboleda densa de la barranca y del Parque Xibi Xibi). */
function Bosque() {
  const m = useMat();
  const ml = useMaterialesLocales();
  const N = 320;
  const VARIANTES = 4;
  const arboles = useMemo(() => {
    const r = aleatorio(77);
    const out: { x: number; z: number; y: number; s: number }[] = [];
    const calles = CALLES.filter((c) => c.cruza).map(bordes);
    while (out.length < N) {
      const x = -230 + r() * 460;
      const z = Z_MURO - 1.8 - Math.pow(r(), 1.6) * 130;
      if (calles.some(([a, b]) => x > a - 3 && x < b + 3)) continue;
      if (x > CX - 5 && x < CX + 5 && z > Z_MURO - 22) continue;
      // árboles de parque: más grandes y frondosos que los de vereda
      out.push({ x, z, y: cotaNorte(z), s: 1.1 + r() * 1.0 });
    }
    return out;
  }, []);
  // Cuatro especies/formas, cada una en dos mallas instanciadas (ramas + follaje calado).
  const grupos = useMemo(() => Array.from({ length: VARIANTES }, (_, v) => {
    const lista = arboles.filter((_, i) => i % VARIANTES === v);
    const geo = geoArbol(v % 2 ? 'oscuro' : 'verde', v, true);
    const o = new THREE.Object3D();
    const mats = lista.map((a, i) => {
      o.position.set(a.x, a.y - 0.1, a.z); o.scale.set(a.s, a.s * (0.9 + (i % 5) * 0.06), a.s); o.rotation.set(0, i * 2.1, 0); o.updateMatrix();
      return o.matrix.clone();
    });
    return { geo, mats, folla: v % 2 ? m.follajeOscuro : m.follaje };
  }), [arboles, m]);
  return (
    <group name="arboleda-barranca">
      {grupos.map((g, v) => (
        <group key={v}>
          <Instancias geo={g.geo.tronco} mat={ml.tronco} mats={g.mats} />
          <Instancias geo={g.geo.hojas} mat={g.folla} mats={g.mats} />
        </group>
      ))}
    </group>
  );
}

function Instancias({ geo, mat, mats }: { geo: THREE.BufferGeometry; mat: THREE.Material; mats: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    mats.forEach((mm, i) => ref.current!.setMatrixAt(i, mm));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [mats]);
  return <instancedMesh ref={ref} args={[geo, mat, mats.length]} castShadow receiveShadow frustumCulled={false} />;
}

/** Viviendas bajas de B° Belgrano al pie de la barranca (silueta de fondo). */
function BarrioBajo() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const N = 140;
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9d2c4', roughness: 0.9 }), []);
  useLayoutEffect(() => {
    const r = aleatorio(31);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    const tonos = ['#d9d2c4', '#c9b8a0', '#e6dfd2', '#b9a48a', '#cfc6b8'];
    for (let i = 0; i < N; i++) {
      const w = 7 + r() * 6, h = 3 + Math.floor(r() * 3) * 2.8, d = 8 + r() * 5;
      o.position.set(-260 + r() * 520, -DESNIVEL + h / 2, Z_PIE - 40 - r() * 160);
      o.scale.set(w, h, d); o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
      ref.current!.setColorAt(i, col.set(tonos[i % tonos.length]));
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, mat, N]} receiveShadow>
      <boxGeometry />
    </instancedMesh>
  );
}

/** Borde norte: murete de piedra bola y ladrillo con pilares, talud verde y calles que bajan. */
export function BordeNorte() {
  const m = useMat();
  const ml = useMaterialesLocales();
  const talud = useMemo(() => geoTalud(900, 120, 1.2, 5), []);
  const tramosMuro = tramos('norte').flatMap(([a, b]) => restarHuecos({ x0: a, x1: b, z0: Z_MURO - 0.35, z1: Z_MURO }, [{ x0: PLAZA_ASCENSOR.x0, x1: PLAZA_ASCENSOR.x1, z0: -50, z1: 0 }]));
  const geoPilar = useMemo(() => cajaMundo(0.45, 1.2, 0.45, 1), []); // ladrillos a escala real
  const pilares = useRef<THREE.InstancedMesh>(null);
  const posPilares = useMemo(() => tramosMuro.flatMap((r) => {
    const out: number[] = [];
    for (let x = r.x0 + 0.3; x <= r.x1 - 0.2; x += 4) out.push(x);
    out.push(r.x1 - 0.25);
    return out;
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    posPilares.forEach((x, i) => { o.position.set(x, 0.6, Z_MURO - 0.17); o.updateMatrix(); pilares.current!.setMatrixAt(i, o.matrix); });
    pilares.current!.instanceMatrix.needsUpdate = true;
  }, [posPilares]);
  return (
    <group name="borde-norte">
      <mesh geometry={talud} material={ml.pasto} receiveShadow />
      <mesh position={[0, -DESNIVEL - 0.02, Z_PIE - 200]} rotation={[-Math.PI / 2, 0, 0]} material={ml.bajo} receiveShadow>
        <planeGeometry args={[900, 400]} />
      </mesh>
      {/* Calles que bajan por la barranca (Senador Pérez y Balcarce) */}
      {CALLES.filter((c) => c.cruza).map((c) => (
        <TaludCalle key={c.id} x={c.x} ancho={c.ancho} m={m.asfalto} />
      ))}
      {/* Murete bajo de piedra bola con pilares cuadrados de ladrillo visto */}
      {tramosMuro.map((r, i) => (
        <group key={i}>
          <Bloque x={[r.x0, r.x1]} y={[0, 0.75]} z={[r.z0, r.z1]} m={ml.piedra} esc={2} />
          <Bloque x={[r.x0, r.x1]} y={[0.75, 0.85]} z={[r.z0 - 0.03, r.z1 + 0.03]} m={ml.ladrillo} esc={1} />
        </group>
      ))}
      <instancedMesh ref={pilares} args={[undefined, ml.ladrillo, posPilares.length]} castShadow receiveShadow>
        <primitive object={geoPilar} attach="geometry" />
      </instancedMesh>
      <Bosque />
      <BarrioBajo />
    </group>
  );
}

function TaludCalle({ x, ancho, m }: { x: number; ancho: number; m: THREE.Material }) {
  const geo = useMemo(() => {
    const g = geoTalud(ancho, 2, 0, 1);
    g.translate(x, 0.03, 0);
    return g;
  }, [x, ancho]);
  return <mesh geometry={geo} material={m} receiveShadow />;
}

/** Ascensor Urbano 2 con su explanada, frente a calle Gral. Lamadrid. */
export function AscensorUrbano({ soloNodo = false }: { soloNodo?: boolean }) {
  const m = useMat();
  const ml = useMaterialesLocales();
  const noche = useEscena((s) => s.horario === 'noche');
  const cabina = useRef<THREE.Group>(null);
  const matTotem = useTexturaTotem(propuestaConfig.nombreAscensor);
  const P = PLAZA_ASCENSOR, hc = T.alturaCordon;
  const huecoRampa = { x0: RAMPA.x0, x1: RAMPA.x1, z0: P.z1 - 1.5, z1: P.z1 };
  const losas = restarHuecos({ x0: P.x0, x1: P.x1, z0: P.z0, z1: P.z1 }, [huecoRampa]);
  const bolardos = useMemo(() => {
    const out: number[] = [];
    for (let x = P.x0 + 0.7; x < P.x1 - 0.5; x += 1.5) if (x < RAMPA.x0 - 0.3 || x > RAMPA.x1 + 0.3) out.push(x);
    return out;
  }, [P.x0, P.x1]);
  useFrame(({ clock }) => {
    if (!cabina.current) return;
    const k = (Math.sin(clock.elapsedTime * 0.25) + 1) / 2;
    cabina.current.position.y = -DESNIVEL + 0.2 + k * (DESNIVEL + hc);
  });
  // Modo Noche: tótem y pórtico retroiluminados, farolas de la explanada encendidas.
  useEffect(() => {
    matTotem.emissiveIntensity = noche ? 2.2 : 0;
    ml.led.emissiveIntensity = noche ? 9 : 1.2;
    ml.cono.visible = noche;
    ml.terracota.emissive.set(noche ? '#a4402c' : '#000000');
    ml.terracota.emissiveIntensity = noche ? 1.1 : 0;
  }, [noche, matTotem, ml]);
  const zTorre0 = P.z0 - 6, zTorre1 = zTorre0 - 4.2;
  const xT = -21.5 + (LAMADRID.x + 18), zT = P.z1 - 3.8;
  return (
    <group name="ascensor-urbano">
      {!soloNodo && <BordeNorte />}
      {/* Explanada de hormigón claro (con rampa en la senda que viene de Lamadrid) */}
      {losas.map((r, i) => (
        <Bloque key={i} x={[r.x0, r.x1]} y={[0, hc]} z={[r.z0, r.z1]} m={ml.hormigonClaro} esc={3} sombra={false} />
      ))}
      <Rampa r={huecoRampa} baja="+z" mat={ml.hormigonClaro} />
      <Bloque x={[P.x0 - 0.3, P.x1 + 0.3]} y={[-DESNIVEL * 0.3, 0]} z={[P.z0 - 0.3, P.z1]} m={m.hormigonOscuro} sombra={false} />
      {/* Bolardos metálicos cilíndricos sobre el cordón */}
      {bolardos.map((x) => (
        <mesh key={x} position={[x, hc + 0.45, P.z1 - 0.35]} material={m.acero} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 0.9, 14]} />
        </mesh>
      ))}
      {/* 3 cubos de hormigón como asientos */}
      {[[-24.6, -12.4], [-26.0, -13.9], [-24.2, -15.4]].map(([x, z], i) => (
        <Caja key={i} p={[x + (LAMADRID.x + 18), hc + 0.25, z]} s={[0.55, 0.5, 0.55]} m={ml.hormigonClaro} />
      ))}
      {/* Tótem grafito con texto vertical y logo */}
      <group position={[xT, hc, zT]}>
        <Caja p={[0, 3.8, 0]} s={[1.0, 7.6, 0.55]} m={ml.grafito} />
      </group>
      {[1, -1].map((s) => (
        <mesh key={s} position={[xT, hc + 3.9, zT + s * 0.281]} rotation={[0, s > 0 ? 0 : Math.PI, 0]} material={matTotem}>
          <planeGeometry args={[0.86, 7.2]} />
        </mesh>
      ))}
      {/* Farolas grises de brazo horizontal */}
      <Farola x={P.x0 + 1.2} z={P.z1 - 1.0} m={ml} />
      <Farola x={P.x1 - 1.2} z={P.z0 + 2.5} haciaX={-1} m={ml} />
      <Farola x={P.x0 + 1.2} z={P.z0 + 2.5} m={ml} />
      {/* Barandas laterales y del borde de la barranca */}
      <Baranda desde={[P.x0 + 0.1, P.z1 - 0.8]} hasta={[P.x0 + 0.1, P.z0 + 0.1]} m={ml.gris} />
      <Baranda desde={[P.x1 - 0.1, P.z1 - 0.8]} hasta={[P.x1 - 0.1, P.z0 + 0.1]} m={ml.gris} />
      <Baranda desde={[P.x0 + 0.1, P.z0 + 0.1]} hasta={[CX - 2.2, P.z0 + 0.1]} m={ml.gris} />
      <Baranda desde={[CX + 2.2, P.z0 + 0.1]} hasta={[P.x1 - 0.1, P.z0 + 0.1]} m={ml.gris} />
      {/* Pórtico de acceso: marco metálico gris oscuro + portal interior rojo terracota + puertas vidriadas */}
      <group position={[CX, hc, P.z0 + 1.0]}>
        <Caja p={[-2.6, 2.3, 0]} s={[0.35, 4.6, 1.6]} m={ml.grafito} />
        <Caja p={[2.6, 2.3, 0]} s={[0.35, 4.6, 1.6]} m={ml.grafito} />
        <Caja p={[0, 4.75, -0.2]} s={[5.6, 0.4, 2.4]} m={ml.grafito} />
        <Caja p={[-1.75, 1.9, -0.35]} s={[1.4, 3.8, 0.9]} m={ml.terracota} />
        <Caja p={[1.75, 1.9, -0.35]} s={[1.4, 3.8, 0.9]} m={ml.terracota} />
        <Caja p={[0, 4.15, -0.35]} s={[4.9, 0.8, 0.9]} m={ml.terracota} />
        <Caja p={[0, 1.4, -0.6]} s={[2.1, 2.8, 0.04]} m={m.vidrio} sombra={false} />
        <Caja p={[0, 1.4, -0.6]} s={[0.05, 2.8, 0.07]} m={ml.grafito} />
        <Cartel texto={propuestaConfig.nombreAscensor + ' 2'} ancho={3.2} alto={0.42} position={[0, 4.15, 0.11]} fondo="#a4402c" />
        <Caja p={[0, 4.53, 1.0]} s={[5.2, 0.04, 0.08]} m={ml.led} sombra={false} />
      </group>
      {/* Pasarela cubierta hasta la torre */}
      <group>
        <Bloque x={[CX - 1.6, CX + 1.6]} y={[hc - 0.3, hc]} z={[zTorre0, P.z0]} m={ml.hormigonClaro} />
        <Bloque x={[CX - 1.75, CX + 1.75]} y={[hc + 3.1, hc + 3.3]} z={[zTorre0, P.z0]} m={ml.grafito} />
        {[-1, 1].map((s) => (
          <group key={s}>
            <Bloque x={[CX + s * 1.6 - 0.04, CX + s * 1.6 + 0.04]} y={[hc, hc + 3.1]} z={[zTorre0, P.z0]} m={m.vidrio} sombra={false} />
            <Baranda desde={[CX + s * 1.5, P.z0]} hasta={[CX + s * 1.5, zTorre0]} m={ml.gris} />
          </group>
        ))}
      </group>
      {/* Torre vertical del ascensor que baja a calle Storni / B° Belgrano */}
      <group>
        <Bloque x={[CX - 2.3, CX + 2.3]} y={[-DESNIVEL, hc + 4.6]} z={[zTorre1, zTorre0]} m={m.vidrio} sombra={false} />
        {[[-2.3, zTorre0], [2.3, zTorre0], [-2.3, zTorre1], [2.3, zTorre1]].map(([dx, z], i) => (
          <Caja key={i} p={[CX + dx, (-DESNIVEL + hc + 4.6) / 2, z]} s={[0.25, DESNIVEL + hc + 4.6, 0.25]} m={ml.grafito} />
        ))}
        {Array.from({ length: 8 }, (_, i) => (
          <Bloque key={i} x={[CX - 2.35, CX + 2.35]} y={[-DESNIVEL + i * 3.4, -DESNIVEL + i * 3.4 + 0.18]} z={[zTorre1 - 0.05, zTorre0 + 0.05]} m={ml.grafito} />
        ))}
        <Bloque x={[CX - 2.5, CX + 2.5]} y={[hc + 4.6, hc + 5.6]} z={[zTorre1 - 0.2, zTorre0 + 0.2]} m={ml.grafito} />
        <Bloque x={[CX - 2.6, CX + 2.6]} y={[-DESNIVEL, -DESNIVEL + 0.2]} z={[zTorre1 - 3, zTorre0 + 0.4]} m={ml.hormigonClaro} />
        <group ref={cabina} userData={{ movil: true }} position={[CX, 0, (zTorre0 + zTorre1) / 2]}>
          <Caja p={[0, 1.25, 0]} s={[2.4, 2.5, 2.4]} m={m.vidrioOscuro} />
          <Caja p={[0, 2.55, 0]} s={[2.5, 0.12, 2.5]} m={ml.terracota} />
        </group>
      </group>
    </group>
  );
}
