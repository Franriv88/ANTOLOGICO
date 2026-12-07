import { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot, deleteDoc, getDoc } from 'firebase/firestore';
import { auth, firestore } from '../lib/firebase';
import { upsertProfesional } from '../dataconnect-generated';
import { borrarPresencia } from '../lib/presencia';
import { olvidarEsteNavegador } from '../lib/notificaciones';
import { sesionVencida, inicioReciente, registrarActividad, olvidarActividad } from '../lib/inactividad';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let gen = 0;

    return onAuthStateChanged(auth, async (firebaseUser) => {
      const myGen = ++gen;
      const stale = () => myGen !== gen;

      if (firebaseUser) {
        // Mientras se verifica el perfil, la sesión queda "cargando" (no "sin sesión"):
        // si no, el guardia del panel redirige a la portada justo después de iniciar sesión.
        setUser(prev => (prev && prev.uid === firebaseUser.uid ? prev : undefined));
        try {
          const profileSnap = await getDoc(doc(firestore, 'demo_usuarios', firebaseUser.uid));
          if (stale()) return;
          if (profileSnap.exists() && profileSnap.data().tenantBloqueado) {
            setBlocked(true);
            await signOut(auth);
            return;
          }
        } catch {}

        // Sesión sin uso por más tiempo del permitido (7 días el panel, 30 los alumnos).
        if (!inicioReciente(firebaseUser) && sesionVencida()) {
          olvidarActividad();
          await olvidarEsteNavegador(firebaseUser.uid).catch(() => {});
          await borrarPresencia(firebaseUser.uid).catch(() => {});
          await signOut(auth);
          return;
        }
        registrarActividad(true);

        if (firebaseUser.emailVerified) {
          if (stale()) return;
          upsertProfesional({
            nombre: firebaseUser.displayName || firebaseUser.email,
            email:  firebaseUser.email,
          }).catch((e) => {
            console.warn('[Auth] upsertProfesional failed (non-fatal):', e);
          });
        }
        if (stale()) return;
        setBlocked(false);
        setUser(firebaseUser);
      } else {
        if (stale()) return;
        setUser(null);
      }
    });
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    const ref = doc(firestore, 'revoked_sessions', user.uid);
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          deleteDoc(ref).catch(() => {});
          signOut(auth);
        }
      },
      () => {},
    );
  }, [user?.uid]);

  async function logout() {
    // Este navegador deja de recibir los avisos de esta cuenta.
    await olvidarEsteNavegador(auth.currentUser?.uid).catch(() => {});
    await borrarPresencia(auth.currentUser?.uid).catch(() => {});
    olvidarActividad();
    await signOut(auth);
  }

  // Actividad: cualquier click o tecla la registra (como mucho una vez por minuto).
  // Al volver a una pestaña que quedó abierta, se revisa si la sesión venció.
  useEffect(() => {
    if (!user?.uid) return;
    const actividad = () => registrarActividad();
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      if (sesionVencida()) logout();
      else registrarActividad();
    };
    window.addEventListener('pointerdown', actividad, { passive: true });
    window.addEventListener('keydown', actividad, { passive: true });
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('pointerdown', actividad);
      window.removeEventListener('keydown', actividad);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [user?.uid]);

  return (
    <AuthContext.Provider value={{ user, loading: user === undefined, logout, blocked }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
