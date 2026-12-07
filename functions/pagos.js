// Pagos de talleres con Mercado Pago (multi-tenant).
//
// Flujo: el cliente pide crearPagoTaller → se guarda la intención en Firestore
// (mp_bookings/{ref}) y el worker crea la preferencia con el token del tenant.
// El cupo se consume recién cuando Mercado Pago aprueba el pago: el webhook
// (worker → mpConfirmarPago), el polling del cliente (estadoPagoTaller) y el
// barrido programado convergen en procesarPago, que es idempotente.
const crypto = require('crypto');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { getDataConnect } = require('firebase-admin/data-connect');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');

// Fin del taller: última fecha del cronograma (o la única) más la duración, como en
// web-tenant/src/lib/talleres.js. El servidor corre en UTC y las fechas del cronograma
// son días de Argentina, así que se da un día de margen para no rechazar por error
// un taller que todavía no terminó.
function tallerTerminado(ws, ahora = Date.now()) {
  if (!ws?.fecha) return false;
  const inicio = new Date(ws.fecha);
  if (Number.isNaN(inicio.getTime())) return false;
  let sd = ws.scheduleData;
  if (typeof sd === 'string') { try { sd = JSON.parse(sd); } catch { sd = null; } }
  const durMs = ((ws.duracionHoras || 0) * 60 + (ws.duracionMinutos || 0)) * 60000;
  const dia = (ymd) => new Date(`${ymd}T23:59:59Z`).getTime();
  let ultimo = inicio.getTime();
  if (sd?.mode === 'WEEKLY' && sd.endDate) ultimo = Math.max(ultimo, dia(sd.endDate));
  else if (sd?.mode === 'SPECIFIC_DATES' && Array.isArray(sd.dates)) {
    for (const d of sd.dates) ultimo = Math.max(ultimo, dia(d));
  }
  const fin = ultimo + durMs;
  return Number.isFinite(fin) && fin + 24 * 3600 * 1000 < ahora;
}

const internalSecret = defineSecret('MP_INTERNAL_SECRET');

const REGION = 'us-central1';
const MP_WORKER_URL = 'https://antologico-mp.franriv2388.workers.dev';
const BOOKINGS = 'mp_bookings';
const REF_RE = /^bk_[a-f0-9]{32}$/;
const MAX_CUPOS = 20;
const LOCK_TTL_MS = 2 * 60 * 1000;
const ABANDONO_MS = 2 * 60 * 60 * 1000;
const PENDIENTE_MAX_MS = 7 * 24 * 60 * 60 * 1000;

const ESTADOS_ACTIVOS = ['PENDIENTE', 'PROCESANDO', 'REEMBOLSO_PENDIENTE', 'REVIRTIENDO'];
// EXPIRADA no está acá: un pago aprobado tarde sobre una intención expirada se confirma o se devuelve.
const ESTADOS_RESUELTOS = ['CONFIRMADA', 'REEMBOLSADA', 'CANCELADA_POR_REEMBOLSO'];

const MOTIVOS = {
  SIN_CUPOS:            'Se agotaron los cupos mientras se procesaba tu pago.',
  TALLER_NO_DISPONIBLE: 'El taller dejó de estar disponible mientras se procesaba tu pago.',
  MONTO_INVALIDO:       'El monto pagado no coincide con el precio del taller.',
  PAGO_DUPLICADO:       'Ya tenías este pago registrado; el cobro repetido se devolvió.',
};

