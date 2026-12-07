// Cierre de sesión por inactividad.
// - Tenants: 7 días sin usar el panel en este navegador.
// - Alumnos (páginas de los espacios): 30 días sin entrar.
// La última actividad se guarda en este navegador. Una cuenta que usó el panel acá
// se rige por el límite del panel, aunque además reserve como alumno.
const K_GENERAL = 'antologico_ultima_actividad';
const K_PANEL   = 'antologico_ultima_actividad_panel';
const DIA = 24 * 60 * 60 * 1000;
export const LIMITE_PANEL  = 7 * DIA;
export const LIMITE_ALUMNO = 30 * DIA;
const CADA = 60 * 1000; // como mucho una escritura por minuto
const INICIO_RECIENTE = 5 * 60 * 1000;

function leer(k) {
  try {
    const v = Number(localStorage.getItem(k));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}
function escribir(k, v) {
  try { localStorage.setItem(k, String(v)); } catch { /* sin almacenamiento */ }
}

export function sesionVencida(ahora = Date.now()) {
  const panel = leer(K_PANEL);
  if (panel != null) return ahora - panel > LIMITE_PANEL;
  const general = leer(K_GENERAL);
  if (general != null) return ahora - general > LIMITE_ALUMNO;
  return false; // sin registro previo (primera vez): no se cierra
}

// Un inicio de sesión recién hecho nunca se considera vencido, aunque el registro
// anterior sea viejo (por ejemplo, si se cerró la pestaña sin cerrar sesión).
export function inicioReciente(user, ahora = Date.now()) {
  const t = Date.parse(user?.metadata?.lastSignInTime || '');
  return Number.isFinite(t) && ahora - t < INICIO_RECIENTE;
}

let enPanel = false;
let ultimaEscritura = 0;

// El layout del panel avisa mientras está abierto.
export function marcarPanel(abierto) {
  enPanel = abierto;
  if (abierto) registrarActividad(true);
}

export function registrarActividad(forzar = false) {
  const ahora = Date.now();
  if (!forzar && ahora - ultimaEscritura < CADA) return;
  ultimaEscritura = ahora;
  escribir(K_GENERAL, ahora);
  if (enPanel) escribir(K_PANEL, ahora);
}

export function olvidarActividad() {
  ultimaEscritura = 0;
  try {
    localStorage.removeItem(K_GENERAL);
    localStorage.removeItem(K_PANEL);
  } catch { /* sin almacenamiento */ }
}
