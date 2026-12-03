// Una sola cuenta por email: vincula Google y contraseña en la misma cuenta.
//
// Con "Vincular cuentas que usan el mismo correo" activado en Firebase Auth:
// - Registrarse con contraseña usando un email que ya entró con Google da
//   auth/email-already-in-use → se entra con Google y se le agrega la contraseña.
// - Entrar con Google cuando el email ya tiene contraseña (y no es Gmail) da
//   auth/account-exists-with-different-credential → se pide la contraseña una
//   vez y se le agrega Google.
// Con la opción desactivada estos errores no aparecen y nada cambia.
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth } from './firebase';

const sameEmail = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

function linkError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

/** Si el error es "esta cuenta ya existe con otro método", devuelve { email, credential } de Google. */
export function pendingGoogleFromError(err) {
  if (err?.code !== 'auth/account-exists-with-different-credential') return null;
  const credential = GoogleAuthProvider.credentialFromError(err);
  const email = err?.customData?.email || '';
  return credential && email ? { email, credential } : null;
}

/** La cuenta tiene contraseña: entra con ella y le agrega Google. */
export async function addGoogleWithPassword(email, password, googleCredential) {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  try {
    await linkWithCredential(user, googleCredential);
  } catch (err) {
    if (err?.code !== 'auth/provider-already-linked' && err?.code !== 'auth/credential-already-in-use') throw err;
  }
  return user;
}

/** La cuenta se creó con Google: entra con Google y le agrega la contraseña. */
export async function addPasswordWithGoogle(email, password) {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account', login_hint: email });
  let cred;
  try {
    cred = await signInWithPopup(auth, provider);
  } catch (err) {
    // El email ya tenía contraseña (y no es Gmail): no hace falta agregarla.
    if (err?.code === 'auth/account-exists-with-different-credential') {
      throw linkError('link/has-password', 'Ese email ya tiene contraseña. Iniciá sesión con ella.');
    }
    throw err;
  }
  if (!sameEmail(cred.user.email, email)) {
    await signOut(auth).catch(() => {});
    throw linkError('link/other-account', `Elegí la cuenta de Google de ${email}.`);
  }
  try {
    await linkWithCredential(cred.user, EmailAuthProvider.credential(email.trim(), password));
  } catch (err) {
    if (err?.code === 'auth/provider-already-linked') {
      throw linkError('link/has-password', 'Esa cuenta ya tenía contraseña: podés entrar con tu contraseña o con Google.');
    }
    throw err;
  }
  return cred.user;
}

export function linkErrorMsg(err) {
  if (err?.code?.startsWith('link/')) return err.message;
  if (err?.code === 'auth/invalid-credential' || err?.code === 'auth/wrong-password') return 'La contraseña no es correcta.';
  if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') return 'Cerraste la ventana de Google.';
  if (err?.code === 'auth/popup-blocked') return 'El navegador bloqueó la ventana. Permití las ventanas emergentes e intentá de nuevo.';
  if (err?.code === 'auth/too-many-requests') return 'Demasiados intentos. Esperá unos minutos.';
  return 'No pudimos vincular la cuenta. Intentá de nuevo.';
}
