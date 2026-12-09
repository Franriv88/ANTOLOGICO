import { ConnectorConfig, DataConnect, QueryRef, QueryPromise, ExecuteQueryOptions, MutationRef, MutationPromise } from 'firebase/data-connect';

export const connectorConfig: ConnectorConfig;

export type TimestampString = string;
export type UUIDString = string;
export type Int64String = string;
export type DateString = string;


export enum EstadoDominio {
  PENDIENTE = "PENDIENTE",
  ACTIVO = "ACTIVO",
  ERROR = "ERROR",
};

export enum EstadoEspacio {
  ACTIVO = "ACTIVO",
  SUSPENDIDO = "SUSPENDIDO",
  INACTIVO = "INACTIVO",
};

export enum EstadoPago {
  PENDIENTE = "PENDIENTE",
  PAGADO = "PAGADO",
};

export enum EstadoProfesional {
  ACTIVO = "ACTIVO",
  SUSPENDIDO = "SUSPENDIDO",
  INACTIVO = "INACTIVO",
};

export enum EstadoReserva {
  PENDIENTE = "PENDIENTE",
  CONFIRMADA = "CONFIRMADA",
  CANCELADA = "CANCELADA",
};

export enum EstadoWorkshop {
  BORRADOR = "BORRADOR",
  PUBLICADO = "PUBLICADO",
  CANCELADO = "CANCELADO",
  FINALIZADO = "FINALIZADO",
};

export enum HeaderType {
  COLOR = "COLOR",
  IMAGE = "IMAGE",
};

export enum MetodoPago {
  EFECTIVO = "EFECTIVO",
  MERCADO_PAGO = "MERCADO_PAGO",
  LINK = "LINK",
};

export enum Provincia {
  BUENOS_AIRES = "BUENOS_AIRES",
  CABA = "CABA",
  CATAMARCA = "CATAMARCA",
  CHACO = "CHACO",
  CHUBUT = "CHUBUT",
  CORDOBA = "CORDOBA",
  CORRIENTES = "CORRIENTES",
  ENTRE_RIOS = "ENTRE_RIOS",
  FORMOSA = "FORMOSA",
  JUJUY = "JUJUY",
  LA_PAMPA = "LA_PAMPA",
  LA_RIOJA = "LA_RIOJA",
  MENDOZA = "MENDOZA",
  MISIONES = "MISIONES",
  NEUQUEN = "NEUQUEN",
  RIO_NEGRO = "RIO_NEGRO",
  SALTA = "SALTA",
  SAN_JUAN = "SAN_JUAN",
  SAN_LUIS = "SAN_LUIS",
  SANTA_CRUZ = "SANTA_CRUZ",
  SANTA_FE = "SANTA_FE",
  SANTIAGO_DEL_ESTERO = "SANTIAGO_DEL_ESTERO",
  TIERRA_DEL_FUEGO = "TIERRA_DEL_FUEGO",
  TUCUMAN = "TUCUMAN",
};

export enum TipoWorkshop {
  WORKSHOP = "WORKSHOP",
  TALLER = "TALLER",
  CLASE = "CLASE",
  CURSO = "CURSO",
  EXPERIENCIA = "EXPERIENCIA",
};



export interface AdminActualizarSuscripcionData {
  espacio_update?: Espacio_Key | null;
}

export interface AdminActualizarSuscripcionVariables {
  id: UUIDString;
  suscripcionEstado?: string | null;
  mpPreapprovalId?: string | null;
  planId?: UUIDString | null;
  periodoFacturacion?: string | null;
  precioActual?: number | null;
  proximaRenovacion?: TimestampString | null;
  cancelacionPendiente?: boolean | null;
  cuponAplicado?: unknown | null;
  downgradePendiente?: unknown | null;
}

export interface AdminCreateEspacioMigrateData {
  espacio_insert: Espacio_Key;
}

export interface AdminCreateEspacioMigrateVariables {
  profesionalUid: string;
  nombre: string;
  rubroPersonalizado?: string | null;
  slug?: string | null;
  logoUrl?: string | null;
  logoShape?: string | null;
  logoScale?: number | null;
  brandColors?: unknown | null;
  brandFont?: string | null;
  redesSociales?: unknown | null;
  cobros?: unknown | null;
  estado?: EstadoEspacio | null;
}

export interface AdminCreateWorkshopMigrateData {
  workshop_insert: Workshop_Key;
  fechaFin?: number | null;
}

export interface AdminCreateWorkshopMigrateVariables {
  espacioId: UUIDString;
  nombre: string;
  tipo?: TipoWorkshop | null;
  descripcion?: string | null;
  cuposTotales: number;
  cuposDisponibles: number;
  precio: number;
  fecha: TimestampString;
  duracionHoras?: number | null;
  duracionMinutos?: number | null;
  experienciaPrevia?: boolean | null;
  scheduleData?: unknown | null;
  headerType?: HeaderType | null;
  headerValue?: string | null;
  metodosPago?: unknown | null;
  estado?: EstadoWorkshop | null;
}

export interface AdminDeleteEspacioData {
  deletedData?: number | null;
}

export interface AdminDeleteEspacioVariables {
  id: UUIDString;
}

export interface AdminDeleteProfesionalData {
  profesional_delete?: Profesional_Key | null;
}

export interface AdminDeleteProfesionalVariables {
  uid: string;
}

export interface AdminEnsureProfesionalData {
  result?: number | null;
}

export interface AdminEnsureProfesionalVariables {
  uid: string;
  nombre: string;
  email: string;
}

export interface AdminFusionarUsuarioData {
  copiado?: number | null;
  movidas?: number | null;
  borrado?: number | null;
}

export interface AdminFusionarUsuarioVariables {
  viejo: string;
  nuevo: string;
}

export interface AdminGetEspacioOwnerData {
  espacio?: {
    id: UUIDString;
    profesional: {
      uid: string;
    } & Profesional_Key;
  } & Espacio_Key;
}

export interface AdminGetEspacioOwnerVariables {
  id: UUIDString;
}

export interface AdminGetEspacioSuscripcionData {
  espacio?: {
    id: UUIDString;
    nombre: string;
    estado: EstadoEspacio;
    isSuperAdmin: boolean;
    trialStartedAt?: TimestampString | null;
    createdAt: TimestampString;
    suscripcionEstado?: string | null;
    mpPreapprovalId?: string | null;
    periodoFacturacion?: string | null;
    precioActual?: number | null;
    proximaRenovacion?: TimestampString | null;
    cancelacionPendiente: boolean;
    cuponAplicado?: unknown | null;
    downgradePendiente?: unknown | null;
    plan?: {
      id: UUIDString;
      nombre: string;
    } & Plan_Key;
    profesional: {
      uid: string;
      nombre: string;
      email: string;
    } & Profesional_Key;
  } & Espacio_Key;
}

export interface AdminGetEspacioSuscripcionVariables {
  id: UUIDString;
}

export interface AdminGetReservaLinkData {
  reserva?: {
    id: UUIDString;
    estado: EstadoReserva;
    metodoPago?: MetodoPago | null;
    pagoExternoId?: string | null;
    comprobanteUrl?: string | null;
    linkPagoNombre?: string | null;
    workshop: {
      id: UUIDString;
      nombre: string;
      fecha: TimestampString;
      espacio: {
        id: UUIDString;
        nombre: string;
        profesional: {
          uid: string;
        } & Profesional_Key;
      } & Espacio_Key;
    } & Workshop_Key;
  } & Reserva_Key;
}

export interface AdminGetReservaLinkVariables {
  id: UUIDString;
}

export interface AdminGetUsuarioData {
  usuario?: {
    uid: string;
  } & Usuario_Key;
}

export interface AdminGetUsuarioVariables {
  uid: string;
}

export interface AdminGetWorkshopParaPagoData {
  workshop?: {
    id: UUIDString;
    nombre: string;
    precio: number;
    fecha: TimestampString;
    estado: EstadoWorkshop;
    cuposDisponibles: number;
    metodosPago?: unknown | null;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    scheduleData?: unknown | null;
    espacio: {
      id: UUIDString;
      nombre: string;
      estado: EstadoEspacio;
      bloqueado: boolean;
      cobros?: unknown | null;
      profesional: {
        uid: string;
        nombre: string;
        email: string;
      } & Profesional_Key;
    } & Espacio_Key;
  } & Workshop_Key;
}

export interface AdminGetWorkshopParaPagoVariables {
  id: UUIDString;
}

export interface AdminInsertUsuarioData {
  _execute?: number | null;
}

export interface AdminInsertUsuarioVariables {
  uid: string;
  nombre: string;
  email: string;
}

export interface AdminListAllEspaciosData {
  espacios: ({
    id: UUIDString;
    nombre: string;
    estado: EstadoEspacio;
    cancelacionPendiente: boolean;
    createdAt: TimestampString;
    updatedAt: TimestampString;
    slug?: string | null;
    bloqueado: boolean;
    trialStartedAt?: TimestampString | null;
    isSuperAdmin: boolean;
    logoUrl?: string | null;
    logoShape?: string | null;
    logoScale?: number | null;
    logoPosition?: unknown | null;
    brandColors?: unknown | null;
    brandFont?: string | null;
    redesSociales?: unknown | null;
    cobros?: unknown | null;
    direcciones?: unknown | null;
    periodoFacturacion?: string | null;
    precioActual?: number | null;
    proximaRenovacion?: TimestampString | null;
    downgradePendiente?: unknown | null;
    cuponAplicado?: unknown | null;
    suscripcionEstado?: string | null;
    mpPreapprovalId?: string | null;
    provincia?: Provincia | null;
    profesional: {
      uid: string;
      nombre: string;
      email: string;
    } & Profesional_Key;
    rubro?: {
      id: UUIDString;
      nombre: string;
    } & Rubro_Key;
    rubroPersonalizado?: string | null;
    plan?: {
      id: UUIDString;
      nombre: string;
      precioMensual: number;
      precioAnual: number;
      features: unknown;
    } & Plan_Key;
  } & Espacio_Key)[];
}

