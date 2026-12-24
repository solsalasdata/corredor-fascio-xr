import { create } from 'zustand';
import { propuestaConfig, type ClaveModulo, type ModulosPropuesta } from '../config/propuestaConfig';

export type Estado = 'actual' | 'propuesta' | 'comparar';
export type ModoNav = 'peaton' | 'recorrido' | 'orbital';
export type Horario = 'nublado' | 'dia' | 'dorada' | 'tarde' | 'noche';

export interface HotspotActivo {
  tipo: 'beneficio' | 'problema';
  id: string;
}

interface EstadoEscena {
  estado: Estado;
  modoNav: ModoNav;
  horario: Horario;
  vistaTecnica: boolean;
  modulos: ModulosPropuesta;
  hotspot: HotspotActivo | null;
  /** Cada salto crea un nuevo pedido, incluso cuando se repite el destino. */
  waypoint: { id: string } | null;
  /** Posición del corte del comparador en pantalla: 0 = borde izquierdo (100% Actual), 1 = borde derecho (100% Propuesta). */
  divisor: number;
  /** Joystick táctil del modo peatón (-1..1). */
  joystick: { x: number; y: number };
  /** Posición del peatón a lo largo de la avenida (x, m) para la barra de recorrido. */
  posPeaton: number;
  /** Pedido de salto del peatón a un punto de la avenida (n re-dispara). */
  saltoPeaton: { x: number; n: number } | null;
  /** Paso de trote del peatón (botón en celular, Shift en teclado). */
  trotar: boolean;
  /** Mostrar el escaneo fotográfico de la calle en lugar de la calle modelada. */
  calleReal: boolean;
  /** Estado de carga del escaneo de «Calle real» (la calle modelada se mantiene hasta 'listo'). */
  estadoEscaneo: 'inactivo' | 'cargando' | 'listo' | 'error';
  enXR: boolean;
  /** Hay lentes conectados: la escena se prepara de antemano (ver FusionXR). */
  conLentes: boolean;
  /** Las piezas ya están unidas: la sesión arranca fluida. */
  escenaLista: boolean;
  /** Realidad mixta: maqueta sobre la mesa (en cualquier lugar) o parada a tamaño real. */
  vistaAR: 'mesa' | 'real';
  /** Tamaño y giro (grados) de la maqueta sobre la mesa. */
  escalaMaqueta: number;
  giroMaqueta: number;
  /** Sesión de realidad mixta (passthrough) activa. */
  enAR: boolean;
  /** Colectivos y autos visibles. */
  vehiculos: boolean;
  /** Modo Render: oculta toda la interfaz y etiquetas para capturas limpias. */
  modoRender: boolean;
  calidadReducida: boolean;
  /** Contador de pedidos de captura PNG. */
  capturaN: number;
  /** Simulador de visor en la computadora: primera persona con marco óptico y panel espacial. */
  simVR: boolean;
  /** Passthrough simulado: la calle actual hace de «mundo real» y la parada nueva se superpone. */
  simAR: boolean;
  navPrevia: ModoNav;
  setSimVR: (v: boolean) => void;
  setSimAR: (v: boolean) => void;
  setEstado: (e: Estado) => void;
  alternarEstado: () => void;
  setModoNav: (m: ModoNav) => void;
  setHorario: (h: Horario) => void;
  setVistaTecnica: (v: boolean) => void;
  toggleModulo: (k: ClaveModulo) => void;
  setHotspot: (h: HotspotActivo | null) => void;
  irAWaypoint: (id: string, usarModoSugerido?: boolean) => void;
  setDivisor: (x: number) => void;
  setJoystick: (x: number, y: number) => void;
  setPosPeaton: (x: number) => void;
  caminarHasta: (x: number) => void;
  setTrotar: (v: boolean) => void;
  setCalleReal: (v: boolean) => void;
  setEstadoEscaneo: (e: 'inactivo' | 'cargando' | 'listo' | 'error') => void;
  setEnXR: (v: boolean, ar?: boolean) => void;
  setConLentes: (v: boolean) => void;
  setEscenaLista: (v: boolean) => void;
  setVistaAR: (v: 'mesa' | 'real') => void;
  escalarMaqueta: (factor: number) => void;
  girarMaqueta: (grados: number) => void;
  setVehiculos: (v: boolean) => void;
  setModoRender: (v: boolean) => void;
  setCalidadReducida: (v: boolean) => void;
  pedirCaptura: () => void;
}

