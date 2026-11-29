// Perfil público del usuario en Firestore (demo_usuarios): lo leen el Super Admin
// (Usuarios) y el panel del tenant (Reservas) para mostrar nombre y foto.
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getFirestore } from '../lib/firebase';

const C_PERFILES = 'demo_usuarios';

function fotoDe(user) {
  return user.photoURL || user.providerData?.find(p => p.photoURL)?.photoURL || '';
}

// Al iniciar sesión: crea el perfil si no existe y completa nombre/foto faltantes.
export async function sincronizarPerfil(user, snapExistente) {
  const ref = doc(getFirestore(), C_PERFILES, user.uid);
  const snap = snapExistente ?? await getDoc(ref);
  const now = new Date().toISOString();
  const foto = fotoDe(user);
  if (!snap.exists()) {
    const google = user.providerData?.some(p => p.providerId === 'google.com');
    await setDoc(ref, {
      nombre:      user.displayName || '',
      email:       user.email || '',
      telefono:    '',
      authMethod:  google ? 'google' : 'email',
      photoURL:    foto,
      createdAt:   now,
      lastLoginAt: now,
      origen:      'mobile',
    });
    return;
  }
  const actual = snap.data();
  const patch = { lastLoginAt: now };
  if (!actual.nombre && user.displayName) patch.nombre = user.displayName;
  if (!actual.photoURL && foto) patch.photoURL = foto;
  await setDoc(ref, patch, { merge: true });
}

export async function actualizarPerfil(uid, campos) {
  await setDoc(doc(getFirestore(), C_PERFILES, uid), campos, { merge: true });
}
