// Exportación de alumnos y reservas a CSV.
// Separador ";" y BOM UTF-8: así Excel en español lo abre con columnas y acentos
// correctos, y Google Sheets también lo reconoce.
import { TIPO_CONFIG } from './tipoWorkshop';

const SEP = ';';

function celda(v) {
  const s = v == null ? '' : String(v);
  // Evita que una celda que empieza con =, +, - o @ se ejecute como fórmula.
  const seguro = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

// Respaldo para nombres escritos en un solo campo (reservas y perfiles anteriores
// al registro con apellido): "Ana López" → { nombre: "Ana", apellido: "López" }.
export function separarNombre(completo) {
  const partes = String(completo ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return { nombre: '', apellido: '' };
  return { nombre: partes[0], apellido: partes.slice(1).join(' ') };
}

const fecha = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
};

const ESTADO = { CONFIRMADA: 'Confirmada', PENDIENTE: 'Pendiente', CANCELADA: 'Cancelada' };
const METODO = { MERCADO_PAGO: 'Mercado Pago', EFECTIVO: 'Efectivo', LINK: 'Link de pago' };
const PAGO = { PAGADO: 'Pagado', PENDIENTE: 'Pendiente' };

export const COLUMNAS = [
  'Nombre', 'Apellido', 'Email', 'Teléfono', 'Evento', 'Nombre del evento',
  'Fecha del evento', 'Estado de la reserva', 'Método de pago', 'Estado del pago', 'Fecha de reserva',
];

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// Si la fila es del titular de la cuenta y su perfil tiene apellido, se usan los
// campos del registro tal cual: así un nombre compuesto no termina en el apellido.
function nombreYApellido(r, perfiles) {
  // Reservas nuevas: el apellido de cada participante viene por separado y el
  // nombre completo lo incluye al final.
  const ap = String(r.participanteApellido ?? '').trim();
  const completo = String(r.nombre ?? '').trim();
  if (ap && completo.toLowerCase().endsWith(ap.toLowerCase())) {
    const nombre = completo.slice(0, completo.length - ap.length).trim();
    if (nombre) return { nombre, apellido: ap };
  }
  const p = perfiles?.[r.usuarioUid];
  if (p?.apellido) {
    const delPerfil = norm(`${p.nombre} ${p.apellido}`);
    const n = norm(r.nombre);
    if (!n || n === delPerfil || n === norm(r.titular)) return { nombre: p.nombre, apellido: p.apellido };
  }
  return separarNombre(r.nombre);
}

// perfiles: { [uid]: { nombre, apellido } } que devuelve fotosAlumnos.
export function reservasACsv(reservas, wsMap, perfiles = {}) {
  const filas = reservas.map(r => {
    const ws = wsMap[r.workshopId] || r.workshop || {};
    const { nombre, apellido } = nombreYApellido(r, perfiles);
    return [
      nombre,
      apellido,
      r.email ?? '',
      r.telefono ?? '',
      TIPO_CONFIG[ws.tipo]?.label ?? '',
      ws.nombre ?? '',
      fecha(ws.fecha),
      ESTADO[r.estado] ?? r.estado ?? '',
      METODO[r.metodoPago] ?? '',
      PAGO[r.estadoPago] ?? '',
      fecha(r.fechaReserva),
    ];
  });
  return '﻿' + [COLUMNAS, ...filas].map(f => f.map(celda).join(SEP)).join('\r\n') + '\r\n';
}

export function descargarCsv(contenido, nombreArchivo) {
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
