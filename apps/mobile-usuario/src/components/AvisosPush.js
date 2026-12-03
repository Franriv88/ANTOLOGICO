// Registra el teléfono para recibir avisos y abre la pantalla que corresponde
// al tocar una notificación. No dibuja nada.
import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../context/AuthContext';
import { navigationRef } from '../lib/navegacion';
import { registrarDispositivo, destinoDeAviso, crearCanales } from '../lib/notificaciones';

crearCanales().catch(() => {});

export default function AvisosPush() {
  const { user } = useAuth();
  const uid = user?.uid;
  const pendiente = useRef(null);

  // Después de iniciar sesión: renueva el token y, la primera vez, pide permiso
  // (con una pausa para no tapar la bienvenida ni los términos).
  useEffect(() => {
    if (!uid) return;
    const t = setTimeout(() => { registrarDispositivo(uid).catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, [uid]);

  useEffect(() => {
    function abrir(response) {
      const data = response?.notification?.request?.content?.data || {};
      const destino = destinoDeAviso(data);
      if (uid && navigationRef.isReady()) navigationRef.navigate(destino.screen, destino.params);
      else pendiente.current = destino;
    }
    const sub = Notifications.addNotificationResponseReceivedListener(abrir);
    // App abierta desde una notificación estando cerrada.
    Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) { abrir(r); Notifications.clearLastNotificationResponseAsync?.().catch(() => {}); }
    }).catch(() => {});
    return () => sub.remove();
  }, [uid]);

  // Si tocó la notificación antes de que la sesión estuviera lista, se abre ahora.
  useEffect(() => {
    if (!uid || !pendiente.current) return;
    const destino = pendiente.current;
    const t = setTimeout(() => {
      if (navigationRef.isReady()) { navigationRef.navigate(destino.screen, destino.params); pendiente.current = null; }
    }, 600);
    return () => clearTimeout(t);
  }, [uid]);

  return null;
}
