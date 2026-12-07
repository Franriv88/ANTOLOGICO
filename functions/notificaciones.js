// Notificaciones push (Firebase Cloud Messaging).
//
// Cada aviso nace de un cambio real en la base: estas funciones se disparan
// cuando SQL Connect ejecuta una mutación (onMutationExecuted), así funcionan
// igual desde la web, la app (también versiones viejas) o el servidor.
// Nunca escriben en SQL Connect, solo leen: no pueden dispararse entre sí.
//
// Destinatarios y preferencias viven en Firestore, un doc por persona y app:
//   notif_mobile/{uid}  alumno en la app      { tokens, prefs }
//   notif_tenant/{uid}  panel del tenant      { tokens, prefs }
//   notif_sa/{uid}      panel Súper Admin     { tokens, prefs }
// prefs[tipo] === false apaga ese aviso; prefs.sonido === false lo envía sin sonido.
// notif_eventos guarda lo ya avisado, para no repetir.
const { onMutationExecuted } = require('firebase-functions/dataconnect');
const { getMessaging } = require('firebase-admin/messaging');

const REGION = 'southamerica-east1'; // debe coincidir con la ubicación de SQL Connect
const PANEL_TENANT = 'https://www.antologico.app';
const PANEL_SA = 'https://admin.antologico.app';
const ICONO_WEB = 'https://www.antologico.app/logo-antologico.png';
// Solo se anuncian talleres creados desde que existen las notificaciones: editar
// un taller viejo no debe avisar a los seguidores como si fuera nuevo.
const ANUNCIOS_DESDE = Date.parse('2026-12-03T20:15:00-03:00');
const VENTANA_RESERVA_MS = 2 * 60 * 1000; // una reserva de varias personas = un aviso

const TIPOS = {
  mobile: ['nuevoTaller', 'reservaCancelada', 'tallerCancelado', 'pagoConfirmado', 'recordatorio'],
  tenant: ['nuevaReserva', 'cancelacion', 'nuevoSeguidor'],
  sa:     ['nuevoTenant'],
};

const TOKEN_INVALIDO = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

const clave = (s) => String(s ?? '').replace(/-/g, '').toLowerCase();