export interface AdminListAllReservasData {
  reservas: ({
    id: UUIDString;
    estado: EstadoReserva;
    fechaReserva: TimestampString;
    pagoExternoId?: string | null;
    createdAt: TimestampString;
    participante?: string | null;
    metodoPago?: MetodoPago | null;
    estadoPago?: EstadoPago | null;
    cantidad?: number | null;
    usuario: {
      uid: string;
      nombre: string;
      email: string;
    } & Usuario_Key;
    workshop: {
      id: UUIDString;
      nombre: string;
      fecha: TimestampString;
      espacio: {
        id: UUIDString;
        nombre: string;
      } & Espacio_Key;
    } & Workshop_Key;
  } & Reserva_Key)[];
}

export interface AdminListAllWorkshopsData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    estado: EstadoWorkshop;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    createdAt: TimestampString;
    espacio: {
      id: UUIDString;
      nombre: string;
      profesional: {
        uid: string;
        nombre: string;
        email: string;
      } & Profesional_Key;
    } & Espacio_Key;
  } & Workshop_Key)[];
}

export interface AdminListEspaciosConSuscripcionData {
  espacios: ({
    id: UUIDString;
  } & Espacio_Key)[];
}

export interface AdminListPlanesSqlData {
  planes: ({
    id: UUIDString;
    nombre: string;
  } & Plan_Key)[];
}

export interface AdminListReservasByPagoData {
  reservas: ({
    id: UUIDString;
    estado: EstadoReserva;
  } & Reserva_Key)[];
}

export interface AdminListReservasByPagoVariables {
  pagoExternoId: string;
}

export interface AdminListReservasDeGrupoData {
  reservas: ({
    id: UUIDString;
    estado: EstadoReserva;
    participante?: string | null;
    participanteApellido?: string | null;
    usuario: {
      uid: string;
      nombre: string;
      email: string;
    } & Usuario_Key;
  } & Reserva_Key)[];
}

export interface AdminListReservasDeGrupoVariables {
  grupo: string;
}

export interface AdminRecalcularFechasFinData {
  actualizados?: number | null;
}

export interface AdminUpdateEspacioData {
  espacio_update?: Espacio_Key | null;
}

export interface AdminUpdateEspacioVariables {
  id: UUIDString;
  bloqueado?: boolean | null;
  trialStartedAt?: TimestampString | null;
  slug?: string | null;
  estado?: EstadoEspacio | null;
}

export interface AdminUpsertProfesionalData {
  profesional_upsert: Profesional_Key;
}

export interface AdminUpsertProfesionalVariables {
  uid: string;
  nombre: string;
  email: string;
}

export interface AprobarReservasLinkData {
  aprobadas?: number | null;
}

export interface AprobarReservasLinkVariables {
  grupo: string;
}

export interface CancelarMiReservaData {
  reserva_update?: Reserva_Key | null;
  workshop_update?: Workshop_Key | null;
}

export interface CancelarMiReservaVariables {
  id: UUIDString;
  workshopId: UUIDString;
}

export interface CancelarReservaData {
  reserva_update?: Reserva_Key | null;
  workshop_update?: Workshop_Key | null;
}

export interface CancelarReservaVariables {
  id: UUIDString;
  workshopId: UUIDString;
}

export interface CancelarReservasPorPagoMpData {
  cupos?: number | null;
}

export interface CancelarReservasPorPagoMpVariables {
  pagoExternoId: string;
  workshopId: UUIDString;
  cantidad: number;
  canceladaPor?: string | null;
}

export interface CancelarWorkshopConReservasData {
  canceladas?: number | null;
}

export interface CancelarWorkshopConReservasVariables {
  id: UUIDString;
  espacioId: UUIDString;
}

export interface ConfirmarReservasMpData {
  insertadas?: number | null;
}

export interface ConfirmarReservasMpVariables {
  workshopId: UUIDString;
  cantidad: number;
  usuarioUid: string;
  pagoExternoId: string;
  telefono?: string | null;
  nombres?: string | null;
  apellidos?: string | null;
}

export interface CrearReservasLinkData {
  insertadas?: number | null;
}

export interface CrearReservasLinkVariables {
  workshopId: UUIDString;
  cantidad: number;
  usuarioUid: string;
  grupo: string;
  telefono?: string | null;
  nombres?: string | null;
  apellidos?: string | null;
  comprobanteUrl: string;
  linkNombre?: string | null;
}

export interface CreateEspacioData {
  espacio_insert: Espacio_Key;
}

export interface CreateEspacioVariables {
  nombre: string;
  rubroId?: UUIDString | null;
  rubroPersonalizado?: string | null;
}

export interface CreateReservaConUsuarioData {
  workshop_update?: Workshop_Key | null;
  usuario_upsert: Usuario_Key;
  reserva_insert: Reserva_Key;
}

export interface CreateReservaConUsuarioVariables {
  nombre: string;
  email: string;
  workshopId: UUIDString;
  telefono?: string | null;
  estado?: EstadoReserva | null;
  metodoPago?: MetodoPago | null;
  estadoPago?: EstadoPago | null;
  pagoExternoId?: string | null;
  cantidad?: number | null;
  titular?: string | null;
  apellido?: string | null;
}

export interface CreateWorkshopData {
  workshop_insert: Workshop_Key;
  fechaFin?: number | null;
}

export interface CreateWorkshopVariables {
  espacioId: UUIDString;
  nombre: string;
  tipo?: TipoWorkshop | null;
  descripcion?: string | null;
  cuposTotales: number;
  cuposDisponibles: number;
  precio: number;
  fecha: TimestampString;
  duracionHoras?: number | null;
  duracionMinutos?: number | null;
  experienciaPrevia?: boolean | null;
  scheduleData?: unknown | null;
  headerType?: HeaderType | null;
  headerValue?: string | null;
  metodosPago?: unknown | null;
  direccionId?: string | null;
  headerImagePosition?: unknown | null;
  estado?: EstadoWorkshop | null;
  esBorrador?: boolean | null;
}

export interface DejarDeSeguirEspacioData {
  seguidor_delete?: Seguidor_Key | null;
}

export interface DejarDeSeguirEspacioVariables {
  espacioId: UUIDString;
}

export interface DeleteWorkshopData {
  workshop_delete?: Workshop_Key | null;
}

export interface DeleteWorkshopVariables {
  id: UUIDString;
  espacioId: UUIDString;
}

export interface DetectarProvinciaEspacioData {
  espacio_updateMany: number;
}

export interface DetectarProvinciaEspacioVariables {
  id: UUIDString;
  provincia: Provincia;
}

export interface Dominio_Key {
  id: UUIDString;
  __typename?: 'Dominio_Key';
}

export interface ElegirPlanData {
  espacio_update?: Espacio_Key | null;
}

export interface ElegirPlanVariables {
  id: UUIDString;
  planId: UUIDString;
  periodoFacturacion: string;
  precioActual: number;
}

export interface Espacio_Key {
  id: UUIDString;
  __typename?: 'Espacio_Key';
}

export interface GetEspacioBySlugData {
  espacios: ({
    id: UUIDString;
    nombre: string;
    slug?: string | null;
  } & Espacio_Key)[];
}

export interface GetEspacioBySlugVariables {
  slug: string;
}

export interface GetMyEspacioData {
  espacios: ({
    id: UUIDString;
    nombre: string;
    estado: EstadoEspacio;
    cancelacionPendiente: boolean;
    createdAt: TimestampString;
    updatedAt: TimestampString;
    trialStartedAt?: TimestampString | null;
    isSuperAdmin: boolean;
    slug?: string | null;
    bloqueado: boolean;
    logoUrl?: string | null;
    logoShape?: string | null;
    logoScale?: number | null;
    logoPosition?: unknown | null;
    brandColors?: unknown | null;
    brandFont?: string | null;
    redesSociales?: unknown | null;
    cobros?: unknown | null;
    direcciones?: unknown | null;
    terminosCondiciones?: string | null;
    tycEnabled: boolean;
    periodoFacturacion?: string | null;
    precioActual?: number | null;
    proximaRenovacion?: TimestampString | null;
    downgradePendiente?: unknown | null;
    cuponAplicado?: unknown | null;
    suscripcionEstado?: string | null;
    provincia?: Provincia | null;
    rubro?: {
      id: UUIDString;
      nombre: string;
    } & Rubro_Key;
    rubroPersonalizado?: string | null;
    plan?: {
      id: UUIDString;
      nombre: string;
      precioMensual: number;
      precioAnual: number;
      features: unknown;
    } & Plan_Key;
    dominio_on_espacio?: {
      urlPersonalizada: string;
      estado: EstadoDominio;
      sslActivo: boolean;
    };
  } & Espacio_Key)[];
}

export interface GetMyEspacioVariables {
  id: UUIDString;
}

export interface GetMyProfileData {
  profesionales: ({
    uid: string;
    nombre: string;
    email: string;
    estado: EstadoProfesional;
    updatedAt: TimestampString;
  } & Profesional_Key)[];
}

export interface GetMyWorkshopData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    descripcion?: string | null;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    experienciaPrevia?: boolean | null;
    scheduleData?: unknown | null;
    headerType: HeaderType;
    headerValue?: string | null;
    headerImagePosition?: unknown | null;
    metodosPago?: unknown | null;
    direccionId?: string | null;
    estado: EstadoWorkshop;
    esBorrador: boolean;
    createdAt: TimestampString;
    updatedAt: TimestampString;
    espacio: {
      id: UUIDString;
      nombre: string;
    } & Espacio_Key;
  } & Workshop_Key)[];
}

export interface GetMyWorkshopVariables {
  id: UUIDString;
}

export interface GetPublicEspacioData {
  espacios: ({
    id: UUIDString;
    nombre: string;
    estado: EstadoEspacio;
    logoUrl?: string | null;
    logoShape?: string | null;
    logoScale?: number | null;
    logoPosition?: unknown | null;
    brandColors?: unknown | null;
    brandFont?: string | null;
    redesSociales?: unknown | null;
    cobros?: unknown | null;
    direcciones?: unknown | null;
    rubro?: {
      id: UUIDString;
      nombre: string;
    } & Rubro_Key;
    rubroPersonalizado?: string | null;
    profesional: {
      uid: string;
      nombre: string;
    } & Profesional_Key;
  } & Espacio_Key)[];
}

