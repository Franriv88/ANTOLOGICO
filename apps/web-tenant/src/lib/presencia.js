// "Conectado ahora": mientras el panel está abierto y visible, cada minuto se
// actualiza presencia_tenant/{uid} con la provincia de la conexión actual.
// Solo el Súper Admin lo lee (mapa en vivo de Métricas).
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { firestore } from './firebase';
import { obtenerUbicacion } from './geo';

const COLECCION = 'presencia_tenant';
const CADA_MS = 60_000;

export function iniciarPresencia(uid, espacio) {
  if (!uid || !espacio?.id || espacio.isSuperAdmin) return () => {};
  let vivo = true;
  let timer = null;

  async function latido() {
    if (!vivo || document.visibilityState !== 'visible') return;
    const ub = await obtenerUbicacion();
    if (!vivo) return;
    await setDoc(doc(firestore, COLECCION, uid), {
      espacioId: espacio.id,
      espacioNombre: String(espacio.nombre || '').slice(0, 200),
      provincia: ub?.provincia || null,
      pais: ub?.pais || null,
      ultimaVez: serverTimestamp(),
    }).catch(() => {});
  }

  const alCambiarVisibilidad = () => { if (document.visibilityState === 'visible') latido(); };
  latido();
  timer = setInterval(latido, CADA_MS);
  document.addEventListener('visibilitychange', alCambiarVisibilidad);
  return () => {
    vivo = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  };
}

// Al cerrar sesión deja de figurar como conectado.
export async function borrarPresencia(uid) {
  if (!uid) return;
  await Promise.race([deleteDoc(doc(firestore, COLECCION, uid)), new Promise(r => setTimeout(r, 2000))]).catch(() => {});
}
