// Reservas pagadas con un link de pago del espacio (transferencia, Ualá, link de
// cobro de cualquier proveedor, etc.).
//
// Esos links son URLs fijas sin una API común, así que no hay confirmación
// automática del pago. El flujo es:
//   1. El alumno abre el link, paga y adjunta la captura o el comprobante
//      (imagen o PDF). Sin comprobante no se puede reservar.
//   2. reservarConLink guarda el archivo en Storage, toma el cupo y crea las
//      reservas en estado PENDIENTE ("pago en revisión"). Avisa al tenant por
//      push y email que tiene que revisar el comprobante y aprobarla a mano.
//   3. El tenant ve el comprobante en su panel y llama a resolverPagoLink:
//      aprobar confirma todas las reservas del comprobante; rechazar las cancela
//      y devuelve los cupos. El alumno recibe push y email con el resultado.
const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getDataConnect } = require('firebase-admin/data-connect');
const { getStorage } = require('firebase-admin/storage');
const { tallerTerminado } = require('./pagos');

const REGION = 'us-central1';
const MAX_CUPOS = 20;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB por comprobante
const GRUPO_RE = /^lk_[a-f0-9]{32}$/;
// SQL Connect devuelve los UUID sin guiones (32 hex); se aceptan las dos formas.
const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

