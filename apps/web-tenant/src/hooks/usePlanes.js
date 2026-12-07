import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { firestore } from '../lib/firebase';

export const EMPTY_PLAN_CAPABILITIES = {
  imagenEncabezado:    false,
  talleresIlimitados:  false,
  dominioPersonalizado: false,
  reportes:            false,
  tipografiasPremium:  false,
  recordatorio24h:     false,
  agregarCalendario:   false,
  exportarCsv:         false,
};

// Si el plan guardado en Firestore no tiene el campo `capabilities` (planes
// legacy anteriores al rediseño del Super Admin), inferimos los permisos a
// partir del nombre histórico. Esto evita que un tenant con plan Esencial
// pueda subir imagen de encabezado solo porque el objeto plan no fue migrado.
export function normalizePlan(plan) {
  if (!plan) return null;
  if (plan.capabilities && typeof plan.capabilities === 'object') {
    // Planes guardados antes de que existiera la opción de tipografías: el
    // desbloqueo dependía de "Múltiples espacios" o del nombre Estudio.
    if (plan.capabilities.tipografiasPremium == null) {
      const legado = plan.capabilities.multiplesEspacios === true || (plan.nombre || '').toLowerCase().includes('estudio');
      return { ...plan, capabilities: { ...plan.capabilities, tipografiasPremium: legado } };
    }
    return plan;
  }
  const nombre = (plan.nombre || '').toLowerCase();
  return {
    ...plan,
    capabilities: {
      ...EMPTY_PLAN_CAPABILITIES,
      dominioPersonalizado: true,
      imagenEncabezado:   nombre.includes('profesional') || nombre.includes('estudio'),
      talleresIlimitados: nombre.includes('profesional') || nombre.includes('estudio'),
      reportes:           nombre.includes('profesional') || nombre.includes('estudio'),
      tipografiasPremium: nombre.includes('estudio'),
    },
  };
}

export const PLANES_FALLBACK = [
  {
    id: 'esencial',
    nombre: 'Esencial',
    precioMensual: 5900,
    descuentoTrimestral: 10,
    descuentoAnual: 20,
    highlight: false,
    order: 1,
    features: ['Hasta 5 actividades activas', 'Dominio personalizado', 'Encabezado de color'],
    capabilities: { ...EMPTY_PLAN_CAPABILITIES, dominioPersonalizado: true },
  },
  {
    id: 'profesional',
    nombre: 'Profesional',
    precioMensual: 12900,
    descuentoTrimestral: 10,
    descuentoAnual: 20,
    highlight: true,
    order: 2,
    features: ['Actividades ilimitadas', 'Dominio personalizado', 'Encabezado con imagen', 'Reportes'],
    capabilities: {
      imagenEncabezado: true, talleresIlimitados: true,
      dominioPersonalizado: true, reportes: true, tipografiasPremium: false,
    },
  },
  {
    id: 'estudio',
    nombre: 'Estudio',
    precioMensual: 24900,
    descuentoTrimestral: 10,
    descuentoAnual: 20,
    highlight: false,
    order: 3,
    features: ['Actividades ilimitadas', 'Encabezado con imagen', 'Reportes', 'Todas las tipografías'],
    capabilities: {
      imagenEncabezado: true, talleresIlimitados: true,
      dominioPersonalizado: true, reportes: true, tipografiasPremium: true,
    },
  },
];

// Calcula el precio mensual equivalente según el período
// ── Vínculo entre los planes del Súper Admin (Firestore) y los de la base (SQL) ──
// El Súper Admin puede cambiar el nombre visible de un plan, pero el id de su
// documento (esencial / profesional / estudio) no cambia, y coincide con el
// nombre de la fila en SQL. Por eso se vincula primero por id y, como respaldo,
// por nombre. Misma regla que sqlPlanId en functions/suscripciones.js.
const normPlan = s => String(s ?? '').toLowerCase().trim();

// Fila SQL (con UUID) que corresponde a un plan de Firestore.
export function sqlDePlan(fsPlan, sqlPlanes) {
  if (!fsPlan || !sqlPlanes?.length) return null;
  return sqlPlanes.find(p => normPlan(p.nombre) === normPlan(fsPlan.id))
      ?? sqlPlanes.find(p => normPlan(p.nombre) === normPlan(fsPlan.nombre))
      ?? null;
}

// Plan de Firestore (precios, capacidades, nombre visible) de una fila SQL.
export function planDeSql(sqlPlan, fsPlanes) {
  if (!sqlPlan || !fsPlanes?.length) return null;
  return fsPlanes.find(p => normPlan(p.id) === normPlan(sqlPlan.nombre))
      ?? fsPlanes.find(p => normPlan(p.nombre) === normPlan(sqlPlan.nombre))
      ?? null;
}

export function precioConPeriodo(plan, periodo) {
  if (!plan) return 0;
  const base = plan.precioMensual ?? 0;
  if (periodo === 'trimestral') return Math.round(base * (1 - (plan.descuentoTrimestral ?? 0) / 100));
  if (periodo === 'anual')      return Math.round(base * (1 - (plan.descuentoAnual      ?? 0) / 100));
  return base;
}

// Fecha de próxima renovación según período elegido
export function proximaRenovacion(periodo) {
  return proximaRenovacionDesde(periodo, new Date());
}

export function proximaRenovacionDesde(periodo, desde) {
  const d = desde instanceof Date ? desde : new Date(desde);
  if (periodo === 'trimestral') return new Date(d.getFullYear(), d.getMonth() + 3,  d.getDate());
  if (periodo === 'anual')      return new Date(d.getFullYear() + 1, d.getMonth(),  d.getDate());
  return new Date(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function formatFechaLarga(date) {
  return date.toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function usePlanes() {
  const [planes, setPlanes] = useState(null);

  useEffect(() => {
    getDocs(query(collection(firestore, 'demo_planes'), orderBy('order')))
      .then(snap => {
        const list = snap.docs.map(d => normalizePlan({ id: d.id, ...d.data() }));
        setPlanes(list.length > 0 ? list : PLANES_FALLBACK);
      })
      .catch(() => setPlanes(PLANES_FALLBACK));
  }, []);

  return planes; // null mientras carga
}

// ¿El plan del espacio incluye esta opción? Se configura en el Súper Admin.
// null mientras cargan los planes.
export function usePlanCapability(espacio, key) {
  const planes = usePlanes();
  if (planes == null) return null;
  const plan = espacio?.plan ? planDeSql(espacio.plan, planes) : null;
  return plan?.capabilities?.[key] === true;
}
