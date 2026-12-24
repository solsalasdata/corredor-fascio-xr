/** Celular o tablet: pantalla táctil sin puntero fino. Se usa para aligerar el render en GPUs móviles. */
export const esMovil =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse) and (hover: none)').matches;

/**
 * Teléfono (no visor). Se decide por el navegador y no por el tamaño de pantalla: los visores informan medidas de
 * ventana muy distintas. Un teléfono Android puede decir que admite VR (visores de cartón) y no conviene tratarlo como lentes.
 */
export const esTelefono = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) =>
  /iPhone|iPod|Android.*Mobile/i.test(ua) && !/Quest|OculusBrowser|Pico|\bVR\b|\bXR\b/i.test(ua);
