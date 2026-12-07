// Notificaciones del panel del tenant en el navegador (Firebase Cloud Messaging).
// Tokens y preferencias en Firestore: notif_tenant/{uid} = { tokens, prefs }.
// Las envía el servidor (functions/notificaciones.js) y respeta prefs.
import { getMessaging, getToken, deleteToken, onMessage, isSupported } from 'firebase/messaging';
import { doc, getDoc, setDoc, updateDoc, deleteField, onSnapshot, FieldPath } from 'firebase/firestore';
import { app, firestore } from './firebase';
import { sonarAviso } from './sonido';

const COLECCION = 'notif_tenant';
const SW_SCOPE = '/firebase-cloud-messaging-push-scope';
const MAX_DISPOSITIVOS = 10;
const claveLocal = (uid) => `notif_token_${uid}`;

export const TIPOS_TENANT = [
  { key: 'nuevaReserva',  label: 'Nuevas reservas',   hint: 'Cuando un alumno reserva un lugar en una de tus actividades.' },
  { key: 'cancelacion',   label: 'Cancelaciones',     hint: 'Cuando un alumno cancela su reserva.' },
  { key: 'nuevoSeguidor', label: 'Nuevos seguidores', hint: 'Cuando alguien empieza a seguir tu espacio en la app.' },
];

let soporte;
export async function notificacionesSoportadas() {
  if (soporte !== undefined) return soporte;
  try {
    soporte = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && (await isSupported());
  } catch { soporte = false; }
  return soporte;
}

export function permisoActual() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

async function registroSW() {
  const o = app.options;
  const q = new URLSearchParams({ apiKey: o.apiKey, projectId: o.projectId, messagingSenderId: o.messagingSenderId, appId: o.appId });
  return navigator.serviceWorker.register(`/firebase-messaging-sw.js?${q}`, { scope: SW_SCOPE });
}

async function guardarToken(uid, token) {
  const ref = doc(firestore, COLECCION, uid);
  const snap = await getDoc(ref).catch(() => null);
  const actuales = { ...(snap?.exists() ? snap.data().tokens || {} : {}) };
  delete actuales[token];
  // Si ya hay muchos dispositivos, se olvidan los más viejos.
  const sobrantes = Object.entries(actuales).sort((a, b) => a[1] - b[1]).slice(0, Math.max(0, Object.keys(actuales).length - (MAX_DISPOSITIVOS - 1)));
  if (sobrantes.length) {
    const args = [];
    sobrantes.forEach(([t]) => args.push(new FieldPath('tokens', t), deleteField()));
    await updateDoc(ref, ...args).catch(() => {});
  }
  await setDoc(ref, { tokens: { [token]: Date.now() }, actualizado: Date.now() }, { merge: true });
}

async function borrarToken(uid, token) {
  if (!uid || !token) return;
  const ref = doc(firestore, COLECCION, uid);
  const snap = await getDoc(ref).catch(() => null);
  if (!snap?.exists()) return;
  if (!(token in (snap.data().tokens || {}))) return;
  await updateDoc(ref, new FieldPath('tokens', token), deleteField(), 'actualizado', Date.now());
}

// Pide permiso (si hace falta) y registra este navegador. Devuelve el permiso final.
export async function activarEnEsteNavegador(uid) {
  if (!uid || !(await notificacionesSoportadas())) return 'unsupported';
  const permiso = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permiso !== 'granted') return permiso;
  const reg = await registroSW();
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: reg });
  if (!token) return 'error';
  await guardarToken(uid, token);
  try { localStorage.setItem(claveLocal(uid), token); } catch { /* sin storage */ }
  return 'granted';
}

// Deja de recibir avisos en este navegador (los otros dispositivos siguen igual).
export async function desactivarEnEsteNavegador(uid) {
  let token = null;
  try { token = localStorage.getItem(claveLocal(uid)); localStorage.removeItem(claveLocal(uid)); } catch { /* sin storage */ }
  await borrarToken(uid, token);
  try { if (await notificacionesSoportadas()) await deleteToken(getMessaging(app)); } catch { /* ya no estaba */ }
}

export function activadoEnEsteNavegador(uid) {
  try { return !!localStorage.getItem(claveLocal(uid)) && permisoActual() === 'granted'; } catch { return false; }
}

// Al abrir el panel: si este navegador ya estaba activado, renueva el token
// (FCM los rota) sin volver a pedir permiso.
export async function renovarSiCorresponde(uid) {
  if (!activadoEnEsteNavegador(uid)) return;
  try { await activarEnEsteNavegador(uid); } catch { /* se reintenta en la próxima visita */ }
}

// Antes de cerrar sesión: este navegador deja de recibir avisos de esta cuenta.
export async function olvidarEsteNavegador(uid) {
  if (!uid) return;
  let token = null;
  try { token = localStorage.getItem(claveLocal(uid)); localStorage.removeItem(claveLocal(uid)); } catch { /* sin storage */ }
  if (!token) return;
  await Promise.race([borrarToken(uid, token), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
}

// ── Preferencias ─────────────────────────────────────────────────────────────
export function escucharPreferencias(uid, cb) {
  return onSnapshot(doc(firestore, COLECCION, uid), (snap) => cb(snap.exists() ? snap.data().prefs || {} : {}), () => cb({}));
}

export async function guardarPreferencias(uid, prefs) {
  await setDoc(doc(firestore, COLECCION, uid), { prefs, actualizado: Date.now() }, { merge: true });
}

// ── Avisos con el panel abierto ──────────────────────────────────────────────
// Con la pestaña visible el navegador no muestra la notificación: la muestra el
// panel y suena (si el tenant no apagó el sonido).
export async function escucharEnPrimerPlano(cb) {
  if (!(await notificacionesSoportadas())) return () => {};
  return onMessage(getMessaging(app), (payload) => {
    if (payload?.data?.sonido !== '0') sonarAviso();
    cb({
      titulo: payload?.notification?.title || 'Antológico',
      cuerpo: payload?.notification?.body || '',
      link: payload?.data?.link || '',
      tipo: payload?.data?.tipo || '',
    });
  });
}
