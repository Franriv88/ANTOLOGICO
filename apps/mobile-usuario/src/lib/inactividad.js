// Cierre de sesión por inactividad en la app: 30 días sin abrirla.
// La última actividad se guarda en el celular y se actualiza cada vez que la app
// queda en primer plano.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@antologico_ultima_actividad';
export const LIMITE = 30 * 24 * 60 * 60 * 1000;
const INICIO_RECIENTE = 5 * 60 * 1000;

export async function sesionVencida(ahora = Date.now()) {
  try {
    const v = Number(await AsyncStorage.getItem(KEY));
    return Number.isFinite(v) && v > 0 && ahora - v > LIMITE; // sin registro: no vence
  } catch {
    return false;
  }
}

// Un inicio de sesión recién hecho nunca se considera vencido.
export function inicioReciente(user, ahora = Date.now()) {
  const t = Date.parse(user?.metadata?.lastSignInTime || '');
  return Number.isFinite(t) && ahora - t < INICIO_RECIENTE;
}

export function registrarActividad() {
  return AsyncStorage.setItem(KEY, String(Date.now())).catch(() => {});
}

export function olvidarActividad() {
  return AsyncStorage.removeItem(KEY).catch(() => {});
}
