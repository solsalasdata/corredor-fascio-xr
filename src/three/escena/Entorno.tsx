import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Environment } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { T } from '../../config/trazado';
import { muestraActual, muestraPropuesta, useEscena } from '../../store/useEscena';
import { CieloNublado } from './CieloNublado';
import { cieloNoche } from './cieloNoche';
import { CieloMezcla } from './CieloMezcla';
import { aplicarHorario } from '../util/materiales';
import { enHorarioFijo, segunMomento, tramoDe } from '../util/momento';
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

type Preset = { env: number; fondo: number; niebla: string; sol: [number, number, number]; intensidadSol: number; colorSol: string; spot: number; sodio: number };

/** Iluminación de un punto cualquiera del deslizador: mezcla los horarios vecinos. */
function presetEn(t: number): Preset {
  const { a, b, k } = tramoDe(t), A = PRESETS[a as 'dia'] as Preset, B = PRESETS[b as 'dia'] as Preset;
  const n = (c: 'env' | 'fondo' | 'spot' | 'sodio') => A[c] + (B[c] - A[c]) * k;
  const color = (x: string, y: string, q: number) => `#${new THREE.Color(x).lerp(new THREE.Color(y), q).getHexString()}`;
  const base = { env: n('env'), fondo: n('fondo'), spot: n('spot'), sodio: n('sodio'), niebla: color(A.niebla, B.niebla, k) };
  if (b === 'noche') {
    // el sol se apaga en el horizonte y después sale la luna: no cruza el cielo de un lado al otro
    const luna = k > 0.55, q = luna ? B : A;
    return { ...base, sol: q.sol, colorSol: q.colorSol, intensidadSol: q.intensidadSol * (luna ? (k - 0.55) / 0.45 : 1 - k / 0.55) };
  }
  return { ...base, sol: A.sol.map((v, i) => v + (B.sol[i] - v) * k) as Preset['sol'], colorSol: color(A.colorSol, B.colorSol, k), intensidadSol: A.intensidadSol + (B.intensidadSol - A.intensidadSol) * k };
}

/** Foco de luminaria (apunta hacia abajo, sin sombras) para el Modo Noche. */
function Foco({ p, color, intensidad = 260, angulo = 1.05 }: { p: [number, number, number]; color: string; intensidad?: number; angulo?: number }) {
  const luz = useMemo(() => {
    const l = new THREE.SpotLight(color, intensidad, 26, angulo, 0.85, 1.5);
    l.target.position.set(0, -10, 0);
    l.add(l.target);
    return l;
  }, [color, angulo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { luz.intensity = intensidad; }, [luz, intensidad]);
  return <primitive object={luz} position={p} />;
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
  const momento = useEscena((s) => s.momento);
  const mezcla = horario !== 'nublado' && !enXR && !enHorarioFijo(momento);
  const pr = useMemo(() => (mezcla ? presetEn(momento) : PRESETS[horario] as unknown as Preset), [mezcla, momento, horario]);
  const farolas = mezcla ? segunMomento(momento, 0, 0, 0, 1) : 1;
  useEffect(() => aplicarHorario(horario, momento), [horario, momento]);
  useEffect(() => {
    const l = sol.current;
    if (!l) return;
    l.target.position.set(0, 0, 4);
    l.target.updateMatrixWorld();
  }, []);
  const fondo = !vistaTecnica && !enAR;
  const cieloFijo = horario === 'nublado' ? null : horario === 'noche'
    ? <Environment key="noche" map={cieloNoche()} background={fondo} environmentIntensity={PRESETS.noche.env} backgroundIntensity={PRESETS.noche.fondo} />
    : <Environment key={horario} files={HDRI[horario]} extensions={extensiones} background={fondo} environmentIntensity={PRESETS[horario].env} backgroundIntensity={PRESETS[horario].fondo} />;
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
        // mientras bajan los cielos vecinos (la primera vez que se mueve el deslizador) queda el del horario más cercano
        <Suspense fallback={cieloFijo}>
          {mezcla ? <CieloMezcla momento={momento} luz={pr.env} fondo={pr.fondo} visible={fondo} /> : cieloFijo}
        </Suspense>
      )}
      {!enAR && <fogExp2 attach="fog" args={[pr.niebla, horario === 'nublado' ? 0.0002 : segunMomento(momento, 0.00011, 0.00011, 0.00011, 0.00035)]} />}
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
          {[-85, -45, 12, 55].map((x) => <Foco key={'n' + x} p={[x, 7.7, -8.1]} color="#ffb469" intensidad={260 * farolas} />)}
          {prop && [-64, -28, 13, 40].map((x) => <Foco key={'p' + x} p={[x, 6.8, T.cordonPropuesta - 1]} color="#ffe9c8" intensidad={260 * farolas} />)}
          {!prop && [-48, 12, 52].map((x) => <Foco key={'a' + x} p={[x, 7.7, 8.05]} color="#ffa24d" intensidad={260 * farolas} />)}
          <Foco p={[-27.2, 5.8, -10]} color="#fff1dc" intensidad={200 * farolas} />
          <Foco p={[-10.4, 5.8, -18.5]} color="#fff1dc" intensidad={200 * farolas} />
        </>
      )}
    </>
  );
}