export const useEscena = create<EstadoEscena>((set, get) => ({
  estado: propuestaConfig.escena.estadoInicial,
  modoNav: propuestaConfig.escena.modoInicial,
  horario: propuestaConfig.escena.horarioInicial,
  vistaTecnica: false,
  modulos: { ...propuestaConfig.modulosPropuesta },
  hotspot: null,
  waypoint: null,
  divisor: 0.5,
  joystick: { x: 0, y: 0 },
  posPeaton: 0,
  saltoPeaton: null,
  trotar: false,
  calleReal: false,
  estadoEscaneo: 'inactivo',
  enXR: false,
  conLentes: false,
  escenaLista: false,
  vistaAR: 'real',
  escalaMaqueta: 1,
  giroMaqueta: 0,
  enAR: false,
  vehiculos: true,
  modoRender: false,
  calidadReducida: false,
  capturaN: 0,
  simVR: false,
  simAR: false,
  navPrevia: propuestaConfig.escena.modoInicial,
  setSimVR: (v) => {
    const st = get();
    if (!v) { set({ simVR: false, simAR: false, modoNav: st.navPrevia }); return; }
    set({ simVR: true, simAR: false, navPrevia: st.simVR ? st.navPrevia : st.modoNav, modoNav: 'peaton', estado: st.estado === 'comparar' ? 'propuesta' : st.estado, modoRender: false, vistaTecnica: false, hotspot: null });
    get().irAWaypoint('refugio');
  },
  setSimAR: (simAR) => set({ simAR }),
  setEstado: (estado) => set({ estado, hotspot: null }),
  alternarEstado: () => set({ estado: get().estado === 'propuesta' ? 'actual' : 'propuesta', hotspot: null }),
  setModoNav: (modoNav) => set({ modoNav }),
  setHorario: (horario) => set({ horario }),
  setVistaTecnica: (vistaTecnica) => set({ vistaTecnica }),
  toggleModulo: (k) => set({ modulos: { ...get().modulos, [k]: !get().modulos[k] } }),
  setHotspot: (hotspot) => set({ hotspot }),
  irAWaypoint: (id, usarModoSugerido = false) => {
    const wp = propuestaConfig.waypoints.find((w) => w.id === id);
    if (!wp) return;
    const { modoNav, enXR, simVR } = get();
    const cambios: Partial<EstadoEscena> = { waypoint: { id } };
    if (!enXR && (modoNav === 'recorrido' || (usarModoSugerido && !simVR))) cambios.modoNav = wp.modoSugerido;
    set(cambios);
  },
  setDivisor: (divisor) => set({ divisor }),
  setJoystick: (x, y) => set({ joystick: { x, y } }),
  setPosPeaton: (posPeaton) => { if (Math.abs(posPeaton - get().posPeaton) > 0.5) set({ posPeaton }); },
  caminarHasta: (x) => set({ modoNav: 'peaton', hotspot: null, saltoPeaton: { x, n: (get().saltoPeaton?.n ?? 0) + 1 } }),
  setTrotar: (trotar) => set({ trotar }),
  setCalleReal: (calleReal) => set(calleReal ? { calleReal, estadoEscaneo: 'cargando' } : { calleReal }),
  setEstadoEscaneo: (estadoEscaneo) => set({ estadoEscaneo }),
  setEnXR: (enXR, ar = false) => {
    const st = get();
    // En los lentes no hay deslizador de comparación ni vista técnica.
    set({ enXR, enAR: enXR && ar, ...(enXR ? { vistaTecnica: false, estado: st.estado === 'comparar' ? 'propuesta' : st.estado } : {}) });
  },
  setConLentes: (conLentes) => set({ conLentes }),
  setEscenaLista: (escenaLista) => set({ escenaLista }),
  setVistaAR: (vistaAR) => set({ vistaAR }),
  escalarMaqueta: (f) => set({ escalaMaqueta: Math.min(3, Math.max(0.4, get().escalaMaqueta * f)) }),
  girarMaqueta: (g) => set({ giroMaqueta: (get().giroMaqueta + g) % 360 }),
  setVehiculos: (vehiculos) => set({ vehiculos }),
  setModoRender: (modoRender) => set(modoRender ? { modoRender, vistaTecnica: false, hotspot: null } : { modoRender }),
  setCalidadReducida: (calidadReducida) => set({ calidadReducida }),
  pedirCaptura: () => set({ capturaN: get().capturaN + 1 }),
}));

export const muestraActual = (e: Estado) => e !== 'propuesta';
export const muestraPropuesta = (e: Estado) => e !== 'actual';
