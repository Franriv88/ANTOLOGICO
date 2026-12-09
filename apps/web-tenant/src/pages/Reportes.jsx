import { useState, useEffect, useMemo, useRef, useLayoutEffect, useCallback } from 'react';
import { useEspacio } from '../context/EspacioContext';
import * as api from '../services/api';
import Layout from '../components/Layout';
import { seguidoresDeMiEspacio } from '../dataconnect-generated';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatPesos(n) {
  if (n === 0) return '$0';
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `$${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}k`;
  return `$${n}`;
}

function formatPesosFull(n) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS', maximumFractionDigits: 0,
  }).format(n);
}

function mondayOfWeek(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun
  d.setDate(d.getDate() - ((day + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}

// Build chart data arrays ─────────────────────────────────────────────────────

function weekData(reservas, wsMap) {
  const mon = mondayOfWeek();
  const labels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  return labels.map((label, i) => {
    const start = new Date(mon); start.setDate(mon.getDate() + i);
    const end   = new Date(start); end.setDate(start.getDate() + 1);
    const value = reservas
      .filter(r => r.estadoPago === 'PAGADO' && r.estado === 'CONFIRMADA')
      .filter(r => { const d = new Date(r.fechaReserva); return d >= start && d < end; })
      .reduce((s, r) => s + (wsMap[r.workshopId]?.precio ?? 0) * (r.cantidad ?? 1), 0);
    return { label, value };
  });
}

function monthData(reservas, wsMap) {
  const year = new Date().getFullYear();
  const labels = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  return labels.map((label, m) => ({
    label,
    value: reservas
      .filter(r => r.estadoPago === 'PAGADO' && r.estado === 'CONFIRMADA')
      .filter(r => { const d = new Date(r.fechaReserva); return d.getFullYear() === year && d.getMonth() === m; })
      .reduce((s, r) => s + (wsMap[r.workshopId]?.precio ?? 0) * (r.cantidad ?? 1), 0),
  }));
}

function yearData(reservas, wsMap, startYear) {
  const currentYear = new Date().getFullYear();
  const years = [];
  for (let y = startYear; y <= currentYear + 5; y++) years.push(y);
  return years.map(y => ({
    label: String(y),
    value: reservas
      .filter(r => r.estadoPago === 'PAGADO' && r.estado === 'CONFIRMADA')
      .filter(r => new Date(r.fechaReserva).getFullYear() === y)
      .reduce((s, r) => s + (wsMap[r.workshopId]?.precio ?? 0) * (r.cantidad ?? 1), 0),
  }));
}

// Talleres pasados ────────────────────────────────────────────────────────────

const MESES_CORTOS = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

// 'AAAA-MM-DD' con la hora de inicio del taller.
function conHora(fecha, ref) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha));
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], ref.getHours(), ref.getMinutes());
}

// Momento en que termina la última clase. null = sin fecha o curso semanal sin fin.
function finDelTaller(w) {
  if (!w.fecha) return null;
  const inicio = new Date(w.fecha);
  if (isNaN(inicio)) return null;
  const duracionMs = (((w.duracionHoras ?? 0) * 60) + (w.duracionMinutos ?? 0)) * 60000;
  const sd = w.scheduleData;
  let ultima = inicio;
  if (sd?.mode === 'SPECIFIC_DATES' && Array.isArray(sd.dates) && sd.dates.length) {
    const fechas = sd.dates.map(d => conHora(d, inicio)).filter(Boolean);
    ultima = new Date(Math.max(inicio.getTime(), ...fechas.map(d => d.getTime())));
  } else if (sd?.mode === 'WEEKLY') {
    if (!sd.endDate) return null;
    ultima = conHora(sd.endDate, inicio) ?? inicio;
  }
  return new Date(ultima.getTime() + duracionMs);
}

function esPasado(w, ahora = Date.now()) {
  const fin = finDelTaller(w);
  return !!fin && fin.getTime() < ahora;
}

