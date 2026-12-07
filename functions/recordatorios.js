// Recordatorio 24 h antes de cada encuentro.
//
// Cada 30 minutos busca los encuentros que empiezan dentro de 23 h 30 min a
// 24 h 30 min y avisa a los alumnos con reserva confirmada: push en la app y un
// email. La ventana dura una hora, así que cada encuentro entra en dos corridas;
// notif_eventos guarda los ya avisados para no repetir.
//
// Solo para espacios cuyo plan tiene la opción "Recordatorio 24 h antes"
// (capabilities.recordatorio24h en demo_planes, la configura el Súper Admin).
// El alumno lo apaga desde Notificaciones en la app (prefs.recordatorio = false).
const { onSchedule } = require('firebase-functions/v2/scheduler');

const AR_OFFSET = '-03:00'; // Argentina no usa horario de verano
const HORA_MS = 3600 * 1000;
const VENTANA_DESDE = 23.5 * HORA_MS;
const VENTANA_HASTA = 24.5 * HORA_MS;

const TIPO_LABEL = { WORKSHOP: 'workshop', TALLER: 'taller', CLASE: 'clase', CURSO: 'curso', EXPERIENCIA: 'experiencia' };
const ARTICULO = { workshop: 'un', taller: 'un', curso: 'un', clase: 'una', experiencia: 'una' };
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const norm = (s) => String(s ?? '').toLowerCase().trim();

function cronograma(w) {
  const sd = w?.scheduleData;
  if (!sd) return null;
  if (typeof sd === 'string') { try { return JSON.parse(sd); } catch { return null; } }
  return sd;
}

// Hora local (Argentina) "HH:MM" de un instante.
function horaAR(ms) {
  return new Date(ms - 3 * HORA_MS).toISOString().slice(11, 16);
}

// "YYYY-MM-DD" local (Argentina) de un instante.
function diaAR(ms) {
  return new Date(ms - 3 * HORA_MS).toISOString().slice(0, 10);
}

// Inicio de cada encuentro del taller, en milisegundos.
// Misma regla que el panel: la fecha del taller es el primer encuentro; WEEKLY
// repite cada 7 o 14 días hasta endDate; SPECIFIC_DATES suma esas fechas a la hora del taller.
function encuentros(w) {
  const inicio = Date.parse(w.fecha);
  if (!Number.isFinite(inicio)) return [];
  const hora = horaAR(inicio);
  const sd = cronograma(w);
  const lista = new Set([inicio]);
  if (sd?.mode === 'WEEKLY' && sd.endDate) {
    const paso = (sd.frequency === 'QUINCENAL' ? 14 : 7) * 24 * HORA_MS;
    const fin = Date.parse(`${sd.endDate}T23:59:59${AR_OFFSET}`);
    for (let t = inicio + paso; t <= fin && lista.size < 200; t += paso) lista.add(t);
  } else if (sd?.mode === 'SPECIFIC_DATES' && Array.isArray(sd.dates)) {
    for (const ymd of sd.dates) {
      const t = Date.parse(`${ymd}T${hora}:00${AR_OFFSET}`);
      if (Number.isFinite(t)) lista.add(t);
    }
  }
  return [...lista].sort((a, b) => a - b);
}

