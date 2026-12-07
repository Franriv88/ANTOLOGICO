import { getDC, getFunctions } from '../lib/firebase';
import { yaRealizado } from '../lib/talleres';
import {
  getPublicEspacio,
  getPublicEspacios,
  listPublicWorkshopsByEspacio,
  listPublicWorkshops,
  createReservaConUsuario,
  listMyReservas,
  cancelarMiReserva,
  listPlanes,
  upsertProfesional,
  getEspacioBySlug,
} from '../dataconnect-generated';

const SERVER_ONLY = { fetchPolicy: 'SERVER_ONLY' };

export const espacios = {
  getPublic: async (id) => {
    const dc = getDC();
    const { data } = await getPublicEspacios(dc, { ids: [id] }, SERVER_ONLY);
    return data?.espacios?.[0] ?? null;
  },
  getPublicBatch: async (ids) => {
    if (!ids?.length) return [];
    const dc = getDC();
    const { data } = await getPublicEspacios(dc, { ids }, SERVER_ONLY);
    return data?.espacios ?? [];
  },
  getBySlug: async (slug) => {
    const dc = getDC();
    const { data } = await getEspacioBySlug(dc, { slug }, SERVER_ONLY);
    return data?.espacios?.[0] ?? null;
  },
};

export const workshops = {
  listByEspacio: async (espacioId) => {
    const dc = getDC();
    const { data } = await listPublicWorkshopsByEspacio(dc, { espacioId }, SERVER_ONLY);
    // Los talleres que ya terminaron no se muestran ni se pueden reservar.
    return (data?.workshops ?? []).filter(w => !yaRealizado(w));
  },
  listAll: async () => {
    const dc = getDC();
    const { data } = await listPublicWorkshops(dc, SERVER_ONLY);
    return (data?.workshops ?? []).filter(w => !yaRealizado(w));
  },
};

export const reservas = {
  // Solo efectivo: las reservas pagadas con Mercado Pago las crea el servidor.
  // nombre = participante de esta reserva; titular = quien reserva (perfil).
  create: async ({ workshopId, nombre, apellido, titular, email, telefono }) => {
    const dc = getDC();
    const { data } = await createReservaConUsuario(dc, { workshopId, nombre, apellido: apellido || null, titular: titular || nombre, email, telefono: telefono || null });
    return data;
  },
  listMine: async () => {
    const dc = getDC();
    const { data } = await listMyReservas(dc, SERVER_ONLY);
    return data?.reservas ?? [];
  },
  cancel: async (id, workshopId) => {
    const dc = getDC();
    await cancelarMiReserva(dc, { id, workshopId });
  },
};

function callable(name) {
  const { httpsCallable } = require('firebase/functions');
  return httpsCallable(getFunctions(), name);
}

export const pagos = {
  crear: async (payload) => (await callable('crearPagoTaller')(payload)).data,
  estado: async (ref) => (await callable('estadoPagoTaller')({ ref })).data,
  // Reserva con link de pago: adjunta el comprobante y queda pendiente de aprobación.
  reservarConLink: async (payload) => {
    const { httpsCallable } = require('firebase/functions');
    return (await httpsCallable(getFunctions(), 'reservarConLink', { timeout: 120000 })(payload)).data;
  },
};

export const planes = {
  list: async () => {
    const dc = getDC();
    const { data } = await listPlanes(dc, SERVER_ONLY);
    return data?.planes ?? [];
  },
};

export const profesionales = {
  upsert: async ({ nombre, email }) => {
    const dc = getDC();
    await upsertProfesional(dc, { nombre, email });
  },
};
