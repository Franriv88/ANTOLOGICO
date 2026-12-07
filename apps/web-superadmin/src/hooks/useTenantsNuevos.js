// Cuántos tenants nuevos se registraron desde la última vez que se abrió
// Tenants: el globito del menú lateral. Consulta la lista cada minuto (y al
// volver a la pestaña) y recuerda en este navegador cuándo se vio.
// Si este navegador no tiene activadas las notificaciones push, suena el aviso
// igual cuando se registra un tenant con el panel abierto.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminListAllEspacios } from '../dataconnect-generated';
import { activadoEnEsteNavegador, escucharPreferencias } from '../lib/notificaciones';
import { sonarAviso } from '../lib/sonido';

const CADA_MS = 60_000;
const clave = (uid) => `tenants_vistos_${uid}`;

function leerVista(k) {
  try { const v = Number(localStorage.getItem(k)); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
}
function guardarVista(k, t) {
  try { localStorage.setItem(k, String(t)); } catch { /* sin storage */ }
}
const ts = (e) => { const t = Date.parse(e.createdAt || ''); return Number.isFinite(t) ? t : 0; };

export default function useTenantsNuevos(uid, enTenants) {
  const k = uid ? clave(uid) : null;
  const [espacios, setEspacios] = useState(null);
  const [vista, setVista] = useState(null);
  const [prefs, setPrefs] = useState({});

  const cargar = useCallback(async () => {
    try {
      const { data } = await adminListAllEspacios({ fetchPolicy: 'SERVER_ONLY' });
      setEspacios((data?.espacios ?? []).filter(e => !e.isSuperAdmin));
    } catch { /* se reintenta en la próxima vuelta */ }
  }, []);

  useEffect(() => {
    if (!uid) return;
    cargar();
    const t = setInterval(() => { if (document.visibilityState === 'visible') cargar(); }, CADA_MS);
    const alVolver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', alVolver); };
  }, [uid, cargar]);

  // Al entrar a Tenants se vuelve a consultar, para que el globito no se adelante a la lista.
  useEffect(() => { if (uid && enTenants) cargar(); }, [uid, enTenants, cargar]);

  // Primera vez en este navegador: se cuenta desde ahora.
  useEffect(() => {
    if (!k) return;
    let v = leerVista(k);
    if (!v) { v = Date.now(); guardarVista(k, v); }
    setVista(v);
    const alCambiar = (e) => { if (e.key === k) setVista(leerVista(k)); }; // otras pestañas
    window.addEventListener('storage', alCambiar);
    return () => window.removeEventListener('storage', alCambiar);
  }, [k]);

  useEffect(() => (uid ? escucharPreferencias(uid, setPrefs) : undefined), [uid]);

  // Con la página Tenants abierta, todo queda visto.
  useEffect(() => {
    if (!k || !enTenants) return;
    const ultima = Math.max(Date.now(), ...(espacios || []).map(ts));
    guardarVista(k, ultima);
    setVista(ultima);
  }, [k, enTenants, espacios]);

  const nuevos = useMemo(() => {
    if (!espacios || !vista || enTenants) return 0;
    return espacios.filter(e => ts(e) > vista).length;
  }, [espacios, vista, enTenants]);

  // Sonido cuando aparece un tenant nuevo con el panel abierto (al cargar no suena).
  const ultimoOido = useRef(null);
  useEffect(() => {
    if (!espacios) return;
    const max = Math.max(0, ...espacios.map(ts));
    const antes = ultimoOido.current;
    ultimoOido.current = Math.max(antes ?? 0, max);
    if (antes === null || max <= antes) return;
    if (activadoEnEsteNavegador(uid)) return;
    if (prefs.sonido === false || prefs.nuevoTenant === false) return;
    sonarAviso();
  }, [espacios]); // eslint-disable-line react-hooks/exhaustive-deps

  return nuevos;
}
