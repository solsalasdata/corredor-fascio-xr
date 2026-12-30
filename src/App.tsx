import { lazy, Suspense, useCallback, useState, type ComponentType } from 'react';
import { CargandoVisor, LimiteVisor, VistaSin3D } from './components/EstadoVisor';
import { ErrorCargaVisor } from './components/ErrorCargaVisor';

// El visor 3D (Canvas, Three.js, WebXR) se descarga y se monta solo al entrar a `viewer`.
const Visor = lazy(() => import('./Visor').catch((error: unknown) => {
  throw new ErrorCargaVisor('No se cargó el visor', { cause: error });
}));
// Herramienta interna para generar los GLB de la AR en celular (`npm run exportar-ar`); no va al build.
const ExportarAR = import.meta.env.DEV ? lazy(() => import('./ar/ExportarAR')) : null;
// Vitrina de vehículos para ajustar el modelado (`?view=taller`); no va al build.
const Taller = import.meta.env.DEV ? lazy(() => import('./dev/Taller')) : null;

// Vista fotorrealista (renders con trazado de rayos y panorama 360°): liviana, carga aparte.
const VistaRender = lazy(() => import('./components/VistaRender'));

type Vista = 'landing' | 'viewer' | 'lentes' | 'comparar' | 'render';

/** La landing se inyecta desde el punto de entrada: comercial (`main.tsx`) o pública de campaña (`main-campana.tsx`). */
export type LandingProps = { onAbrirVisor: (modoStand?: boolean) => void };

const vistaInicial = (): Vista => {
  const vista = new URLSearchParams(window.location.search).get('view');
  return vista === '3d' ? 'viewer' : vista === 'lentes' ? 'lentes' : vista === 'comparar' ? 'comparar' : vista === 'render' ? 'render' : 'landing';
};

export default function App({ Landing }: { Landing: ComponentType<LandingProps> }) {
  const [view, setView] = useState<Vista>(vistaInicial);
  const [stand, setStand] = useState(() => new URLSearchParams(window.location.search).get('modo') === 'stand');
  const [vista3D, setVista3D] = useState(() => new URLSearchParams(window.location.search).get('vista'));
  const [luz, setLuz] = useState(() => new URLSearchParams(window.location.search).get('luz'));
  /** `punto`: vista del visor 3D o toma 360° en la que se entra. */
  const ir = useCallback((v: Vista, modoStand = false, punto: string | null = null) => {
    const url = new URL(window.location.href);
    if (v === 'viewer') url.searchParams.set('view', '3d');
    else if (v === 'render') url.searchParams.set('view', 'render');
    else url.searchParams.delete('view');
    if (v === 'viewer' && modoStand) url.searchParams.set('modo', 'stand');
    else url.searchParams.delete('modo');
    url.searchParams.delete('vista');
    url.searchParams.delete('luz');
    url.searchParams.delete('toma');
    if (punto) url.searchParams.set(v === 'render' ? 'toma' : 'vista', punto);
    url.hash = '';
    window.history.replaceState(null, '', url);
    setStand(modoStand);
    setVista3D(v === 'viewer' ? punto : null);
    setLuz(null);
    setView(v);
  }, []);

  if (ExportarAR && new URLSearchParams(window.location.search).get('view') === 'exportar-ar') return <Suspense fallback={null}><ExportarAR /></Suspense>;
  if (Taller && new URLSearchParams(window.location.search).get('view') === 'taller') return <Suspense fallback={null}><Taller /></Suspense>;
  if (view === 'landing') return <Landing onAbrirVisor={(modoStand) => ir('viewer', modoStand)} />;
  if (view === 'comparar') return <VistaSin3D onVolver={() => ir('landing')} />;
  if (view === 'render') return <Suspense fallback={<CargandoVisor />}><VistaRender onVolver={() => ir('landing')} onVer3D={(lugar) => ir('viewer', false, lugar)} /></Suspense>;
  return (
    <LimiteVisor onVolver={() => ir('landing')}>
      <Suspense fallback={<CargandoVisor />}>
        <Visor lentes={view === 'lentes'} stand={stand} vista3D={vista3D} luz={luz} onFoto360={(toma) => ir('render', false, toma)} onVolver={() => ir('landing')} />
      </Suspense>
    </LimiteVisor>
  );
}
