// Suscripciones de los tenants a Antológico (cuenta de Mercado Pago de la plataforma).
//
// El plan elegido durante la prueba no cobra nada. El tenant se suscribe cuando
// quiere (o al vencer la prueba) mediante un plan de suscripción de Mercado Pago
// con prueba gratis por los días que le queden. El espacio pasa a ACTIVA recién
// cuando Mercado Pago autoriza la suscripción; todo cambio de estado viene de
// Mercado Pago (webhook, consulta del cliente o mantenimiento programado).
const crypto = require('crypto');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { getDataConnect } = require('firebase-admin/data-connect');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');

const internalSecret = defineSecret('MP_INTERNAL_SECRET');

const REGION = 'us-central1';
const MP_WORKER_URL = 'https://antologico-mp.franriv2388.workers.dev';
const SUBS = 'mp_suscripciones';
const REF_RE = /^(su|pc)_[a-f0-9]{32}$/;
const DAY_MS = 86_400_000;
const LOCK_TTL_MS = 2 * 60 * 1000;
const PENDIENTE_MAX_MS = 3 * DAY_MS;
const MESES = { mensual: 1, trimestral: 3, anual: 12 };
const DEFAULT_TRIAL_DAYS = 14;
const MIN_COBRO = 100;

const PLANES_FALLBACK = [
  { id: 'esencial',    nombre: 'Esencial',    precioMensual: 5900,  descuentoTrimestral: 10, descuentoAnual: 20 },
  { id: 'profesional', nombre: 'Profesional', precioMensual: 12900, descuentoTrimestral: 10, descuentoAnual: 20 },
  { id: 'estudio',     nombre: 'Estudio',     precioMensual: 24900, descuentoTrimestral: 10, descuentoAnual: 20 },
];

// Misma fórmula que apps/web-tenant/src/hooks/usePlanes.js
function precioConPeriodo(plan, periodo) {
  if (!plan) return 0;
  const base = plan.precioMensual ?? 0;
  if (periodo === 'trimestral') return Math.round(base * (1 - (plan.descuentoTrimestral ?? 0) / 100));
  if (periodo === 'anual')      return Math.round(base * (1 - (plan.descuentoAnual ?? 0) / 100));
  return base;
}

const norm = s => String(s || '').toLowerCase().trim();
const toMs = v => (v ? new Date(v).getTime() : null);

