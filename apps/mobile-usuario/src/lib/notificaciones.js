// Notificaciones push de la app del alumno (Firebase Cloud Messaging vía expo-notifications).
// Tokens y preferencias en Firestore: notif_mobile/{uid} = { tokens, prefs }.
// Las envía el servidor (functions/notificaciones.js) y respeta prefs; el canal
// de Android (con o sin sonido) lo elige el servidor según prefs.sonido.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, setDoc, updateDoc, deleteField, onSnapshot, FieldPath } from 'firebase/firestore';
import { getFirestore } from './firebase';

const COLECCION = 'notif_mobile';
const MAX_DISPOSITIVOS = 10;
const claveToken = (uid) => `@antologico_notif_token_${uid}`;
const clavePedido = (uid) => `@antologico_notif_pedido_${uid}`;

export const TIPOS_ALUMNO = [
  { key: 'nuevoTaller',      label: 'Talleres nuevos',      hint: 'Cuando un espacio que seguís publica un taller.' },
  { key: 'reservaCancelada', label: 'Reservas canceladas',  hint: 'Cuando el espacio cancela una de tus reservas.' },
  { key: 'tallerCancelado',  label: 'Talleres cancelados',  hint: 'Cuando se cancela un taller en el que tenías lugar.' },
  { key: 'pagoConfirmado',   label: 'Pagos confirmados',    hint: 'Cuando Mercado Pago aprueba el pago de tu reserva.' },
  { key: 'recordatorio',     label: 'Recordatorios',        hint: 'El día anterior a cada encuentro, si el espacio los tiene activados. También llegan por email.' },
];

// Con la app abierta también se muestra el aviso; suena solo si el alumno no apagó el sonido.
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const sonido = n?.request?.content?.data?.sonido !== '0';
    return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: sonido, shouldSetBadge: false };
  },
});

let canales = null;
export function crearCanales() {
  if (Platform.OS !== 'android') return Promise.resolve();
  if (!canales) {
    canales = Promise.all([
      Notifications.setNotificationChannelAsync('avisos', {
        name: 'Avisos',
        description: 'Talleres nuevos, cancelaciones y pagos, con sonido.',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'notificacion.wav',
        vibrationPattern: [0, 180, 120, 180],
        lightColor: '#E85D4A',
      }),
      Notifications.setNotificationChannelAsync('avisos_silencio', {
        name: 'Avisos sin sonido',
        description: 'Los mismos avisos, sin sonido.',
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: null,
        enableVibrate: false,
      }),
    ]).catch((e) => { canales = null; throw e; });
  }
  return canales;
}

export async function permisoActual() {
  try { return (await Notifications.getPermissionsAsync()).status; } catch { return 'undetermined'; }
}

async function guardarToken(uid, token) {
  const ref = doc(getFirestore(), COLECCION, uid);
  const snap = await getDoc(ref).catch(() => null);
  const actuales = { ...(snap?.exists() ? snap.data().tokens || {} : {}) };
  delete actuales[token];
  const sobran = Object.keys(actuales).length - (MAX_DISPOSITIVOS - 1);
  if (sobran > 0) {
    const args = [];
    Object.entries(actuales).sort((a, b) => a[1] - b[1]).slice(0, sobran)
      .forEach(([t]) => args.push(new FieldPath('tokens', t), deleteField()));
    await updateDoc(ref, ...args).catch(() => {});
  }
  await setDoc(ref, { tokens: { [token]: Date.now() }, actualizado: Date.now() }, { merge: true });
}

async function borrarToken(uid, token) {
  const ref = doc(getFirestore(), COLECCION, uid);
  const snap = await getDoc(ref).catch(() => null);
  if (!snap?.exists() || !(token in (snap.data().tokens || {}))) return;
  await updateDoc(ref, new FieldPath('tokens', token), deleteField(), 'actualizado', Date.now());
}

// Registra este teléfono para la cuenta. `preguntar`: si el permiso nunca se
// pidió, lo pide (una sola vez por cuenta; después se activa desde la pantalla
// Notificaciones). Devuelve el permiso final.
export async function registrarDispositivo(uid, { preguntar = false } = {}) {
  if (!uid || Platform.OS !== 'android') return 'unsupported';
  await crearCanales().catch(() => {});
  let { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && canAskAgain) {
    let yaPedido = false;
    try { yaPedido = !!(await AsyncStorage.getItem(clavePedido(uid))); } catch {}
    if (preguntar || !yaPedido) {
      try { await AsyncStorage.setItem(clavePedido(uid), '1'); } catch {}
      ({ status } = await Notifications.requestPermissionsAsync());
    }
  }
  if (status !== 'granted') return status;
  const { data: token } = await Notifications.getDevicePushTokenAsync();
  if (!token) return 'error';
  await guardarToken(uid, token);
  try { await AsyncStorage.setItem(claveToken(uid), token); } catch {}
  return 'granted';
}

// Antes de cerrar sesión: este teléfono deja de recibir avisos de esta cuenta.
export async function olvidarDispositivo(uid) {
  if (!uid) return;
  let token = null;
  try { token = await AsyncStorage.getItem(claveToken(uid)); await AsyncStorage.removeItem(claveToken(uid)); } catch {}
  if (!token) return;
  await Promise.race([borrarToken(uid, token), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
}

export function escucharPreferencias(uid, cb) {
  return onSnapshot(doc(getFirestore(), COLECCION, uid),
    (snap) => cb(snap.exists() ? snap.data().prefs || {} : {}), () => cb({}));
}

export async function guardarPreferencias(uid, prefs) {
  await setDoc(doc(getFirestore(), COLECCION, uid), { prefs, actualizado: Date.now() }, { merge: true });
}

// Al tocar una notificación: a qué pantalla ir.
export function destinoDeAviso(data = {}) {
  if (data.tipo === 'nuevoTaller' && data.espacioId) return { screen: 'Espacio', params: { espacioId: data.espacioId, nombre: '' } };
  return { screen: 'DrawerScreens', params: { screen: 'MisReservas' } };
}
