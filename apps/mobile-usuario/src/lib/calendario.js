// "Agregar al calendario": guarda los encuentros de una reserva en el calendario
// del celular o abre Google Calendar con el evento armado.
// Solo se ofrece si el plan del espacio tiene la opción "Agregar al calendario"
// (capabilities.agregarCalendario en demo_planes, la configura el Súper Admin).
import { Linking } from 'react-native';
import * as Calendar from 'expo-calendar/legacy';
import { collection, getDocs } from 'firebase/firestore';
import { getFirestore } from './firebase';
import { encuentros } from './talleres';

// ── Plan del espacio ─────────────────────────────────────────────────────────
let planesCache = null;
async function planes() {
  if (planesCache) return planesCache;
  try {
    const snap = await getDocs(collection(getFirestore(), 'demo_planes'));
    planesCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch {
    planesCache = [];
  }
  return planesCache;
}

const norm = (s) => String(s ?? '').toLowerCase().trim();

export async function espacioPermiteCalendario(espacio) {
  const nombre = norm(espacio?.plan?.nombre);
  if (!nombre) return false;
  const lista = await planes();
  const plan = lista.find(p => norm(p.id) === nombre) || lista.find(p => norm(p.nombre) === nombre);
  return plan?.capabilities?.agregarCalendario === true;
}

// ── Datos del evento ─────────────────────────────────────────────────────────
function duracionMs(ws) {
  const min = (ws?.duracionHoras || 0) * 60 + (ws?.duracionMinutos || 0);
  return (min > 0 ? min : 60) * 60000; // sin duración cargada: 1 hora
}

function direccion(espacio, direccionId) {
  let dirs = espacio?.direcciones;
  if (typeof dirs === 'string') { try { dirs = JSON.parse(dirs); } catch { dirs = null; } }
  if (!Array.isArray(dirs) || !dirs.length) return '';
  const d = dirs.find(x => x?.id === direccionId) || (dirs.length === 1 ? dirs[0] : null);
  if (!d) return '';
  const calle = [d.calle, d.altura].filter(Boolean).join(' ');
  const extra = [d.piso && `piso ${d.piso}`, d.apto && `depto ${d.apto}`].filter(Boolean).join(' ');
  return [calle, extra, d.barrio].filter(Boolean).join(', ');
}

function cronograma(ws) {
  const sd = ws?.scheduleData;
  if (typeof sd === 'string') { try { return JSON.parse(sd); } catch { return null; } }
  return sd || null;
}

const diaCorto = (d) => d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' });

function datosEvento(reserva) {
  const ws = reserva.workshop || {};
  const espacio = ws.espacio || {};
  const fechas = encuentros(ws);
  const lugar = direccion(espacio, ws.direccionId);
  const sd = cronograma(ws);
  const notas = [
    `Reserva en ${espacio.nombre || 'Antológico'}.`,
    reserva.participante ? `Participante: ${reserva.participante}.` : '',
    fechas.length > 1 ? `Encuentros: ${fechas.map(diaCorto).join(' · ')}.` : '',
    'Tu reserva está en Mis reservas, en la app de Antológico.',
  ].filter(Boolean).join('\n');
  return { titulo: ws.nombre || 'Taller', fechas, lugar, notas, dur: duracionMs(ws), sd };
}

// ── Calendario del celular ───────────────────────────────────────────────────
async function calendarioEditable() {
  const lista = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const editables = lista.filter(c => c.allowsModifications);
  return editables.find(c => c.isPrimary) || editables.find(c => c.source?.type === 'com.google') || editables[0] || null;
}

// Devuelve un texto para mostrar al alumno, o null si no hace falta avisar nada.
export async function agregarAlCelular(reserva) {
  const { titulo, fechas, lugar, notas, dur, sd } = datosEvento(reserva);
  if (!fechas.length) throw new Error('El taller no tiene fecha.');

  // Un encuentro, o encuentros semanales: formulario del calendario, sin pedir permisos.
  if (fechas.length === 1 || sd?.mode === 'WEEKLY') {
    const evento = {
      title: titulo,
      startDate: fechas[0],
      endDate: new Date(fechas[0].getTime() + dur),
      location: lugar || undefined,
      notes: notas,
    };
    if (fechas.length > 1) {
      evento.recurrenceRule = {
        frequency: Calendar.Frequency.WEEKLY,
        interval: sd.frequency === 'QUINCENAL' ? 2 : 1,
        occurrence: fechas.length,
      };
    }
    await Calendar.createEventInCalendarAsync(evento);
    return null;
  }

  // Fechas sueltas: se crea un evento por fecha, con permiso del calendario.
  const { status } = await Calendar.requestCalendarPermissionsAsync();
  if (status !== 'granted') {
    return 'Sin permiso para usar el calendario. Podés darlo desde los ajustes del celular, o usar Google Calendar.';
  }
  const cal = await calendarioEditable();
  if (!cal) return 'No encontramos un calendario donde guardar el evento.';
  for (const inicio of fechas) {
    await Calendar.createEventAsync(cal.id, {
      title: titulo,
      startDate: inicio,
      endDate: new Date(inicio.getTime() + dur),
      location: lugar || undefined,
      notes: notas,
      alarms: [{ relativeOffset: -24 * 60 }],
    });
  }
  return `Agregamos ${fechas.length} encuentros a tu calendario.`;
}

// ── Google Calendar ──────────────────────────────────────────────────────────
const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export async function abrirGoogleCalendar(reserva) {
  const { titulo, fechas, lugar, notas, dur, sd } = datosEvento(reserva);
  if (!fechas.length) throw new Error('El taller no tiene fecha.');
  const inicio = fechas[0];
  const params = [
    'action=TEMPLATE',
    `text=${encodeURIComponent(titulo)}`,
    `dates=${utc(inicio)}/${utc(new Date(inicio.getTime() + dur))}`,
    `details=${encodeURIComponent(notas)}`,
  ];
  if (lugar) params.push(`location=${encodeURIComponent(lugar)}`);
  if (fechas.length > 1 && sd?.mode === 'WEEKLY') {
    const intervalo = sd.frequency === 'QUINCENAL' ? 2 : 1;
    params.push(`recur=${encodeURIComponent(`RRULE:FREQ=WEEKLY;INTERVAL=${intervalo};COUNT=${fechas.length}`)}`);
  }
  await Linking.openURL(`https://calendar.google.com/calendar/render?${params.join('&')}`);
  // Google no admite varias fechas sueltas en un solo enlace: se guarda la primera
  // y las demás quedan en la descripción del evento.
  return fechas.length > 1 && sd?.mode !== 'WEEKLY'
    ? 'Google Calendar guarda el primer encuentro; las demás fechas quedan en la descripción. Con "Calendario del celular" se agregan todas.'
    : null;
}
