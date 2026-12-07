// Copia de apps/web-tenant/src/lib/agruparReservas.js (la app no puede importar desde la web).
// Agrupa las filas de reserva (una por participante) en reservas, tal como las
// hizo el alumno: "Lucía Pérez · 2 cupos".
// - Mercado Pago y link de pago: comparten pagoExternoId (el pago o el comprobante).
// - Efectivo: no tienen un id común; se agrupan las del mismo alumno, mismo taller
//   y mismo teléfono creadas con menos de 2 minutos de diferencia (así se agrupan
//   también las reservas hechas antes de este cambio).
const VENTANA_MS = 2 * 60 * 1000;

function ts(r) {
  const t = Date.parse(r.createdAt || r.fechaReserva || '');
  return Number.isFinite(t) ? t : 0;
}

export function agruparReservas(filas, { uid = r => r.usuarioUid ?? r.usuario?.uid, workshopId = r => r.workshopId ?? r.workshop?.id } = {}) {
  const ordenadas = [...filas].sort((a, b) => ts(a) - ts(b));
  const grupos = [];
  const porClave = new Map();
  const ultimoEfectivo = new Map();
  for (const r of ordenadas) {
    let clave;
    if ((r.metodoPago === 'MERCADO_PAGO' || r.metodoPago === 'LINK') && r.pagoExternoId) {
      clave = `p:${r.pagoExternoId}`;
    } else {
      const base = `e:${uid(r) || r.email || ''}:${workshopId(r)}:${r.telefono || ''}:${r.metodoPago || ''}`;
      const prev = ultimoEfectivo.get(base);
      clave = prev && ts(r) - prev.t <= VENTANA_MS ? prev.clave : `${base}:${r.id}`;
      ultimoEfectivo.set(base, { clave, t: ts(r) });
    }
    let g = porClave.get(clave);
    if (!g) {
      g = { key: clave, filas: [] };
      porClave.set(clave, g);
      grupos.push(g);
    }
    g.filas.push(r);
  }
  return grupos.map(resumir);
}

// Datos de la reserva completa a partir de sus filas.
export function resumir(g) {
  const filas = g.filas;
  const primera = filas[0];
  const activas = filas.filter(r => r.estado !== 'CANCELADA');
  const estado = activas.length === 0
    ? 'CANCELADA'
    : activas.every(r => r.estado === 'CONFIRMADA') ? 'CONFIRMADA' : 'PENDIENTE';
  const estadoPago = activas.length > 0 && activas.every(r => r.estadoPago === 'PAGADO') ? 'PAGADO' : 'PENDIENTE';
  const canceladas = filas.filter(r => r.estado === 'CANCELADA');
  return {
    ...g,
    id: primera.id,
    primera,
    activas,
    estado,
    estadoPago,
    canceladaPor: canceladas[0]?.canceladaPor ?? null,
    metodoPago: primera.metodoPago,
    fechaReserva: primera.fechaReserva,
    cupos: filas.length,
    cuposActivos: activas.length,
  };
}