export interface GetPublicEspacioVariables {
  id: UUIDString;
}

export interface GetPublicEspaciosData {
  espacios: ({
    id: UUIDString;
    nombre: string;
    estado: EstadoEspacio;
    logoUrl?: string | null;
    logoShape?: string | null;
    logoScale?: number | null;
    logoPosition?: unknown | null;
    brandColors?: unknown | null;
    brandFont?: string | null;
    redesSociales?: unknown | null;
    cobros?: unknown | null;
    direcciones?: unknown | null;
    rubro?: {
      id: UUIDString;
      nombre: string;
    } & Rubro_Key;
    rubroPersonalizado?: string | null;
    profesional: {
      uid: string;
      nombre: string;
    } & Profesional_Key;
  } & Espacio_Key)[];
}

export interface GetPublicEspaciosVariables {
  ids: UUIDString[];
}

export interface ImportarSeguidoData {
  seguidor_upsert: Seguidor_Key;
}

export interface ImportarSeguidoVariables {
  espacioId: UUIDString;
}

export interface ListMyEspaciosData {
  espacios: ({
    id: UUIDString;
    nombre: string;
    estado: EstadoEspacio;
    cancelacionPendiente: boolean;
    createdAt: TimestampString;
    trialStartedAt?: TimestampString | null;
    isSuperAdmin: boolean;
    slug?: string | null;
    bloqueado: boolean;
    logoUrl?: string | null;
    logoShape?: string | null;
    logoScale?: number | null;
    logoPosition?: unknown | null;
    brandColors?: unknown | null;
    brandFont?: string | null;
    redesSociales?: unknown | null;
    cobros?: unknown | null;
    direcciones?: unknown | null;
    terminosCondiciones?: string | null;
    tycEnabled: boolean;
    periodoFacturacion?: string | null;
    precioActual?: number | null;
    proximaRenovacion?: TimestampString | null;
    downgradePendiente?: unknown | null;
    cuponAplicado?: unknown | null;
    suscripcionEstado?: string | null;
    provincia?: Provincia | null;
    rubro?: {
      id: UUIDString;
      nombre: string;
    } & Rubro_Key;
    rubroPersonalizado?: string | null;
    plan?: {
      id: UUIDString;
      nombre: string;
      precioMensual: number;
      precioAnual: number;
      features: unknown;
    } & Plan_Key;
    dominio_on_espacio?: {
      urlPersonalizada: string;
      estado: EstadoDominio;
      sslActivo: boolean;
    };
  } & Espacio_Key)[];
}

export interface ListMyReservasData {
  reservas: ({
    id: UUIDString;
    estado: EstadoReserva;
    canceladaPor?: string | null;
    metodoPago?: MetodoPago | null;
    fechaReserva: TimestampString;
    comprobanteUrl?: string | null;
    pagoExternoId?: string | null;
    createdAt: TimestampString;
    participante?: string | null;
    workshop: {
      id: UUIDString;
      nombre: string;
      tipo?: TipoWorkshop | null;
      fecha: TimestampString;
      cuposTotales: number;
      cuposDisponibles: number;
      espacioId: UUIDString;
      headerType: HeaderType;
      headerValue?: string | null;
      headerImagePosition?: unknown | null;
      direccionId?: string | null;
      scheduleData?: unknown | null;
      duracionHoras?: number | null;
      duracionMinutos?: number | null;
      espacio: {
        id: UUIDString;
        nombre: string;
        logoUrl?: string | null;
        logoShape?: string | null;
        logoScale?: number | null;
        logoPosition?: unknown | null;
        brandColors?: unknown | null;
        brandFont?: string | null;
        direcciones?: unknown | null;
        rubro?: {
          id: UUIDString;
          nombre: string;
        } & Rubro_Key;
        plan?: {
          nombre: string;
        };
      } & Espacio_Key;
    } & Workshop_Key;
  } & Reserva_Key)[];
}

export interface ListMyWorkshopsByEstadoData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    descripcion?: string | null;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    experienciaPrevia?: boolean | null;
    scheduleData?: unknown | null;
    headerType: HeaderType;
    headerValue?: string | null;
    headerImagePosition?: unknown | null;
    metodosPago?: unknown | null;
    direccionId?: string | null;
    estado: EstadoWorkshop;
    esBorrador: boolean;
    createdAt: TimestampString;
  } & Workshop_Key)[];
}

export interface ListMyWorkshopsByEstadoVariables {
  espacioId: UUIDString;
  estado: EstadoWorkshop;
}

export interface ListMyWorkshopsData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    descripcion?: string | null;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    experienciaPrevia?: boolean | null;
    scheduleData?: unknown | null;
    headerType: HeaderType;
    headerValue?: string | null;
    headerImagePosition?: unknown | null;
    metodosPago?: unknown | null;
    direccionId?: string | null;
    estado: EstadoWorkshop;
    esBorrador: boolean;
    createdAt: TimestampString;
  } & Workshop_Key)[];
}

export interface ListMyWorkshopsVariables {
  espacioId: UUIDString;
}

export interface ListPlanesData {
  planes: ({
    id: UUIDString;
    nombre: string;
    precioMensual: number;
    precioAnual: number;
    features: unknown;
  } & Plan_Key)[];
}

export interface ListPublicWorkshopsByEspacioData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    descripcion?: string | null;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    experienciaPrevia?: boolean | null;
    scheduleData?: unknown | null;
    headerType: HeaderType;
    headerValue?: string | null;
    headerImagePosition?: unknown | null;
    metodosPago?: unknown | null;
    direccionId?: string | null;
    estado: EstadoWorkshop;
    createdAt: TimestampString;
  } & Workshop_Key)[];
}

export interface ListPublicWorkshopsByEspacioVariables {
  espacioId: UUIDString;
}

export interface ListPublicWorkshopsData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    descripcion?: string | null;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    experienciaPrevia?: boolean | null;
    scheduleData?: unknown | null;
    headerType: HeaderType;
    headerValue?: string | null;
    headerImagePosition?: unknown | null;
    direccionId?: string | null;
    espacio: {
      id: UUIDString;
      nombre: string;
      profesional: {
        uid: string;
        nombre: string;
      } & Profesional_Key;
    } & Espacio_Key;
  } & Workshop_Key)[];
}

export interface ListReservasByEspacioData {
  reservas: ({
    id: UUIDString;
    estado: EstadoReserva;
    canceladaPor?: string | null;
    metodoPago?: MetodoPago | null;
    estadoPago?: EstadoPago | null;
    fechaReserva: TimestampString;
    comprobanteUrl?: string | null;
    linkPagoNombre?: string | null;
    pagoExternoId?: string | null;
    createdAt: TimestampString;
    participante?: string | null;
    participanteApellido?: string | null;
    telefono?: string | null;
    cantidad?: number | null;
    usuario: {
      uid: string;
      nombre: string;
      email: string;
    } & Usuario_Key;
    workshop: {
      id: UUIDString;
      nombre: string;
      tipo?: TipoWorkshop | null;
      fecha: TimestampString;
      cuposTotales: number;
      cuposDisponibles: number;
      espacioId: UUIDString;
    } & Workshop_Key;
  } & Reserva_Key)[];
}

export interface ListReservasByEspacioVariables {
  espacioId: UUIDString;
}

export interface ListReservasByWorkshopData {
  reservas: ({
    id: UUIDString;
    estado: EstadoReserva;
    canceladaPor?: string | null;
    metodoPago?: MetodoPago | null;
    estadoPago?: EstadoPago | null;
    pagoExternoId?: string | null;
    fechaReserva: TimestampString;
    participante?: string | null;
    usuario: {
      uid: string;
      nombre: string;
      email: string;
    } & Usuario_Key;
    workshop: {
      id: UUIDString;
      nombre: string;
      fecha: TimestampString;
    } & Workshop_Key;
  } & Reserva_Key)[];
}

export interface ListReservasByWorkshopVariables {
  workshopId: UUIDString;
}

export interface ListRubrosData {
  rubros: ({
    id: UUIDString;
    nombre: string;
  } & Rubro_Key)[];
}

export interface MarkReservaPaidData {
  reserva_update?: Reserva_Key | null;
}

export interface MarkReservaPaidVariables {
  id: UUIDString;
}

export interface MarkReservaUnpaidData {
  reserva_update?: Reserva_Key | null;
}

export interface MarkReservaUnpaidVariables {
  id: UUIDString;
}

export interface MisSeguidosData {
  seguidores: ({
    espacioId: UUIDString;
  })[];
}

export interface Plan_Key {
  id: UUIDString;
  __typename?: 'Plan_Key';
}

export interface Profesional_Key {
  uid: string;
  __typename?: 'Profesional_Key';
}

export interface RechazarReservasLinkData {
  cupos?: number | null;
}

export interface RechazarReservasLinkVariables {
  grupo: string;
  workshopId: UUIDString;
}

export interface Reserva_Key {
  id: UUIDString;
  __typename?: 'Reserva_Key';
}

export interface Rubro_Key {
  id: UUIDString;
  __typename?: 'Rubro_Key';
}

export interface SearchMyWorkshopsData {
  workshops: ({
    id: UUIDString;
    nombre: string;
    tipo?: TipoWorkshop | null;
    descripcion?: string | null;
    cuposTotales: number;
    cuposDisponibles: number;
    precio: number;
    fecha: TimestampString;
    duracionHoras?: number | null;
    duracionMinutos?: number | null;
    experienciaPrevia?: boolean | null;
    scheduleData?: unknown | null;
    headerType: HeaderType;
    headerValue?: string | null;
    headerImagePosition?: unknown | null;
    metodosPago?: unknown | null;
    direccionId?: string | null;
    estado: EstadoWorkshop;
    esBorrador: boolean;
    createdAt: TimestampString;
  } & Workshop_Key)[];
}

export interface SearchMyWorkshopsVariables {
  espacioId: UUIDString;
  q: string;
}

export interface Seguidor_Key {
  usuarioUid: string;
  espacioId: UUIDString;
  __typename?: 'Seguidor_Key';
}

