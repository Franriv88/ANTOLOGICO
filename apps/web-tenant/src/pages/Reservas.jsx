import { useState, useEffect, useMemo, useRef } from 'react';
import { useEspacio } from '../context/EspacioContext';
import * as api from '../services/api';
import Layout from '../components/Layout';
import useRealtimeQuery from '../hooks/useRealtimeQuery';
import { listReservasByEspacioRef, listMyWorkshopsRef } from '../dataconnect-generated';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { usePlanCapability } from '../hooks/usePlanes';
import { reservasACsv, descargarCsv } from '../lib/exportCsv';
import { agruparReservas } from '../lib/agruparReservas';

function formatDate(iso) {
  if (!iso) return { date: '—', time: null };
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
  };
}

function StatCard({ label, value, accent }) {
  const valueColor =
    accent === 'green' ? 'text-[#10B981]' :
    accent === 'red'   ? 'text-danger'    :
    accent === 'amber' ? 'text-[#B98527]' :
    'text-ink';
  return (
    <div className="bg-surface-100 border border-border rounded-xl px-5 py-4">
      <p className="text-xs text-ink-muted uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-2xl font-mono font-medium ${valueColor}`}>{value}</p>
    </div>
  );
}

function StateBadge({ estado, canceladaPor, metodoPago }) {
  if (estado === 'PENDIENTE' && metodoPago === 'LINK')
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#B98527]/10 text-[#B98527] whitespace-nowrap">
        Por aprobar
      </span>
    );
  if (estado === 'PENDIENTE')
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#B98527]/10 text-[#B98527]">
        Pendiente
      </span>
    );
  if (estado === 'CONFIRMADA')
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#10B981]/10 text-[#10B981]">
        Confirmada
      </span>
    );
  if (estado === 'CANCELADA')
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-danger/10 text-danger whitespace-nowrap">
        {canceladaPor === 'TENANT' ? 'Cancelada por usted'
          : canceladaPor === 'PARTICIPANTE' ? 'Cancelada por el participante'
          : 'Cancelada'}
      </span>
    );
  return <span className="text-xs text-ink-muted">{estado}</span>;
}

// Menú de estado de pago: se abre con un clic y queda fijo hasta elegir una
// opción, hacer clic fuera o presionar Escape.
function PagoMenu({ label, badgeClass, loading, actionLabel, actionIcon, onAction }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-flex">
      <button
        type="button"
        disabled={loading}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap ${badgeClass}`}
      >
        {loading ? '…' : (
          <>
            {label}
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform ${open ? 'rotate-180' : ''}`}><polyline points="6 9 12 15 18 9"/></svg>
          </>
        )}
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full mt-1 bg-surface-100 border border-border rounded-lg shadow-lg py-1 z-20 min-w-[170px]">
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onAction(); }}
            disabled={loading}
            className="w-full text-left px-3 py-2 text-xs text-ink hover:bg-surface-200 transition-colors flex items-center gap-2 disabled:opacity-40"
          >
            {actionIcon}
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

const IconoClip = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
);

