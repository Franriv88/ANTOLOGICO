import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import {
  listMyEspacios,
  getMyEspacio,
  createEspacio,
  updateEspacio,
  elegirPlan,
  updateEspacioIdentidad,
  updateEspacioRedes,
  updateEspacioCobros,
  listRubros,
  listMyWorkshops,
  listMyWorkshopsByEstado,
  searchMyWorkshops,
  getMyWorkshop,
  createWorkshop,
  updateWorkshop,
  updateWorkshopEstado,
  deleteWorkshop,
  upsertProfesional,
  listReservasByEspacio,
  cancelarReserva,
  cancelarMiReserva,
  getPublicEspacio,
  getPublicEspacios,
  listPublicWorkshopsByEspacio,
  createReservaConUsuario,
  markReservaPaid,
  markReservaUnpaid,
  listMyReservas,
  cancelarWorkshopConReservas,
  listReservasByWorkshop,
  updateEspacioDirecciones,
  updateEspacioTyC,
  getEspacioBySlug,
} from '../dataconnect-generated';

export const profesionales = {
  upsert: async ({ nombre, email }) => {
    const result = await upsertProfesional({ nombre, email });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
  },
};

export const reservas = {
  list: async () => [],
  listByEspacio: async (espacioId) => {
    const { data } = await listReservasByEspacio({ espacioId }, { fetchPolicy: 'SERVER_ONLY' });
    return (data?.reservas ?? []).map(r => ({
      id:          r.id,
      workshopId:  r.workshop.id,
      nombre:      r.participante || r.usuario.nombre,
      participanteApellido: r.participanteApellido ?? null,
      titular:     r.usuario.nombre,
      email:       r.usuario.email,
      usuarioUid:  r.usuario.uid,
      estado:      r.estado,
      metodoPago:  r.metodoPago ?? null,
      estadoPago:  r.estadoPago ?? null,
      cantidad:    r.cantidad ?? 1,
      fechaReserva: r.fechaReserva,
      grupoId:     null,
      workshop:    r.workshop,
    }));
  },
  // Solo reservas en efectivo: las de Mercado Pago las crea el servidor al aprobarse el pago.
  // nombre = participante de esta reserva; titular = quien reserva (perfil).
  create: async (workshopId, { nombre, apellido, titular, email, telefono }) => {
    const result = await createReservaConUsuario({
      nombre,
      apellido: apellido || null,
      titular: titular || nombre,
      email,
      workshopId,
      telefono: telefono || null,
    });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
    return {
      id:          result.data?.reserva_insert?.id,
      workshopId,
      nombre,
      email,
      telefono:    telefono || null,
      estado:      'PENDIENTE',
      metodoPago:  'EFECTIVO',
      estadoPago:  'PENDIENTE',
    };
  },
  listByEmail: async () => {
    const { data } = await listMyReservas({ fetchPolicy: 'SERVER_ONLY' });
    return (data?.reservas ?? []).map(r => ({
      id:          r.id,
      workshopId:  r.workshop.id,
      estado:      r.estado,
      fechaReserva: r.fechaReserva,
      pagoExternoId: r.pagoExternoId,
      participante: r.participante ?? null,
      workshop:    r.workshop,
      espacio:     r.workshop.espacio ?? null,
    }));
  },
  markPaid: async (id) => {
    const result = await markReservaPaid({ id });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
  },
  markUnpaid: async (id) => {
    const result = await markReservaUnpaid({ id });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
  },
  cancel: async (id, workshopId) => {
    const result = await cancelarReserva({ id, workshopId });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
  },
  // El alumno cancela su propia reserva (Mis reservas).
  cancelMia: async (id, workshopId) => {
    const result = await cancelarMiReserva({ id, workshopId });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
  },
};