export interface SeguidoresDeMiEspacioData {
  espacio?: {
    profesional: {
      uid: string;
    } & Profesional_Key;
  };
  seguidores: ({
    usuarioUid: string;
  })[];
}

export interface SeguidoresDeMiEspacioVariables {
  espacioId: UUIDString;
}

export interface SeguirEspacioData {
  seguidor_upsert: Seguidor_Key;
}

export interface SeguirEspacioVariables {
  espacioId: UUIDString;
}

export interface SuperAdmin_Key {
  uid: string;
  __typename?: 'SuperAdmin_Key';
}

export interface UpdateEspacioCobrosData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioCobrosVariables {
  id: UUIDString;
  cobros?: unknown | null;
}

export interface UpdateEspacioData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioDireccionesData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioDireccionesVariables {
  id: UUIDString;
  direcciones?: unknown | null;
}

export interface UpdateEspacioIdentidadData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioIdentidadVariables {
  id: UUIDString;
  logoUrl?: string | null;
  logoShape?: string | null;
  logoScale?: number | null;
  logoPosition?: unknown | null;
  brandColors?: unknown | null;
  brandFont?: string | null;
}

export interface UpdateEspacioRedesData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioRedesVariables {
  id: UUIDString;
  redesSociales?: unknown | null;
}

export interface UpdateEspacioSlugData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioSlugVariables {
  id: UUIDString;
  slug: string;
}

export interface UpdateEspacioTyCData {
  espacio_update?: Espacio_Key | null;
}

export interface UpdateEspacioTyCVariables {
  id: UUIDString;
  terminosCondiciones?: string | null;
  tycEnabled: boolean;
}

export interface UpdateEspacioVariables {
  id: UUIDString;
  nombre: string;
  rubroId?: UUIDString | null;
  rubroPersonalizado?: string | null;
}

export interface UpdateWorkshopData {
  workshop_update?: Workshop_Key | null;
  cuposAjustados?: number | null;
  fechaFin?: number | null;
}

export interface UpdateWorkshopEstadoData {
  workshop_update?: Workshop_Key | null;
  cuposAjustados?: number | null;
}

export interface UpdateWorkshopEstadoVariables {
  id: UUIDString;
  espacioId: UUIDString;
  estado: EstadoWorkshop;
  cuposDisponibles: number;
}

export interface UpdateWorkshopVariables {
  id: UUIDString;
  espacioId: UUIDString;
  nombre: string;
  tipo?: TipoWorkshop | null;
  descripcion?: string | null;
  cuposTotales: number;
  cuposDisponibles: number;
  precio: number;
  fecha: TimestampString;
  duracionHoras?: number | null;
  duracionMinutos?: number | null;
  experienciaPrevia?: boolean | null;
  scheduleData?: unknown | null;
  headerType?: HeaderType | null;
  headerValue?: string | null;
  metodosPago?: unknown | null;
  direccionId?: string | null;
  headerImagePosition?: unknown | null;
  estado?: EstadoWorkshop | null;
  esBorrador?: boolean | null;
}

export interface UpsertProfesionalData {
  profesional_upsert: Profesional_Key;
}

export interface UpsertProfesionalVariables {
  nombre: string;
  email: string;
}

export interface Usuario_Key {
  uid: string;
  __typename?: 'Usuario_Key';
}

export interface Workshop_Key {
  id: UUIDString;
  __typename?: 'Workshop_Key';
}

interface UpsertProfesionalRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpsertProfesionalVariables): MutationRef<UpsertProfesionalData, UpsertProfesionalVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpsertProfesionalVariables): MutationRef<UpsertProfesionalData, UpsertProfesionalVariables>;
  operationName: string;
}
export const upsertProfesionalRef: UpsertProfesionalRef;

export function upsertProfesional(vars: UpsertProfesionalVariables): MutationPromise<UpsertProfesionalData, UpsertProfesionalVariables>;
export function upsertProfesional(dc: DataConnect, vars: UpsertProfesionalVariables): MutationPromise<UpsertProfesionalData, UpsertProfesionalVariables>;

interface CreateEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateEspacioVariables): MutationRef<CreateEspacioData, CreateEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateEspacioVariables): MutationRef<CreateEspacioData, CreateEspacioVariables>;
  operationName: string;
}
export const createEspacioRef: CreateEspacioRef;

export function createEspacio(vars: CreateEspacioVariables): MutationPromise<CreateEspacioData, CreateEspacioVariables>;
export function createEspacio(dc: DataConnect, vars: CreateEspacioVariables): MutationPromise<CreateEspacioData, CreateEspacioVariables>;

interface UpdateEspacioIdentidadRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioIdentidadVariables): MutationRef<UpdateEspacioIdentidadData, UpdateEspacioIdentidadVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioIdentidadVariables): MutationRef<UpdateEspacioIdentidadData, UpdateEspacioIdentidadVariables>;
  operationName: string;
}
export const updateEspacioIdentidadRef: UpdateEspacioIdentidadRef;

export function updateEspacioIdentidad(vars: UpdateEspacioIdentidadVariables): MutationPromise<UpdateEspacioIdentidadData, UpdateEspacioIdentidadVariables>;
export function updateEspacioIdentidad(dc: DataConnect, vars: UpdateEspacioIdentidadVariables): MutationPromise<UpdateEspacioIdentidadData, UpdateEspacioIdentidadVariables>;

interface UpdateEspacioCobrosRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioCobrosVariables): MutationRef<UpdateEspacioCobrosData, UpdateEspacioCobrosVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioCobrosVariables): MutationRef<UpdateEspacioCobrosData, UpdateEspacioCobrosVariables>;
  operationName: string;
}
export const updateEspacioCobrosRef: UpdateEspacioCobrosRef;

export function updateEspacioCobros(vars: UpdateEspacioCobrosVariables): MutationPromise<UpdateEspacioCobrosData, UpdateEspacioCobrosVariables>;
export function updateEspacioCobros(dc: DataConnect, vars: UpdateEspacioCobrosVariables): MutationPromise<UpdateEspacioCobrosData, UpdateEspacioCobrosVariables>;

interface UpdateEspacioRedesRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioRedesVariables): MutationRef<UpdateEspacioRedesData, UpdateEspacioRedesVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioRedesVariables): MutationRef<UpdateEspacioRedesData, UpdateEspacioRedesVariables>;
  operationName: string;
}
export const updateEspacioRedesRef: UpdateEspacioRedesRef;

export function updateEspacioRedes(vars: UpdateEspacioRedesVariables): MutationPromise<UpdateEspacioRedesData, UpdateEspacioRedesVariables>;
export function updateEspacioRedes(dc: DataConnect, vars: UpdateEspacioRedesVariables): MutationPromise<UpdateEspacioRedesData, UpdateEspacioRedesVariables>;

interface UpdateEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioVariables): MutationRef<UpdateEspacioData, UpdateEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioVariables): MutationRef<UpdateEspacioData, UpdateEspacioVariables>;
  operationName: string;
}
export const updateEspacioRef: UpdateEspacioRef;

export function updateEspacio(vars: UpdateEspacioVariables): MutationPromise<UpdateEspacioData, UpdateEspacioVariables>;
export function updateEspacio(dc: DataConnect, vars: UpdateEspacioVariables): MutationPromise<UpdateEspacioData, UpdateEspacioVariables>;

interface UpdateEspacioDireccionesRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioDireccionesVariables): MutationRef<UpdateEspacioDireccionesData, UpdateEspacioDireccionesVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioDireccionesVariables): MutationRef<UpdateEspacioDireccionesData, UpdateEspacioDireccionesVariables>;
  operationName: string;
}
export const updateEspacioDireccionesRef: UpdateEspacioDireccionesRef;

export function updateEspacioDirecciones(vars: UpdateEspacioDireccionesVariables): MutationPromise<UpdateEspacioDireccionesData, UpdateEspacioDireccionesVariables>;
export function updateEspacioDirecciones(dc: DataConnect, vars: UpdateEspacioDireccionesVariables): MutationPromise<UpdateEspacioDireccionesData, UpdateEspacioDireccionesVariables>;

interface UpdateEspacioTyCRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioTyCVariables): MutationRef<UpdateEspacioTyCData, UpdateEspacioTyCVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioTyCVariables): MutationRef<UpdateEspacioTyCData, UpdateEspacioTyCVariables>;
  operationName: string;
}
export const updateEspacioTyCRef: UpdateEspacioTyCRef;

export function updateEspacioTyC(vars: UpdateEspacioTyCVariables): MutationPromise<UpdateEspacioTyCData, UpdateEspacioTyCVariables>;
export function updateEspacioTyC(dc: DataConnect, vars: UpdateEspacioTyCVariables): MutationPromise<UpdateEspacioTyCData, UpdateEspacioTyCVariables>;

interface UpdateEspacioSlugRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateEspacioSlugVariables): MutationRef<UpdateEspacioSlugData, UpdateEspacioSlugVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateEspacioSlugVariables): MutationRef<UpdateEspacioSlugData, UpdateEspacioSlugVariables>;
  operationName: string;
}
export const updateEspacioSlugRef: UpdateEspacioSlugRef;

export function updateEspacioSlug(vars: UpdateEspacioSlugVariables): MutationPromise<UpdateEspacioSlugData, UpdateEspacioSlugVariables>;
export function updateEspacioSlug(dc: DataConnect, vars: UpdateEspacioSlugVariables): MutationPromise<UpdateEspacioSlugData, UpdateEspacioSlugVariables>;

interface CreateWorkshopRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateWorkshopVariables): MutationRef<CreateWorkshopData, CreateWorkshopVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateWorkshopVariables): MutationRef<CreateWorkshopData, CreateWorkshopVariables>;
  operationName: string;
}
export const createWorkshopRef: CreateWorkshopRef;

export function createWorkshop(vars: CreateWorkshopVariables): MutationPromise<CreateWorkshopData, CreateWorkshopVariables>;
export function createWorkshop(dc: DataConnect, vars: CreateWorkshopVariables): MutationPromise<CreateWorkshopData, CreateWorkshopVariables>;

