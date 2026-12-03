// Ubicación aproximada de esta conexión: la deduce Vercel por la IP
// (función /api/geo). Se consulta una vez por sesión del navegador.
import { provinciaPorIso } from './provincias';

const CLAVE = 'geo_conexion';
let enCurso = null;

export function obtenerUbicacion() {
  try {
    const guardada = sessionStorage.getItem(CLAVE);
    if (guardada) return Promise.resolve(JSON.parse(guardada));
  } catch { /* sin storage */ }
  if (!enCurso) {
    enCurso = (async () => {
      try {
        const res = await fetch('/api/geo', { signal: AbortSignal.timeout(4000) });
        if (!res.ok) return null;
        const { pais, region } = await res.json();
        const prov = pais === 'AR' ? provinciaPorIso(region) : null;
        const ubicacion = { pais: pais || null, provincia: prov?.clave || null };
        try { sessionStorage.setItem(CLAVE, JSON.stringify(ubicacion)); } catch { /* sin storage */ }
        return ubicacion;
      } catch { return null; } finally { enCurso = null; }
    })();
  }
  return enCurso;
}
