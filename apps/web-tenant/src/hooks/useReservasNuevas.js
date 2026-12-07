// Cuántas reservas nuevas llegaron desde la última vez que el tenant abrió
// Reservas: el globito del menú lateral. Escucha la lista en vivo (la misma
// consulta de la página Reservas) y recuerda en este navegador cuándo la vio.
// Si este navegador no tiene activadas las notificaciones push, suena el aviso
// igual cuando llega una reserva con el panel abierto.
import { useEffect, useMemo, useRef, useState } from 'react';
import { listReservasByEspacioRef } from '../dataconnect-generated';
import useRealtimeQuery from './useRealtimeQuery';
import { agruparReservas } from '../lib/agruparReservas';
import { activadoEnEsteNavegador, escucharPreferencias } from '../lib/notificaciones';
import { sonarAviso } from '../lib/sonido';

const clave = (uid, espacioId) => `reservas_vistas_${uid}_${espacioId}`;

function leerVista(k) {
  try { const v = Number(localStorage.getItem(k)); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
}
function guardarVista(k, t) {
  try { localStorage.setItem(k, String(t)); } catch { /* sin storage */ }
}
const ts = (r) => { const t = Date.parse(r.createdAt || ''); return Number.isFinite(t) ? t : 0; };

export default function useReservasNuevas(uid, espacioId, enReservas) {
  const activo = !!uid && !!espacioId;
  const k = activo ? clave(uid, espacioId) : null;
  const { data } = useRealtimeQuery(listReservasByEspacioRef, { espacioId }, activo);
  const reservas = data?.reservas;
  const [vista, setVista] = useState(null);
  const [prefs, setPrefs] = useState({});

  // Primera vez en este navegador: se cuenta desde ahora (sin llenar el globito con el historial).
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

  // Con la página Reservas abierta todo queda visto (también lo que llega mientras tanto).
  useEffect(() => {
    if (!k || !enReservas) return;
    const ultima = Math.max(Date.now(), ...(reservas || []).map(ts));
    guardarVista(k, ultima);
    setVista(ultima);
  }, [k, enReservas, reservas]);

  const nuevas = useMemo(() => {
    if (!reservas || !vista || enReservas) return 0;
    const recientes = reservas.filter(r => r.estado !== 'CANCELADA' && ts(r) > vista);
    return recientes.length ? agruparReservas(recientes).length : 0;
  }, [reservas, vista, enReservas]);

  // Sonido cuando llega una reserva con el panel abierto (en cualquier página),
  // si el push de este navegador no lo hace ya. Al cargar no suena.
  const ultimaOida = useRef(null);
  const desde = useRef(0);
  useEffect(() => { ultimaOida.current = null; desde.current = Date.now(); }, [k]);
  useEffect(() => {
    if (!reservas) return;
    const activas = reservas.filter(r => r.estado !== 'CANCELADA');
    const max = Math.max(0, ...activas.map(ts));
    const antes = ultimaOida.current;
    ultimaOida.current = Math.max(antes ?? 0, max);
    if (antes === null || max <= antes) return;
    if (Date.now() - desde.current < 5000) return; // primera carga (caché y luego servidor)
    if (activadoEnEsteNavegador(uid)) return;
    if (prefs.sonido === false || prefs.nuevaReserva === false) return;
    sonarAviso();
  }, [reservas]); // eslint-disable-line react-hooks/exhaustive-deps

  return nuevas;
}