interface UpdateWorkshopRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateWorkshopVariables): MutationRef<UpdateWorkshopData, UpdateWorkshopVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateWorkshopVariables): MutationRef<UpdateWorkshopData, UpdateWorkshopVariables>;
  operationName: string;
}
export const updateWorkshopRef: UpdateWorkshopRef;

export function updateWorkshop(vars: UpdateWorkshopVariables): MutationPromise<UpdateWorkshopData, UpdateWorkshopVariables>;
export function updateWorkshop(dc: DataConnect, vars: UpdateWorkshopVariables): MutationPromise<UpdateWorkshopData, UpdateWorkshopVariables>;

interface UpdateWorkshopEstadoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: UpdateWorkshopEstadoVariables): MutationRef<UpdateWorkshopEstadoData, UpdateWorkshopEstadoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: UpdateWorkshopEstadoVariables): MutationRef<UpdateWorkshopEstadoData, UpdateWorkshopEstadoVariables>;
  operationName: string;
}
export const updateWorkshopEstadoRef: UpdateWorkshopEstadoRef;

export function updateWorkshopEstado(vars: UpdateWorkshopEstadoVariables): MutationPromise<UpdateWorkshopEstadoData, UpdateWorkshopEstadoVariables>;
export function updateWorkshopEstado(dc: DataConnect, vars: UpdateWorkshopEstadoVariables): MutationPromise<UpdateWorkshopEstadoData, UpdateWorkshopEstadoVariables>;

interface DeleteWorkshopRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: DeleteWorkshopVariables): MutationRef<DeleteWorkshopData, DeleteWorkshopVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: DeleteWorkshopVariables): MutationRef<DeleteWorkshopData, DeleteWorkshopVariables>;
  operationName: string;
}
export const deleteWorkshopRef: DeleteWorkshopRef;

export function deleteWorkshop(vars: DeleteWorkshopVariables): MutationPromise<DeleteWorkshopData, DeleteWorkshopVariables>;
export function deleteWorkshop(dc: DataConnect, vars: DeleteWorkshopVariables): MutationPromise<DeleteWorkshopData, DeleteWorkshopVariables>;

interface CancelarReservaRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CancelarReservaVariables): MutationRef<CancelarReservaData, CancelarReservaVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CancelarReservaVariables): MutationRef<CancelarReservaData, CancelarReservaVariables>;
  operationName: string;
}
export const cancelarReservaRef: CancelarReservaRef;

export function cancelarReserva(vars: CancelarReservaVariables): MutationPromise<CancelarReservaData, CancelarReservaVariables>;
export function cancelarReserva(dc: DataConnect, vars: CancelarReservaVariables): MutationPromise<CancelarReservaData, CancelarReservaVariables>;

interface CancelarWorkshopConReservasRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CancelarWorkshopConReservasVariables): MutationRef<CancelarWorkshopConReservasData, CancelarWorkshopConReservasVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CancelarWorkshopConReservasVariables): MutationRef<CancelarWorkshopConReservasData, CancelarWorkshopConReservasVariables>;
  operationName: string;
}
export const cancelarWorkshopConReservasRef: CancelarWorkshopConReservasRef;

export function cancelarWorkshopConReservas(vars: CancelarWorkshopConReservasVariables): MutationPromise<CancelarWorkshopConReservasData, CancelarWorkshopConReservasVariables>;
export function cancelarWorkshopConReservas(dc: DataConnect, vars: CancelarWorkshopConReservasVariables): MutationPromise<CancelarWorkshopConReservasData, CancelarWorkshopConReservasVariables>;

interface CancelarMiReservaRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CancelarMiReservaVariables): MutationRef<CancelarMiReservaData, CancelarMiReservaVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CancelarMiReservaVariables): MutationRef<CancelarMiReservaData, CancelarMiReservaVariables>;
  operationName: string;
}
export const cancelarMiReservaRef: CancelarMiReservaRef;

export function cancelarMiReserva(vars: CancelarMiReservaVariables): MutationPromise<CancelarMiReservaData, CancelarMiReservaVariables>;
export function cancelarMiReserva(dc: DataConnect, vars: CancelarMiReservaVariables): MutationPromise<CancelarMiReservaData, CancelarMiReservaVariables>;

interface AdminUpdateEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminUpdateEspacioVariables): MutationRef<AdminUpdateEspacioData, AdminUpdateEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminUpdateEspacioVariables): MutationRef<AdminUpdateEspacioData, AdminUpdateEspacioVariables>;
  operationName: string;
}
export const adminUpdateEspacioRef: AdminUpdateEspacioRef;

export function adminUpdateEspacio(vars: AdminUpdateEspacioVariables): MutationPromise<AdminUpdateEspacioData, AdminUpdateEspacioVariables>;
export function adminUpdateEspacio(dc: DataConnect, vars: AdminUpdateEspacioVariables): MutationPromise<AdminUpdateEspacioData, AdminUpdateEspacioVariables>;

interface AdminDeleteEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminDeleteEspacioVariables): MutationRef<AdminDeleteEspacioData, AdminDeleteEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminDeleteEspacioVariables): MutationRef<AdminDeleteEspacioData, AdminDeleteEspacioVariables>;
  operationName: string;
}
export const adminDeleteEspacioRef: AdminDeleteEspacioRef;

export function adminDeleteEspacio(vars: AdminDeleteEspacioVariables): MutationPromise<AdminDeleteEspacioData, AdminDeleteEspacioVariables>;
export function adminDeleteEspacio(dc: DataConnect, vars: AdminDeleteEspacioVariables): MutationPromise<AdminDeleteEspacioData, AdminDeleteEspacioVariables>;

interface AdminDeleteProfesionalRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminDeleteProfesionalVariables): MutationRef<AdminDeleteProfesionalData, AdminDeleteProfesionalVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminDeleteProfesionalVariables): MutationRef<AdminDeleteProfesionalData, AdminDeleteProfesionalVariables>;
  operationName: string;
}
export const adminDeleteProfesionalRef: AdminDeleteProfesionalRef;

export function adminDeleteProfesional(vars: AdminDeleteProfesionalVariables): MutationPromise<AdminDeleteProfesionalData, AdminDeleteProfesionalVariables>;
export function adminDeleteProfesional(dc: DataConnect, vars: AdminDeleteProfesionalVariables): MutationPromise<AdminDeleteProfesionalData, AdminDeleteProfesionalVariables>;

interface AdminUpsertProfesionalRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminUpsertProfesionalVariables): MutationRef<AdminUpsertProfesionalData, AdminUpsertProfesionalVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminUpsertProfesionalVariables): MutationRef<AdminUpsertProfesionalData, AdminUpsertProfesionalVariables>;
  operationName: string;
}
export const adminUpsertProfesionalRef: AdminUpsertProfesionalRef;

export function adminUpsertProfesional(vars: AdminUpsertProfesionalVariables): MutationPromise<AdminUpsertProfesionalData, AdminUpsertProfesionalVariables>;
export function adminUpsertProfesional(dc: DataConnect, vars: AdminUpsertProfesionalVariables): MutationPromise<AdminUpsertProfesionalData, AdminUpsertProfesionalVariables>;

interface AdminEnsureProfesionalRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminEnsureProfesionalVariables): MutationRef<AdminEnsureProfesionalData, AdminEnsureProfesionalVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminEnsureProfesionalVariables): MutationRef<AdminEnsureProfesionalData, AdminEnsureProfesionalVariables>;
  operationName: string;
}
export const adminEnsureProfesionalRef: AdminEnsureProfesionalRef;

export function adminEnsureProfesional(vars: AdminEnsureProfesionalVariables): MutationPromise<AdminEnsureProfesionalData, AdminEnsureProfesionalVariables>;
export function adminEnsureProfesional(dc: DataConnect, vars: AdminEnsureProfesionalVariables): MutationPromise<AdminEnsureProfesionalData, AdminEnsureProfesionalVariables>;

interface AdminCreateEspacioMigrateRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminCreateEspacioMigrateVariables): MutationRef<AdminCreateEspacioMigrateData, AdminCreateEspacioMigrateVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminCreateEspacioMigrateVariables): MutationRef<AdminCreateEspacioMigrateData, AdminCreateEspacioMigrateVariables>;
  operationName: string;
}
export const adminCreateEspacioMigrateRef: AdminCreateEspacioMigrateRef;

export function adminCreateEspacioMigrate(vars: AdminCreateEspacioMigrateVariables): MutationPromise<AdminCreateEspacioMigrateData, AdminCreateEspacioMigrateVariables>;
export function adminCreateEspacioMigrate(dc: DataConnect, vars: AdminCreateEspacioMigrateVariables): MutationPromise<AdminCreateEspacioMigrateData, AdminCreateEspacioMigrateVariables>;

interface AdminCreateWorkshopMigrateRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminCreateWorkshopMigrateVariables): MutationRef<AdminCreateWorkshopMigrateData, AdminCreateWorkshopMigrateVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminCreateWorkshopMigrateVariables): MutationRef<AdminCreateWorkshopMigrateData, AdminCreateWorkshopMigrateVariables>;
  operationName: string;
}
export const adminCreateWorkshopMigrateRef: AdminCreateWorkshopMigrateRef;

export function adminCreateWorkshopMigrate(vars: AdminCreateWorkshopMigrateVariables): MutationPromise<AdminCreateWorkshopMigrateData, AdminCreateWorkshopMigrateVariables>;
export function adminCreateWorkshopMigrate(dc: DataConnect, vars: AdminCreateWorkshopMigrateVariables): MutationPromise<AdminCreateWorkshopMigrateData, AdminCreateWorkshopMigrateVariables>;

interface AdminRecalcularFechasFinRef {
  /* Allow users to create refs without passing in DataConnect */
  (): MutationRef<AdminRecalcularFechasFinData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): MutationRef<AdminRecalcularFechasFinData, undefined>;
  operationName: string;
}
export const adminRecalcularFechasFinRef: AdminRecalcularFechasFinRef;

export function adminRecalcularFechasFin(): MutationPromise<AdminRecalcularFechasFinData, undefined>;
export function adminRecalcularFechasFin(dc: DataConnect): MutationPromise<AdminRecalcularFechasFinData, undefined>;

