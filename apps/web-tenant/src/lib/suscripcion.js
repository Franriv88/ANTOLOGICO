const DAY_MS = 86_400_000;

export function trialInfo(espacio, trialDays = 14) {
  const inicio = espacio?.trialStartedAt ?? espacio?.createdAt;
  if (!inicio) return { activa: false, fin: null, diasRestantes: 0 };
  const fin = new Date(new Date(inicio).getTime() + trialDays * DAY_MS);
  const diasRestantes = Math.max(0, Math.ceil((fin.getTime() - Date.now()) / DAY_MS));
  return { activa: diasRestantes > 0, fin, diasRestantes };
}

export function esPlanEstudio(espacio) {
  return (espacio?.plan?.nombre || '').toLowerCase().includes('estudio');
}

// Suscripción paga en curso: ACTIVA, o pausada/cancelada con el período ya pagado sin terminar.
export function periodoPagoVigente(espacio) {
  const estado = espacio?.suscripcionEstado;
  if (estado === 'ACTIVA') return true;
  if (estado === 'PAUSADA' || estado === 'CANCELADA') {
    return !!espacio.proximaRenovacion && new Date(espacio.proximaRenovacion) > new Date();
  }
  return false;
}

export function accesoVigente(espacio, espacios = [], trialDays = 14) {
  if (!espacio) return true;
  if (espacio.isSuperAdmin) return true;
  if (trialInfo(espacio, trialDays).activa) return true;
  if (periodoPagoVigente(espacio)) return true;
  // Espacio adicional incluido en el plan Estudio de otro espacio del mismo tenant.
  return espacios.some(e => e.id !== espacio.id && esPlanEstudio(e) && periodoPagoVigente(e));
}
