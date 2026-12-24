/** @param {'campana' | 'comercial'} edicion */
export function urlEdicion(edicion, env = process.env) {
  const valor = edicion === 'campana'
    ? env.CAMPANA_URL
    : env.COMERCIAL_URL || 'https://corredor-fascio-xr.vercel.app/';
  if (!valor) return null;
  const url = new URL(valor);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('La URL de publicación debe ser HTTPS y no incluir credenciales, parámetros ni fragmentos.');
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

/** @param {'campana' | 'comercial'} edicion */
export function archivosQR(edicion) {
  return { qr: `qr-ar-${edicion}.svg`, cartel: `cartel-parada-${edicion}.svg` };
}