interface CreateReservaConUsuarioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateReservaConUsuarioVariables): MutationRef<CreateReservaConUsuarioData, CreateReservaConUsuarioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateReservaConUsuarioVariables): MutationRef<CreateReservaConUsuarioData, CreateReservaConUsuarioVariables>;
  operationName: string;
}
export const createReservaConUsuarioRef: CreateReservaConUsuarioRef;

export function createReservaConUsuario(vars: CreateReservaConUsuarioVariables): MutationPromise<CreateReservaConUsuarioData, CreateReservaConUsuarioVariables>;
export function createReservaConUsuario(dc: DataConnect, vars: CreateReservaConUsuarioVariables): MutationPromise<CreateReservaConUsuarioData, CreateReservaConUsuarioVariables>;

interface ConfirmarReservasMpRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ConfirmarReservasMpVariables): MutationRef<ConfirmarReservasMpData, ConfirmarReservasMpVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ConfirmarReservasMpVariables): MutationRef<ConfirmarReservasMpData, ConfirmarReservasMpVariables>;
  operationName: string;
}
export const confirmarReservasMpRef: ConfirmarReservasMpRef;

export function confirmarReservasMp(vars: ConfirmarReservasMpVariables): MutationPromise<ConfirmarReservasMpData, ConfirmarReservasMpVariables>;
export function confirmarReservasMp(dc: DataConnect, vars: ConfirmarReservasMpVariables): MutationPromise<ConfirmarReservasMpData, ConfirmarReservasMpVariables>;

interface CrearReservasLinkRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CrearReservasLinkVariables): MutationRef<CrearReservasLinkData, CrearReservasLinkVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CrearReservasLinkVariables): MutationRef<CrearReservasLinkData, CrearReservasLinkVariables>;
  operationName: string;
}
export const crearReservasLinkRef: CrearReservasLinkRef;

export function crearReservasLink(vars: CrearReservasLinkVariables): MutationPromise<CrearReservasLinkData, CrearReservasLinkVariables>;
export function crearReservasLink(dc: DataConnect, vars: CrearReservasLinkVariables): MutationPromise<CrearReservasLinkData, CrearReservasLinkVariables>;

interface AprobarReservasLinkRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AprobarReservasLinkVariables): MutationRef<AprobarReservasLinkData, AprobarReservasLinkVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AprobarReservasLinkVariables): MutationRef<AprobarReservasLinkData, AprobarReservasLinkVariables>;
  operationName: string;
}
export const aprobarReservasLinkRef: AprobarReservasLinkRef;

export function aprobarReservasLink(vars: AprobarReservasLinkVariables): MutationPromise<AprobarReservasLinkData, AprobarReservasLinkVariables>;
export function aprobarReservasLink(dc: DataConnect, vars: AprobarReservasLinkVariables): MutationPromise<AprobarReservasLinkData, AprobarReservasLinkVariables>;

interface RechazarReservasLinkRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: RechazarReservasLinkVariables): MutationRef<RechazarReservasLinkData, RechazarReservasLinkVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: RechazarReservasLinkVariables): MutationRef<RechazarReservasLinkData, RechazarReservasLinkVariables>;
  operationName: string;
}
export const rechazarReservasLinkRef: RechazarReservasLinkRef;

export function rechazarReservasLink(vars: RechazarReservasLinkVariables): MutationPromise<RechazarReservasLinkData, RechazarReservasLinkVariables>;
export function rechazarReservasLink(dc: DataConnect, vars: RechazarReservasLinkVariables): MutationPromise<RechazarReservasLinkData, RechazarReservasLinkVariables>;

interface CancelarReservasPorPagoMpRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CancelarReservasPorPagoMpVariables): MutationRef<CancelarReservasPorPagoMpData, CancelarReservasPorPagoMpVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CancelarReservasPorPagoMpVariables): MutationRef<CancelarReservasPorPagoMpData, CancelarReservasPorPagoMpVariables>;
  operationName: string;
}
export const cancelarReservasPorPagoMpRef: CancelarReservasPorPagoMpRef;

export function cancelarReservasPorPagoMp(vars: CancelarReservasPorPagoMpVariables): MutationPromise<CancelarReservasPorPagoMpData, CancelarReservasPorPagoMpVariables>;
export function cancelarReservasPorPagoMp(dc: DataConnect, vars: CancelarReservasPorPagoMpVariables): MutationPromise<CancelarReservasPorPagoMpData, CancelarReservasPorPagoMpVariables>;

interface AdminInsertUsuarioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminInsertUsuarioVariables): MutationRef<AdminInsertUsuarioData, AdminInsertUsuarioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminInsertUsuarioVariables): MutationRef<AdminInsertUsuarioData, AdminInsertUsuarioVariables>;
  operationName: string;
}
export const adminInsertUsuarioRef: AdminInsertUsuarioRef;

export function adminInsertUsuario(vars: AdminInsertUsuarioVariables): MutationPromise<AdminInsertUsuarioData, AdminInsertUsuarioVariables>;
export function adminInsertUsuario(dc: DataConnect, vars: AdminInsertUsuarioVariables): MutationPromise<AdminInsertUsuarioData, AdminInsertUsuarioVariables>;

interface MarkReservaPaidRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: MarkReservaPaidVariables): MutationRef<MarkReservaPaidData, MarkReservaPaidVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: MarkReservaPaidVariables): MutationRef<MarkReservaPaidData, MarkReservaPaidVariables>;
  operationName: string;
}
export const markReservaPaidRef: MarkReservaPaidRef;

export function markReservaPaid(vars: MarkReservaPaidVariables): MutationPromise<MarkReservaPaidData, MarkReservaPaidVariables>;
export function markReservaPaid(dc: DataConnect, vars: MarkReservaPaidVariables): MutationPromise<MarkReservaPaidData, MarkReservaPaidVariables>;

interface MarkReservaUnpaidRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: MarkReservaUnpaidVariables): MutationRef<MarkReservaUnpaidData, MarkReservaUnpaidVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: MarkReservaUnpaidVariables): MutationRef<MarkReservaUnpaidData, MarkReservaUnpaidVariables>;
  operationName: string;
}
export const markReservaUnpaidRef: MarkReservaUnpaidRef;

export function markReservaUnpaid(vars: MarkReservaUnpaidVariables): MutationPromise<MarkReservaUnpaidData, MarkReservaUnpaidVariables>;
export function markReservaUnpaid(dc: DataConnect, vars: MarkReservaUnpaidVariables): MutationPromise<MarkReservaUnpaidData, MarkReservaUnpaidVariables>;

interface ElegirPlanRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ElegirPlanVariables): MutationRef<ElegirPlanData, ElegirPlanVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ElegirPlanVariables): MutationRef<ElegirPlanData, ElegirPlanVariables>;
  operationName: string;
}
export const elegirPlanRef: ElegirPlanRef;

export function elegirPlan(vars: ElegirPlanVariables): MutationPromise<ElegirPlanData, ElegirPlanVariables>;
export function elegirPlan(dc: DataConnect, vars: ElegirPlanVariables): MutationPromise<ElegirPlanData, ElegirPlanVariables>;

interface AdminActualizarSuscripcionRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminActualizarSuscripcionVariables): MutationRef<AdminActualizarSuscripcionData, AdminActualizarSuscripcionVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminActualizarSuscripcionVariables): MutationRef<AdminActualizarSuscripcionData, AdminActualizarSuscripcionVariables>;
  operationName: string;
}
export const adminActualizarSuscripcionRef: AdminActualizarSuscripcionRef;

export function adminActualizarSuscripcion(vars: AdminActualizarSuscripcionVariables): MutationPromise<AdminActualizarSuscripcionData, AdminActualizarSuscripcionVariables>;
export function adminActualizarSuscripcion(dc: DataConnect, vars: AdminActualizarSuscripcionVariables): MutationPromise<AdminActualizarSuscripcionData, AdminActualizarSuscripcionVariables>;

interface AdminFusionarUsuarioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminFusionarUsuarioVariables): MutationRef<AdminFusionarUsuarioData, AdminFusionarUsuarioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminFusionarUsuarioVariables): MutationRef<AdminFusionarUsuarioData, AdminFusionarUsuarioVariables>;
  operationName: string;
}
export const adminFusionarUsuarioRef: AdminFusionarUsuarioRef;

export function adminFusionarUsuario(vars: AdminFusionarUsuarioVariables): MutationPromise<AdminFusionarUsuarioData, AdminFusionarUsuarioVariables>;
export function adminFusionarUsuario(dc: DataConnect, vars: AdminFusionarUsuarioVariables): MutationPromise<AdminFusionarUsuarioData, AdminFusionarUsuarioVariables>;

interface SeguirEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: SeguirEspacioVariables): MutationRef<SeguirEspacioData, SeguirEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: SeguirEspacioVariables): MutationRef<SeguirEspacioData, SeguirEspacioVariables>;
  operationName: string;
}
export const seguirEspacioRef: SeguirEspacioRef;

export function seguirEspacio(vars: SeguirEspacioVariables): MutationPromise<SeguirEspacioData, SeguirEspacioVariables>;
export function seguirEspacio(dc: DataConnect, vars: SeguirEspacioVariables): MutationPromise<SeguirEspacioData, SeguirEspacioVariables>;

interface ImportarSeguidoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ImportarSeguidoVariables): MutationRef<ImportarSeguidoData, ImportarSeguidoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ImportarSeguidoVariables): MutationRef<ImportarSeguidoData, ImportarSeguidoVariables>;
  operationName: string;
}
export const importarSeguidoRef: ImportarSeguidoRef;

export function importarSeguido(vars: ImportarSeguidoVariables): MutationPromise<ImportarSeguidoData, ImportarSeguidoVariables>;
export function importarSeguido(dc: DataConnect, vars: ImportarSeguidoVariables): MutationPromise<ImportarSeguidoData, ImportarSeguidoVariables>;

interface DejarDeSeguirEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: DejarDeSeguirEspacioVariables): MutationRef<DejarDeSeguirEspacioData, DejarDeSeguirEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: DejarDeSeguirEspacioVariables): MutationRef<DejarDeSeguirEspacioData, DejarDeSeguirEspacioVariables>;
  operationName: string;
}
export const dejarDeSeguirEspacioRef: DejarDeSeguirEspacioRef;

