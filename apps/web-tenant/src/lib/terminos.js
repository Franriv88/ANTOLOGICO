// Términos y condiciones de la plataforma (los redacta el Super Admin).
// tipo: 'tenants' | 'usuarios'. Sin términos publicados no se pide aceptación.
import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { firestore, functions } from './firebase';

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