export const espacios = {
  list: async () => {
    const { data } = await listMyEspacios({ fetchPolicy: 'SERVER_ONLY' });
    return data.espacios;
  },
  get: async (id) => {
    const { data } = await getMyEspacio({ id }, { fetchPolicy: 'SERVER_ONLY' });
    return data.espacios[0] ?? null;
  },
  create: async (payload) => {
    const result = await createEspacio(payload);
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
    return result.data?.espacio_insert;
  },
  update: async (id, payload) => {
    const { data } = await updateEspacio({ id, ...payload });
    return data.espacio_update;
  },
  // El servidor valida formato, nombres reservados y que no esté en uso, y
  // registra el subdominio en Vercel.
  updateSlug: async (id, slug) => {
    const { data } = await httpsCallable(functions, 'cambiarSlugEspacio')({ espacioId: id, slug });
    return data;
  },
  updateDirecciones: async (id, direcciones) => {
    const { data } = await updateEspacioDirecciones({ id, direcciones });
    return data.espacio_update;
  },
  updateTyC: async (id, { terminosCondiciones, tycEnabled }) => {
    const { data } = await updateEspacioTyC({ id, terminosCondiciones: terminosCondiciones || null, tycEnabled: !!tycEnabled });
    return data.espacio_update;
  },
  updateIdentidad: async (id, { logoUrl, logoShape, logoScale, logoPosition, brandColors, brandFont }) => {
    const { data } = await updateEspacioIdentidad({ id, logoUrl, logoShape, logoScale, logoPosition, brandColors, brandFont });
    return data.espacio_update;
  },
  updateRedes: async (id, redesSociales) => {
    const { data } = await updateEspacioRedes({ id, redesSociales });
    return data.espacio_update;
  },
  updateCobros: async (id, cobros) => {
    const { data } = await updateEspacioCobros({ id, cobros });
    return data.espacio_update;
  },
  // Plan con el que se usa la prueba; no cobra ni activa una suscripción.
  elegirPlan: async (id, { planId, periodoFacturacion, precioActual }) => {
    const result = await elegirPlan({ id, planId, periodoFacturacion, precioActual });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
    if (!result.data?.espacio_update) throw new Error('No se puede cambiar el plan elegido mientras tengas una suscripción vigente.');
    return result.data.espacio_update;
  },
  getUsuariosBloqueados: async () => {
    // TODO: migrar blacklist a Data Connect (tabla dedicada)
    return [];
  },
  blockUser: async () => {},
  unblockUser: async () => {},
  getBySlug: async (slug) => {
    const { data } = await getEspacioBySlug({ slug: slug.toLowerCase() }, { fetchPolicy: 'SERVER_ONLY' });
    return data.espacios[0] ?? null;
  },
  getPublic: async (id) => {
    const { data } = await getPublicEspacio({ id }, { fetchPolicy: 'SERVER_ONLY' });
    return data.espacios[0] ?? null;
  },
  getPublicBatch: async (ids) => {
    if (!ids.length) return [];
    const { data } = await getPublicEspacios({ ids }, { fetchPolicy: 'SERVER_ONLY' });
    return data.espacios ?? [];
  },
};

export const rubros = {
  list: async () => {
    const { data } = await listRubros();
    return data.rubros;
  },
};

export const workshops = {
  list: async (espacioId, params = {}) => {
    if (params.q) {
      const { data } = await searchMyWorkshops({ espacioId, q: params.q }, { fetchPolicy: 'SERVER_ONLY' });
      return data.workshops ?? [];
    }
    if (params.estado) {
      const { data } = await listMyWorkshopsByEstado({ espacioId, estado: params.estado }, { fetchPolicy: 'SERVER_ONLY' });
      return data.workshops ?? [];
    }
    const { data } = await listMyWorkshops({ espacioId }, { fetchPolicy: 'SERVER_ONLY' });
    return data.workshops ?? [];
  },
  get: async (id) => {
    const { data } = await getMyWorkshop({ id }, { fetchPolicy: 'SERVER_ONLY' });
    return data.workshops[0] ?? null;
  },
  create: async (espacioId, payload) => {
    const result = await createWorkshop({ espacioId, ...payload });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
    return result.data?.workshop_insert;
  },
  update: async (id, espacioId, payload) => {
    const result = await updateWorkshop({ id, espacioId, ...payload });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
    return result.data?.workshop_update;
  },
  quickStatus: async (id, espacioId, estado, cuposDisponibles) => {
    const { data } = await updateWorkshopEstado({ id, espacioId, estado, cuposDisponibles });
    return data.workshop_update;
  },
  remove: async (id, espacioId) => {
    const { data } = await deleteWorkshop({ id, espacioId });
    return data.workshop_delete;
  },
  listPublic: async (espacioId) => {
    const { data } = await listPublicWorkshopsByEspacio({ espacioId });
    return data.workshops ?? [];
  },
  cancelWithReservas: async (id, espacioId) => {
    const result = await cancelarWorkshopConReservas({ id, espacioId });
    if (result.errors?.length) throw new Error(result.errors.map(e => e.message).join(' | '));
    return result.data;
  },
  listReservas: async (workshopId) => {
    const { data } = await listReservasByWorkshop({ workshopId }, { fetchPolicy: 'SERVER_ONLY' });
    return data.reservas ?? [];
  },
};

// Suscripción a Antológico: todo cambio pasa por el servidor y Mercado Pago.
async function callSuscripcion(name, payload) {
  const { data } = await httpsCallable(functions, name)(payload);
  return data;
}

export const suscripcion = {
  crear:         (espacioId, { planId, periodo, cupon, cobrarAhora = false }) => callSuscripcion('crearSuscripcion', { espacioId, planId, periodo, cupon: cupon || null, cobrarAhora: cobrarAhora === true, returnUrl: window.location.origin }),
  cambiarPlan:   (espacioId, { planId, periodo }) => callSuscripcion('cambiarPlanSuscripcion', { espacioId, planId, periodo, returnUrl: window.location.origin }),
  cancelarCambio: (espacioId) => callSuscripcion('cancelarCambioPlan', { espacioId }),
  cancelar:      (espacioId) => callSuscripcion('cancelarSuscripcion', { espacioId }),
  reactivar:     (espacioId) => callSuscripcion('reactivarSuscripcion', { espacioId }),
  estado:        (ref) => callSuscripcion('estadoSuscripcion', { ref }),
};
