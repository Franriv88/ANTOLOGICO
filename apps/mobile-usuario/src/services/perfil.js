// Perfil público del usuario en Firestore (demo_usuarios): lo leen el Super Admin
// (Usuarios) y el panel del tenant (Reservas) para mostrar nombre y foto.
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getFirestore } from '../lib/firebase';

const C_PERFILES = 'demo_usuarios';

// El perfil guarda el nombre (de pila, puede ser compuesto) y el apellido por
// separado; los perfiles viejos tienen todo en `nombre`. El registro y el ingreso
// con Google dejan acá los dos campos antes de crear la cuenta, para que
// sincronizarPerfil los use sin importar qué escritura llegue primero.
let nombresPendientes = null;
export function prepararNombres(nombre, apellido) {
  const n = String(nombre ?? '').trim();
  const a = String(apellido ?? '').trim();
  nombresPendientes = n && a ? { nombre: n, apellido: a } : null;
}

const normalizar = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export async function leerPerfil(uid) {
  const snap = await getDoc(doc(getFirestore(), C_PERFILES, uid));
  return snap.exists() ? snap.data() : {};
}

function fotoDe(user) {
  return user.photoURL || user.providerData?.find(p => p.photoURL)?.photoURL || '';
}

// Al iniciar sesión: crea el perfil si no existe y completa nombre/foto faltantes.
export async function sincronizarPerfil(user, snapExistente) {
  const ref = doc(getFirestore(), C_PERFILES, user.uid);
  const snap = snapExistente ?? await getDoc(ref);
  const now = new Date().toISOString();
  const foto = fotoDe(user);
  const pend = nombresPendientes;
  nombresPendientes = null; // se usan una sola vez
  if (!snap.exists()) {
    const google = user.providerData?.some(p => p.providerId === 'google.com');
    const datos = {
      email:       user.email || '',
      telefono:    '',
      authMethod:  google ? 'google' : 'email',
      photoURL:    foto,
      createdAt:   now,
      lastLoginAt: now,
      origen:      'mobile',
    };
    if (pend) { datos.nombre = pend.nombre; datos.apellido = pend.apellido; }
    else if (user.displayName) datos.nombre = user.displayName;
    // merge: no pisa el nombre y el apellido si el registro los escribió antes.
    await setDoc(ref, datos, { merge: true });
    return;
  }
  const actual = snap.data();
  const patch = { lastLoginAt: now };
  if (!actual.nombre && user.displayName) patch.nombre = user.displayName;
  // Perfil sin apellido con el nombre entero de Google: se separa.
  if (pend && !actual.apellido && (!actual.nombre || normalizar(actual.nombre) === normalizar(`${pend.nombre} ${pend.apellido}`))) {
    patch.nombre = pend.nombre;
    patch.apellido = pend.apellido;
  }
  if (!actual.photoURL && foto) patch.photoURL = foto;
  await setDoc(ref, patch, { merge: true });
}

export async function actualizarPerfil(uid, campos) {
  await setDoc(doc(getFirestore(), C_PERFILES, uid), campos, { merge: true });
}