export function dejarDeSeguirEspacio(vars: DejarDeSeguirEspacioVariables): MutationPromise<DejarDeSeguirEspacioData, DejarDeSeguirEspacioVariables>;
export function dejarDeSeguirEspacio(dc: DataConnect, vars: DejarDeSeguirEspacioVariables): MutationPromise<DejarDeSeguirEspacioData, DejarDeSeguirEspacioVariables>;

interface DetectarProvinciaEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: DetectarProvinciaEspacioVariables): MutationRef<DetectarProvinciaEspacioData, DetectarProvinciaEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: DetectarProvinciaEspacioVariables): MutationRef<DetectarProvinciaEspacioData, DetectarProvinciaEspacioVariables>;
  operationName: string;
}
export const detectarProvinciaEspacioRef: DetectarProvinciaEspacioRef;

export function detectarProvinciaEspacio(vars: DetectarProvinciaEspacioVariables): MutationPromise<DetectarProvinciaEspacioData, DetectarProvinciaEspacioVariables>;
export function detectarProvinciaEspacio(dc: DataConnect, vars: DetectarProvinciaEspacioVariables): MutationPromise<DetectarProvinciaEspacioData, DetectarProvinciaEspacioVariables>;

interface ListReservasByEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListReservasByEspacioVariables): QueryRef<ListReservasByEspacioData, ListReservasByEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListReservasByEspacioVariables): QueryRef<ListReservasByEspacioData, ListReservasByEspacioVariables>;
  operationName: string;
}
export const listReservasByEspacioRef: ListReservasByEspacioRef;

export function listReservasByEspacio(vars: ListReservasByEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<ListReservasByEspacioData, ListReservasByEspacioVariables>;
export function listReservasByEspacio(dc: DataConnect, vars: ListReservasByEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<ListReservasByEspacioData, ListReservasByEspacioVariables>;

interface GetMyProfileRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<GetMyProfileData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<GetMyProfileData, undefined>;
  operationName: string;
}
export const getMyProfileRef: GetMyProfileRef;

export function getMyProfile(options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, undefined>;
export function getMyProfile(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<GetMyProfileData, undefined>;

interface ListPlanesRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListPlanesData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<ListPlanesData, undefined>;
  operationName: string;
}
export const listPlanesRef: ListPlanesRef;

export function listPlanes(options?: ExecuteQueryOptions): QueryPromise<ListPlanesData, undefined>;
export function listPlanes(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListPlanesData, undefined>;

interface ListRubrosRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListRubrosData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<ListRubrosData, undefined>;
  operationName: string;
}
export const listRubrosRef: ListRubrosRef;

export function listRubros(options?: ExecuteQueryOptions): QueryPromise<ListRubrosData, undefined>;
export function listRubros(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListRubrosData, undefined>;

interface ListMyEspaciosRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListMyEspaciosData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<ListMyEspaciosData, undefined>;
  operationName: string;
}
export const listMyEspaciosRef: ListMyEspaciosRef;

export function listMyEspacios(options?: ExecuteQueryOptions): QueryPromise<ListMyEspaciosData, undefined>;
export function listMyEspacios(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListMyEspaciosData, undefined>;

interface GetMyEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetMyEspacioVariables): QueryRef<GetMyEspacioData, GetMyEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetMyEspacioVariables): QueryRef<GetMyEspacioData, GetMyEspacioVariables>;
  operationName: string;
}
export const getMyEspacioRef: GetMyEspacioRef;

export function getMyEspacio(vars: GetMyEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyEspacioData, GetMyEspacioVariables>;
export function getMyEspacio(dc: DataConnect, vars: GetMyEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyEspacioData, GetMyEspacioVariables>;

interface ListMyWorkshopsRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListMyWorkshopsVariables): QueryRef<ListMyWorkshopsData, ListMyWorkshopsVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListMyWorkshopsVariables): QueryRef<ListMyWorkshopsData, ListMyWorkshopsVariables>;
  operationName: string;
}
export const listMyWorkshopsRef: ListMyWorkshopsRef;

export function listMyWorkshops(vars: ListMyWorkshopsVariables, options?: ExecuteQueryOptions): QueryPromise<ListMyWorkshopsData, ListMyWorkshopsVariables>;
export function listMyWorkshops(dc: DataConnect, vars: ListMyWorkshopsVariables, options?: ExecuteQueryOptions): QueryPromise<ListMyWorkshopsData, ListMyWorkshopsVariables>;

interface ListMyWorkshopsByEstadoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListMyWorkshopsByEstadoVariables): QueryRef<ListMyWorkshopsByEstadoData, ListMyWorkshopsByEstadoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListMyWorkshopsByEstadoVariables): QueryRef<ListMyWorkshopsByEstadoData, ListMyWorkshopsByEstadoVariables>;
  operationName: string;
}
export const listMyWorkshopsByEstadoRef: ListMyWorkshopsByEstadoRef;

export function listMyWorkshopsByEstado(vars: ListMyWorkshopsByEstadoVariables, options?: ExecuteQueryOptions): QueryPromise<ListMyWorkshopsByEstadoData, ListMyWorkshopsByEstadoVariables>;
export function listMyWorkshopsByEstado(dc: DataConnect, vars: ListMyWorkshopsByEstadoVariables, options?: ExecuteQueryOptions): QueryPromise<ListMyWorkshopsByEstadoData, ListMyWorkshopsByEstadoVariables>;

interface SearchMyWorkshopsRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: SearchMyWorkshopsVariables): QueryRef<SearchMyWorkshopsData, SearchMyWorkshopsVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: SearchMyWorkshopsVariables): QueryRef<SearchMyWorkshopsData, SearchMyWorkshopsVariables>;
  operationName: string;
}
export const searchMyWorkshopsRef: SearchMyWorkshopsRef;

export function searchMyWorkshops(vars: SearchMyWorkshopsVariables, options?: ExecuteQueryOptions): QueryPromise<SearchMyWorkshopsData, SearchMyWorkshopsVariables>;
export function searchMyWorkshops(dc: DataConnect, vars: SearchMyWorkshopsVariables, options?: ExecuteQueryOptions): QueryPromise<SearchMyWorkshopsData, SearchMyWorkshopsVariables>;

interface GetMyWorkshopRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetMyWorkshopVariables): QueryRef<GetMyWorkshopData, GetMyWorkshopVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetMyWorkshopVariables): QueryRef<GetMyWorkshopData, GetMyWorkshopVariables>;
  operationName: string;
}
export const getMyWorkshopRef: GetMyWorkshopRef;

export function getMyWorkshop(vars: GetMyWorkshopVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyWorkshopData, GetMyWorkshopVariables>;
export function getMyWorkshop(dc: DataConnect, vars: GetMyWorkshopVariables, options?: ExecuteQueryOptions): QueryPromise<GetMyWorkshopData, GetMyWorkshopVariables>;

interface GetEspacioBySlugRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetEspacioBySlugVariables): QueryRef<GetEspacioBySlugData, GetEspacioBySlugVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetEspacioBySlugVariables): QueryRef<GetEspacioBySlugData, GetEspacioBySlugVariables>;
  operationName: string;
}
export const getEspacioBySlugRef: GetEspacioBySlugRef;

export function getEspacioBySlug(vars: GetEspacioBySlugVariables, options?: ExecuteQueryOptions): QueryPromise<GetEspacioBySlugData, GetEspacioBySlugVariables>;
export function getEspacioBySlug(dc: DataConnect, vars: GetEspacioBySlugVariables, options?: ExecuteQueryOptions): QueryPromise<GetEspacioBySlugData, GetEspacioBySlugVariables>;

interface GetPublicEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetPublicEspacioVariables): QueryRef<GetPublicEspacioData, GetPublicEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetPublicEspacioVariables): QueryRef<GetPublicEspacioData, GetPublicEspacioVariables>;
  operationName: string;
}
export const getPublicEspacioRef: GetPublicEspacioRef;

export function getPublicEspacio(vars: GetPublicEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<GetPublicEspacioData, GetPublicEspacioVariables>;
export function getPublicEspacio(dc: DataConnect, vars: GetPublicEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<GetPublicEspacioData, GetPublicEspacioVariables>;

interface GetPublicEspaciosRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: GetPublicEspaciosVariables): QueryRef<GetPublicEspaciosData, GetPublicEspaciosVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: GetPublicEspaciosVariables): QueryRef<GetPublicEspaciosData, GetPublicEspaciosVariables>;
  operationName: string;
}
export const getPublicEspaciosRef: GetPublicEspaciosRef;

export function getPublicEspacios(vars: GetPublicEspaciosVariables, options?: ExecuteQueryOptions): QueryPromise<GetPublicEspaciosData, GetPublicEspaciosVariables>;
export function getPublicEspacios(dc: DataConnect, vars: GetPublicEspaciosVariables, options?: ExecuteQueryOptions): QueryPromise<GetPublicEspaciosData, GetPublicEspaciosVariables>;

interface ListPublicWorkshopsByEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListPublicWorkshopsByEspacioVariables): QueryRef<ListPublicWorkshopsByEspacioData, ListPublicWorkshopsByEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListPublicWorkshopsByEspacioVariables): QueryRef<ListPublicWorkshopsByEspacioData, ListPublicWorkshopsByEspacioVariables>;
  operationName: string;
}
export const listPublicWorkshopsByEspacioRef: ListPublicWorkshopsByEspacioRef;

export function listPublicWorkshopsByEspacio(vars: ListPublicWorkshopsByEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<ListPublicWorkshopsByEspacioData, ListPublicWorkshopsByEspacioVariables>;
export function listPublicWorkshopsByEspacio(dc: DataConnect, vars: ListPublicWorkshopsByEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<ListPublicWorkshopsByEspacioData, ListPublicWorkshopsByEspacioVariables>;

interface ListMyReservasRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListMyReservasData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<ListMyReservasData, undefined>;
  operationName: string;
}
export const listMyReservasRef: ListMyReservasRef;

export function listMyReservas(options?: ExecuteQueryOptions): QueryPromise<ListMyReservasData, undefined>;
export function listMyReservas(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListMyReservasData, undefined>;

interface ListReservasByWorkshopRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: ListReservasByWorkshopVariables): QueryRef<ListReservasByWorkshopData, ListReservasByWorkshopVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: ListReservasByWorkshopVariables): QueryRef<ListReservasByWorkshopData, ListReservasByWorkshopVariables>;
  operationName: string;
}
export const listReservasByWorkshopRef: ListReservasByWorkshopRef;