// Tipo real del archivo según sus primeros bytes (no se confía en lo que diga el cliente).
function tipoDeArchivo(buf) {
  if (buf.length >= 4 && buf.subarray(0, 4).toString('latin1') === '%PDF') return { mime: 'application/pdf', ext: 'pdf' };
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

function textoOpcional(v, max) {
  return typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;
}

module.exports = function createPagosLink({ auth, enviar, sendEmail, resendKey, buildNoticeEmailHtml }) {
  let _dc;
  function dc() {
    if (!_dc) _dc = getDataConnect({ serviceId: 'antologico', location: 'southamerica-east1', connector: 'antologico' });
    return _dc;
  }

  function fechaLarga(date) {
    return new Date(date).toLocaleDateString('es-AR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Argentina/Buenos_Aires',
    });
  }

  async function asegurarUsuario(uid, nombre, email) {
    const { data } = await dc().executeQuery('AdminGetUsuario', { uid });
    if (data?.usuario) return;
    await dc().executeMutation('AdminInsertUsuario', { uid, nombre: (nombre || 'Usuario').slice(0, 200), email });
  }

  // Guarda el comprobante con un token de descarga: la URL solo la conoce quien
  // la recibe (el tenant del espacio, a través de su lista de reservas).
  async function guardarComprobante(buf, tipo, espacioId, grupo) {
    const bucket = getStorage().bucket();
    const path = `comprobantes/${espacioId}/${grupo}.${tipo.ext}`;
    const token = crypto.randomUUID();
    await bucket.file(path).save(buf, {
      resumable: false,
      contentType: tipo.mime,
      metadata: { cacheControl: 'private, max-age=0', metadata: { firebaseStorageDownloadTokens: token } },
    });
    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
    return { path, url };
  }

  // ── Alumno: reservar adjuntando el comprobante ─────────────────────────────
  const reservarConLink = onCall(
    { region: REGION, secrets: [resendKey], memory: '512MiB' },
    async (request) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Iniciá sesión para reservar.');
      const uid = request.auth.uid;
      const { workshopId, linkId, cantidad, nombres, apellidos, email, telefono, comprobante } = request.data || {};

      if (typeof workshopId !== 'string' || !UUID_RE.test(workshopId)) throw new HttpsError('invalid-argument', 'Taller inválido.');
      if (typeof linkId !== 'string' || !linkId.trim() || linkId.length > 100) throw new HttpsError('invalid-argument', 'Elegí un link de pago.');
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CUPOS) {
        throw new HttpsError('invalid-argument', `Podés reservar entre 1 y ${MAX_CUPOS} cupos por comprobante.`);
      }
      if (!Array.isArray(nombres) || nombres.length !== cantidad
        || nombres.some(n => typeof n !== 'string' || !n.trim() || n.length > 200)) {
        throw new HttpsError('invalid-argument', 'Completá el nombre de cada participante.');
      }
      const apell = Array.isArray(apellidos) && apellidos.length === cantidad
        && apellidos.every(a => typeof a === 'string' && a.length <= 120)
        ? apellidos.map(a => a.trim()) : [];
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 255) {
        throw new HttpsError('invalid-argument', 'Email inválido.');
      }
      if (typeof telefono !== 'string' || !telefono.trim() || telefono.length > 50) {
        throw new HttpsError('invalid-argument', 'El teléfono es requerido.');
      }

      // Comprobante obligatorio: imagen (JPG, PNG, WEBP) o PDF, hasta 5 MB.
      const b64 = typeof comprobante?.base64 === 'string' ? comprobante.base64 : '';
      if (!b64) throw new HttpsError('invalid-argument', 'Adjuntá la captura o el comprobante del pago para reservar.');
      if (b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 8) throw new HttpsError('invalid-argument', 'El comprobante pesa más de 5 MB.');
      const buf = Buffer.from(b64, 'base64');
      if (!buf.length || buf.length > MAX_BYTES) throw new HttpsError('invalid-argument', 'El comprobante pesa más de 5 MB.');
      const tipo = tipoDeArchivo(buf);
      if (!tipo) throw new HttpsError('invalid-argument', 'El comprobante tiene que ser una imagen (JPG, PNG o WEBP) o un PDF.');

      const ws = (await dc().executeQuery('AdminGetWorkshopParaPago', { id: workshopId })).data?.workshop;
      if (!ws) throw new HttpsError('not-found', 'Taller no encontrado.');
      const esp = ws.espacio;
      if (ws.estado !== 'PUBLICADO' || !esp || esp.bloqueado || esp.estado !== 'ACTIVO') {
        throw new HttpsError('failed-precondition', 'Este taller ya no está disponible.');
      }
      if (tallerTerminado(ws)) throw new HttpsError('failed-precondition', 'Este taller ya se realizó.');
      if (ws.cuposDisponibles <= 0) throw new HttpsError('failed-precondition', 'Este taller está agotado.');
      if (ws.cuposDisponibles < cantidad) {
        throw new HttpsError('failed-precondition', ws.cuposDisponibles === 1
          ? 'Solo queda 1 cupo disponible. Bajá la cantidad e intentá de nuevo.'
          : `Solo quedan ${ws.cuposDisponibles} cupos disponibles. Bajá la cantidad e intentá de nuevo.`);
      }
      // El link tiene que existir en el espacio y estar habilitado para este taller.
      const cobros = esp.cobros || {};
      const link = (Array.isArray(cobros.links) ? cobros.links : []).find(l => l && String(l.id) === linkId);
      const metodos = Array.isArray(ws.metodosPago) ? ws.metodosPago : [];
      if (!cobros.linksDePago || !link || (metodos.length > 0 && !metodos.includes(`link-${linkId}`))) {
        throw new HttpsError('failed-precondition', 'Este taller no acepta ese link de pago.');
      }
      const linkNombre = String(link.nombre || 'Link de pago').slice(0, 120);

      const user = await auth.getUser(uid);
      const grupo = `lk_${crypto.randomBytes(16).toString('hex')}`;
      const { path, url } = await guardarComprobante(buf, tipo, esp.id, grupo);

      let insertadas = 0;
      try {
        await asegurarUsuario(uid, user.displayName || nombres[0], user.email || email.trim());
        const res = await dc().executeMutation('CrearReservasLink', {
          workshopId,
          cantidad,
          usuarioUid:     uid,
          grupo,
          telefono:       telefono.trim(),
          nombres:        JSON.stringify(nombres.map(n => n.trim())),
          apellidos:      JSON.stringify(apell),
          comprobanteUrl: url,
          linkNombre,
        });
        insertadas = Number(res.data?.insertadas ?? 0);
      } catch (err) {
        console.error('reservarConLink: no se pudo crear la reserva', err.message);
        await getStorage().bucket().file(path).delete().catch(() => {});
        throw new HttpsError('internal', 'No se pudo registrar la reserva. Intentá de nuevo.');
      }
      if (insertadas <= 0) {
        await getStorage().bucket().file(path).delete().catch(() => {});
        throw new HttpsError('failed-precondition', 'Otra persona reservó los últimos cupos mientras completabas el formulario. No se hizo ninguna reserva ni se guardó el comprobante: revisá los cupos que quedan e intentá de nuevo.');
      }

      // Avisos (si fallan, la reserva igual queda registrada).
      const tenantUid = esp.profesional?.uid;
      const quien = nombres[0].trim();
      const cupos = cantidad > 1 ? ` (${cantidad} cupos)` : '';
      const tareas = [];
      if (tenantUid) {
        tareas.push(enviar('tenant', [tenantUid], 'nuevaReserva', {
          titulo: 'Reserva por aprobar',
          cuerpo: `${quien} reservó en «${ws.nombre}»${cupos} con ${linkNombre}. Revisá el comprobante de pago y aprobala.`,
          link: '/reservas',
        }));
        tareas.push((async () => {
          const tenant = await auth.getUser(tenantUid);
          if (!tenant.email) return;
          await sendEmail({
            to: tenant.email,
            subject: `Reserva por aprobar: ${quien} — ${ws.nombre}`,
            html: buildNoticeEmailHtml({
              name:  tenant.displayName || esp.profesional?.nombre || '',
              intro: 'Te llegó una reserva pagada con un link de pago. Hay que aprobarla a mano: revisá el comprobante que adjuntó el alumno en Reservas, en tu panel, y aprobá o rechazá el pago.',
              rows: [
                ['Taller', ws.nombre],
                ['Participantes', nombres.map(n => n.trim()).join(', ')],
                ['Cupos', String(cantidad)],
                ['Link de pago', linkNombre],
                ['Email', email.trim()],
                ['Teléfono', telefono.trim()],
              ],
              note: 'El cupo queda reservado mientras la reserva está pendiente. Si rechazás el pago, la reserva se cancela y el cupo se libera.',
            }),
          });
        })());
      }
      tareas.push(sendEmail({
        to: email.trim(),
        subject: `Recibimos tu comprobante — ${ws.nombre}`,
        html: buildNoticeEmailHtml({
          name:  quien.split(/\s+/)[0],
          intro: 'Recibimos tu reserva y el comprobante de pago. El organizador tiene que revisarlo y aprobarlo: hasta entonces la reserva queda pendiente. Te avisamos apenas lo apruebe.',
          rows: [
            ['Taller', ws.nombre],
            ['Espacio', esp.nombre || '—'],
            ['Fecha', ws.fecha ? fechaLarga(ws.fecha) : '—'],
            ['Cupos', String(cantidad)],
            ['Pagado con', linkNombre],
          ],
          note: 'Podés ver el estado de tu reserva en Mis reservas.',
        }),
      }));
      const results = await Promise.allSettled(tareas);
      results.filter(r => r.status === 'rejected').forEach(r => console.error('reservarConLink aviso', r.reason?.message));

      return { ok: true, grupo, cantidad };
    }
  );

  // ── Tenant: aprobar o rechazar el comprobante ──────────────────────────────
  const resolverPagoLink = onCall(
    { region: REGION, secrets: [resendKey] },
    async (request) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
      const { reservaId, accion } = request.data || {};
      if (typeof reservaId !== 'string' || !UUID_RE.test(reservaId)) throw new HttpsError('invalid-argument', 'Reserva inválida.');
      if (accion !== 'aprobar' && accion !== 'rechazar') throw new HttpsError('invalid-argument', 'Acción inválida.');

      const r = (await dc().executeQuery('AdminGetReservaLink', { id: reservaId })).data?.reserva;
      if (!r) throw new HttpsError('not-found', 'Reserva no encontrada.');
      if (r.workshop?.espacio?.profesional?.uid !== request.auth.uid) throw new HttpsError('permission-denied', 'Sin permiso.');
      if (r.metodoPago !== 'LINK' || !GRUPO_RE.test(r.pagoExternoId || '')) {
        throw new HttpsError('failed-precondition', 'Esta reserva no se pagó con un link de pago.');
      }
      if (r.estado !== 'PENDIENTE') {
        throw new HttpsError('failed-precondition', r.estado === 'CANCELADA' ? 'La reserva ya está cancelada.' : 'El pago ya fue aprobado.');
      }

      const grupo = r.pagoExternoId;
      const lista = (await dc().executeQuery('AdminListReservasDeGrupo', { grupo })).data?.reservas || [];
      const pendientes = lista.filter(x => x.estado === 'PENDIENTE');
      if (accion === 'aprobar') {
        await dc().executeMutation('AprobarReservasLink', { grupo });
      } else {
        await dc().executeMutation('RechazarReservasLink', { grupo, workshopId: r.workshop.id });
      }

      // Aviso al alumno: push en la app y email.
      const alumno = lista[0]?.usuario;
      const ws = r.workshop;
      const espNombre = ws.espacio?.nombre || 'El espacio';
      const aprobado = accion === 'aprobar';
      const tareas = [];
      if (alumno?.uid) {
        tareas.push(enviar('mobile', [alumno.uid], aprobado ? 'pagoConfirmado' : 'reservaCancelada', {
          titulo: aprobado ? 'Pago aprobado' : 'Pago rechazado',
          cuerpo: aprobado
            ? `${espNombre} aprobó tu comprobante. Tu reserva en «${ws.nombre}» está confirmada.`
            : `${espNombre} no pudo validar tu comprobante y canceló tu reserva en «${ws.nombre}».`,
          data: { espacioId: ws.espacio?.id, workshopId: ws.id },
        }));
      }
      if (alumno?.email) {
        tareas.push(sendEmail({
          to: alumno.email,
          subject: aprobado ? `Reserva confirmada: ${ws.nombre}` : `Tu reserva no fue aprobada — ${ws.nombre}`,
          html: buildNoticeEmailHtml({
            name:  String(alumno.nombre || '').trim().split(/\s+/)[0],
            intro: aprobado
              ? 'El organizador revisó tu comprobante y aprobó el pago. Tu reserva quedó confirmada.'
              : 'El organizador no pudo validar el comprobante de pago que adjuntaste, así que la reserva se canceló y el cupo se liberó.',
            rows: [
              ['Taller', ws.nombre],
              ['Espacio', espNombre],
              ['Fecha', ws.fecha ? fechaLarga(ws.fecha) : '—'],
              ['Cupos', String(pendientes.length || 1)],
            ],
            note: aprobado
              ? 'Podés ver tus reservas en cualquier momento desde Antológico.'
              : 'Si ya pagaste, contactá al organizador del taller para resolverlo.',
          }),
        }));
      }
      const results = await Promise.allSettled(tareas);
      results.filter(x => x.status === 'rejected').forEach(x => console.error('resolverPagoLink aviso', x.reason?.message));

      return { ok: true, accion, cantidad: pendientes.length };
    }
  );

  return { exports: { reservarConLink, resolverPagoLink } };
};

module.exports._internos = { tipoDeArchivo };