// Ingresos cobrados de los talleres pasados, por mes en que terminaron (últimos 12 meses).
function pastData(reservas, pastWs) {
  const hoy = new Date();
  const meses = [];
  for (let i = 11; i >= 0; i--) meses.push(new Date(hoy.getFullYear(), hoy.getMonth() - i, 1));
  return meses.map(m => {
    const ids = new Set(pastWs.filter(w => {
      const fin = finDelTaller(w);
      return fin.getFullYear() === m.getFullYear() && fin.getMonth() === m.getMonth();
    }).map(w => w.id));
    const precio = Object.fromEntries(pastWs.map(w => [w.id, w.precio ?? 0]));
    return {
      label: `${MESES_CORTOS[m.getMonth()]} ${String(m.getFullYear()).slice(2)}`,
      value: reservas
        .filter(r => ids.has(r.workshopId) && r.estadoPago === 'PAGADO' && r.estado === 'CONFIRMADA')
        .reduce((s, r) => s + (precio[r.workshopId] ?? 0) * (r.cantidad ?? 1), 0),
    };
  });
}

// KPI period filter ───────────────────────────────────────────────────────────

function filterByPeriod(reservas, period) {
  const now = new Date();
  if (period === 'week') {
    const mon = mondayOfWeek();
    const sun = new Date(mon); sun.setDate(mon.getDate() + 7);
    return reservas.filter(r => { const d = new Date(r.fechaReserva); return d >= mon && d < sun; });
  }
  if (period === 'month') {
    const year = now.getFullYear();
    return reservas.filter(r => new Date(r.fechaReserva).getFullYear() === year);
  }
  return reservas; // 'year' = all time
}

// ── BarChart ──────────────────────────────────────────────────────────────────