export function listReservasByWorkshop(vars: ListReservasByWorkshopVariables, options?: ExecuteQueryOptions): QueryPromise<ListReservasByWorkshopData, ListReservasByWorkshopVariables>;
export function listReservasByWorkshop(dc: DataConnect, vars: ListReservasByWorkshopVariables, options?: ExecuteQueryOptions): QueryPromise<ListReservasByWorkshopData, ListReservasByWorkshopVariables>;

interface AdminListAllEspaciosRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<AdminListAllEspaciosData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<AdminListAllEspaciosData, undefined>;
  operationName: string;
}
export const adminListAllEspaciosRef: AdminListAllEspaciosRef;

export function adminListAllEspacios(options?: ExecuteQueryOptions): QueryPromise<AdminListAllEspaciosData, undefined>;
export function adminListAllEspacios(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<AdminListAllEspaciosData, undefined>;

interface AdminListAllWorkshopsRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<AdminListAllWorkshopsData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<AdminListAllWorkshopsData, undefined>;
  operationName: string;
}
export const adminListAllWorkshopsRef: AdminListAllWorkshopsRef;

export function adminListAllWorkshops(options?: ExecuteQueryOptions): QueryPromise<AdminListAllWorkshopsData, undefined>;
export function adminListAllWorkshops(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<AdminListAllWorkshopsData, undefined>;

interface AdminListAllReservasRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<AdminListAllReservasData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<AdminListAllReservasData, undefined>;
  operationName: string;
}
export const adminListAllReservasRef: AdminListAllReservasRef;

export function adminListAllReservas(options?: ExecuteQueryOptions): QueryPromise<AdminListAllReservasData, undefined>;
export function adminListAllReservas(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<AdminListAllReservasData, undefined>;

interface ListPublicWorkshopsRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListPublicWorkshopsData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<ListPublicWorkshopsData, undefined>;
  operationName: string;
}
export const listPublicWorkshopsRef: ListPublicWorkshopsRef;

export function listPublicWorkshops(options?: ExecuteQueryOptions): QueryPromise<ListPublicWorkshopsData, undefined>;
export function listPublicWorkshops(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListPublicWorkshopsData, undefined>;

interface AdminGetWorkshopParaPagoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminGetWorkshopParaPagoVariables): QueryRef<AdminGetWorkshopParaPagoData, AdminGetWorkshopParaPagoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminGetWorkshopParaPagoVariables): QueryRef<AdminGetWorkshopParaPagoData, AdminGetWorkshopParaPagoVariables>;
  operationName: string;
}
export const adminGetWorkshopParaPagoRef: AdminGetWorkshopParaPagoRef;

export function adminGetWorkshopParaPago(vars: AdminGetWorkshopParaPagoVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetWorkshopParaPagoData, AdminGetWorkshopParaPagoVariables>;
export function adminGetWorkshopParaPago(dc: DataConnect, vars: AdminGetWorkshopParaPagoVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetWorkshopParaPagoData, AdminGetWorkshopParaPagoVariables>;

interface AdminGetUsuarioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminGetUsuarioVariables): QueryRef<AdminGetUsuarioData, AdminGetUsuarioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminGetUsuarioVariables): QueryRef<AdminGetUsuarioData, AdminGetUsuarioVariables>;
  operationName: string;
}
export const adminGetUsuarioRef: AdminGetUsuarioRef;

export function adminGetUsuario(vars: AdminGetUsuarioVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetUsuarioData, AdminGetUsuarioVariables>;
export function adminGetUsuario(dc: DataConnect, vars: AdminGetUsuarioVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetUsuarioData, AdminGetUsuarioVariables>;

interface AdminGetReservaLinkRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminGetReservaLinkVariables): QueryRef<AdminGetReservaLinkData, AdminGetReservaLinkVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminGetReservaLinkVariables): QueryRef<AdminGetReservaLinkData, AdminGetReservaLinkVariables>;
  operationName: string;
}
export const adminGetReservaLinkRef: AdminGetReservaLinkRef;

export function adminGetReservaLink(vars: AdminGetReservaLinkVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetReservaLinkData, AdminGetReservaLinkVariables>;
export function adminGetReservaLink(dc: DataConnect, vars: AdminGetReservaLinkVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetReservaLinkData, AdminGetReservaLinkVariables>;

interface AdminListReservasDeGrupoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminListReservasDeGrupoVariables): QueryRef<AdminListReservasDeGrupoData, AdminListReservasDeGrupoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminListReservasDeGrupoVariables): QueryRef<AdminListReservasDeGrupoData, AdminListReservasDeGrupoVariables>;
  operationName: string;
}
export const adminListReservasDeGrupoRef: AdminListReservasDeGrupoRef;

export function adminListReservasDeGrupo(vars: AdminListReservasDeGrupoVariables, options?: ExecuteQueryOptions): QueryPromise<AdminListReservasDeGrupoData, AdminListReservasDeGrupoVariables>;
export function adminListReservasDeGrupo(dc: DataConnect, vars: AdminListReservasDeGrupoVariables, options?: ExecuteQueryOptions): QueryPromise<AdminListReservasDeGrupoData, AdminListReservasDeGrupoVariables>;

interface AdminListReservasByPagoRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminListReservasByPagoVariables): QueryRef<AdminListReservasByPagoData, AdminListReservasByPagoVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminListReservasByPagoVariables): QueryRef<AdminListReservasByPagoData, AdminListReservasByPagoVariables>;
  operationName: string;
}
export const adminListReservasByPagoRef: AdminListReservasByPagoRef;

export function adminListReservasByPago(vars: AdminListReservasByPagoVariables, options?: ExecuteQueryOptions): QueryPromise<AdminListReservasByPagoData, AdminListReservasByPagoVariables>;
export function adminListReservasByPago(dc: DataConnect, vars: AdminListReservasByPagoVariables, options?: ExecuteQueryOptions): QueryPromise<AdminListReservasByPagoData, AdminListReservasByPagoVariables>;

interface AdminGetEspacioOwnerRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminGetEspacioOwnerVariables): QueryRef<AdminGetEspacioOwnerData, AdminGetEspacioOwnerVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminGetEspacioOwnerVariables): QueryRef<AdminGetEspacioOwnerData, AdminGetEspacioOwnerVariables>;
  operationName: string;
}
export const adminGetEspacioOwnerRef: AdminGetEspacioOwnerRef;

export function adminGetEspacioOwner(vars: AdminGetEspacioOwnerVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetEspacioOwnerData, AdminGetEspacioOwnerVariables>;
export function adminGetEspacioOwner(dc: DataConnect, vars: AdminGetEspacioOwnerVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetEspacioOwnerData, AdminGetEspacioOwnerVariables>;

interface AdminGetEspacioSuscripcionRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: AdminGetEspacioSuscripcionVariables): QueryRef<AdminGetEspacioSuscripcionData, AdminGetEspacioSuscripcionVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: AdminGetEspacioSuscripcionVariables): QueryRef<AdminGetEspacioSuscripcionData, AdminGetEspacioSuscripcionVariables>;
  operationName: string;
}
export const adminGetEspacioSuscripcionRef: AdminGetEspacioSuscripcionRef;

export function adminGetEspacioSuscripcion(vars: AdminGetEspacioSuscripcionVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetEspacioSuscripcionData, AdminGetEspacioSuscripcionVariables>;
export function adminGetEspacioSuscripcion(dc: DataConnect, vars: AdminGetEspacioSuscripcionVariables, options?: ExecuteQueryOptions): QueryPromise<AdminGetEspacioSuscripcionData, AdminGetEspacioSuscripcionVariables>;

interface AdminListEspaciosConSuscripcionRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<AdminListEspaciosConSuscripcionData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<AdminListEspaciosConSuscripcionData, undefined>;
  operationName: string;
}
export const adminListEspaciosConSuscripcionRef: AdminListEspaciosConSuscripcionRef;

export function adminListEspaciosConSuscripcion(options?: ExecuteQueryOptions): QueryPromise<AdminListEspaciosConSuscripcionData, undefined>;
export function adminListEspaciosConSuscripcion(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<AdminListEspaciosConSuscripcionData, undefined>;

interface AdminListPlanesSqlRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<AdminListPlanesSqlData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<AdminListPlanesSqlData, undefined>;
  operationName: string;
}
export const adminListPlanesSqlRef: AdminListPlanesSqlRef;

export function adminListPlanesSql(options?: ExecuteQueryOptions): QueryPromise<AdminListPlanesSqlData, undefined>;
export function adminListPlanesSql(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<AdminListPlanesSqlData, undefined>;

interface MisSeguidosRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<MisSeguidosData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<MisSeguidosData, undefined>;
  operationName: string;
}
export const misSeguidosRef: MisSeguidosRef;

export function misSeguidos(options?: ExecuteQueryOptions): QueryPromise<MisSeguidosData, undefined>;
export function misSeguidos(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<MisSeguidosData, undefined>;

interface SeguidoresDeMiEspacioRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: SeguidoresDeMiEspacioVariables): QueryRef<SeguidoresDeMiEspacioData, SeguidoresDeMiEspacioVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: SeguidoresDeMiEspacioVariables): QueryRef<SeguidoresDeMiEspacioData, SeguidoresDeMiEspacioVariables>;
  operationName: string;
}
export const seguidoresDeMiEspacioRef: SeguidoresDeMiEspacioRef;

export function seguidoresDeMiEspacio(vars: SeguidoresDeMiEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<SeguidoresDeMiEspacioData, SeguidoresDeMiEspacioVariables>;
export function seguidoresDeMiEspacio(dc: DataConnect, vars: SeguidoresDeMiEspacioVariables, options?: ExecuteQueryOptions): QueryPromise<SeguidoresDeMiEspacioData, SeguidoresDeMiEspacioVariables>;

