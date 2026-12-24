import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { Environment } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { T } from '../../config/trazado';
import { muestraActual, muestraPropuesta, useEscena } from '../../store/useEscena';
import { aleatorio } from '../util/geometria';
import { lienzo, textura } from '../util/texturas';
import { CieloNublado } from './CieloNublado';
import { aplicarHorario } from '../util/materiales';
import { HDRI } from '../util/fuentes';
import { decodificarSinXR } from '../util/gainmapSinXR';

/** Presets de iluminación: día despejado, hora dorada, atardecer y noche. */
const PRESETS = {
  nublado: { env: 1, fondo: 1, niebla: '#b7bcbf', sol: [-30, 70, -25], intensidadSol: 0.55, colorSol: '#f2f4f7', spot: 5, sodio: 0 },
  // El sol manda sobre la luz del cielo: con el ambiente más alto las sombras de la parada y los árboles se borraban.
  dia: { env: 0.7, fondo: 1, niebla: '#c9d6e0', sol: [-28, 60, -38], intensidadSol: 5, colorSol: '#fff6e8', spot: 6, sodio: 0 },
  dorada: { env: 0.7, fondo: 1, niebla: '#d9b394', sol: [-80, 18, -36], intensidadSol: 2.9, colorSol: '#ffb36b', spot: 14, sodio: 8 },
  tarde: { env: 0.32, fondo: 0.8, niebla: '#c79c86', sol: [-70, 16, -45], intensidadSol: 1.2, colorSol: '#ffb27a', spot: 45, sodio: 30 },
  noche: { env: 0.55, fondo: 0.9, niebla: '#0a1526', sol: [60, 70, -40], intensidadSol: 0.22, colorSol: '#9db6ff', spot: 70, sodio: 0 },
} as const;

/** Foco de luminaria (apunta hacia abajo, sin sombras) para el Modo Noche. */
function Foco({ p, color, intensidad = 260, angulo = 1.05 }: { p: [number, number, number]; color: string; intensidad?: number; angulo?: number }) {
  const luz = useMemo(() => {
    const l = new THREE.SpotLight(color, intensidad, 26, angulo, 0.85, 1.5);
    l.target.position.set(0, -10, 0);
    l.add(l.target);
    return l;
  }, [color, intensidad, angulo]);
  return <primitive object={luz} position={p} />;
}

/** Ruido de valor 2D (determinístico) para el relieve de los cerros. */
function ruido2(semilla: number) {
  const r = aleatorio(semilla);
  const N = 256, tabla = Array.from({ length: N * N }, () => r());
  const v = (i: number, j: number) => tabla[(((i % N) + N) % N) * N + (((j % N) + N) % N)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const base = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = s(x - i), fy = s(y - j);
    return (v(i, j) * (1 - fx) + v(i + 1, j) * fx) * (1 - fy) + (v(i, j + 1) * (1 - fx) + v(i + 1, j + 1) * fx) * fy;
  };
  return (x: number, y: number, oct = 5) => {
    let t = 0, a = 0.5, f = 1;
    for (let k = 0; k < oct; k++) { t += a * base(x * f, y * f); a *= 0.5; f *= 2.05; }
    return t;
  };
}

/** Textura de ladera con monte (yungas): manchas de copas oscuras y claros de pastizal. */
function texLadera() {
  const r = aleatorio(31);
  const c = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#4d5a3c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const x = r() * w, y = r() * h, rad = 2 + r() * 6;
      const k = r();
      ctx.fillStyle = k < 0.5 ? `rgba(32,44,26,${0.35 + r() * 0.4})` : k < 0.85 ? `rgba(78,92,56,${0.3 + r() * 0.4})` : `rgba(128,124,92,${0.25 + r() * 0.3})`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const t = textura(c);
  t.repeat.set(40, 8);
  return t;
}

/**
 * Cerros de fondo (valle del Río Grande / Xibi Xibi): cordones continuos con relieve de quebradas,
 * cubiertos de monte verde oscuro y más pelados en las cumbres, como se ven desde Av. Fascio.
 */
