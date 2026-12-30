import { Suspense, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { AgXToneMapping, Euler, Matrix4, Vector3 } from 'three';
import { xrStore } from './xr/xrStore';
import { muestraActual, muestraPropuesta, useEscena } from '../store/useEscena';
import { Entorno } from './escena/Entorno';
import { Calle } from './escena/Calle';
import { Fachadas } from './escena/Fachadas';
import { Ciudad } from './escena/Ciudad';
import { Trafico } from './escena/Trafico';
import { Tendido } from './escena/Tendido';
import { AscensorUrbano } from './escena/AscensorUrbano';
import { Captura } from './Captura';
import { PoseCamara } from './PoseCamara';
import { FovAdaptable, FOV_BASE } from './FovAdaptable';
import { EstadoActual } from './estados/EstadoActual';
import { PropuestaRemodelada } from './estados/PropuestaRemodelada';
import { Hotspots } from './Hotspots';
import { Lugares } from './Lugares';
import { Guia } from './escena/Guia';
import { Comparador } from './Comparador';
import { VistaTecnica } from './VistaTecnica';
import { PostEfectos } from './PostEfectos';
import { ControlesCamara } from './navegacion/ControlesCamara';
import { VISTA_INICIAL } from './navegacion/waypoints';
import { OrigenXR } from './xr/OrigenXR';
import { FusionXR } from './xr/FusionXR';
import { PanelSimulador } from './xr/PanelSimulador';
import { esMovil } from './util/dispositivo';
import { Escaneo } from './escaneo/Escaneo';
import { hayEscaneo } from './escaneo/escaneo';

function VigilarWebGL() {
  const canvas = useThree((s) => s.gl.domElement);
  const [perdido, setPerdido] = useState(false);
  useEffect(() => {
    const perder = () => setPerdido(true);
    canvas.addEventListener('webglcontextlost', perder);
    return () => canvas.removeEventListener('webglcontextlost', perder);
  }, [canvas]);
  if (perdido) throw new Error('Se perdió el contexto WebGL');
  return null;
}

/** Solo con `?emular=quest3` (dev): deja la escena a mano del guion de prueba del casco. */
function ExponerEscena() {
  const scene = useThree((s) => s.scene);
  useEffect(() => { Object.assign(window, { __escenaXR: scene }); }, [scene]);
  return null;
}
const conPrueba = import.meta.env.DEV && new URLSearchParams(location.search).get('emular') === 'quest3';

/** Escena 3D completa del corredor Av. Fascio. */
export function Escena() {
  const [camaraInicial] = useState(() => {
    const { modoNav, waypoint } = useEscena.getState();
    const lentes = { fov: FOV_BASE, near: 0.12, far: 28000 };
    if (modoNav !== 'orbital' || waypoint) {
      return { ...lentes, position: [-18, 9.5, -7.5] as const };
    }
    const { pos, objetivo } = VISTA_INICIAL;
    const rotation = new Euler().setFromRotationMatrix(new Matrix4().lookAt(pos, objetivo, new Vector3(0, 1, 0)));
    return { ...lentes, position: pos.toArray(), rotation };
  });
  const estado = useEscena((s) => s.estado);
  // Realidad mixta (passthrough): solo se dibuja lo nuevo de la propuesta sobre la calle real.
  const ar = useEscena((s) => s.enAR);
  // Maqueta sobre la mesa: no se dibuja nada a tamaño real.
  const mesa = useEscena((s) => s.enAR && s.vistaAR === 'mesa');
  // Con lentes, los dos estados quedan montados (y unidos en pocas mallas): el antes y después cambia sin tirones.
  const conLentes = useEscena((s) => s.conLentes || s.enXR);
  const sim = useEscena((s) => s.simVR && !s.enXR);
  // Passthrough simulado: la calle del Estado Actual hace de «mundo real» y la parada nueva se superpone.
  const conLentesActivos = useEscena((s) => s.enXR);
  const simAR = useEscena((s) => s.simVR && s.simAR && !s.enXR);
  const reducida = useEscena((s) => s.calidadReducida && !s.modoRender && !s.enXR);
  // Calle real: el escaneo fotográfico reemplaza la calle modelada; la propuesta se monta encima
  const pideReal = useEscena((s) => s.calleReal) && hayEscaneo() && !ar;
  // la calle modelada sigue visible mientras el escaneo carga (y vuelve si falla)
  const real = useEscena((s) => s.estadoEscaneo === 'listo') && pideReal;
  return (
    <Canvas
      shadows={reducida ? false : 'percentage'}
      dpr={reducida ? 1 : [1, esMovil ? 1.5 : 1.75]}
      camera={camaraInicial}
      gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false,
        // En los lentes no hay postproceso: el mismo tono AgX lo aplica el renderizador.
        toneMapping: AgXToneMapping }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        gl.domElement.tabIndex = -1;
        gl.domElement.setAttribute('aria-label', 'Visor 3D. En modo peatón, caminá con WASD o las flechas.');
      }}
      onPointerMissed={() => { const s = useEscena.getState(); s.setHotspot(null); s.setLugar(null); }}
      fallback={<a href="?view=comparar">Tu navegador no puede mostrar el visor. Ver antes y después.</a>}
    >
      <VigilarWebGL />
      <XR store={xrStore}>
        <Suspense fallback={null}>
          <Entorno />
          {pideReal && <Escaneo />}
          {!ar && !mesa && <Ciudad />}
          <group userData={{ fusion: 'comun' }}>
          {!ar && !real && <Calle />}
          {!ar && !real && <Fachadas />}
          {!ar && !real && <Tendido />}
          {!ar && !real && <Trafico />}
          {/* El Ascensor Urbano 2 ya existe: en realidad mixta se ve el real por la cámara, no se superpone el modelo. */}
          {!ar && <AscensorUrbano soloNodo={real} />}
          </group>
          <group userData={{ fusion: 'actual' }} visible={!mesa && (muestraActual(estado) || simAR)}>
            {!real && (conLentes || muestraActual(estado) || simAR) && <EstadoActual sinNodo={simAR && estado === 'propuesta'} />}
          </group>
          <group userData={{ fusion: 'propuesta' }} visible={!mesa && muestraPropuesta(estado)}>
            {(conLentes || muestraPropuesta(estado)) && <PropuestaRemodelada />}
          </group>
          {!sim && !mesa && <Hotspots />}
          {!sim && !conLentesActivos && !real && <Lugares />}
          {!mesa && <Guia />}
          {conLentes && !real && <FusionXR ar={ar} />}
          {!ar && <Comparador />}
          <VistaTecnica />
          <PostEfectos reducida={reducida} />
          <Captura />
        <PoseCamara />
          <FovAdaptable />
        </Suspense>
        <ControlesCamara />
        {sim && <PanelSimulador />}
        <OrigenXR />
        {(conPrueba || import.meta.env.DEV) && <ExponerEscena />}
      </XR>
    </Canvas>
  );
}
