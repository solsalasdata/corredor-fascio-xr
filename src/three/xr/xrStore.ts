import { createXRStore } from '@react-three/xr';
import { create } from 'zustand';

/**
 * Solo en `npm run dev`: con `?emular=quest3` se inyecta el emulador de Meta Quest 3 (IWER) para probar
 * la sesión de realidad mixta sin casco. En el build de producción el emulador ni siquiera se publica
 * (ver `sinEmuladorXR` en vite.config.ts).
 */
const emularQuest = import.meta.env.DEV && typeof location !== 'undefined'
  && new URLSearchParams(location.search).get('emular') === 'quest3';

/** Quien usa lentes por primera vez aprieta despacio: con los 300 ms por defecto el toque se perdía. */
const TOQUE = { clickThresholdMs: 1200 };

/** Store WebXR (Meta Quest 3 / 3S): controles Touch Plus y seguimiento de manos, VR completo y realidad mixta. */
export const xrStore = createXRStore({
  emulate: false,
  offerSession: false,
  // Modelos de los controles del Quest 2/3/3S/Pro y de las manos servidos por la propia app (sin depender del CDN ni
  // del wifi del lugar). Los demás controles (p. ej. Quest 1) siguen viniendo de jsDelivr: ver public/xr-perfiles/profilesList.json.
  baseAssetPath: typeof document === 'undefined' ? undefined : new URL('xr-perfiles/', document.baseURI).href,
  // Más nitidez en el centro de la mirada y menos en los bordes.
  foveation: 0.7,
  // Por defecto se pediría la frecuencia más alta (120 Hz en el Quest 3), que esta escena no sostiene: mejor 72 parejos.
  frameRate: (disponibles) => Array.from(disponibles).sort((a, b) => a - b).find((f) => f >= 72) ?? false,
  controller: { teleportPointer: false, rayPointer: TOQUE, grabPointer: TOQUE },
  hand: { teleportPointer: false, rayPointer: TOQUE, touchPointer: TOQUE, grabPointer: TOQUE },
  gaze: TOQUE,
  transientPointer: TOQUE,
});

type Modo = 'VR' | 'AR';
type Solicitud = { modo: Modo; estado: 'pendiente' | 'fallida' };
export const useSolicitudXR = create<{ solicitud: Solicitud | null }>(() => ({ solicitud: null }));

export async function solicitarXR(modo: Modo) {
  if (useSolicitudXR.getState().solicitud?.estado === 'pendiente') return;
  useSolicitudXR.setState({ solicitud: { modo, estado: 'pendiente' } });
  try {
    const anterior = xrStore.getState().session;
    if (anterior) await anterior.end();
    await (modo === 'AR' ? xrStore.enterAR() : xrStore.enterVR());
    useSolicitudXR.setState({ solicitud: null });
  } catch {
    useSolicitudXR.setState({ solicitud: { modo, estado: 'fallida' } });
  }
}

/** Atajo booleano (lo usa el guion de prueba del casco). */
export function cambiarModoXR(ar: boolean) {
  return solicitarXR(ar ? 'AR' : 'VR');
}

export async function cerrarSesionXR() {
  try { await xrStore.getState().session?.end(); } catch { /* La sesión puede haber terminado al perder el contexto. */ }
}

/**
 * Se resuelve cuando `navigator.xr` ya es el definitivo: al instante en uso normal y, con `?emular=quest3`,
 * cuando IWER terminó de instalarse. Consultar la disponibilidad de AR/VR recién después.
 */
export const xrListo: Promise<void> = emularQuest
  // IWER reemplaza el navigator.xr del navegador (Chrome trae uno propio sin visor conectado).
  ? Promise.all([import('iwer'), import('../../store/useEscena')]).then(([{ XRDevice, metaQuest3 }, { useEscena }]) => {
    const casco = new XRDevice(metaQuest3);
    casco.installRuntime({ forceInstall: true });
    // Acceso para el guion de prueba (scripts/probar-casco.mjs).
    (window as unknown as Record<string, unknown>).__pruebaXR = { casco, xrStore, useEscena, cambiarModoXR };
  })
  : Promise.resolve();
