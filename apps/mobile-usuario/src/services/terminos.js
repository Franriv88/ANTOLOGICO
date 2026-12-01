// Términos y condiciones para usuarios (los redacta el Super Admin).
import { doc, getDoc } from 'firebase/firestore';
import { getFirestore, getFunctions } from '../lib/firebase';

const TIPO = 'usuarios';

// null = no hay términos publicados (no se pide aceptación).
export async function obtenerTerminos() {
  try {
    const snap = await getDoc(doc(getFirestore(), 'demo_config', `terminos_${TIPO}`));
    const d = snap.exists() ? snap.data() : null;
    return d?.html && Number.isInteger(d.version) ? { html: d.html, version: d.version } : null;
  } catch {
    return null;
  }
}

export async function versionAceptada(uid) {
  try {
    const snap = await getDoc(doc(getFirestore(), 'aceptaciones_terminos', `${uid}_${TIPO}`));
    return snap.exists() ? (snap.data().version ?? 0) : 0;
  } catch {
    return 0;
  }
}

export async function aceptarTerminos(version) {
  const { httpsCallable } = require('firebase/functions');
  await httpsCallable(getFunctions(), 'aceptarTerminos')({ tipo: TIPO, version });
}