function fechaLarga(ms) {
  const d = new Date(ms - 3 * HORA_MS);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}, ${horaAR(ms)} hs`;
}

function direccionTexto(espacio, direccionId) {
  let dirs = espacio?.direcciones;
  if (typeof dirs === 'string') { try { dirs = JSON.parse(dirs); } catch { dirs = null; } }
  if (!Array.isArray(dirs) || !dirs.length) return '';
  const d = dirs.find(x => x?.id === direccionId) || (dirs.length === 1 ? dirs[0] : null);
  if (!d) return '';
  const calle = [d.calle, d.altura].filter(Boolean).join(' ');
  const extra = [d.piso && `piso ${d.piso}`, d.apto && `depto ${d.apto}`].filter(Boolean).join(' ');
  return [calle, extra, d.barrio].filter(Boolean).join(', ');
}

module.exports = function createRecordatorios({ db, dc, enviar, sendEmail, resendKey, buildNoticeEmailHtml }) {
  async function leer(query, variables) {
    const { data } = await dc().executeGraphqlRead(query, { variables });
    return data || {};
  }

  async function primeraVez(key) {
    try {
      await db.collection('notif_eventos').doc(key).create({ at: Date.now() });
      return true;
    } catch (err) {
      if (err.code === 6 || /already exists/i.test(err.message)) return false;
      throw err;
    }
  }

  // Planes del Súper Admin con la opción encendida.
  async function planesConRecordatorio() {
    const snap = await db.collection('demo_planes').get();
    return snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(p => p.capabilities?.recordatorio24h === true);
  }

  const incluye = (planes, sqlPlan) => {
    if (!sqlPlan?.nombre) return false;
    const n = norm(sqlPlan.nombre);
    return planes.some(p => norm(p.id) === n || norm(p.nombre) === n);
  };

  async function recordarEncuentro(w, inicioMs) {
    const { reservas } = await leer(
      `query RecordatorioReservas($id: UUID!) {
        reservas(where: { workshopId: { eq: $id }, estado: { eq: CONFIRMADA } }) {
          usuario { uid nombre email }
        }
      }`, { id: w.id });
    const alumnos = new Map();
    for (const r of reservas || []) {
      if (r.usuario?.uid && !alumnos.has(r.usuario.uid)) alumnos.set(r.usuario.uid, r.usuario);
    }
    if (!alumnos.size) return 0;

    // Quien apagó los recordatorios en la app no recibe ni push ni email.
    const uids = [...alumnos.keys()];
    const prefs = await db.getAll(...uids.map(u => db.collection('notif_mobile').doc(u)));
    const apagados = new Set(prefs.filter(s => s.exists && s.data()?.prefs?.recordatorio === false).map(s => s.id));
    const destinatarios = uids.filter(u => !apagados.has(u));
    if (!destinatarios.length) return 0;

    const tipo = TIPO_LABEL[w.tipo] || 'taller';
    const espacio = w.espacio?.nombre || 'el espacio';
    const lugar = direccionTexto(w.espacio, w.direccionId);
    const cuando = fechaLarga(inicioMs);

    await enviar('mobile', destinatarios, 'recordatorio', {
      titulo: `Mañana: ${w.nombre}`,
      cuerpo: `${horaAR(inicioMs)} hs en ${espacio}${lugar ? ` · ${lugar}` : ''}.`,
      data: { workshopId: w.id },
    }).catch(err => console.warn('recordatorio push', w.id, err.message));

    await Promise.all(destinatarios.map(async (uid) => {
      const u = alumnos.get(uid);
      if (!u?.email) return;
      const rows = [
        [tipo.charAt(0).toUpperCase() + tipo.slice(1), w.nombre],
        ['Cuándo', cuando],
        ['Espacio', espacio],
      ];
      if (lugar) rows.push(['Dónde', lugar]);
      try {
        await sendEmail({
          to: u.email,
          subject: `Recordatorio: mañana es «${w.nombre}»`,
          html: buildNoticeEmailHtml({
            name: String(u.nombre || '').split(/\s+/)[0],
            intro: `Te recordamos que mañana tenés ${ARTICULO[tipo] || 'un'} ${tipo} en ${espacio}.`,
            rows,
            note: 'Si no podés ir, cancelá tu reserva desde Mis reservas en la app de Antológico para liberar el lugar. Podés apagar estos recordatorios en Notificaciones.',
          }),
        });
      } catch (err) {
        console.warn('recordatorio email', w.id, err.message);
      }
    }));
    return destinatarios.length;
  }

  const recordatorio24h = onSchedule(
    { schedule: 'every 30 minutes', region: 'us-central1', timeoutSeconds: 300, secrets: [resendKey] },
    async () => {
      const ahora = Date.now();
      const planes = await planesConRecordatorio();
      if (!planes.length) return;

      const { workshops } = await leer(
        `query RecordatorioTalleres($desde: Timestamp!, $hasta: Timestamp!) {
          workshops(where: {
            estado: { eq: PUBLICADO }
            esBorrador: { eq: false }
            fechaFin: { ge: $desde }
            fecha: { le: $hasta }
          }) {
            id nombre tipo fecha scheduleData direccionId
            espacio { id nombre bloqueado direcciones plan { nombre } }
          }
        }`,
        { desde: new Date(ahora).toISOString(), hasta: new Date(ahora + VENTANA_HASTA).toISOString() },
      );

      let avisados = 0;
      for (const w of workshops || []) {
        if (w.espacio?.bloqueado || !incluye(planes, w.espacio?.plan)) continue;
        for (const t of encuentros(w)) {
          const falta = t - ahora;
          if (falta < VENTANA_DESDE || falta >= VENTANA_HASTA) continue;
          if (!(await primeraVez(`rec_${String(w.id).replace(/-/g, '')}_${t}`))) continue;
          try {
            avisados += await recordarEncuentro(w, t);
          } catch (err) {
            console.error('recordatorio falló', w.id, err.message);
          }
        }
      }
      console.log(`recordatorio24h: talleres=${(workshops || []).length} avisados=${avisados}`);
    },
  );

  return {
    exports: { recordatorio24h },
    _internos: { encuentros, horaAR, diaAR, fechaLarga, direccionTexto },
  };
};
