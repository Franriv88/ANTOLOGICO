import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { getAuth, getFirestore } from '../lib/firebase';
import { sincronizarPerfil } from '../services/perfil';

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

  return (
    <AuthContext.Provider value={{ user, loading, blocked }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