module.exports = function createNotificaciones({ db, auth, dc, messaging: messagingOverride, anunciosDesde = ANUNCIOS_DESDE }) {
  const messaging = () => messagingOverride || getMessaging();

  // ── Registro de lo ya avisado ──────────────────────────────────────────────
  // Devuelve true solo la primera vez para esa clave.
  async function primeraVez(key) {
    try {
      await db.collection('notif_eventos').doc(key).create({ at: Date.now() });
      return true;
    } catch (err) {
      if (err.code === 6 || /already exists/i.test(err.message)) return false;
      throw err;
    }
  }

  // true si no hubo otro aviso con esta clave en los últimos `ms`.
  async function fueraDeVentana(key, ms) {
    const ref = db.collection('notif_eventos').doc(key);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const now = Date.now();
      if (snap.exists && now - (snap.data().at || 0) < ms) return false;
      tx.set(ref, { at: now });
      return true;
    });
  }

  // ── Envío ──────────────────────────────────────────────────────────────────
  async function enviar(app, uids, tipo, { titulo, cuerpo, link = '', data = {} }) {
    const lista = [...new Set((uids || []).filter(Boolean))];
    if (!lista.length) return { enviados: 0, fallidos: 0 };
    const snaps = await db.getAll(...lista.map(u => db.collection(`notif_${app}`).doc(u)));

    const destinos = [];
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const d = snap.data() || {};
      const prefs = d.prefs || {};
      if (prefs[tipo] === false) continue;
      const sonido = prefs.sonido !== false;
      for (const token of Object.keys(d.tokens || {})) destinos.push({ ref: snap.ref, token, sonido });
    }
    if (!destinos.length) return { enviados: 0, fallidos: 0 };

    const base = PANEL_TENANT;
    const datos = { tipo, link, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v ?? '')])) };
    const mensajes = destinos.map(({ token, sonido }) => {
      const m = { token, notification: { title: titulo, body: cuerpo }, data: { ...datos, sonido: sonido ? '1' : '0' } };
      if (app === 'mobile') {
        m.android = { priority: 'high', notification: { channelId: sonido ? 'avisos' : 'avisos_silencio', color: '#E85D4A' } };
      } else {
        const origen = app === 'sa' ? PANEL_SA : base;
        m.webpush = {
          headers: { Urgency: 'high' },
          notification: { icon: ICONO_WEB, tag: `${tipo}-${Date.now()}`, silent: !sonido },
          fcmOptions: { link: `${origen}${link || '/'}` },
        };
      }
      return m;
    });

    let enviados = 0, fallidos = 0;
    const borrar = new Map(); // ref.path -> { ref, tokens[] }
    for (let i = 0; i < mensajes.length; i += 500) {
      const parte = mensajes.slice(i, i + 500);
      const res = await messaging().sendEach(parte);
      res.responses.forEach((r, j) => {
        if (r.success) { enviados++; return; }
        fallidos++;
        const code = r.error?.code;
        if (TOKEN_INVALIDO.has(code)) {
          const dest = destinos[i + j];
          const e = borrar.get(dest.ref.path) || { ref: dest.ref, tokens: [] };
          e.tokens.push(dest.token);
          borrar.set(dest.ref.path, e);
        } else {
          console.warn(`notificación ${tipo} no enviada:`, code, r.error?.message);
        }
      });
    }
    // Los tokens que FCM ya no reconoce (app desinstalada, permiso quitado) se borran.
    const { FieldPath, FieldValue } = require('firebase-admin/firestore');
    await Promise.all([...borrar.values()].map(({ ref, tokens }) => {
      const args = [];
      tokens.forEach(t => args.push(new FieldPath('tokens', t), FieldValue.delete()));
      return ref.update(...args).catch(() => {});
    }));
    return { enviados, fallidos };
  }

  // ── Lecturas ───────────────────────────────────────────────────────────────
  async function leer(query, variables) {
    const { data } = await dc().executeGraphqlRead(query, { variables });
    return data || {};
  }

  // Cómo se nombra cada actividad en los avisos, según su tipo
  // ("Nueva clase: «…»", "Experiencia cancelada").
  const TEXTO_TIPO = {
    WORKSHOP:    { nuevo: 'Nuevo workshop',    cancelado: 'Workshop cancelado' },
    TALLER:      { nuevo: 'Nuevo taller',      cancelado: 'Taller cancelado' },
    CLASE:       { nuevo: 'Nueva clase',       cancelado: 'Clase cancelada' },
    CURSO:       { nuevo: 'Nuevo curso',       cancelado: 'Curso cancelado' },
    EXPERIENCIA: { nuevo: 'Nueva experiencia', cancelado: 'Experiencia cancelada' },
  };
  function textoTipo(tipo) {
    return TEXTO_TIPO[tipo] || { nuevo: 'Nueva actividad', cancelado: 'Actividad cancelada' };
  }

  async function datosTaller(id) {
    const { workshop } = await leer(
      `query NotifTaller($id: UUID!) {
        workshop(id: $id) {
          id nombre tipo fecha estado esBorrador createdAt
          espacio { id nombre bloqueado profesional { uid } }
        }
      }`, { id });
    return workshop || null;
  }

  async function datosReserva(id) {
    const { reserva } = await leer(
      `query NotifReserva($id: UUID!) {
        reserva(id: $id) {
          id participante estado
          usuario { uid nombre }
          workshop { id nombre espacio { id nombre profesional { uid } } }
        }
      }`, { id });
    return reserva || null;
  }

  async function nombreDeCuenta(uid) {
    try {
      const { usuario } = await leer(`query NotifUsuario($uid: String!) { usuario(key: { uid: $uid }) { nombre } }`, { uid });
      if (usuario?.nombre) return usuario.nombre;
    } catch { /* sigue con Auth */ }
    try { return (await auth.getUser(uid)).displayName || ''; } catch { return ''; }
  }

  const primerNombre = (s) => String(s || '').trim().split(/\s+/)[0] || '';
  const conError = (event) => (event.data?.payload?.errors || []).length > 0;
  const vars = (event) => event.data?.payload?.variables || {};
  const resultado = (event) => event.data?.payload?.data || {};
  const opciones = (operation) => ({ service: 'antologico', connector: 'antologico', operation, region: REGION });

  // Cada disparador ignora eventos repetidos (la entrega es "al menos una vez").
  function disparador(operation, handler) {
    return onMutationExecuted(opciones(operation), async (event) => {
      if (conError(event)) return;
      if (event.id && !(await primeraVez(`ev_${event.id}`))) return;
      try {
        await handler(event);
      } catch (err) {
        console.error(`notificación (${operation}) falló:`, err.message);
      }
    });
  }

  // ── Tenant: nueva reserva ──────────────────────────────────────────────────
  async function avisarReservaATenant({ alumnoUid, workshopId, participante, cantidad, pagoId }) {
    // Un pago de Mercado Pago avisa una vez por pago; las reservas en efectivo de
    // varias personas llegan una por participante y se agrupan en una ventana corta.
    const nuevo = pagoId
      ? await primeraVez(`mp_${String(pagoId).replace(/[^\w-]/g, '')}`)
      : await fueraDeVentana(`res_${clave(alumnoUid)}_${clave(workshopId)}`, VENTANA_RESERVA_MS);
    if (!nuevo) return;
    const viaMp = !!pagoId;
    const ws = await datosTaller(workshopId);
    const tenantUid = ws?.espacio?.profesional?.uid;
    if (!tenantUid) return;
    const quien = participante || (await nombreDeCuenta(alumnoUid)) || 'Un alumno';
    const cupos = cantidad > 1 ? ` (${cantidad} cupos)` : '';
    await enviar('tenant', [tenantUid], 'nuevaReserva', {
      titulo: 'Nueva reserva',
      cuerpo: `${quien} reservó en «${ws.nombre}»${cupos}${viaMp ? ' · Mercado Pago' : ''}.`,
      link: '/reservas',
    });
  }

  const notifReservaEfectivo = disparador('CreateReservaConUsuario', async (event) => {
    const v = vars(event);
    if (!event.authId || !v.workshopId) return;
    await avisarReservaATenant({ alumnoUid: event.authId, workshopId: v.workshopId, participante: v.titular || v.nombre });
  });

  const notifReservaMp = disparador('ConfirmarReservasMp', async (event) => {
    const v = vars(event);
    if (!((resultado(event).insertadas ?? 0) > 0)) return;
    await avisarReservaATenant({ alumnoUid: v.usuarioUid, workshopId: v.workshopId, cantidad: v.cantidad, pagoId: v.pagoExternoId });
    const ws = await datosTaller(v.workshopId);
    if (!ws) return;
    await enviar('mobile', [v.usuarioUid], 'pagoConfirmado', {
      titulo: 'Pago confirmado',
      cuerpo: `Tu reserva en «${ws.nombre}» está confirmada.`,
      data: { espacioId: ws.espacio?.id, workshopId: ws.id },
    });
  });

  // ── Cancelaciones de reservas ──────────────────────────────────────────────
  const notifCancelaAlumno = disparador('CancelarMiReserva', async (event) => {
    const r = await datosReserva(vars(event).id);
    const tenantUid = r?.workshop?.espacio?.profesional?.uid;
    if (!tenantUid) return;
    const quien = r.participante || r.usuario?.nombre || 'Un alumno';
    await enviar('tenant', [tenantUid], 'cancelacion', {
      titulo: 'Reserva cancelada',
      cuerpo: `${quien} canceló su reserva en «${r.workshop.nombre}».`,
      link: '/reservas',
    });
  });

  const notifCancelaTenant = disparador('CancelarReserva', async (event) => {
    const r = await datosReserva(vars(event).id);
    if (!r?.usuario?.uid) return;
    await enviar('mobile', [r.usuario.uid], 'reservaCancelada', {
      titulo: 'Reserva cancelada',
      cuerpo: `${r.workshop.espacio?.nombre || 'El espacio'} canceló tu reserva en «${r.workshop.nombre}».`,
      data: { espacioId: r.workshop.espacio?.id, workshopId: r.workshop.id },
    });
  });

  // Reintegro (lo hace el tenant) o contracargo (lo hace el alumno) de un pago.
  const notifCancelaPorPago = disparador('CancelarReservasPorPagoMp', async (event) => {
    const v = vars(event);
    const { reservas } = await leer(
      `query NotifReservasPago($p: String!) {
        reservas(where: { pagoExternoId: { eq: $p } }, limit: 1) { participante usuario { uid nombre } }
      }`, { p: v.pagoExternoId });
    const r = reservas?.[0];
    const ws = await datosTaller(v.workshopId);
    if (!r || !ws) return;
    if (v.canceladaPor === 'TENANT') {
      await enviar('mobile', [r.usuario?.uid], 'reservaCancelada', {
        titulo: 'Reserva cancelada',
        cuerpo: `${ws.espacio?.nombre || 'El espacio'} canceló tu reserva en «${ws.nombre}» y te devolvió el pago.`,
        data: { espacioId: ws.espacio?.id, workshopId: ws.id },
      });
    } else if (v.canceladaPor === 'PARTICIPANTE') {
      await enviar('tenant', [ws.espacio?.profesional?.uid], 'cancelacion', {
        titulo: 'Reserva cancelada',
        cuerpo: `${r.participante || r.usuario?.nombre || 'Un alumno'} canceló el pago de su reserva en «${ws.nombre}».`,
        link: '/reservas',
      });
    }
  });

  // ── Taller cancelado: aviso a cada alumno con reserva ─────────────────────
  const notifTallerCancelado = disparador('CancelarWorkshopConReservas', async (event) => {
    const id = vars(event).id;
    const desde = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { workshop, reservas } = await leer(
      `query NotifTallerCancelado($id: UUID!, $desde: Timestamp!) {
        workshop(id: $id) { id nombre tipo estado espacio { id nombre } }
        reservas(where: { workshopId: { eq: $id }, estado: { eq: CANCELADA }, canceladaPor: { eq: "TENANT" }, updatedAt: { ge: $desde } }, limit: 1000) {
          usuario { uid }
        }
      }`, { id, desde });
    if (!workshop || workshop.estado !== 'CANCELADO') return;
    if (!(await primeraVez(`cancelado_${clave(id)}`))) return;
    await enviar('mobile', (reservas || []).map(r => r.usuario?.uid), 'tallerCancelado', {
      titulo: textoTipo(workshop.tipo).cancelado,
      cuerpo: `${workshop.espacio?.nombre || 'El espacio'} canceló «${workshop.nombre}». Tu reserva quedó cancelada.`,
      data: { espacioId: workshop.espacio?.id, workshopId: workshop.id },
    });
  });

  // ── Taller publicado: aviso a los seguidores del espacio ──────────────────
  async function anunciarTaller(workshopId) {
    if (!workshopId) return;
    const ws = await datosTaller(workshopId);
    if (!ws || ws.estado !== 'PUBLICADO' || ws.esBorrador || ws.espacio?.bloqueado) return;
    if (Date.parse(ws.createdAt) < anunciosDesde) return;
    if (Date.parse(ws.fecha) < Date.now()) return;
    if (!(await primeraVez(`taller_${clave(ws.id)}`))) return;
    const { seguidores } = await leer(
      `query NotifSeguidores($esp: UUID!) { seguidores(where: { espacioId: { eq: $esp } }, limit: 5000) { usuarioUid } }`,
      { esp: ws.espacio.id });
    const dueño = ws.espacio.profesional?.uid;
    await enviar('mobile', (seguidores || []).map(s => s.usuarioUid).filter(u => u !== dueño), 'nuevoTaller', {
      titulo: ws.espacio.nombre || textoTipo(ws.tipo).nuevo,
      cuerpo: `${textoTipo(ws.tipo).nuevo}: «${ws.nombre}». Reservá tu lugar.`,
      data: { espacioId: ws.espacio.id, workshopId: ws.id },
    });
  }

  const notifTallerCreado = disparador('CreateWorkshop', async (event) => {
    const v = vars(event);
    if (v.estado !== 'PUBLICADO' || v.esBorrador === true) return;
    await anunciarTaller(resultado(event).workshop_insert?.id);
  });

  const notifTallerEditado = disparador('UpdateWorkshop', async (event) => {
    const v = vars(event);
    if (v.estado !== 'PUBLICADO' || v.esBorrador === true) return;
    await anunciarTaller(v.id);
  });

  const notifTallerEstado = disparador('UpdateWorkshopEstado', async (event) => {
    const v = vars(event);
    if (v.estado !== 'PUBLICADO') return;
    await anunciarTaller(v.id);
  });

  // ── Tenant: nuevo seguidor ─────────────────────────────────────────────────
  const notifNuevoSeguidor = disparador('SeguirEspacio', async (event) => {
    const espacioId = vars(event).espacioId;
    const alumno = event.authId;
    if (!espacioId || !alumno) return;
    if (!(await primeraVez(`seg_${clave(espacioId)}_${clave(alumno)}`))) return;
    const { espacio } = await leer(
      `query NotifEspacio($id: UUID!) { espacio(id: $id) { nombre profesional { uid } } }`, { id: espacioId });
    const tenantUid = espacio?.profesional?.uid;
    if (!tenantUid || tenantUid === alumno) return;
    const quien = primerNombre(await nombreDeCuenta(alumno)) || 'Alguien';
    await enviar('tenant', [tenantUid], 'nuevoSeguidor', {
      titulo: 'Nuevo seguidor',
      cuerpo: `${quien} empezó a seguir ${espacio.nombre || 'tu espacio'} en la app.`,
      link: '/workshops',
    });
  });

  // ── Súper Admin: nuevo tenant ──────────────────────────────────────────────
  const notifNuevoTenant = disparador('CreateEspacio', async (event) => {
    const id = resultado(event).espacio_insert?.id;
    if (!id) return;
    const admins = (await db.collection('sa_admins').get()).docs.map(d => d.id);
    if (!admins.length || admins.includes(event.authId)) return;
    const { espacio } = await leer(
      `query NotifNuevoEspacio($id: UUID!) {
        espacio(id: $id) { nombre rubroPersonalizado rubro { nombre } profesional { uid nombre email } }
      }`, { id });
    if (!espacio) return;
    const quien = espacio.profesional?.nombre || (await nombreDeCuenta(event.authId)) || espacio.profesional?.email || 'Un profesional';
    const rubro = espacio.rubro?.nombre || espacio.rubroPersonalizado;
    await enviar('sa', admins, 'nuevoTenant', {
      titulo: 'Nuevo tenant',
      cuerpo: `${quien} creó «${espacio.nombre}»${rubro ? ` · ${rubro}` : ''}.`,
      link: '/tenants',
    });
  });

  return {
    exports: {
      notifReservaEfectivo,
      notifReservaMp,
      notifCancelaAlumno,
      notifCancelaTenant,
      notifCancelaPorPago,
      notifTallerCancelado,
      notifTallerCreado,
      notifTallerEditado,
      notifTallerEstado,
      notifNuevoSeguidor,
      notifNuevoTenant,
    },
    // Para las pruebas.
    _internos: { enviar, anunciarTaller, TIPOS, textoTipo },
  };
};
