import { useEffect, useState } from 'react';
import { propuestaConfig } from '../config/propuestaConfig';
import { useEscena } from '../store/useEscena';
import { solicitarXR, useSolicitudXR, xrListo } from '../three/xr/xrStore';
import { esTelefono } from '../three/util/dispositivo';
import './entradaLentes.css';

type Soporte = { vr: boolean; ar: boolean } | null;

const consultar = async (modo: XRSessionMode) => (await navigator.xr?.isSessionSupported(modo).catch(() => false)) ?? false;

/**
 * Entrada para los lentes (`/lentes`): pocas opciones, botones grandes para apuntar con el control o el dedo y la
 * escena preparándose detrás. Si el aparato no abre experiencias inmersivas, ofrece lo que sí funciona ahí.
 */
export function EntradaLentes({ onVolver }: { onVolver: () => void }) {
  const [soporte, setSoporte] = useState<Soporte>(null);
  const lista = useEscena((s) => s.escenaLista);
  const enXR = useEscena((s) => s.enXR);
  const solicitud = useSolicitudXR((s) => s.solicitud);

  useEffect(() => {
    void xrListo.then(async () => {
      const [vr, ar] = await Promise.all([consultar('immersive-vr'), consultar('immersive-ar')]);
      const celular = esTelefono();
      const s = { vr: vr && !celular, ar: ar && !celular };
      setSoporte(s);
      // Recién ahora se carga la escena: en un aparato sin versión inmersiva no se baja nada de más.
      if (s.vr || s.ar) useEscena.getState().setConLentes(true);
    });
  }, []);

  if (enXR) return <div className="lentes"><p className="lentes-estado" role="status">Ya estás adentro. Para salir, usá el botón de menú de los lentes.</p></div>;

  const abriendo = solicitud?.estado === 'pendiente';
  const entrarAR = (vista: 'mesa' | 'real') => { useEscena.getState().setVistaAR(vista); void solicitarXR('AR'); };
  const inmersivo = soporte && (soporte.vr || soporte.ar);

  return (
    <main className="lentes">
      <div className="lentes-caja">
        <p className="lentes-firma">{propuestaConfig.hud.firma}</p>
        <h1>{propuestaConfig.hud.lugar}</h1>
        {!soporte && <p className="lentes-estado" role="status">Buscando los lentes…</p>}
        {inmersivo && (
          <>
            <p className="lentes-estado" role="status">{abriendo ? 'Abriendo…' : lista ? 'Todo listo. Elegí cómo verla:' : 'Preparando la avenida, unos segundos…'}</p>
            {soporte.vr && (
              <button type="button" className="principal" disabled={!lista || abriendo} onClick={() => void solicitarXR('VR')}>
                <b>Caminar por la parada</b><span>La avenida a tamaño real, alrededor tuyo</span>
              </button>
            )}
            {soporte.ar && (
              <>
                <button type="button" disabled={!lista || abriendo} onClick={() => entrarAR('mesa')}>
                  <b>Maqueta sobre la mesa</b><span>La avenida en miniatura en tu propio ambiente</span>
                </button>
                <button type="button" disabled={!lista || abriendo} onClick={() => entrarAR('real')}>
                  <b>La parada en tu lugar</b><span>A tamaño real: mejor al aire libre o sobre la avenida</span>
                </button>
              </>
            )}
            {soporte.vr && <a href="?view=render"><b>Foto 360° realista</b><span>La imagen con más detalle, desde un punto fijo</span></a>}
          </>
        )}
        {soporte && !inmersivo && (
          <>
            <p className="lentes-estado">Este aparato no abre la versión inmersiva. Podés verla así:</p>
            <a className="principal" href="?view=render"><b>Foto 360° realista</b><span>Mové el celular o arrastrá para mirar alrededor</span></a>
            <a href="./ar/"><b>Maqueta en tu mesa</b><span>Con la cámara del celular</span></a>
            <a href="?view=3d&vista=refugio"><b>Recorrer la parada en 3D</b><span>En la pantalla, sin lentes</span></a>
          </>
        )}
        {solicitud?.estado === 'fallida' && <p className="lentes-error" role="alert">No se pudo abrir. Aceptá los permisos que piden los lentes y volvé a intentar.</p>}
        <button type="button" className="lentes-volver" onClick={onVolver}>Ver la propuesta</button>
      </div>
    </main>
  );
}
