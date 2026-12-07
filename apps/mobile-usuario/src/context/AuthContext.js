import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { doc, getDoc } from 'firebase/firestore';
import { getAuth, getFirestore } from '../lib/firebase';
import { sincronizarPerfil } from '../services/perfil';
import { olvidarDispositivo } from '../lib/notificaciones';
import { sesionVencida, inicioReciente, registrarActividad, olvidarActividad } from '../lib/inactividad';

// Cierra la sesión que pasó 30 días sin usarse.
async function cerrarPorInactividad(auth, uid) {
  await olvidarActividad();
  await olvidarDispositivo(uid).catch(() => {});
  await GoogleSignin.signOut().catch(() => {});
  await signOut(auth).catch(() => {});
}

const AuthContext = createContext({ user: null, loading: true, blocked: false });

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const resolved = useRef(false);

  useEffect(() => {
    let timer;
    try {
      const auth = getAuth();
      const unsub = onAuthStateChanged(auth, async (u) => {
        resolved.current = true;
        clearTimeout(timer);

        if (u) {
          try {
            const profileSnap = await getDoc(doc(getFirestore(), 'demo_usuarios', u.uid));
            if (profileSnap.exists() && profileSnap.data().alumnoBloqueado) {
              setBlocked(true);
              setUser(null);
              setLoading(false);
              await signOut(auth);
              return;
            }
            sincronizarPerfil(u, profileSnap).catch(() => {});
          } catch {}
          if (!inicioReciente(u) && await sesionVencida()) {
            setUser(null);
            setLoading(false);
            await cerrarPorInactividad(auth, u.uid);
            return;
          }
          registrarActividad();
          setBlocked(false);
        }

        setUser(u);
        setLoading(false);
      });

      timer = setTimeout(() => {
        if (!resolved.current) {
          setLoading(false);
        }
      }, 10000);

      return () => { unsub(); clearTimeout(timer); };
    } catch {
      setLoading(false);
      return () => clearTimeout(timer);
    }
  }, []);

  // Cada vez que la app vuelve a primer plano: si pasaron 30 días se cierra la
  // sesión; si no, se registra la actividad.
  useEffect(() => {
    if (!user?.uid) return;
    const sub = AppState.addEventListener('change', async (estado) => {
      if (estado !== 'active') return;
      if (await sesionVencida()) {
        setUser(null);
        await cerrarPorInactividad(getAuth(), user.uid);
      } else {
        registrarActividad();
      }
    });
    return () => sub.remove();
  }, [user?.uid]);

  return (
    <AuthContext.Provider value={{ user, loading, blocked }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