module.exports = function createSuscripciones({ db, auth, sendEmail, resendKey, buildNoticeEmailHtml }) {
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

  // ── Datos ─────────────────────────────────────────────────────────────────

  async function loadPlanes() {
    try {
      const snap = await db.collection('demo_planes').orderBy('order').get();
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      return list.length ? list : PLANES_FALLBACK;
    } catch {
      return PLANES_FALLBACK;
    }
  }

  async function trialDias() {
    try {
      const snap = await db.collection('demo_config').doc('trial').get();
      return snap.exists ? (snap.data().diasPrueba ?? DEFAULT_TRIAL_DAYS) : DEFAULT_TRIAL_DAYS;
    } catch {
      return DEFAULT_TRIAL_DAYS;
    }
  }

  // Fila SQL del plan de Firestore. El Súper Admin puede renombrar un plan, pero
  // el id del documento (esencial / profesional / estudio) no cambia y coincide
  // con el nombre en SQL: se busca primero por id y, como respaldo, por nombre.
  // Misma regla que sqlDePlan en apps/web-tenant/src/hooks/usePlanes.js.
  // Plan de Firestore que corresponde a la fila SQL del espacio (inverso de sqlPlanId).
  function planDeSql(planes, sqlPlan) {
    if (!sqlPlan) return null;
    return planes.find(p => norm(p.id) === norm(sqlPlan.nombre)) ?? planes.find(p => norm(p.nombre) === norm(sqlPlan.nombre)) ?? null;
  }

  async function sqlPlanId(plan) {
    const { data } = await dc().executeQuery('AdminListPlanesSql');
    const lista = data?.planes ?? [];
    return (lista.find(p => norm(p.nombre) === norm(plan.id)) ?? lista.find(p => norm(p.nombre) === norm(plan.nombre)))?.id ?? null;
  }

  async function getEspacio(id) {
    const { data } = await dc().executeQuery('AdminGetEspacioSuscripcion', { id });
    return data?.espacio ?? null;
  }

  async function actualizarEspacio(id, campos) {
    await dc().executeMutation('AdminActualizarSuscripcion', { id, ...campos });
  }

  async function espacioDelDueno(request, espacioId) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
    if (typeof espacioId !== 'string' || !espacioId) throw new HttpsError('invalid-argument', 'Falta el espacio.');
    const esp = await getEspacio(espacioId);
    if (!esp) throw new HttpsError('not-found', 'Espacio no encontrado.');
    if (esp.profesional?.uid !== request.auth.uid) throw new HttpsError('permission-denied', 'No sos dueño de este espacio.');
    if (esp.isSuperAdmin) throw new HttpsError('failed-precondition', 'Este espacio no requiere suscripción.');
    return esp;
  }

  function backUrlDesde(returnUrl, ref) {
    let u;
    try { u = new URL(String(returnUrl)); } catch { throw new HttpsError('invalid-argument', 'URL de retorno inválida.'); }
    const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    if (u.protocol !== 'https:' && !local) throw new HttpsError('invalid-argument', 'URL de retorno inválida.');
    return `${u.origin}/config?sub_ref=${ref}`;
  }

  function nuevaRef(prefijo) {
    return `${prefijo}_${crypto.randomBytes(16).toString('hex')}`;
  }

  // Días gratis antes del primer cobro: lo que queda de prueba, o del período ya pagado.
  async function diasSinCobro(esp) {
    const now = Date.now();
    const inicio = toMs(esp.trialStartedAt ?? esp.createdAt) ?? now;
    const finPrueba = inicio + (await trialDias()) * DAY_MS;
    const finPagado = esp.suscripcionEstado ? (toMs(esp.proximaRenovacion) ?? 0) : 0;
    const hasta = Math.max(finPrueba, finPagado);
    return hasta > now ? Math.ceil((hasta - now) / DAY_MS) : 0;
  }

  async function validarCupon(codigo) {
    if (!codigo) return null;
    const code = String(codigo).trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,40}$/.test(code)) throw new HttpsError('invalid-argument', 'Código de cupón inválido.');
    const snap = await db.collection('demo_cupones').doc(code).get();
    if (!snap.exists) throw new HttpsError('not-found', 'El cupón no existe.');
    const c = snap.data();
    if (!c.activo) throw new HttpsError('failed-precondition', 'Este cupón ya no está activo.');
    if (c.maxUsos && (c.usosActuales ?? 0) >= c.maxUsos) throw new HttpsError('failed-precondition', 'Este cupón alcanzó el límite de usos.');
    const descuento = Number(c.descuento);
    const duracionMeses = Number(c.duracionMeses);
    if (!(descuento > 0 && descuento <= 100) || !(duracionMeses > 0)) throw new HttpsError('failed-precondition', 'Cupón mal configurado.');
    return { codigo: code, descuento, duracionMeses };
  }

  // ── Emails ────────────────────────────────────────────────────────────────

  async function avisarTenant(esp, subject, intro, rows) {
    try {
      const email = esp.profesional?.email;
      if (!email) return;
      await sendEmail({ to: email, subject, html: buildNoticeEmailHtml({ name: esp.profesional?.nombre, intro, rows }) });
    } catch (err) {
      console.error('avisarTenant', esp.id, err.message);
    }
  }

  const fecha = v => (v ? new Date(v).toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' }) : '—');
  const monto = n => `$ ${Number(n || 0).toLocaleString('es-AR')}`;

  // ── Procesamiento de Mercado Pago ─────────────────────────────────────────

  // Toma el checkout pendiente con un lock en Firestore para que webhook,
  // consulta del cliente y mantenimiento no lo procesen dos veces.
  async function reclamar(docRef, estadosValidos) {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) return null;
      const d = snap.data();
      const lockVigente = d.lockAt && Date.now() - d.lockAt.toMillis() < LOCK_TTL_MS;
      if (!estadosValidos.includes(d.estado) || lockVigente) return null;
      tx.update(docRef, { lockAt: Timestamp.now() });
      return d;
    });
  }

  async function liberar(docRef, campos = {}) {
    await docRef.update({ ...campos, lockAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
  }

  async function procesarCheckout(docRef, p) {
    // EXPIRADA se reprocesa: una autorización tardía igual debe aplicarse.
    const d = await reclamar(docRef, ['PENDIENTE', 'EXPIRADA', 'AUTORIZADA']);
    if (!d) return;
    try {
      // El tenant canceló desde Mercado Pago una suscripción programada para un cambio de plan.
      if (d.estado === 'AUTORIZADA') {
        if (d.tipo === 'CAMBIO' && p.status === 'cancelled') {
          const esp = await getEspacio(d.espacioId);
          if (esp?.downgradePendiente?.nuevoPreapprovalId === p.id) await actualizarEspacio(esp.id, { downgradePendiente: null });
          await liberar(docRef, { estado: 'CANCELADA' });
          return;
        }
        await liberar(docRef);
        return;
      }

      if (p.status !== 'authorized') {
        await liberar(docRef, { mpStatus: p.status, preapprovalId: p.id });
        return;
      }
      if (Number(p.transaction_amount) + 0.01 < Number(d.montoPeriodo)) {
        await callWorker('/internal/suscripcion-update', { preapprovalId: p.id, status: 'cancelled' });
        await liberar(docRef, { estado: 'RECHAZADA', motivo: 'MONTO_INVALIDO', preapprovalId: p.id });
        return;
      }

      const esp = await getEspacio(d.espacioId);
      const vigente = esp && (esp.suscripcionEstado === 'ACTIVA' || esp.suscripcionEstado === 'PAUSADA') && esp.mpPreapprovalId;

      if (d.tipo === 'ALTA') {
        if (!esp || (vigente && esp.mpPreapprovalId !== p.id)) {
          await callWorker('/internal/suscripcion-update', { preapprovalId: p.id, status: 'cancelled' });
          await liberar(docRef, { estado: 'DESCARTADA', motivo: 'YA_TENIA_SUSCRIPCION', preapprovalId: p.id });
          return;
        }
        let proxima = p.next_payment_date || new Date(Date.now() + d.freeTrialDias * DAY_MS).toISOString();
        const cobroInmediato = !(d.freeTrialDias > 0);
        if (cobroInmediato) {
          const finPeriodo = new Date();
          finPeriodo.setMonth(finPeriodo.getMonth() + (d.meses || 1));
          if (!((toMs(proxima) ?? 0) > finPeriodo.getTime() - DAY_MS)) proxima = finPeriodo.toISOString();
        }
        let cuponAplicado = null;
        if (d.cupon) {
          const vence = new Date(proxima);
          vence.setMonth(vence.getMonth() + d.cupon.duracionMeses);
          cuponAplicado = { ...d.cupon, venceCupon: vence.toISOString(), montoCompleto: d.montoSinCupon, revertido: false };
        }
        await actualizarEspacio(esp.id, {
          suscripcionEstado:    'ACTIVA',
          mpPreapprovalId:      p.id,
          planId:               d.planSqlId,
          periodoFacturacion:   d.periodo,
          precioActual:         d.precioMensual,
          proximaRenovacion:    proxima,
          cancelacionPendiente: false,
          downgradePendiente:   null,
          cuponAplicado,
        });
        if (d.cupon) {
          await db.collection('demo_cupones').doc(d.cupon.codigo).update({ usosActuales: FieldValue.increment(1) }).catch(() => {});
        }
        await liberar(docRef, { estado: 'APLICADA', preapprovalId: p.id });
        await avisarTenant(esp, `Suscripción activa: plan ${d.planNombre}`, 'Tu suscripción a Antológico quedó activa.', [
          ['Plan', `${d.planNombre} (${d.periodo})`],
          ['Monto por período', monto(d.montoPeriodo)],
          ...(cobroInmediato
            ? [['Primer cobro', 'Al confirmar la suscripción'], ['Próxima renovación', fecha(proxima)]]
            : [['Primer cobro', fecha(proxima)]]),
        ]);
        return;
      }

      if (d.tipo === 'CAMBIO') {
        if (!vigente || esp.mpPreapprovalId === p.id) {
          await callWorker('/internal/suscripcion-update', { preapprovalId: p.id, status: 'cancelled' });
          await liberar(docRef, { estado: 'DESCARTADA', motivo: 'SIN_SUSCRIPCION_VIGENTE', preapprovalId: p.id });
          return;
        }
        await actualizarEspacio(esp.id, {
          downgradePendiente: {
            ref:                 docRef.id,
            planId:              d.planSqlId,
            planFsId:            d.planFsId,
            planNombre:          d.planNombre,
            periodoFacturacion:  d.periodo,
            precioNuevo:         d.precioMensual,
            activaEn:            esp.proximaRenovacion,
            nuevoPreapprovalId:  p.id,
          },
        });
        await liberar(docRef, { estado: 'AUTORIZADA', preapprovalId: p.id });
        return;
      }
      await liberar(docRef);
    } catch (err) {
      await liberar(docRef, { ultimoError: String(err.message).slice(0, 500) });
      throw err;
    }
  }

  // Refleja en el espacio el estado de su suscripción vigente.
  async function sincronizarVigente(esp, p) {
    if (!esp || esp.mpPreapprovalId !== p.id) return;
    const campos = {};
    if (p.status === 'authorized') {
      if (esp.suscripcionEstado !== 'ACTIVA') campos.suscripcionEstado = 'ACTIVA';
      if (esp.cancelacionPendiente) campos.cancelacionPendiente = false;
      if (p.next_payment_date && toMs(p.next_payment_date) > (toMs(esp.proximaRenovacion) ?? 0)) campos.proximaRenovacion = p.next_payment_date;
    } else if (p.status === 'paused') {
      if (esp.suscripcionEstado !== 'PAUSADA') campos.suscripcionEstado = 'PAUSADA';
    } else if (p.status === 'cancelled') {
      if (esp.suscripcionEstado !== 'CANCELADA') campos.suscripcionEstado = 'CANCELADA';
    }
    if (Object.keys(campos).length) await actualizarEspacio(esp.id, campos);
  }

  async function procesarPreapproval(p) {
    if (!p?.id || !p.preapproval_plan_id) return null;
    const q = await db.collection(SUBS).where('planMpId', '==', p.preapproval_plan_id).limit(1).get();
    if (q.empty) return null;
    const docRef = q.docs[0].ref;
    await procesarCheckout(docRef, p);
    const d = (await docRef.get()).data();
    await sincronizarVigente(await getEspacio(d.espacioId), p);
    return (await docRef.get()).data().estado;
  }

  async function aplicarUpgrade(esp, d) {
    const meses = MESES[esp.periodoFacturacion] ?? 1;
    const cupon = esp.cuponAplicado;
    const cuponVigente = cupon && !cupon.revertido && toMs(cupon.venceCupon) > Date.now();
    const montoNuevo = Math.round(d.precioMensual * meses * (cuponVigente ? 1 - cupon.descuento / 100 : 1));
    await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, amount: montoNuevo });
    await actualizarEspacio(esp.id, {
      planId:       d.planSqlId,
      precioActual: d.precioMensual,
      cuponAplicado: cuponVigente ? { ...cupon, montoCompleto: d.precioMensual * meses } : esp.cuponAplicado,
    });
  }

  async function procesarPagoPlataforma(payment) {
    const ref = payment.external_reference;
    if (!REF_RE.test(ref || '') || !ref.startsWith('pc_')) return null;
    const docRef = db.collection(SUBS).doc(ref);
    if (payment.status !== 'approved') {
      await docRef.update({ mpStatus: payment.status, updatedAt: FieldValue.serverTimestamp() }).catch(() => {});
      return (await docRef.get()).data()?.estado ?? null;
    }
    const d = await reclamar(docRef, ['PENDIENTE']);
    if (!d) return (await docRef.get()).data()?.estado ?? null;
    try {
      const esp = await getEspacio(d.espacioId);
      const ok = Number(payment.transaction_amount) + 0.01 >= Number(d.monto) && payment.currency_id === 'ARS';
      if (!ok || !esp || esp.suscripcionEstado !== 'ACTIVA' || !esp.mpPreapprovalId) {
        await callWorker('/internal/reembolsar-plataforma', { paymentId: payment.id });
        await liberar(docRef, { estado: 'REEMBOLSADA', paymentId: String(payment.id), motivo: ok ? 'SIN_SUSCRIPCION_VIGENTE' : 'MONTO_INVALIDO' });
        return 'REEMBOLSADA';
      }
      await aplicarUpgrade(esp, d);
      await liberar(docRef, { estado: 'APLICADA', paymentId: String(payment.id) });
      await avisarTenant(esp, `Cambiaste al plan ${d.planNombre}`, 'Recibimos el pago de la diferencia y tu nuevo plan ya está activo.', [
        ['Plan', d.planNombre], ['Diferencia pagada', monto(d.monto)],
      ]);
      return 'APLICADA';
    } catch (err) {
      await liberar(docRef, { ultimoError: String(err.message).slice(0, 500) });
      throw err;
    }
  }

  async function verificarDoc(ref, d) {
    if (d.tipo === 'UPGRADE') {
      const { payment } = await callWorker('/internal/buscar-pago-plataforma', { ref });
      if (payment) await procesarPagoPlataforma(payment);
      return;
    }
    if (!d.planMpId) return;
    const { preapproval } = await callWorker('/internal/suscripcion-buscar', { planMpId: d.planMpId });
    if (preapproval) await procesarPreapproval(preapproval);
  }

  // ── Endpoints ─────────────────────────────────────────────────────────────

  const crearSuscripcion = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const { espacioId, planId, periodo, cupon, returnUrl, cobrarAhora } = request.data || {};
      const esp = await espacioDelDueno(request, espacioId);
      if (esp.suscripcionEstado === 'ACTIVA') throw new HttpsError('failed-precondition', 'Ya tenés una suscripción activa. Usá "Cambiar plan".');
      if (esp.suscripcionEstado === 'PAUSADA') throw new HttpsError('failed-precondition', 'Tu suscripción está en pausa. Revertí la cancelación para reactivarla.');
      if (!MESES[periodo]) throw new HttpsError('invalid-argument', 'Período inválido.');

      const plan = (await loadPlanes()).find(p => p.id === planId);
      if (!plan) throw new HttpsError('not-found', 'Plan no encontrado.');
      const planSqlId = await sqlPlanId(plan);
      if (!planSqlId) throw new HttpsError('failed-precondition', 'El plan no está disponible en este momento.');

      const meses = MESES[periodo];
      const precioMensual = precioConPeriodo(plan, periodo);
      const montoSinCupon = precioMensual * meses;
      const cuponOk = await validarCupon(cupon);
      const montoPeriodo = cuponOk ? Math.round(montoSinCupon * (1 - cuponOk.descuento / 100)) : montoSinCupon;
      if (!(montoPeriodo > 0)) throw new HttpsError('failed-precondition', 'El monto del plan no es válido.');
      // Cobrar ahora: sin días gratis; el primer cobro es al autorizar y la
      // renovación queda anclada a ese día. Si no, se cobra al terminar la prueba.
      const freeTrialDias = cobrarAhora === true ? 0 : await diasSinCobro(esp);

      const ref = nuevaRef('su');
      const backUrl = backUrlDesde(returnUrl, ref);
      const docRef = db.collection(SUBS).doc(ref);
      await docRef.set({
        ref, tipo: 'ALTA', estado: 'PENDIENTE',
        espacioId: esp.id, ownerUid: request.auth.uid,
        planFsId: plan.id, planSqlId, planNombre: plan.nombre,
        periodo, meses, precioMensual, montoSinCupon, montoPeriodo,
        cupon: cuponOk, freeTrialDias, cobrarAhora: cobrarAhora === true,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });

      let res;
      try {
        res = await callWorker('/internal/suscripcion-plan', {
          ref,
          reason: `Antológico — Plan ${plan.nombre} (${periodo})`,
          amount: montoPeriodo,
          frequency: meses,
          freeTrialDias,
          backUrl,
        });
      } catch (err) {
        await docRef.update({ estado: 'EXPIRADA', ultimoError: String(err.message).slice(0, 500) });
        console.error('crearSuscripcion', ref, err.message);
        throw new HttpsError('unavailable', 'No pudimos conectar con Mercado Pago. Intentá de nuevo.');
      }
      await docRef.update({ planMpId: res.planMpId });
      return { ref, initPoint: res.initPoint, montoPeriodo, freeTrialDias };
    }
  );

  const cambiarPlanSuscripcion = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const { espacioId, planId, periodo, returnUrl } = request.data || {};
      const esp = await espacioDelDueno(request, espacioId);
      if (esp.suscripcionEstado !== 'ACTIVA' || !esp.mpPreapprovalId) throw new HttpsError('failed-precondition', 'Necesitás una suscripción activa para cambiar de plan.');
      if (esp.downgradePendiente) throw new HttpsError('failed-precondition', 'Ya tenés un cambio programado. Cancelalo antes de pedir otro.');
      if (!MESES[periodo]) throw new HttpsError('invalid-argument', 'Período inválido.');

      const planes = await loadPlanes();
      const plan = planes.find(p => p.id === planId);
      if (!plan) throw new HttpsError('not-found', 'Plan no encontrado.');
      const actual = planDeSql(planes, esp.plan);
      const periodoActual = esp.periodoFacturacion || 'mensual';
      if (actual && actual.id === plan.id && periodoActual === periodo) throw new HttpsError('invalid-argument', 'Ya estás en ese plan.');

      const planSqlId = await sqlPlanId(plan);
      if (!planSqlId) throw new HttpsError('failed-precondition', 'El plan no está disponible en este momento.');
      const precioMensual = precioConPeriodo(plan, periodo);
      const precioMensualActual = esp.precioActual ?? precioConPeriodo(actual, periodoActual);
      const renovacion = toMs(esp.proximaRenovacion) ?? Date.now();
      const diasRestantes = Math.max(0, Math.ceil((renovacion - Date.now()) / DAY_MS));
      const base = { espacioId: esp.id, ownerUid: request.auth.uid, planFsId: plan.id, planSqlId, planNombre: plan.nombre, periodo, precioMensual };

      // Upgrade en el mismo período: se cobra ya la diferencia proporcional y se ajusta el débito.
      if (periodo === periodoActual && precioMensual > precioMensualActual) {
        const meses = MESES[periodo];
        const diasPeriodo = meses * 30;
        const prorrateo = Math.round((precioMensual - precioMensualActual) * meses * Math.min(diasRestantes, diasPeriodo) / diasPeriodo);
        if (prorrateo < MIN_COBRO) {
          await aplicarUpgrade(esp, base);
          return { aplicado: true, prorrateo: 0 };
        }
        const ref = nuevaRef('pc');
        const docRef = db.collection(SUBS).doc(ref);
        await docRef.set({ ref, tipo: 'UPGRADE', estado: 'PENDIENTE', ...base, monto: prorrateo, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        try {
          const res = await callWorker('/internal/preferencia-plataforma', {
            ref, title: `Antológico — Cambio a plan ${plan.nombre} (diferencia)`, amount: prorrateo, backUrl: backUrlDesde(returnUrl, ref),
          });
          return { ref, initPoint: res.initPoint, prorrateo };
        } catch (err) {
          await docRef.update({ estado: 'EXPIRADA', ultimoError: String(err.message).slice(0, 500) });
          throw new HttpsError('unavailable', 'No pudimos conectar con Mercado Pago. Intentá de nuevo.');
        }
      }

      // Downgrade o cambio de período: se autoriza ahora un nuevo débito que empieza
      // en la próxima renovación; el actual sigue vigente hasta entonces.
      const meses = MESES[periodo];
      const ref = nuevaRef('su');
      const docRef = db.collection(SUBS).doc(ref);
      const freeTrialDias = Math.max(1, diasRestantes);
      await docRef.set({
        ref, tipo: 'CAMBIO', estado: 'PENDIENTE', ...base, meses,
        montoSinCupon: precioMensual * meses, montoPeriodo: precioMensual * meses, cupon: null, freeTrialDias,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      try {
        const res = await callWorker('/internal/suscripcion-plan', {
          ref, reason: `Antológico — Plan ${plan.nombre} (${periodo})`, amount: precioMensual * meses,
          frequency: meses, freeTrialDias, backUrl: backUrlDesde(returnUrl, ref),
        });
        await docRef.update({ planMpId: res.planMpId });
        return { ref, initPoint: res.initPoint, activaEn: esp.proximaRenovacion };
      } catch (err) {
        await docRef.update({ estado: 'EXPIRADA', ultimoError: String(err.message).slice(0, 500) });
        throw new HttpsError('unavailable', 'No pudimos conectar con Mercado Pago. Intentá de nuevo.');
      }
    }
  );

  const cancelarCambioPlan = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const esp = await espacioDelDueno(request, request.data?.espacioId);
      const dp = esp.downgradePendiente;
      if (!dp) return { ok: true };
      if (dp.nuevoPreapprovalId) await callWorker('/internal/suscripcion-update', { preapprovalId: dp.nuevoPreapprovalId, status: 'cancelled' });
      await actualizarEspacio(esp.id, { downgradePendiente: null });
      if (dp.ref) await db.collection(SUBS).doc(dp.ref).update({ estado: 'CANCELADA' }).catch(() => {});
      return { ok: true };
    }
  );

  // Pausa los débitos; el plan sigue hasta el fin del período pagado y ahí se cancela.
  const cancelarSuscripcion = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const esp = await espacioDelDueno(request, request.data?.espacioId);
      if (esp.suscripcionEstado !== 'ACTIVA' || !esp.mpPreapprovalId) throw new HttpsError('failed-precondition', 'No tenés una suscripción activa.');
      await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, status: 'paused' });
      if (esp.downgradePendiente?.nuevoPreapprovalId) {
        await callWorker('/internal/suscripcion-update', { preapprovalId: esp.downgradePendiente.nuevoPreapprovalId, status: 'cancelled' }).catch(() => {});
      }
      await actualizarEspacio(esp.id, { suscripcionEstado: 'PAUSADA', cancelacionPendiente: true, downgradePendiente: null });
      return { ok: true, activoHasta: esp.proximaRenovacion };
    }
  );

  const reactivarSuscripcion = onCall(
    { region: REGION, secrets: [internalSecret] },
    async (request) => {
      const esp = await espacioDelDueno(request, request.data?.espacioId);
      if (esp.suscripcionEstado !== 'PAUSADA' || !esp.mpPreapprovalId) throw new HttpsError('failed-precondition', 'No hay una cancelación para revertir.');
      const { preapproval } = await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, status: 'authorized' });
      await actualizarEspacio(esp.id, {
        suscripcionEstado: 'ACTIVA',
        cancelacionPendiente: false,
        ...(preapproval?.next_payment_date ? { proximaRenovacion: preapproval.next_payment_date } : {}),
      });
      return { ok: true };
    }
  );

  // Validación del cupón antes de suscribirse (la lectura directa de demo_cupones
  // está cerrada). Devuelve solo lo que muestra la pantalla de Configuración; al
  // cobrar, crearSuscripcion lo vuelve a validar.
  const validarCuponSuscripcion = onCall(
    { region: REGION },
    async (request) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
      const c = await validarCupon(request.data?.codigo);
      if (!c) throw new HttpsError('invalid-argument', 'Ingresá un código.');
      return { id: c.codigo, descuento: c.descuento, duracionMeses: c.duracionMeses };
    }
  );

  const estadoSuscripcion = onCall(
    { region: REGION, secrets: [internalSecret, resendKey] },
    async (request) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Debés estar autenticado.');
      const ref = request.data?.ref;
      if (typeof ref !== 'string' || !REF_RE.test(ref)) throw new HttpsError('invalid-argument', 'Referencia inválida.');
      const docRef = db.collection(SUBS).doc(ref);
      let snap = await docRef.get();
      if (!snap.exists) throw new HttpsError('not-found', 'No encontramos esa suscripción.');
      if (snap.data().ownerUid !== request.auth.uid) throw new HttpsError('permission-denied', 'Esta suscripción no es tuya.');
      if (snap.data().estado === 'PENDIENTE') {
        try { await verificarDoc(ref, snap.data()); } catch (err) { console.warn('estadoSuscripcion', ref, err.message); }
        snap = await docRef.get();
      }
      const d = snap.data();
      return { ref, tipo: d.tipo, estado: d.estado, mpStatus: d.mpStatus || null, motivo: d.motivo || null, planNombre: d.planNombre, periodo: d.periodo };
    }
  );

  const mpSuscripcionWebhook = onRequest(
    { region: REGION, secrets: [internalSecret, resendKey] },
    async (req, res) => {
      if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
      if (!secretOk(req.get('X-Internal-Secret'))) { res.status(401).json({ error: 'unauthorized' }); return; }
      const { preapproval, payment } = req.body || {};
      try {
        const estado = preapproval ? await procesarPreapproval(preapproval) : payment ? await procesarPagoPlataforma(payment) : null;
        res.json({ ok: true, estado });
      } catch (err) {
        console.error('mpSuscripcionWebhook', err);
        res.status(500).json({ error: 'internal' });
      }
    }
  );

  // Sincroniza con Mercado Pago y aplica lo programado: fin de cancelación,
  // cambio de plan en la renovación, fin de cupón y cambios de precio.
  async function mantenerEspacio(id, planes) {
    let esp = await getEspacio(id);
    if (!esp?.mpPreapprovalId) return;
    const { preapproval } = await callWorker('/internal/suscripcion-get', { preapprovalId: esp.mpPreapprovalId });
    if (preapproval) await sincronizarVigente(esp, preapproval);
    esp = await getEspacio(id);
    const now = Date.now();
    const renovacion = toMs(esp.proximaRenovacion);
    const cercaDeRenovar = renovacion && now >= renovacion - DAY_MS;

    if (esp.cancelacionPendiente && esp.suscripcionEstado === 'PAUSADA' && cercaDeRenovar) {
      await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, status: 'cancelled' });
      await actualizarEspacio(id, { suscripcionEstado: 'CANCELADA', cancelacionPendiente: false });
      return;
    }

    const dp = esp.downgradePendiente;
    if (dp?.nuevoPreapprovalId && esp.suscripcionEstado === 'ACTIVA' && toMs(dp.activaEn) && now >= toMs(dp.activaEn) - DAY_MS) {
      await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, status: 'cancelled' });
      await actualizarEspacio(id, {
        mpPreapprovalId:    dp.nuevoPreapprovalId,
        planId:             dp.planId,
        periodoFacturacion: dp.periodoFacturacion,
        precioActual:       dp.precioNuevo,
        proximaRenovacion:  dp.activaEn,
        downgradePendiente: null,
        cuponAplicado:      null,
      });
      if (dp.ref) await db.collection(SUBS).doc(dp.ref).update({ estado: 'APLICADA' }).catch(() => {});
      return;
    }

    if (esp.suscripcionEstado !== 'ACTIVA') return;
    const meses = MESES[esp.periodoFacturacion] ?? 1;
    const cupon = esp.cuponAplicado;
    if (cupon && !cupon.revertido && toMs(cupon.venceCupon) <= now) {
      await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, amount: Math.round((esp.precioActual ?? 0) * meses) });
      await actualizarEspacio(id, { cuponAplicado: { ...cupon, revertido: true } });
      return;
    }

    const plan = planDeSql(planes, esp.plan);
    const precioVigente = plan ? precioConPeriodo(plan, esp.periodoFacturacion || 'mensual') : null;
    const cuponActivo = cupon && !cupon.revertido;
    if (precioVigente && precioVigente !== esp.precioActual && cercaDeRenovar && !cuponActivo) {
      await callWorker('/internal/suscripcion-update', { preapprovalId: esp.mpPreapprovalId, amount: precioVigente * meses });
      await actualizarEspacio(id, { precioActual: precioVigente });
    }
  }

  const mantenerSuscripciones = onSchedule(
    { schedule: 'every 6 hours', region: REGION, secrets: [internalSecret, resendKey], timeoutSeconds: 540 },
    async () => {
      const planes = await loadPlanes();
      const { data } = await dc().executeQuery('AdminListEspaciosConSuscripcion');
      let errores = 0;
      for (const { id } of data?.espacios ?? []) {
        try { await mantenerEspacio(id, planes); } catch (err) { errores++; console.error('mantenerEspacio', id, err.message); }
      }
      const pendientes = await db.collection(SUBS).where('estado', '==', 'PENDIENTE').limit(300).get();
      let expirados = 0;
      for (const doc of pendientes.docs) {
        const d = doc.data();
        try { await verificarDoc(doc.id, d); } catch (err) { console.warn('verificarDoc', doc.id, err.message); }
        const fresh = (await doc.ref.get()).data();
        const edad = Date.now() - (d.createdAt?.toMillis?.() ?? Date.now());
        if (fresh.estado === 'PENDIENTE' && edad > PENDIENTE_MAX_MS) {
          await doc.ref.update({ estado: 'EXPIRADA', updatedAt: FieldValue.serverTimestamp() });
          expirados++;
        }
      }
      console.log(`mantenerSuscripciones: espacios=${data?.espacios?.length ?? 0} errores=${errores} pendientes=${pendientes.size} expirados=${expirados}`);
    }
  );

  return {
    crearSuscripcion, cambiarPlanSuscripcion, cancelarCambioPlan, cancelarSuscripcion,
    reactivarSuscripcion, estadoSuscripcion, validarCuponSuscripcion, mpSuscripcionWebhook, mantenerSuscripciones,
  };
};
