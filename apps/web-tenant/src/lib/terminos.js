// Términos y condiciones de la plataforma (los redacta el Super Admin).
// tipo: 'tenants' | 'usuarios'. Sin términos publicados no se pide aceptación.
import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, firestore, functions } from './firebase';

export async function obtenerTerminos(tipo) {
  try {
    const snap = await getDoc(doc(firestore, 'demo_config', `terminos_${tipo}`));
    const d = snap.exists() ? snap.data() : null;
    return d?.html && Number.isInteger(d.version) ? { html: d.html, version: d.version } : null;
  } catch {
    return null;
  }
}

export async function versionAceptada(uid, tipo) {
  try {
    const snap = await getDoc(doc(firestore, 'aceptaciones_terminos', `${uid}_${tipo}`));
    return snap.exists() ? (snap.data().version ?? 0) : 0;
  } catch {
    return 0;
  }
}

export async function aceptarTerminos(tipo, version) {
  await httpsCallable(functions, 'aceptarTerminos')({ tipo, version });
  // La aceptación viaja en el token (claim): se renueva para que el servidor la vea.
  await auth.currentUser?.getIdToken(true).catch(() => {});
}

// Si el token no trae la marca de términos aceptados (aceptaciones previas a que
// existiera), el servidor la copia desde el registro y se renueva el token.
export async function sincronizarMarcaTerminos(tipo) {
  const user = auth.currentUser;
  if (!user) return;
  const claim = tipo === 'tenants' ? 'tyc_t' : 'tyc_u';
  try {
    const { claims } = await user.getIdTokenResult();
    if (claims[claim] !== undefined) return;
    await httpsCallable(functions, 'sincronizarClaimTerminos')();
    // Se renueva siempre: la cuenta puede tener la marca aunque este token
    // (emitido antes) todavía no la traiga.
    await user.getIdToken(true);
  } catch (err) {
    console.warn('sincronizarMarcaTerminos', err);
  }
}

// undefined = cargando · null = no hay términos publicados · { html, version }
export function useTerminos(tipo) {
  const [vigente, setVigente] = useState(undefined);
  useEffect(() => {
    let alive = true;
    obtenerTerminos(tipo).then(t => { if (alive) setVigente(t); });
    return () => { alive = false; };
  }, [tipo]);
  return vigente;
}