function BarChart({ data, accentColor = '#E85D4A' }) {
  const maxVal = Math.max(...data.map(d => d.value), 1);
  const BAR_H  = 130;

  return (
    <div className="w-full select-none">
      <div className="flex items-end gap-1.5" style={{ height: BAR_H + 24 }}>
        {data.map((d, i) => {
          const barPx = d.value > 0 ? Math.max((d.value / maxVal) * BAR_H, 3) : 0;
          return (
            <div key={i} className="flex-1 flex flex-col items-center justify-end" style={{ height: '100%' }}>
              {d.value > 0 && (
                <span className="text-[9px] font-mono text-ink-muted leading-none mb-1 whitespace-nowrap">
                  {formatPesos(d.value)}
                </span>
              )}
              <div
                className="w-full rounded-t-sm transition-all duration-300"
                style={{ height: `${barPx}px`, backgroundColor: accentColor, opacity: 0.9 }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex gap-1.5 mt-2 border-t border-border/30 pt-2">
        {data.map((d, i) => (
          <div key={i} className="flex-1 text-center">
            <span className="text-[10px] text-ink-muted truncate block">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function KpiCard({ label, value, note }) {
  return (
    <div className="bg-surface-100 border border-border rounded-xl px-5 py-5">
      <p className="text-xs text-ink-muted uppercase tracking-wide mb-2">{label}</p>
      <p className="text-2xl font-mono font-medium text-ink leading-none">{value}</p>
      {note && <p className="text-xs text-ink-muted mt-1.5">{note}</p>}
    </div>
  );
}

function OcupacionBar({ pct }) {
  const color = pct >= 60 ? '#10B981' : pct >= 20 ? '#B98527' : '#DC2626';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-surface-200 rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs font-mono w-9 text-right" style={{ color }}>{Math.round(pct)}%</span>
    </div>
  );
}

function TipoChip({ tipo }) {
  const map = { WORKSHOP: 'Workshop', TALLER: 'Taller', CLASE: 'Clase', CURSO: 'Curso', EXPERIENCIA: 'Experiencia' };
  return (
    <span className="px-1.5 py-0.5 bg-surface-200 rounded text-[10px] font-medium text-ink-muted uppercase tracking-wide">
      {map[tipo] ?? tipo}
    </span>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

// ── Main ──────────────────────────────────────────────────────────────────────

const PERIODS = [
  { id: 'week',  label: 'Esta semana',  chartLabel: 'por día' },
  { id: 'month', label: 'Este año',     chartLabel: 'por mes' },
  { id: 'year',  label: 'Histórico',    chartLabel: 'por año' },
  { id: 'past',  label: 'Pasadas',      chartLabel: 'de actividades pasadas, por mes de finalización' },
];

function PillToggle({ value, onChange, options }) {
  const containerRef = useRef(null);
  const [pill, setPill] = useState({ left: 0, width: 0 });
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const active = container.querySelector('[data-active="true"]');
    if (!active) return;
    const cRect = container.getBoundingClientRect();
    const aRect = active.getBoundingClientRect();
    setPill({ left: aRect.left - cRect.left, width: aRect.width });
    if (!ready) setReady(true);
  }, [value, ready]);

  useLayoutEffect(measure, [measure]);

  return (
    <div ref={containerRef} className="relative flex items-center gap-1 bg-surface-100 border border-border rounded-xl p-1">
      <div
        className="absolute rounded-lg bg-primary shadow-sm pointer-events-none"
        style={{
          left: pill.left,
          width: pill.width,
          top: 4,
          bottom: 4,
          transition: ready ? 'left .3s cubic-bezier(.4,.0,.2,1), width .3s cubic-bezier(.4,.0,.2,1)' : 'none',
        }}
      />
      {options.map(o => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            data-active={active || undefined}
            onClick={() => { if (o.id !== value) onChange(o.id); }}
            className={`relative z-[1] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-200 ${
              active ? 'text-white' : 'text-ink-muted hover:text-ink hover:bg-surface-200'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function Reportes() {
  const { activeEspacio } = useEspacio();
  const [workshops, setWorkshops] = useState([]);
  const [reservas,  setReservas]  = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [period,    setPeriod]    = useState('month');
  const [seguidores, setSeguidores] = useState(null);

  useEffect(() => {
    if (!activeEspacio?.id) return;
    (async () => {
      setLoading(true);
      try {
        seguidoresDeMiEspacio({ espacioId: activeEspacio.id }, { fetchPolicy: 'SERVER_ONLY' })
          .then(r => setSeguidores(r.data?.seguidores?.length ?? 0))
          .catch(() => setSeguidores(null));
        const [ws, wsCancelados, rv] = await Promise.all([
          api.workshops.list(activeEspacio.id),
          api.workshops.list(activeEspacio.id, { estado: 'CANCELADO' }),
          api.reservas.listByEspacio(activeEspacio.id),
        ]);
        const seen = new Set(ws.map(w => w.id));
        const merged = [...ws, ...wsCancelados.filter(w => !seen.has(w.id))];
        setWorkshops(merged);
        setReservas(rv);
      } finally {
        setLoading(false);
      }
    })();
  }, [activeEspacio?.id]);

  const wsMap = useMemo(
    () => Object.fromEntries(workshops.map(w => [w.id, w])),
    [workshops],
  );

  const startYear = useMemo(() => {
    const y = activeEspacio?.createdAt ? new Date(activeEspacio.createdAt).getFullYear() : new Date().getFullYear();
    return isNaN(y) ? new Date().getFullYear() : y;
  }, [activeEspacio]);

  // Talleres que ya terminaron (su última clase quedó en el pasado).
  const pastWorkshops = useMemo(
    () => workshops.filter(w => w.estado !== 'BORRADOR' && esPasado(w)),
    [workshops],
  );
  const isPastView = period === 'past';
  const scopeWorkshops = isPastView ? pastWorkshops : workshops;

  // Chart data
  const chartData = useMemo(() => {
    if (period === 'week')  return weekData(reservas, wsMap);
    if (period === 'month') return monthData(reservas, wsMap);
    if (period === 'past')  return pastData(reservas, pastWorkshops);
    return yearData(reservas, wsMap, startYear);
  }, [reservas, wsMap, period, startYear, pastWorkshops]);

  // KPI data (filtered by period)
  const periodReservas = useMemo(() => {
    if (!isPastView) return filterByPeriod(reservas, period);
    const ids = new Set(pastWorkshops.map(w => w.id));
    return reservas.filter(r => ids.has(r.workshopId));
  }, [reservas, period, isPastView, pastWorkshops]);

  const kpis = useMemo(() => {
    const pagadas     = periodReservas.filter(r => r.estadoPago === 'PAGADO' && r.estado === 'CONFIRMADA');
    const confirmadas = periodReservas.filter(r => r.estado === 'CONFIRMADA');
    const ingresos    = pagadas.reduce((s, r) => s + (wsMap[r.workshopId]?.precio ?? 0) * (r.cantidad ?? 1), 0);
    const nonBorrador = scopeWorkshops.filter(w => w.estado !== 'BORRADOR' && (!isPastView || w.estado !== 'CANCELADO'));
    const ocupacion   = nonBorrador.length > 0
      ? nonBorrador.reduce((s, w) => {
          const resReales = reservas.filter(r => r.workshopId === w.id && r.estado === 'CONFIRMADA').length;
          const esAgotadoManual = w.cuposDisponibles === 0 && resReales < (w.cuposTotales ?? 0);
          const inscritos = esAgotadoManual ? resReales : (w.cuposTotales - w.cuposDisponibles);
          return s + (inscritos / (w.cuposTotales || 1)) * 100;
        }, 0) / nonBorrador.length
      : 0;
    return {
      ingresos,
      confirmadas: confirmadas.length,
      ocupacion:   Math.round(ocupacion),
      publicados:  isPastView
        ? pastWorkshops.filter(w => w.estado !== 'CANCELADO').length
        : workshops.filter(w => w.estado === 'PUBLICADO').length,
    };
  }, [periodReservas, workshops, wsMap, reservas, scopeWorkshops, isPastView, pastWorkshops]);

  // Per-workshop table (all-time, o solo los pasados)
  const wsStats = useMemo(() => {
    const lista = scopeWorkshops
      .filter(w => w.estado !== 'BORRADOR')
      .map(w => {
        const totalRes  = reservas.filter(r => r.workshopId === w.id && r.estado === 'CONFIRMADA').length;
        const pagadas   = reservas.filter(r => r.workshopId === w.id && r.estadoPago === 'PAGADO' && r.estado === 'CONFIRMADA');
        const ingresos  = pagadas.reduce((s, r) => s + (w.precio ?? 0) * (r.cantidad ?? 1), 0);
        const agotadoManual = w.cuposDisponibles === 0 && totalRes < (w.cuposTotales ?? 0);
        const inscritos = agotadoManual ? totalRes : (w.cuposTotales ?? 0) - (w.cuposDisponibles ?? 0);
        const ocupacion = w.cuposTotales > 0 ? (inscritos / w.cuposTotales) * 100 : 0;
        return { ...w, inscritos, ocupacion, ingresos, totalRes, agotadoManual, fin: finDelTaller(w) };
      });
    return isPastView
      ? lista.sort((a, b) => b.fin - a.fin)
      : lista.sort((a, b) => b.ingresos - a.ingresos || b.inscritos - a.inscritos);
  }, [scopeWorkshops, reservas, isPastView]);

  // Top 3 (historical)
  const top3 = useMemo(() => {
    return wsStats
      .filter(w => w.totalRes > 0)
      .sort((a, b) => b.totalRes - a.totalRes)
      .slice(0, 3);
  }, [wsStats]);

  const chartPeriodLabel = PERIODS.find(p => p.id === period)?.chartLabel ?? '';

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64 text-ink-muted text-sm">Cargando reportes…</div>
      </Layout>
    );
  }

  const hasData = workshops.length > 0;

  return (
    <Layout>
    <div className="max-w-5xl mx-auto">

      {/* Header + period tabs */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-display text-2xl text-ink">Reportes</h1>
        <PillToggle value={period} onChange={setPeriod} options={PERIODS} />
      </div>

      {!hasData ? (
        <div className="text-center py-20 text-ink-muted text-sm">
          No hay actividades todavía. Crea tu primera actividad para ver métricas.
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
            <KpiCard label="Cobrado" value={formatPesosFull(kpis.ingresos)} note="Solo pagos confirmados" />
            <KpiCard label="Reservas" value={kpis.confirmadas} />
            <KpiCard label="Ocupación prom." value={`${kpis.ocupacion}%`} note={isPastView ? 'Actividades realizadas' : 'Actividades activas'} />
            <KpiCard label={isPastView ? 'Realizadas' : 'Publicadas'} value={kpis.publicados} />
            <KpiCard label="Seguidores" value={seguidores ?? '—'} note="Siguen tu espacio en la app (total)" />
          </div>

          {/* Bar chart */}
          <div className="bg-surface-100 border border-border rounded-xl p-6 mb-8">
            <p className="text-sm font-semibold text-ink mb-4">
              Ingresos cobrados {chartPeriodLabel}
            </p>
            <BarChart data={chartData} />
          </div>

          {/* Top 3 */}
          {top3.length > 0 && (
            <div className="mb-8">
              <h2 className="text-sm font-semibold text-ink mb-3">Top 3 más demandados</h2>
              <div className="grid grid-cols-3 gap-4">
                {top3.map((w, i) => (
                  <div key={w.id} className="bg-surface-100 border border-border rounded-xl p-5">
                    <span className="text-2xl block mb-3">{MEDALS[i]}</span>
                    <p className="font-medium text-ink text-sm leading-snug mb-2 line-clamp-2">{w.nombre}</p>
                    <TipoChip tipo={w.tipo} />
                    <div className="mt-4 pt-3 border-t border-border/60">
                      <p className="text-2xl font-mono font-medium text-ink leading-none">{w.totalRes}</p>
                      <p className="text-xs text-ink-muted mt-1">
                        inscripci{w.totalRes !== 1 ? 'ones' : 'ón'} confirmada{w.totalRes !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-workshop table */}
          <div>
            <h2 className="text-sm font-semibold text-ink mb-3">{isPastView ? 'Por actividad — pasadas' : 'Por actividad — histórico'}</h2>
            {isPastView && wsStats.length === 0 && (
              <div className="bg-surface-100 rounded-xl border border-border px-4 py-10 text-center text-sm text-ink-muted">
                Todavía no hay actividades que hayan terminado.
              </div>
            )}
            {wsStats.length > 0 && (
            <div className="bg-surface-100 rounded-xl border border-border overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-200/50">
                    <th className="text-left px-4 py-3 text-xs font-medium text-ink-muted uppercase tracking-wide">Actividad</th>
                    <th className="text-center px-4 py-3 text-xs font-medium text-ink-muted uppercase tracking-wide whitespace-nowrap">Cupos</th>
                    <th className="text-center px-4 py-3 text-xs font-medium text-ink-muted uppercase tracking-wide whitespace-nowrap">Reservas</th>
                    <th className="px-4 py-3 text-xs font-medium text-ink-muted uppercase tracking-wide w-36">Ocupación</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-ink-muted uppercase tracking-wide">Cobrado</th>
                  </tr>
                </thead>
                <tbody>
                  {wsStats.map((w, i) => {
                    const isLast = i === wsStats.length - 1;
                    return (
                      <tr key={w.id} className={`hover:bg-surface-200/30 transition-colors ${!isLast ? 'border-b border-border/60' : ''}`}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-ink truncate max-w-[180px]">{w.nombre}</p>
                            <TipoChip tipo={w.tipo} />
                          </div>
                          {w.estado === 'CANCELADO' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 font-medium">
                              Cancelada
                            </span>
                          ) : (
                            <span className={`text-[10px] ${w.estado === 'PUBLICADO' && !isPastView ? 'text-[#10B981]' : 'text-ink-muted'}`}>
                              {w.estado === 'PUBLICADO' && !isPastView ? 'Publicado' : 'Finalizado'}
                            </span>
                          )}
                          {isPastView && w.fin && (
                            <span className="ml-1.5 text-[10px] text-ink-muted font-mono">
                              {w.fin.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                          {w.agotadoManual && (
                            <span className="ml-1.5 inline-flex items-center gap-1 text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                              Agotado manualmente
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="font-mono text-ink">
                            {w.inscritos}<span className="text-ink-muted">/{w.cuposTotales}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-ink">
                          {w.totalRes > 0 ? w.totalRes : <span className="text-ink-muted">—</span>}
                        </td>
                        <td className="px-4 py-3"><OcupacionBar pct={w.ocupacion} /></td>
                        <td className="px-4 py-3 text-right font-mono text-ink whitespace-nowrap">
                          {w.ingresos > 0 ? formatPesosFull(w.ingresos) : <span className="text-ink-muted">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {wsStats.length > 1 && (
                  <tfoot>
                    <tr className="border-t border-border bg-surface-200/30">
                      <td className="px-4 py-3 text-xs font-semibold text-ink-muted uppercase tracking-wide">Total</td>
                      <td className="px-4 py-3 text-center font-mono text-sm text-ink">
                        {wsStats.reduce((s, w) => s + w.inscritos, 0)}
                        <span className="text-ink-muted">/{wsStats.reduce((s, w) => s + (w.cuposTotales ?? 0), 0)}</span>
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-sm text-ink">
                        {wsStats.reduce((s, w) => s + w.totalRes, 0) || <span className="text-ink-muted">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <OcupacionBar pct={wsStats.length ? wsStats.reduce((s, w) => s + w.ocupacion, 0) / wsStats.length : 0} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-ink whitespace-nowrap">
                        {wsStats.reduce((s, w) => s + w.ingresos, 0) > 0
                          ? formatPesosFull(wsStats.reduce((s, w) => s + w.ingresos, 0))
                          : <span className="text-ink-muted font-normal">—</span>}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            )}
            <p className="text-[11px] text-ink-muted mt-2 pl-1">
              * Solo se contabilizan los pagos marcados como cobrados (Mercado Pago procesado automáticamente o Efectivo y Links de Pago confirmados manualmente por vos).
            </p>
          </div>
        </>
      )}
    </div>
    </Layout>
  );
}