function Cerros() {
  const geos = useMemo(() => {
    const n = ruido2(9);
    return ([-1, 1] as const).map((lado) => {
      const L = 1800, P = 420;
      const g = new THREE.PlaneGeometry(L, P, 220, 60);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      const verde = new THREE.Color('#ffffff'), cumbre = new THREE.Color('#cfc6b0'), cc = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), zl = pos.getZ(i) + P / 2; // 0 = borde cercano, P = lejano
        // cordones: altura creciente con la distancia + crestas y quebradas
        const env = Math.min(1, zl / (P * 0.55));
        const cresta = 1 - Math.abs(n(x * 0.004 + (lado > 0 ? 50 : 0), zl * 0.006, 4) * 2 - 1);
        const detalle = n(x * 0.03, zl * 0.03, 4);
        const alt = (lado > 0 ? 75 : 95) * env * (0.35 + 0.65 * cresta) + detalle * 14 * env;
        pos.setY(i, alt - 24);
        pos.setZ(i, lado * (280 + zl));
        cc.copy(verde).lerp(cumbre, Math.max(0, Math.min(1, (alt - 70) / 60)) * 0.7);
        col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      // del lado norte la Z se espeja: se invierte el orden de los triángulos para que miren hacia arriba
      if (lado < 0 && g.index) g.setIndex(Array.from(g.index.array).reverse());
      g.computeVertexNormals();
      return g;
    });
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: texLadera(), vertexColors: true, roughness: 1, side: THREE.DoubleSide }), []);
  return <group>{geos.map((g, i) => <mesh key={i} geometry={g} material={mat} receiveShadow={false} />)}</group>;
}

/** Iluminación: HDRI diurno/vespertino, sol con sombras suaves y luces puntuales de la parada. */
export function Entorno() {
  const horario = useEscena((s) => s.horario);
  const estado = useEscena((s) => s.estado);
  const vistaTecnica = useEscena((s) => s.vistaTecnica);
  const enXR = useEscena((s) => s.enXR);
  const enAR = useEscena((s) => s.enAR);
  const sol = useRef<THREE.DirectionalLight>(null);
  const gl = useThree((s) => s.gl);
  const extensiones = useMemo(() => decodificarSinXR(gl), [gl]);
  const pr = PRESETS[horario];
  useEffect(() => aplicarHorario(horario), [horario]);
  useEffect(() => {
    const l = sol.current;
    if (!l) return;
    l.target.position.set(0, 0, 4);
    l.target.updateMatrixWorld();
  }, []);
  const prop = muestraPropuesta(estado), act = muestraActual(estado);
  return (
    <>
      {horario === 'nublado' ? (
        <>
          {/* Cielo cubierto: el mismo domo ilumina la escena (luz difusa pareja, sombras suaves) */}
          <Environment key="nublado" resolution={128} environmentIntensity={pr.env}>
            <CieloNublado brillo={1.25} radio={50} />
          </Environment>
          {!vistaTecnica && !enAR && <CieloNublado />}
        </>
      ) : (
        <Environment key={horario} files={HDRI[horario]} extensions={extensiones} background={!vistaTecnica && !enAR} environmentIntensity={pr.env} backgroundIntensity={pr.fondo} />
      )}
      {!enAR && <fogExp2 attach="fog" args={[pr.niebla, horario === 'noche' ? 0.0022 : horario === 'nublado' ? 0.0019 : 0.0011]} />}
      <directionalLight
        ref={sol}
        position={pr.sol}
        intensity={pr.intensidadSol}
        color={pr.colorSol}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
        shadow-radius={horario === 'nublado' ? 10 : 2.5}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-camera-near={1}
        shadow-camera-far={220}
      />
      {/* Luz LED cálida del refugio (propuesta) */}
      <spotLight position={[T.paradaX, 2.9, -9.2]} angle={1.1} penumbra={0.8} distance={12} decay={1.6} color="#ffd59a" intensity={prop ? pr.spot : 0} target-position={[T.paradaX, 0, -9.2]} />
      {/* Luminaria de sodio existente (estado actual) */}
      {!enXR && <pointLight position={[12, 7.6, 7.6]} distance={18} decay={1.5} color="#ff9a3c" intensity={act ? pr.sodio : 0} />}
      {/* Modo Noche: farolas de Av. Fascio y de la explanada del Ascensor encendidas */}
      {/* En los lentes no van: cada foco se calcula en cada píxel, dos veces. La noche queda con el cielo y las luminarias encendidas. */}
      {horario === 'noche' && !enXR && (
        <>
          {[-85, -45, 12, 55].map((x) => <Foco key={'n' + x} p={[x, 7.7, -8.1]} color="#ffb469" />)}
          {prop && [-64, -28, 13, 40].map((x) => <Foco key={'p' + x} p={[x, 6.8, T.cordonPropuesta - 1]} color="#ffe9c8" />)}
          {!prop && [-48, 12, 52].map((x) => <Foco key={'a' + x} p={[x, 7.7, 8.05]} color="#ffa24d" />)}
          <Foco p={[-27.2, 5.8, -10]} color="#fff1dc" intensidad={200} />
          <Foco p={[-10.4, 5.8, -18.5]} color="#fff1dc" intensidad={200} />
        </>
      )}
      {!enAR && <Cerros />}
    </>
  );
}