function PagoBadge({ metodoPago, estadoPago, estado, canToggle, onMarkPaid, onMarkPending, onVerComprobante, loading }) {
  // Link de pago: el alumno adjuntó un comprobante; se revisa y se aprueba desde el modal.
  if (metodoPago === 'LINK') {
    const porAprobar = estado === 'PENDIENTE';
    const cls = porAprobar
      ? 'bg-[#B98527]/10 text-[#B98527] border-[#B98527]/30 hover:bg-[#B98527]/20'
      : estadoPago === 'PAGADO'
        ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/20 hover:bg-[#10B981]/20'
        : 'bg-surface-200 text-ink-muted border-border hover:bg-surface-200/70';
    return (
      <button
        type="button"
        onClick={onVerComprobante}
        title="Ver el comprobante que adjuntó el alumno"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap ${cls}`}
      >
        <IconoClip />
        {porAprobar ? 'Revisar comprobante' : estadoPago === 'PAGADO' ? 'Link · Pagado' : 'Link de pago'}
      </button>
    );
  }
  if (metodoPago === 'MERCADO_PAGO') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-600 whitespace-nowrap">
        Mercado Pago
      </span>
    );
  }
  if (estadoPago === 'PAGADO' && canToggle) {
    return (
      <PagoMenu
        label="Pagado"
        badgeClass="bg-[#10B981]/10 text-[#10B981] border-[#10B981]/20 hover:bg-[#10B981]/20 hover:border-[#10B981]/40"
        loading={loading}
        actionLabel="Volver a pendiente"
        actionIcon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B98527" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>}
        onAction={onMarkPending}
      />
    );
  }
  if (estadoPago === 'PAGADO') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#10B981]/10 text-[#10B981] whitespace-nowrap">
        Pagado
      </span>
    );
  }
  if (canToggle) {
    return (
      <PagoMenu
        label="Pendiente"
        badgeClass="bg-[#B98527]/10 text-[#B98527] border-[#B98527]/20 hover:bg-[#B98527]/20 hover:border-[#B98527]/40"
        loading={loading}
        actionLabel="Marcar como pagado"
        actionIcon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
        onAction={onMarkPaid}
      />
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-[#B98527]/10 text-[#B98527] whitespace-nowrap">
      Pendiente
    </span>
  );
}

function EmptyState({ hasReservas }) {
  return (
    <div className="text-center py-16">
      <p className="text-sm text-ink-muted">
        {hasReservas
          ? 'No hay reservas que coincidan con los filtros.'
          : 'Todavía no hay reservas para este espacio.'}
      </p>
      {!hasReservas && (
        <p className="text-xs text-ink-muted mt-1">
          Las reservas aparecerán aquí cuando los participantes se inscriban a tus actividades.
        </p>
      )}
    </div>
  );
}

const ChevronDown = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9"/>
  </svg>
);

function ColumnFilter({ label, options, selected, onSelect, align = 'left' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function close(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const hasFilter = selected !== null && selected !== undefined && selected !== '';

  return (
    <div ref={ref} className="relative inline-flex">
      <button
        onClick={() => setOpen(o => !o)}
        className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
          hasFilter ? 'text-primary' : 'text-ink-muted hover:text-ink'
        }`}
      >
        {label}
        <ChevronDown />
      </button>
      {open && (
        <div
          className={`absolute top-full mt-1.5 z-30 bg-surface-100 border border-border rounded-xl shadow-lg py-1.5 min-w-[160px] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <button
            onClick={() => { onSelect(''); setOpen(false); }}
            className={`w-full text-left px-3.5 py-2 text-xs transition-colors ${
              !hasFilter ? 'text-primary font-semibold bg-primary/5' : 'text-ink-muted hover:bg-surface-200'
            }`}
          >
            Todos
          </button>
          {options.map(opt => (
            <button
              key={opt.value}
              onClick={() => { onSelect(opt.value); setOpen(false); }}
              className={`w-full text-left px-3.5 py-2 text-xs transition-colors flex items-center gap-2 ${
                selected === opt.value ? 'text-primary font-semibold bg-primary/5' : 'text-ink hover:bg-surface-200'
              }`}
            >
              {opt.badge && <span className="shrink-0">{opt.badge}</span>}
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BlockModal({ email, isBloqueado, onConfirm, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-surface-100 border border-border rounded-2xl p-6 w-full max-w-sm shadow-xl">
        <h3 className="font-display text-lg text-ink mb-1">
          {isBloqueado ? '¿Desbloquear usuario?' : '¿Bloquear usuario?'}
        </h3>
        <p className="text-sm text-ink-muted mb-1 font-mono">{email}</p>
        <p className="text-sm text-ink-muted mb-6">
          {isBloqueado
            ? 'El usuario podrá volver a realizar reservas en tu espacio.'
            : 'El usuario no podrá realizar nuevas reservas en tu espacio.'}
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-border rounded-xl text-sm text-ink hover:bg-surface-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              isBloqueado
                ? 'bg-[#10B981] text-white hover:opacity-90'
                : 'bg-danger text-white hover:opacity-90'
            }`}
          >
            {isBloqueado ? 'Desbloquear' : 'Bloquear'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CancelModal({ reserva, filas, workshopNombre, onConfirm, onClose }) {
  const [enviando, setEnviando] = useState(false);
  const varias = filas.length > 1;
  async function confirmar() {
    setEnviando(true);
    try { await onConfirm(); } finally { setEnviando(false); }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-surface-100 border border-border rounded-2xl p-6 w-full max-w-sm shadow-xl">
        <h3 className="font-display text-lg text-ink mb-1">{varias ? '¿Cancelar la reserva completa?' : '¿Cancelar reserva?'}</h3>
        <p className="text-sm text-ink-muted mb-1">
          <span className="font-medium text-ink">{reserva.nombre}</span> — {workshopNombre}
        </p>
        {varias && (
          <p className="text-xs text-ink-muted mb-1">Participantes: {filas.map(f => f.nombre).join(', ')}</p>
        )}
        <p className="text-sm text-ink-muted mb-6">
          {varias
            ? `Se cancelan los ${filas.length} cupos de esta reserva y vuelven a estar disponibles en la actividad.`
            : 'Esta acción cancelará la inscripción y restaurará el cupo en la actividad.'}
        </p>
        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={enviando}
            className="flex-1 px-4 py-2 border border-border rounded-lg text-sm text-ink hover:bg-surface-200 transition-colors disabled:opacity-40"
          >
            Volver
          </button>
          <button
            onClick={confirmar}
            disabled={enviando}
            className="flex-1 px-4 py-2 bg-danger rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {enviando ? 'Cancelando…' : varias ? `Cancelar ${filas.length} cupos` : 'Cancelar reserva'}
          </button>
        </div>
      </div>
    </div>
  );
}

function esPdf(url) {
  try { return decodeURIComponent(String(url).split('?')[0]).toLowerCase().endsWith('.pdf'); } catch { return false; }
}

// Comprobante de una reserva con link de pago. Aprobar confirma todas las
// reservas del mismo comprobante; rechazar las cancela y libera los cupos.
function ComprobanteModal({ reserva, grupo, workshopNombre, onResolver, onClose }) {
  const [confirmarRechazo, setConfirmarRechazo] = useState(false);
  const [enviando, setEnviando] = useState(null);
  const [error, setError] = useState('');
  const [imgCaida, setImgCaida] = useState(false);
  const porAprobar = reserva.estado === 'PENDIENTE';
  const url = reserva.comprobanteUrl;
  const pdf = url && esPdf(url);

  async function resolver(accion) {
    setEnviando(accion);
    setError('');
    try {
      await onResolver(reserva, accion);
    } catch (err) {
      setError(err?.message || 'No se pudo completar la acción. Intentá de nuevo.');
      setEnviando(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={enviando ? undefined : onClose} />
      <div className="relative bg-surface-100 border border-border rounded-2xl w-full max-w-lg shadow-xl max-h-[92vh] flex flex-col">
        <div className="px-6 pt-5 pb-3 border-b border-border flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-lg text-ink">Comprobante de pago</h3>
            <p className="text-xs text-ink-muted truncate">{workshopNombre} · {reserva.linkPagoNombre || 'Link de pago'}</p>
          </div>
          <button type="button" onClick={onClose} disabled={!!enviando} className="text-ink-muted hover:text-ink p-1 disabled:opacity-40" aria-label="Cerrar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div className="px-6 py-4 overflow-y-auto">
          {!url ? (
            <p className="text-sm text-ink-muted">Esta reserva no tiene comprobante adjunto.</p>
          ) : pdf ? (
            <div className="rounded-xl border border-border bg-surface-0 p-4 flex items-center gap-3">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted shrink-0"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">Comprobante en PDF</p>
                <p className="text-xs text-ink-muted">Se abre en una pestaña nueva. Se guarda 6 meses.</p>
              </div>
              <a href={url} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-ink hover:bg-surface-200 whitespace-nowrap">Abrir PDF</a>
            </div>
          ) : imgCaida ? (
            <p className="text-sm text-ink-muted">
              El comprobante ya no está disponible: los comprobantes se guardan 6 meses y después se eliminan automáticamente.
            </p>
          ) : (
            <a href={url} target="_blank" rel="noopener noreferrer" title="Abrir en tamaño completo" className="block">
              <img src={url} alt="Comprobante de pago" onError={() => setImgCaida(true)} className="w-full max-h-[52vh] object-contain rounded-xl border border-border bg-surface-0" />
            </a>
          )}

          <div className="mt-4 text-xs text-ink-muted space-y-0.5">
            <p><span className="text-ink font-medium">Reservó:</span> {reserva.titular || reserva.nombre} · {reserva.email}</p>
            {reserva.telefono && <p><span className="text-ink font-medium">Teléfono:</span> <span className="font-mono">{reserva.telefono}</span></p>}
            <p>
              <span className="text-ink font-medium">{grupo.length > 1 ? `${grupo.length} cupos:` : 'Participante:'}</span>{' '}
              {grupo.map(g => g.nombre).join(', ')}
            </p>
            <p>
              <span className="text-ink font-medium">Estado:</span>{' '}
              {porAprobar ? 'Por aprobar' : reserva.estado === 'CANCELADA' ? 'Cancelada' : 'Pago aprobado'}
            </p>
          </div>

          {error && <p className="mt-3 text-xs text-danger bg-danger/5 border border-danger/20 rounded-lg px-3 py-2">{error}</p>}

          {porAprobar && confirmarRechazo && (
            <div className="mt-4 p-3 rounded-xl border border-danger/30 bg-danger/5">
              <p className="text-sm font-medium text-ink mb-1">¿Rechazar el pago?</p>
              <p className="text-xs text-ink-muted mb-3">
                Se {grupo.length > 1 ? `cancelan las ${grupo.length} reservas` : 'cancela la reserva'} de este comprobante y se libera{grupo.length > 1 ? 'n los cupos' : ' el cupo'}. Al alumno le llega un aviso.
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmarRechazo(false)} disabled={!!enviando} className="flex-1 px-3 py-2 border border-border rounded-lg text-xs text-ink hover:bg-surface-200 disabled:opacity-40">Volver</button>
                <button type="button" onClick={() => resolver('rechazar')} disabled={!!enviando} className="flex-1 px-3 py-2 bg-danger rounded-lg text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {enviando === 'rechazar' ? 'Rechazando…' : 'Rechazar pago'}
                </button>
              </div>
            </div>
          )}
        </div>

        {porAprobar && !confirmarRechazo && (
          <div className="px-6 py-4 border-t border-border flex gap-3">
            <button type="button" onClick={() => setConfirmarRechazo(true)} disabled={!!enviando} className="flex-1 px-4 py-2 border border-danger/40 text-danger rounded-xl text-sm font-medium hover:bg-danger/5 disabled:opacity-40">
              Rechazar
            </button>
            <button type="button" onClick={() => resolver('aprobar')} disabled={!!enviando} className="flex-1 px-4 py-2 bg-[#10B981] text-white rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {enviando === 'aprobar' ? 'Aprobando…' : grupo.length > 1 ? `Aprobar pago (${grupo.length} cupos)` : 'Aprobar pago'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Reservas() {
  const { activeEspacio } = useEspacio();
  const [workshops, setWorkshops]   = useState([]);
  const [reservas,  setReservas]    = useState([]);
  const [loading,   setLoading]     = useState(true);
  const [filterWs,  setFilterWs]    = useState('');
  const [filterEstado, setFilterEstado] = useState('');
  const [filterPago,   setFilterPago]   = useState('');
  const [filterFecha,  setFilterFecha]  = useState('');
  const [search,    setSearch]      = useState('');
  const [cancelTarget,   setCancelTarget]  = useState(null);
  const [markingPaid,    setMarkingPaid]   = useState(null);
  const [blockTarget,    setBlockTarget]   = useState(null);
  const [blockingEmail,  setBlockingEmail] = useState(null);
  const [bloqueados,     setBloqueados]    = useState([]);
  const [comprobanteDe,  setComprobanteDe] = useState(null);

  const espacioId = activeEspacio?.id;
  const puedeExportar = usePlanCapability(activeEspacio, 'exportarCsv');
  const wsQuery = useRealtimeQuery(listMyWorkshopsRef, { espacioId }, !!espacioId);
  const rvQuery = useRealtimeQuery(listReservasByEspacioRef, { espacioId }, !!espacioId);

  useEffect(() => {
    if (wsQuery.data?.workshops) setWorkshops(wsQuery.data.workshops);
  }, [wsQuery.data]);

  useEffect(() => {
    if (rvQuery.data?.reservas) {
      setReservas(rvQuery.data.reservas.map(r => ({
        ...r,
        nombre: r.participante || r.usuario?.nombre || r.nombre,
        titular: r.usuario?.nombre ?? null,
        email: r.usuario?.email ?? r.email,
        usuarioUid: r.usuario?.uid ?? null,
        workshopId: r.workshop?.id ?? r.workshopId,
      })));
    }
  }, [rvQuery.data]);

  useEffect(() => {
    if (!espacioId) return;
    api.espacios.getUsuariosBloqueados(espacioId).then(setBloqueados).catch(() => {});
  }, [espacioId]);

  // Foto de perfil del alumno (la guarda su perfil, sea de Google o subida por él).
  // Los perfiles no son públicos: el servidor devuelve solo las fotos de quienes
  // reservaron en este espacio. Se vuelve a pedir solo si aparece un alumno nuevo.
  const [fotos, setFotos] = useState({});
  // Nombre y apellido por separado del perfil de cada alumno (para el CSV).
  const [perfiles, setPerfiles] = useState({});
  useEffect(() => {
    if (!espacioId) return;
    const faltan = [...new Set(reservas.map(r => r.usuarioUid).filter(Boolean))].filter(uid => !(uid in fotos));
    if (!faltan.length) return;
    let cancelled = false;
    httpsCallable(functions, 'fotosAlumnos')({ espacioId })
      .then(({ data }) => {
        if (cancelled) return;
        const recibidas = data?.fotos ?? {};
        setPerfiles(prev => ({ ...prev, ...(data?.nombres ?? {}) }));
        setFotos(prev => ({ ...prev, ...Object.fromEntries(faltan.map(uid => [uid, ''])), ...recibidas }));
      })
      .catch(() => { if (!cancelled) setFotos(prev => ({ ...prev, ...Object.fromEntries(faltan.map(uid => [uid, ''])) })); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservas, espacioId]);

  useEffect(() => {
    setLoading(wsQuery.loading || rvQuery.loading);
  }, [wsQuery.loading, rvQuery.loading]);

  const wsMap = useMemo(
    () => Object.fromEntries(workshops.map(w => [w.id, w])),
    [workshops],
  );

  // Una reserva = todas las filas (participantes) que hizo el alumno de una vez.
  const grupos = useMemo(() => agruparReservas(reservas), [reservas]);

  const filtered = useMemo(() => {
    let list = grupos;
    if (filterWs) list = list.filter(g => g.primera.workshopId === filterWs);
    if (filterEstado) list = list.filter(g => g.estado === filterEstado);
    if (filterPago) {
      list = list.filter(g => {
        const efectivo = g.metodoPago !== 'MERCADO_PAGO' && g.metodoPago !== 'LINK';
        if (filterPago === 'MERCADO_PAGO') return g.metodoPago === 'MERCADO_PAGO';
        if (filterPago === 'LINK_POR_APROBAR') return g.metodoPago === 'LINK' && g.estado === 'PENDIENTE';
        if (filterPago === 'LINK') return g.metodoPago === 'LINK';
        if (filterPago === 'EFECTIVO_PAGADO') return efectivo && g.estadoPago === 'PAGADO';
        if (filterPago === 'EFECTIVO_PENDIENTE') return efectivo && g.estadoPago !== 'PAGADO';
        return true;
      });
    }
    if (filterFecha) {
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      list = list.filter(g => {
        const d = new Date(g.fechaReserva);
        if (filterFecha === 'hoy') return d >= startOfDay;
        if (filterFecha === '7dias') return d >= new Date(startOfDay - 7 * 86400000);
        if (filterFecha === '30dias') return d >= new Date(startOfDay - 30 * 86400000);
        if (filterFecha === '6meses') return d >= new Date(now.getFullYear(), now.getMonth() - 6, now.getDate());
        if (filterFecha === '1anio') return d >= new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
        return true;
      });
    }
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(g => g.filas.some(r =>
        r.nombre?.toLowerCase().includes(q) || r.titular?.toLowerCase().includes(q) || r.email?.toLowerCase().includes(q),
      ));
    }
    return [...list].sort((a, b) => new Date(b.fechaReserva) - new Date(a.fechaReserva));
  }, [grupos, filterWs, filterEstado, filterPago, filterFecha, search]);

  const activeFilterCount = [filterWs, filterEstado, filterPago, filterFecha].filter(Boolean).length;

  // Contadores por reserva (no por participante).
  const stats = useMemo(() => ({
    total:       grupos.length,
    confirmadas: grupos.filter(g => g.estado === 'CONFIRMADA').length,
    canceladas:  grupos.filter(g => g.estado === 'CANCELADA').length,
    efectivoPendiente: grupos.filter(
      g => g.estado !== 'CANCELADA' && g.metodoPago !== 'MERCADO_PAGO' && g.metodoPago !== 'LINK' && g.estadoPago !== 'PAGADO'
    ).length,
    linkPorAprobar: grupos.filter(g => g.metodoPago === 'LINK' && g.estado === 'PENDIENTE').length,
  }), [grupos]);

  function exportar() {
    if (!puedeExportar || filtered.length === 0) return;
    const hoy = new Date().toISOString().slice(0, 10);
    const slug = (activeEspacio?.slug || activeEspacio?.nombre || 'espacio')
      .normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
    // El CSV sigue con una fila por participante.
    descargarCsv(reservasACsv(filtered.flatMap(g => g.filas), wsMap, perfiles), `reservas-${slug}-${hoy}.csv`);
  }

  // Marcar pago: se aplica a todos los cupos activos de la reserva.
  async function handleMarkPaid(g) {
    setMarkingPaid(g.key);
    try {
      const ids = g.activas.filter(r => r.estadoPago !== 'PAGADO').map(r => r.id);
      for (const id of ids) await api.reservas.markPaid(id);
      setReservas(prev =>
        prev.map(r => ids.includes(r.id) ? { ...r, estadoPago: 'PAGADO', estado: 'CONFIRMADA' } : r),
      );
    } finally {
      setMarkingPaid(null);
    }
  }

  async function handleMarkUnpaid(g) {
    setMarkingPaid(g.key);
    try {
      const ids = g.activas.filter(r => r.estadoPago === 'PAGADO').map(r => r.id);
      for (const id of ids) await api.reservas.markUnpaid(id);
      setReservas(prev =>
        prev.map(r => ids.includes(r.id) ? { ...r, estadoPago: 'PENDIENTE', estado: 'PENDIENTE' } : r),
      );
    } finally {
      setMarkingPaid(null);
    }
  }

  async function handleResolverLink(reserva, accion) {
    const { data } = await httpsCallable(functions, 'resolverPagoLink')({ reservaId: reserva.id, accion });
    const grupo = reserva.pagoExternoId;
    setReservas(prev => prev.map(r => (grupo ? r.pagoExternoId === grupo : r.id === reserva.id) && r.estado === 'PENDIENTE'
      ? (accion === 'aprobar' ? { ...r, estado: 'CONFIRMADA', estadoPago: 'PAGADO' } : { ...r, estado: 'CANCELADA', canceladaPor: 'TENANT' })
      : r));
    setComprobanteDe(null);
    return data;
  }

  // Cancela la reserva completa (todos sus cupos activos) o un solo participante.
  async function handleCancel() {
    if (!cancelTarget) return;
    const ids = cancelTarget.filas.map(f => f.id);
    for (const id of ids) await api.reservas.cancel(id, cancelTarget.workshopId);
    setReservas(prev =>
      prev.map(r => ids.includes(r.id) ? { ...r, estado: 'CANCELADA', canceladaPor: 'TENANT' } : r),
    );
    setCancelTarget(null);
  }

  function handleBlockUser(email) {
    if (!activeEspacio?.id || !email) return;
    const isBloqueado = bloqueados.includes(email.toLowerCase());
    setBlockTarget({ email, isBloqueado });
  }

  async function confirmBlockUser() {
    if (!blockTarget) return;
    const { email, isBloqueado } = blockTarget;
    setBlockTarget(null);
    setBlockingEmail(email);
    try {
      if (isBloqueado) {
        await api.espacios.unblockUser(activeEspacio.id, email);
        setBloqueados(prev => prev.filter(e => e !== email.toLowerCase()));
      } else {
        await api.espacios.blockUser(activeEspacio.id, email);
        setBloqueados(prev => [...prev, email.toLowerCase()]);
      }
    } finally {
      setBlockingEmail(null);
    }
  }

  const cancelReserva = cancelTarget ? { nombre: cancelTarget.nombre } : null;
  const comprobanteReserva = comprobanteDe ? reservas.find(r => r.id === comprobanteDe) : null;
  const comprobanteGrupo = comprobanteReserva
    ? reservas.filter(r => comprobanteReserva.pagoExternoId ? r.pagoExternoId === comprobanteReserva.pagoExternoId : r.id === comprobanteReserva.id)
    : [];
  const cancelWsNombre = cancelTarget ? (wsMap[cancelTarget.workshopId]?.nombre ?? '—') : '';

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64 text-ink-muted text-sm">
          Cargando reservas…
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-display text-2xl text-ink">Reservas</h1>
        <button
          type="button"
          onClick={exportar}
          disabled={!puedeExportar || filtered.length === 0}
          title={puedeExportar === false
            ? 'Tu plan no incluye la exportación. Podés cambiar de plan en Configuración.'
            : filtered.length === 0 ? 'No hay reservas para exportar' : 'Descargar las reservas que se ven en la tabla, en formato CSV'}
          className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-border text-ink bg-surface-0 hover:bg-surface-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Exportar CSV
          {puedeExportar === false && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="1.8" />
              <path d="M8 11V8a4 4 0 018 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard label="Total"              value={stats.total}              />
        <StatCard label="Confirmadas"        value={stats.confirmadas}        accent="green"  />
        <StatCard label="Canceladas"         value={stats.canceladas}         accent="red"    />
        <StatCard label="Efectivo pendiente" value={stats.efectivoPendiente}  accent={stats.efectivoPendiente > 0 ? 'amber' : undefined} />
      </div>

      {stats.linkPorAprobar > 0 && (
        <div className="mb-5 flex items-center gap-3 px-4 py-3 rounded-xl border border-[#B98527]/30 bg-[#B98527]/5">
          <span className="text-[#B98527] shrink-0"><IconoClip /></span>
          <p className="text-sm text-ink flex-1">
            {stats.linkPorAprobar === 1
              ? 'Tenés 1 reserva con link de pago por aprobar. Revisá el comprobante y aprobá o rechazá el pago.'
              : `Tenés ${stats.linkPorAprobar} reservas con link de pago por aprobar. Revisá los comprobantes y aprobá o rechazá cada pago.`}
          </p>
          <button
            type="button"
            onClick={() => setFilterPago('LINK_POR_APROBAR')}
            className="text-xs font-semibold text-[#B98527] hover:underline whitespace-nowrap"
          >
            Ver solo esas
          </button>
        </div>
      )}

      {/* Search + active filters */}
      <div className="flex items-center gap-3 mb-5">
        <input
          type="text"
          placeholder="Buscar por nombre o email…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 max-w-md px-3 py-2 bg-surface-100 border border-border rounded-lg text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
        />
        {(activeFilterCount > 0 || search) && (
          <p className="text-xs text-ink-muted whitespace-nowrap">
            {filtered.length} resultado{filtered.length !== 1 ? 's' : ''}
          </p>
        )}
        {activeFilterCount > 0 && (
          <button
            onClick={() => { setFilterWs(''); setFilterEstado(''); setFilterPago(''); setFilterFecha(''); }}
            className="text-xs text-primary hover:text-primary-strong transition-colors whitespace-nowrap"
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState hasReservas={reservas.length > 0} />
      ) : (
        <div className="bg-surface-100 rounded-2xl border border-border overflow-auto shadow-sm" style={{ maxHeight: 'calc(100vh - 340px)', minHeight: '320px' }}>
          <table className="w-full text-sm min-w-[760px]">
            <thead className="sticky top-0 z-10 bg-surface-100">
              <tr className="border-b border-border">
                <th className="text-left pl-5 pr-3 py-3.5 text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                  #Reserva
                </th>
                <th className="text-left px-3 py-3.5 text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                  Participante
                </th>
                <th className="text-left px-3 py-3.5">
                  <ColumnFilter
                    label="Actividad"
                    selected={filterWs}
                    onSelect={setFilterWs}
                    options={workshops.map(w => ({ value: w.id, label: w.nombre }))}
                  />
                </th>
                <th className="text-left px-3 py-3.5 whitespace-nowrap">
                  <ColumnFilter
                    label="Fecha"
                    selected={filterFecha}
                    onSelect={setFilterFecha}
                    options={[
                      { value: 'hoy', label: 'Hoy' },
                      { value: '7dias', label: 'Últimos 7 días' },
                      { value: '30dias', label: 'Últimos 30 días' },
                      { value: '6meses', label: 'Últimos 6 meses' },
                      { value: '1anio', label: 'Último año' },
                    ]}
                  />
                </th>
                <th className="text-left px-3 py-3.5">
                  <ColumnFilter
                    label="Estado"
                    selected={filterEstado}
                    onSelect={setFilterEstado}
                    options={[
                      { value: 'CONFIRMADA', label: 'Confirmada', badge: <span className="w-2 h-2 rounded-full bg-[#10B981] inline-block" /> },
                      { value: 'PENDIENTE', label: 'Pendiente / por aprobar', badge: <span className="w-2 h-2 rounded-full bg-[#B98527] inline-block" /> },
                      { value: 'CANCELADA', label: 'Cancelada', badge: <span className="w-2 h-2 rounded-full bg-danger inline-block" /> },
                    ]}
                  />
                </th>
                <th className="text-left px-3 py-3.5">
                  <ColumnFilter
                    label="Pago"
                    selected={filterPago}
                    onSelect={setFilterPago}
                    options={[
                      { value: 'MERCADO_PAGO', label: 'Mercado Pago', badge: <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> },
                      { value: 'LINK_POR_APROBAR', label: 'Link · Por aprobar', badge: <span className="w-2 h-2 rounded-full bg-[#B98527] inline-block" /> },
                      { value: 'LINK', label: 'Link de pago · Todos', badge: <span className="w-2 h-2 rounded-full bg-ink-muted inline-block" /> },
                      { value: 'EFECTIVO_PAGADO', label: 'Efectivo · Pagado', badge: <span className="w-2 h-2 rounded-full bg-[#10B981] inline-block" /> },
                      { value: 'EFECTIVO_PENDIENTE', label: 'Efectivo · Pendiente', badge: <span className="w-2 h-2 rounded-full bg-[#B98527] inline-block" /> },
                    ]}
                  />
                </th>
                <th className="px-3 py-3.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.map((g) => {
                const r = g.primera;
                const ws = wsMap[r.workshopId];
                const code = (g.metodoPago === 'LINK' || g.metodoPago === 'MERCADO_PAGO') && r.pagoExternoId
                  ? String(r.pagoExternoId).replace(/^lk_/, '').slice(-8).toUpperCase()
                  : r.id.slice(-8).toUpperCase();
                const varios = g.cupos > 1;
                // Quién reservó: el titular de la cuenta (o el único participante).
                const titular = varios ? (r.titular || r.nombre) : r.nombre;
                const mostrarFoto = fotos[r.usuarioUid] && (varios || !(r.titular && r.titular !== r.nombre));
                return (
                  <tr
                    key={g.key}
                    className="hover:bg-surface-200/40 transition-colors group align-top"
                  >
                    <td className="pl-5 pr-3 py-3.5">
                      <span className="font-mono text-xs text-primary/80 bg-primary/5 border border-primary/10 rounded-md px-2 py-1">
                        {code}
                      </span>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-start gap-2">
                        {mostrarFoto ? (
                          <img
                            src={fotos[r.usuarioUid]}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover border border-border shrink-0 mt-0.5"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                            <span className="text-xs font-semibold text-primary">{(titular || '?')[0].toUpperCase()}</span>
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-ink text-[13px] leading-tight truncate">
                            {titular}
                            {varios && (
                              <span className="ml-1.5 align-middle font-mono text-[10px] font-medium text-primary bg-primary/10 rounded px-1.5 py-0.5">
                                {g.cupos} cupos
                              </span>
                            )}
                          </p>
                          {!varios && r.titular && r.titular !== r.nombre && (
                            <p className="text-[11px] text-ink-muted truncate">Reservó: {r.titular}</p>
                          )}
                          <p className="text-[11px] text-ink-muted truncate">{r.email}</p>
                          {r.telefono && (
                            <p className="text-[11px] text-ink-muted font-mono">{r.telefono}</p>
                          )}
                          {varios && (
                            <ul className="mt-1.5 space-y-0.5">
                              {g.filas.map(f => {
                                const cancelada = f.estado === 'CANCELADA';
                                return (
                                  <li key={f.id} className="flex items-center gap-1.5 text-[12px]">
                                    <span className="w-1 h-1 rounded-full bg-ink-muted/60 shrink-0" />
                                    <span className={cancelada ? 'line-through text-ink-muted' : 'text-ink'}>{f.nombre}</span>
                                    {cancelada && <span className="text-[10px] text-danger">cancelado</span>}
                                    {!cancelada && g.cuposActivos > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => setCancelTarget({ filas: [f], nombre: f.nombre, workshopId: r.workshopId })}
                                        title={`Cancelar solo a ${f.nombre}`}
                                        aria-label={`Cancelar solo a ${f.nombre}`}
                                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-ink-muted hover:text-danger transition-opacity p-0.5"
                                      >
                                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                                      </button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                        {bloqueados.includes(r.email?.toLowerCase()) && (
                          <span className="text-[10px] font-bold bg-danger/10 text-danger border border-danger/20 rounded px-1.5 py-0.5 mt-0.5 shrink-0 leading-tight">
                            bloqueado
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 max-w-[160px]">
                      <p className="text-ink text-[13px] truncate font-medium">{ws?.nombre ?? '—'}</p>
                      {ws && (
                        <p className="text-[11px] text-ink-muted capitalize">{ws.tipo?.toLowerCase()}</p>
                      )}
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      {(() => { const { date, time } = formatDate(g.fechaReserva); return (
                        <>
                          <p className="text-[13px] text-ink">{date}</p>
                          {time && <p className="text-[11px] text-ink-muted">{time}</p>}
                        </>
                      ); })()}
                    </td>
                    <td className="px-3 py-3.5">
                      <StateBadge estado={g.estado} canceladaPor={g.canceladaPor} metodoPago={g.metodoPago} />
                    </td>
                    <td className="px-3 py-3.5">
                      <PagoBadge
                        metodoPago={g.metodoPago}
                        estadoPago={g.estadoPago}
                        estado={g.estado}
                        canToggle={g.estado !== 'CANCELADA' && g.metodoPago !== 'MERCADO_PAGO' && g.metodoPago !== 'LINK'}
                        onVerComprobante={() => setComprobanteDe(r.id)}
                        onMarkPaid={() => handleMarkPaid(g)}
                        onMarkPending={() => handleMarkUnpaid(g)}
                        loading={markingPaid === g.key}
                      />
                    </td>
                    <td className="pl-1 pr-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5 opacity-70 group-hover:opacity-100 transition-opacity">
                        {g.estado !== 'CANCELADA' && (
                          <button
                            onClick={() => setCancelTarget({ filas: g.activas, nombre: titular, workshopId: r.workshopId })}
                            className="flex items-center gap-1 text-xs text-ink-muted hover:text-danger hover:bg-danger/5 transition-colors px-2.5 py-1.5 rounded-lg whitespace-nowrap"
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                            Cancelar
                          </button>
                        )}
                        {r.email && (
                          <button
                            onClick={() => handleBlockUser(r.email)}
                            disabled={blockingEmail === r.email}
                            title={bloqueados.includes(r.email?.toLowerCase()) ? 'Desbloquear usuario' : 'Bloquear usuario'}
                            className={`p-1.5 rounded-lg transition-colors disabled:opacity-40 ${
                              bloqueados.includes(r.email?.toLowerCase())
                                ? 'text-emerald-600 hover:bg-emerald-50'
                                : 'text-ink-muted hover:text-danger hover:bg-danger/5'
                            }`}
                          >
                            {blockingEmail === r.email ? (
                              <span className="text-xs">…</span>
                            ) : bloqueados.includes(r.email?.toLowerCase()) ? (
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>
                            ) : (
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 14 0v4"/></svg>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Cancel modal */}
      {cancelTarget && cancelReserva && (
        <CancelModal
          reserva={cancelReserva}
          filas={cancelTarget.filas}
          workshopNombre={cancelWsNombre}
          onConfirm={handleCancel}
          onClose={() => setCancelTarget(null)}
        />
      )}

      {/* Comprobante de link de pago */}
      {comprobanteReserva && (
        <ComprobanteModal
          reserva={comprobanteReserva}
          grupo={comprobanteGrupo}
          workshopNombre={wsMap[comprobanteReserva.workshopId]?.nombre ?? '—'}
          onResolver={handleResolverLink}
          onClose={() => setComprobanteDe(null)}
        />
      )}

      {/* Block/unblock modal */}
      {blockTarget && (
        <BlockModal
          email={blockTarget.email}
          isBloqueado={blockTarget.isBloqueado}
          onConfirm={confirmBlockUser}
          onClose={() => setBlockTarget(null)}
        />
      )}
    </div>
    </Layout>
  );
}