module.exports = function createPagos({ db, auth, sendEmail, resendKey, buildBookingEmailHtml, buildNoticeEmailHtml }) {
  let dcInstance;
  function dc() {
    if (!dcInstance) {
      dcInstance = getDataConnect({ serviceId: 'antologico', location: 'southamerica-east1', connector: 'antologico' });
    }
    return dcInstance;
  }

  async function callWorker(path, body) {
    const res = await fetch(`${MP_WORKER_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': internalSecret.value() },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `worker ${path} ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function secretOk(given) {
    const expected = Buffer.from(internalSecret.value());
    const actual = Buffer.from(String(given || ''));
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  async function assertEspacioOwner(request, espacioId) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    if (typeof espacioId !== 'string' || !espacioId) throw new HttpsError('invalid-argument', 'Falta el espacio.');
    const { data } = await dc().executeQuery('AdminGetEspacioOwner', { id: espacioId });
    const ownerUid = data?.espacio?.profesional?.uid;
    if (!ownerUid) throw new HttpsError('not-found', 'Espacio no encontrado.');
    if (ownerUid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'No sos dueño de este espacio.');
    }
  }

  // ── Emails ────────────────────────────────────────────────────────────────

  function fechaLarga(date) {
    return new Date(date).toLocaleDateString('es-AR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires',
    });
  }

  function formatMonto(n) {
    return `$ ${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
  }

  async function notificarConfirmacion(b) {
    const cuposText = b.cantidad > 1 ? `${b.cantidad} cupos` : '1 cupo';
    const tareas = [];
    if (b.tenantUid) {
      tareas.push((async () => {
        const tenant = await auth.getUser(b.tenantUid);
        if (!tenant.email) return;
        await sendEmail({
          to: tenant.email,
          subject: `Nueva reserva pagada: ${b.nombres[0]} — ${b.workshopNombre}`,
          html: buildBookingEmailHtml({
            tenantName:   tenant.displayName,
            clientName:   b.nombres.join(', '),
            workshopName: b.workshopNombre,
            clientEmail:  b.email,
            clientPhone:  b.telefono || '',
            metodoPago:   'MERCADO_PAGO',
            cantidad:     b.cantidad,
            fecha:        fechaLarga(Date.now()),
          }),
        });
      })());
    }
    tareas.push(sendEmail({
      to: b.email,
      subject: `Reserva confirmada: ${b.workshopNombre}`,
      html: buildNoticeEmailHtml({
        name:  b.nombres[0],
        intro: 'Tu pago fue aprobado y tu reserva quedó confirmada.',
        rows: [
          ['Taller', b.workshopNombre],
          ['Espacio', b.espacioNombre || '—'],
          ['Fecha', b.workshopFecha ? fechaLarga(b.workshopFecha) : '—'],
          ['Cupos', cuposText],
          ['Participantes', b.nombres.join(', ')],
          ['Total pagado', formatMonto(b.monto)],
        ],
        note: 'Podés ver tus reservas en cualquier momento desde Antológico.',
      }),
    }));
    const results = await Promise.allSettled(tareas);
    results.filter(r => r.status === 'rejected').forEach(r => console.error('notificarConfirmacion', r.reason?.message));
  }

  async function notificarReembolso(b, motivo) {
    await sendEmail({
      to: b.email,
      subject: `Te devolvimos tu pago — ${b.workshopNombre}`,
      html: buildNoticeEmailHtml({
        name:  b.nombres[0],
        intro: `No pudimos confirmar tu reserva. ${MOTIVOS[motivo] || ''} Ya iniciamos la devolución del dinero a tu medio de pago.`,
        rows: [
          ['Taller', b.workshopNombre],
          ['Monto devuelto', formatMonto(b.monto)],
        ],
        note: 'El reintegro puede demorar algunos días en verse reflejado, según tu medio de pago.',
      }),
    }).catch(err => console.error('notificarReembolso', err.message));
  }

  // ── Núcleo: procesar el estado de un pago ───────────────────────────────────

  async function asegurarUsuario(b) {
    const { data } = await dc().executeQuery('AdminGetUsuario', { uid: b.usuarioUid });
    if (data?.usuario) return;
    await dc().executeMutation('AdminInsertUsuario', {
      uid:    b.usuarioUid,
      nombre: (b.usuarioNombre || b.nombres[0] || 'Usuario').slice(0, 200),
      email:  b.usuarioEmail || b.email,
    });
  }

  async function decidirConfirmacion(b, payment) {
    const paymentId = String(payment.id);
    const previas = await dc().executeQuery('AdminListReservasByPago', { pagoExternoId: paymentId });
    if ((previas.data?.reservas ?? []).length > 0) return { tipo: 'CONFIRMADA' };

    if (payment.currency_id !== 'ARS' || Number(payment.transaction_amount) + 0.01 < Number(b.monto)) {
      return { tipo: 'REEMBOLSAR', motivo: 'MONTO_INVALIDO' };
    }

    await asegurarUsuario(b);
    const { data } = await dc().executeMutation('ConfirmarReservasMp', {
      workshopId:    b.workshopId,
      cantidad:      b.cantidad,
      usuarioUid:    b.usuarioUid,
      pagoExternoId: paymentId,
      telefono:      b.telefono || null,
      nombres:       JSON.stringify(Array.isArray(b.nombres) ? b.nombres : []),
      apellidos:     JSON.stringify(Array.isArray(b.apellidos) ? b.apellidos : []),
    });
    if ((data?.insertadas ?? 0) > 0) return { tipo: 'CONFIRMADA' };

    const ws = (await dc().executeQuery('AdminGetWorkshopParaPago', { id: b.workshopId })).data?.workshop;
    if (!ws || ws.estado !== 'PUBLICADO') return { tipo: 'REEMBOLSAR', motivo: 'TALLER_NO_DISPONIBLE' };
    return { tipo: 'REEMBOLSAR', motivo: 'SIN_CUPOS' };
  }

  async function reembolsar(docRef, b, paymentId, motivo) {
    await docRef.update({
      estado: 'REEMBOLSO_PENDIENTE', motivo, paymentId,
      lockAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp(),
    });
    try {
      await callWorker('/internal/reembolsar', { tenantId: b.tenantId, paymentId });
    } catch (err) {
      console.error('reembolsar', docRef.id, paymentId, err.message);
      await docRef.update({ ultimoError: String(err.message).slice(0, 500) });
      return 'REEMBOLSO_PENDIENTE';
    }
    await docRef.update({ estado: 'REEMBOLSADA', reembolsadaAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    await notificarReembolso(b, motivo);
    return 'REEMBOLSADA';
  }

  // Un segundo pago aprobado sobre una reserva ya resuelta (p. ej. pagó dos veces).
  async function reembolsarDuplicado(docRef, b, paymentId) {
    if ((b.pagosDuplicados || []).includes(paymentId)) return;
    try {
      await callWorker('/internal/reembolsar', { tenantId: b.tenantId, paymentId });
      await docRef.update({ pagosDuplicados: FieldValue.arrayUnion(paymentId) });
      await notificarReembolso(b, 'PAGO_DUPLICADO');
    } catch (err) {
      console.error('reembolsarDuplicado', docRef.id, paymentId, err.message);
      throw err;
    }
  }

  async function confirmarAprobado(docRef, payment, tenantId) {
    const paymentId = String(payment.id);
    const claim = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return { skip: true, estado: null };
      const b = snap.data();
      if (tenantId && b.tenantId !== tenantId) return { skip: true, estado: null };
      if (ESTADOS_RESUELTOS.includes(b.estado) || b.estado === 'REVIRTIENDO') {
        const duplicado = b.paymentId && b.paymentId !== paymentId;
        return { skip: true, estado: b.estado, duplicado, booking: b };
      }
      if (b.estado === 'PROCESANDO' && b.lockAt && Date.now() - b.lockAt.toMillis() < LOCK_TTL_MS) {
        return { skip: true, estado: 'PROCESANDO' };
      }
      tx.update(docRef, {
        estado: 'PROCESANDO', lockAt: Timestamp.now(), paymentId,
        mpStatus: 'approved', mpStatusDetail: payment.status_detail || null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { booking: b, previo: b.estado };
    });

    if (claim.duplicado) await reembolsarDuplicado(docRef, claim.booking, paymentId);
    if (claim.skip) return claim.estado;

    const b = claim.booking;
    let decision;
    try {
      decision = claim.previo === 'REEMBOLSO_PENDIENTE'
        ? { tipo: 'REEMBOLSAR', motivo: b.motivo || 'SIN_CUPOS' }
        : await decidirConfirmacion(b, payment);
    } catch (err) {
      await docRef.update({
        estado: claim.previo === 'REEMBOLSO_PENDIENTE' ? 'REEMBOLSO_PENDIENTE' : 'PENDIENTE',
        lockAt: FieldValue.delete(),
        ultimoError: String(err.message).slice(0, 500),
        updatedAt: FieldValue.serverTimestamp(),
      });
      throw err;
    }

    if (decision.tipo === 'CONFIRMADA') {
      await docRef.update({
        estado: 'CONFIRMADA', confirmadaAt: FieldValue.serverTimestamp(),
        lockAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp(),
      });
      await notificarConfirmacion(b);
      return 'CONFIRMADA';
    }
    return reembolsar(docRef, b, paymentId, decision.motivo);
  }

  // El tenant devolvió el pago desde Mercado Pago o hubo un contracargo: se liberan los cupos.
  async function revertirPago(docRef, payment, tenantId) {
    const paymentId = String(payment.id);
    const claim = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return { skip: true, estado: null };
      const b = snap.data();
      if (tenantId && b.tenantId !== tenantId) return { skip: true, estado: null };
      if (b.paymentId !== paymentId) return { skip: true, estado: b.estado };
      const staleRevert = b.estado === 'REVIRTIENDO' && (!b.lockAt || Date.now() - b.lockAt.toMillis() >= LOCK_TTL_MS);
      if (b.estado !== 'CONFIRMADA' && !staleRevert) return { skip: true, estado: b.estado };
      tx.update(docRef, { estado: 'REVIRTIENDO', lockAt: Timestamp.now(), mpStatus: payment.status, updatedAt: FieldValue.serverTimestamp() });
      return { booking: b };
    });
    if (claim.skip) return claim.estado;

    const b = claim.booking;
    try {
      const { data } = await dc().executeQuery('AdminListReservasByPago', { pagoExternoId: paymentId });
      const activas = (data?.reservas ?? []).filter(r => r.estado !== 'CANCELADA').length;
      if (activas > 0) {
        await dc().executeMutation('CancelarReservasPorPagoMp', {
          pagoExternoId: paymentId,
          workshopId:    b.workshopId,
          cantidad:      activas,
          canceladaPor:  payment.status === 'charged_back' ? 'PARTICIPANTE' : 'TENANT',
        });
      }
    } catch (err) {
      await docRef.update({ estado: 'CONFIRMADA', lockAt: FieldValue.delete(), ultimoError: String(err.message).slice(0, 500) });
      throw err;
    }
    await docRef.update({ estado: 'CANCELADA_POR_REEMBOLSO', lockAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
    return 'CANCELADA_POR_REEMBOLSO';
  }

  async function procesarPago(ref, payment, tenantId) {
    if (!REF_RE.test(ref) || !payment || payment.id == null) return null;
    if (payment.external_reference && payment.external_reference !== ref) return null;
    const docRef = db.collection(BOOKINGS).doc(ref);

    if (payment.status === 'approved') return confirmarAprobado(docRef, payment, tenantId);
    if (payment.status === 'refunded' || payment.status === 'charged_back') return revertirPago(docRef, payment, tenantId);

    // pending / in_process / rejected / cancelled: el cupo no se toca.
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return null;
      const b = snap.data();
      if (tenantId && b.tenantId !== tenantId) return null;
      if (b.estado === 'PENDIENTE') {
        tx.update(docRef, {
          mpStatus: payment.status, mpStatusDetail: payment.status_detail || null,
          ultimoPagoId: String(payment.id), updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return b.estado;
    });
  }

  async function verificarConMp(ref, b) {
    const { payment } = await callWorker('/internal/buscar-pago', {
      tenantId: b.tenantId, ref, paymentId: b.paymentId || undefined,
    });
    if (payment) await procesarPago(ref, payment, b.tenantId);
  }

  function respuesta(ref, b) {
    return {
      ref,
      estado:      b.estado,
      mpStatus:    b.mpStatus || null,
      motivo:      b.motivo || null,
      mensaje:     b.motivo ? MOTIVOS[b.motivo] || null : null,
      workshopId:  b.workshopId,
      workshopNombre: b.workshopNombre,
      workshopFecha:  b.workshopFecha || null,
      espacioId:   b.espacioId,
      cantidad:    b.cantidad,
      nombres:     b.nombres,
      email:       b.email,
      telefono:    b.telefono || '',
      monto:       b.monto,
    };
  }

  // ── Endpoints ───────────────────────────────────────────────────────────────

  const crearPagoTaller = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Iniciá sesión para reservar.');
      const { workshopId, cantidad, nombres, email, telefono, plataforma, returnUrl } = request.data || {};
      // Apellidos por participante, en el mismo orden que nombres (cada nombre ya
      // lo incluye al final). Opcional: las versiones anteriores de la app no lo envían.
      const apellidosIn = request.data?.apellidos;
      const apellidos = Array.isArray(apellidosIn) && apellidosIn.length === cantidad
        && apellidosIn.every(a => typeof a === 'string' && a.length <= 120)
        ? apellidosIn.map(a => a.trim())
        : [];

      if (typeof workshopId !== 'string' || !workshopId) throw new HttpsError('invalid-argument', 'Taller inválido.');
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CUPOS) {
        throw new HttpsError('invalid-argument', `Podés reservar entre 1 y ${MAX_CUPOS} cupos por pago.`);
      }
      if (!Array.isArray(nombres) || nombres.length !== cantidad
        || nombres.some(n => typeof n !== 'string' || !n.trim() || n.length > 200)) {
        throw new HttpsError('invalid-argument', 'Completá el nombre de cada participante.');
      }
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 255) {
        throw new HttpsError('invalid-argument', 'Email inválido.');
      }
      if (typeof telefono !== 'string' || !telefono.trim() || telefono.length > 50) {
        throw new HttpsError('invalid-argument', 'El teléfono es requerido.');
      }
      if (plataforma !== 'web' && plataforma !== 'mobile') throw new HttpsError('invalid-argument', 'Plataforma inválida.');

      let backBase = null;
      if (plataforma === 'web') {
        let u;
        try { u = new URL(String(returnUrl)); } catch { throw new HttpsError('invalid-argument', 'URL de retorno inválida.'); }
        const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
        if (u.protocol !== 'https:' && !local) throw new HttpsError('invalid-argument', 'URL de retorno inválida.');
        backBase = `${u.origin}${u.pathname}`;
      }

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
      const metodos = Array.isArray(ws.metodosPago) ? ws.metodosPago : [];
      if (!esp.cobros?.mercadoPago || (metodos.length > 0 && !metodos.includes('mercadopago'))) {
        throw new HttpsError('failed-precondition', 'Este taller no acepta pagos con Mercado Pago.');
      }
      const precio = Number(ws.precio);
      if (!(precio > 0)) throw new HttpsError('failed-precondition', 'Este taller no requiere pago online.');

      const user = await auth.getUser(request.auth.uid);
      const ref = `bk_${crypto.randomBytes(16).toString('hex')}`;
      const monto = Math.round(precio * cantidad * 100) / 100;
      const booking = {
        ref,
        estado:         'PENDIENTE',
        tenantId:       esp.id,
        tenantUid:      esp.profesional?.uid || null,
        espacioId:      esp.id,
        espacioNombre:  esp.nombre,
        workshopId:     ws.id,
        workshopNombre: ws.nombre,
        workshopFecha:  ws.fecha || null,
        usuarioUid:     request.auth.uid,
        usuarioEmail:   user.email || email.trim(),
        usuarioNombre:  user.displayName || nombres[0].trim(),
        email:          email.trim(),
        telefono:       telefono.trim(),
        nombres:        nombres.map(n => n.trim()),
        apellidos,
        cantidad,
        precioUnitario: precio,
        monto,
        plataforma,
        createdAt:      FieldValue.serverTimestamp(),
        updatedAt:      FieldValue.serverTimestamp(),
      };
      const docRef = db.collection(BOOKINGS).doc(ref);
      await docRef.set(booking);

      const backUrl = plataforma === 'web'
        ? `${backBase}?mp_ref=${ref}`
        : `${MP_WORKER_URL}/retorno-app?ref=${ref}`;

      let pref;
      try {
        pref = await callWorker('/internal/preferencia-taller', {
          tenantId:   esp.id,
          ref,
          workshopId: ws.id,
          title:      cantidad > 1 ? `${ws.nombre} (${cantidad} cupos)` : ws.nombre,
          quantity:   cantidad,
          unitPrice:  precio,
          payerEmail: email.trim(),
          backUrl,
        });
      } catch (err) {
        await docRef.update({ estado: 'EXPIRADA', ultimoError: String(err.message).slice(0, 500) });
        if (err.status === 409) {
          throw new HttpsError('failed-precondition', 'Este espacio todavía no conectó su cuenta de Mercado Pago.');
        }
        console.error('crearPagoTaller preferencia', ref, err.message);
        throw new HttpsError('unavailable', 'No pudimos conectar con Mercado Pago. Intentá de nuevo.');
      }

      await docRef.update({ preferenceId: pref.preferenceId || null });
      return { ref, initPoint: pref.initPoint || pref.sandboxInitPoint, monto };
    }
  );

  const estadoPagoTaller = onCall(
    { region: REGION, secrets: [internalSecret, resendKey] },
    async (request) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Iniciá sesión para ver tu pago.');
      const ref = request.data?.ref;
      if (typeof ref !== 'string' || !REF_RE.test(ref)) throw new HttpsError('invalid-argument', 'Referencia inválida.');

      const docRef = db.collection(BOOKINGS).doc(ref);
      let snap = await docRef.get();
      if (!snap.exists) throw new HttpsError('not-found', 'No encontramos ese pago.');
      if (snap.data().usuarioUid !== request.auth.uid) throw new HttpsError('permission-denied', 'Este pago no es tuyo.');

      if (ESTADOS_ACTIVOS.includes(snap.data().estado)) {
        try {
          await verificarConMp(ref, snap.data());
        } catch (err) {
          console.warn('estadoPagoTaller verificar', ref, err.message);
        }
        snap = await docRef.get();
      }
      return respuesta(ref, snap.data());
    }
  );

  const mpConfirmarPago = onRequest(
    { region: REGION, secrets: [internalSecret, resendKey] },
    async (req, res) => {
      if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
      if (!secretOk(req.get('X-Internal-Secret'))) { res.status(401).json({ error: 'unauthorized' }); return; }
      const { ref, tenantId, payment } = req.body || {};
      if (typeof ref !== 'string' || !payment || payment.id == null) { res.status(400).json({ error: 'bad_request' }); return; }
      try {
        const estado = await procesarPago(ref, payment, tenantId);
        if (estado === 'REEMBOLSO_PENDIENTE') { res.status(503).json({ estado }); return; }
        res.json({ ok: true, estado });
      } catch (err) {
        console.error('mpConfirmarPago', ref, err);
        res.status(500).json({ error: 'internal' });
      }
    }
  );

  // Red de seguridad si un webhook nunca llega y el usuario no volvió a la app.
  const barrerPagosMp = onSchedule(
    { schedule: 'every 15 minutes', region: REGION, secrets: [internalSecret, resendKey], timeoutSeconds: 300 },
    async () => {
      const snap = await db.collection(BOOKINGS).where('estado', 'in', ESTADOS_ACTIVOS).limit(300).get();
      const now = Date.now();
      let revisados = 0;
      let expirados = 0;
      for (const doc of snap.docs) {
        const b = doc.data();
        const edad = now - (b.createdAt?.toMillis?.() ?? now);
        if (b.estado === 'PENDIENTE') {
          if (edad < 3 * 60 * 1000) continue;
          const sinPago = !b.mpStatus || b.mpStatus === 'rejected' || b.mpStatus === 'cancelled';
          if ((sinPago && edad > ABANDONO_MS) || edad > PENDIENTE_MAX_MS) {
            try { await verificarConMp(doc.id, b); } catch (err) { console.warn('barrer verificar', doc.id, err.message); }
            const fresh = (await doc.ref.get()).data();
            if (fresh.estado === 'PENDIENTE') {
              await doc.ref.update({ estado: 'EXPIRADA', updatedAt: FieldValue.serverTimestamp() });
              expirados++;
            }
            continue;
          }
        }
        try {
          await verificarConMp(doc.id, b);
          revisados++;
        } catch (err) {
          console.warn('barrerPagosMp', doc.id, err.message);
        }
      }
      console.log(`barrerPagosMp: activos=${snap.size} revisados=${revisados} expirados=${expirados}`);
    }
  );

  // ── Conexión de la cuenta Mercado Pago del tenant ──────────────────────────

  const iniciarConexionMp = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const espacioId = request.data?.espacioId;
      await assertEspacioOwner(request, espacioId);
      const { url } = await callWorker('/internal/oauth-url', { tenantId: espacioId });
      return { url };
    }
  );

  const desconectarMp = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const espacioId = request.data?.espacioId;
      await assertEspacioOwner(request, espacioId);
      await callWorker('/internal/desconectar', { tenantId: espacioId });
      return { ok: true };
    }
  );

  return { crearPagoTaller, estadoPagoTaller, mpConfirmarPago, barrerPagosMp, iniciarConexionMp, desconectarMp };
};

// Lo usa también pagosLink.js.
module.exports.tallerTerminado = tallerTerminado;
