import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import Swal from 'sweetalert2';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useEspacio } from '../context/EspacioContext';
import { espacios as espacioApi, reservas as reservasApi, suscripcion as suscripcionApi } from '../services/api';
import { useTrialDays } from '../hooks/useTrialDays';
import { trialInfo } from '../lib/suscripcion';
import { RUBROS, fetchRubros } from '../lib/rubros';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { SOCIAL_NETWORKS, SocialIcon, SocialIconsRow, stripPrefix, addPrefix } from '../components/SocialIcons';
import { IconAntologico } from '../components/LogoAntologico';
import FloatingSave from '../components/FloatingSave';
import { usePlanes, precioConPeriodo, proximaRenovacion, proximaRenovacionDesde, formatFechaLarga, sqlDePlan, planDeSql } from '../hooks/usePlanes';
import { listPlanes as listSqlPlanes, seguidoresDeMiEspacio } from '../dataconnect-generated';
import {
  TIPOS_TENANT, notificacionesSoportadas, permisoActual, activadoEnEsteNavegador,
  activarEnEsteNavegador, desactivarEnEsteNavegador, escucharPreferencias, guardarPreferencias,
} from '../lib/notificaciones';
import { sonarAviso } from '../lib/sonido';

// ── Helpers ───────────────────────────────────────────────────────────────────

function phoneToWaLink(phone) {
  const digits = phone.replace(/[^\d]/g, '');
  return digits ? `https://wa.me/${digits}` : '';
}

function looksLikePhone(value) {
  const v = value.trim();
  return /^[+\d][\d\s\-().]{4,}$/.test(v) && !/^https?:\/\//i.test(v);
}

function isValidColor(str) {
  if (!str?.trim()) return false;
  const s = new Option().style;
  s.color = str;
  return s.color !== '';
}

function hexToRgb(hex) {
  if (!hex?.startsWith('#')) return null;
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  if (full.length !== 6) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function contrastOnColor(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 'white';
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum > 0.55 ? 'dark' : 'light';
}

function lastDayOfCurrentMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0)
    .toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function firstDayOfNextMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 1)
    .toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });
}

// Comprime el logo del espacio. Usa WebP preservando transparencia; si el
// browser no soporta WebP (minoría), cae a PNG (que también la preserva).
// Impacto: logos típicos pasan de ~20-200KB a ~5-50KB (~70% menos).
import { compressImageToDataUrl as _compressImage } from '../lib/imageCompression';
function compressImage(file, maxPx = 480) {
  return _compressImage(file, { maxPx, quality: 0.9, keepTransparency: true });
}

function extractDominantColors(imgEl, count = 6) {
  const size = 100;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgEl, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const map = {};
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i+1], data[i+2], data[i+3]];
    if (a < 80) continue;
    const brightness = (r + g + b) / 3;
    if (brightness > 235 || brightness < 20) continue;
    const q = 20;
    const key = `${Math.round(r/q)*q},${Math.round(g/q)*q},${Math.round(b/q)*q}`;
    map[key] = (map[key] || 0) + 1;
  }
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key]) => {
      const [r, g, b] = key.split(',').map(Number);
      return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
    });
}

function contrastText(hex) {
  if (!hex?.startsWith('#') || hex.length < 7) return '#ffffff';
  const r = parseInt(hex.slice(1,3), 16);
  const g = parseInt(hex.slice(3,5), 16);
  const b = parseInt(hex.slice(5,7), 16);
  return (0.299*r + 0.587*g + 0.114*b) / 255 > 0.5 ? '#1A1611' : '#ffffff';
}

function complementaryColor(hex) {
  if (!hex?.startsWith('#') || hex.length < 7) return '#E85D4A';
  const r = parseInt(hex.slice(1,3), 16) / 255;
  const g = parseInt(hex.slice(3,5), 16) / 255;
  const b = parseInt(hex.slice(5,7), 16) / 255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b), d = max - min;
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (d !== 0) {
    s = d / (l > 0.5 ? 2 - max - min : max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  const ch = (h * 360 + 180) % 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  const hN = ch / 360;
  const toHex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return '#' + toHex(hue2rgb(hN + 1/3)) + toHex(hue2rgb(hN)) + toHex(hue2rgb(hN - 1/3));
}

const INPUT_CLS = 'w-full px-3 py-2 bg-surface-100 border border-border rounded-md text-sm text-ink focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary';
const LABEL_CLS = 'block text-xs font-medium text-ink-muted mb-1';

// ── Catalogue ─────────────────────────────────────────────────────────────────

const FONT_PAIRS = [
  { key: 'Bebas Neue|Montserrat',        display: 'Bebas Neue',        body: 'Montserrat',    desc: 'Moderno · Posters · Redes sociales',      pro: false },
  { key: 'Playfair Display|Lato',        display: 'Playfair Display',  body: 'Lato',          desc: 'Lujo · Editorial · Moda',                 pro: false },
  { key: 'Oswald|Open Sans',             display: 'Oswald',            body: 'Open Sans',     desc: 'Corporativo · UI/UX · Negocios',          pro: false },
  { key: 'Poppins|Inter',                display: 'Poppins',           body: 'Inter',         desc: 'Tech · Startups · Apps',                  pro: false },
  { key: 'DM Serif Display|Raleway',     display: 'DM Serif Display',  body: 'Raleway',       desc: 'Premium · Revistas · Lifestyle',          pro: false },
  { key: 'Anton|Roboto',                 display: 'Anton',             body: 'Roboto',        desc: 'Negrita · Deportes · Publicidades',       pro: true  },
  { key: 'League Spartan|Manrope',       display: 'League Spartan',    body: 'Manrope',       desc: 'Moderno · Minimal · Agencia',             pro: true  },
  { key: 'Righteous|Nunito',             display: 'Righteous',         body: 'Nunito',        desc: 'Creativo · Startups · Marcas amigables',  pro: true  },
  { key: 'Merriweather|Source Sans 3',   display: 'Merriweather',      body: 'Source Sans 3', desc: 'Editorial · Blogs · Noticias',            pro: true  },
  { key: 'Exo 2|Work Sans',             display: 'Exo 2',             body: 'Work Sans',     desc: 'Futurista · Tecnología · Ciencia',        pro: true  },
];

const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?' +
  'family=Bebas+Neue' +
  '&family=Montserrat:wght@400;500;600' +
  '&family=Playfair+Display:wght@400;600' +
  '&family=Lato:wght@400;700' +
  '&family=Oswald:wght@400;500;600' +
  '&family=Open+Sans:wght@400;500' +
  '&family=Poppins:wght@400;600;800' +
  '&family=Inter:wght@400;500' +
  '&family=DM+Serif+Display' +
  '&family=Raleway:wght@400;500' +
  '&family=Anton' +
  '&family=Roboto:wght@400;500' +
  '&family=League+Spartan:wght@400;700' +
  '&family=Manrope:wght@400;500' +
  '&family=Righteous' +
  '&family=Nunito:wght@400;600' +
  '&family=Merriweather:wght@400;700' +
  '&family=Source+Sans+3:wght@400;600' +
  '&family=Exo+2:wght@400;600' +
  '&family=Work+Sans:wght@400;500' +
  '&display=swap';

const SHAPES = [
  { key: 'round',   label: 'Círculo',   cls: 'rounded-full' },
  { key: 'rounded', label: 'Cuadrado',  cls: 'rounded-2xl' },
  { key: 'square',  label: 'Sin borde', cls: 'rounded-none' },
];

const COLOR_ROLES = [
  { key: 'primary',      label: 'Principal',          hint: 'Hero y encabezados de tu página' },
  { key: 'secondary',    label: 'Secundario',         hint: 'Badges, categorías, etiquetas' },
  { key: 'button',       label: 'Botones',            hint: 'Botón "Reservar" y CTAs' },
  { key: 'bg',           label: 'Fondo',              hint: 'Fondo general de tu página pública' },
  { key: 'card',         label: 'Fondo de cards',     hint: 'Color de fondo de las tarjetas de actividades' },
  { key: 'textHeading',  label: 'Fuente encabezado',  hint: 'Color de títulos y nombre del espacio' },
  { key: 'textCard',     label: 'Fuente en cards',    hint: 'Texto del nombre y descripción de actividades' },
];

const TABS = [
  { key: 'espacio',     label: 'Mi espacio' },
  { key: 'identidad',   label: 'Identidad' },
  { key: 'tyc',         label: 'Términos y condiciones' },
  { key: 'cobros',      label: 'Mis Cobros' },
  { key: 'suscripcion', label: 'Suscripción' },
  { key: 'notificaciones', label: 'Notificaciones' },
];

const MP_WORKER_URL = 'https://antologico-mp.franriv2388.workers.dev';

// ── Brand Preview ─────────────────────────────────────────────────────────────

function BrandPreview({ palette, roles, fontPair, logoData, logoShape, logoScale, espacioName, redesSociales }) {
  const primary      = isValidColor(roles.primary)      ? roles.primary      : (palette[0] || '#E85D4A');
  const secondary    = isValidColor(roles.secondary)    ? roles.secondary    : (palette[1] || '#B98527');
  const button       = isValidColor(roles.button)       ? roles.button       : primary;
  const bg           = isValidColor(roles.bg)           ? roles.bg           : '#F5F0EB';
  const card         = isValidColor(roles.card)         ? roles.card         : '#ffffff';
  const textHeading  = isValidColor(roles.textHeading)  ? roles.textHeading  : contrastText(primary);
  const textCard     = isValidColor(roles.textCard)     ? roles.textCard     : (contrastText(card) === '#ffffff' ? '#f0f0f0' : '#2B241A');

  const displayFont = fontPair ? `'${fontPair.display}', serif` : 'Georgia, serif';
  const bodyFont    = fontPair ? `'${fontPair.body}', sans-serif` : 'system-ui, sans-serif';
  const shapeCls    = SHAPES.find(s => s.key === logoShape)?.cls ?? 'rounded-2xl';

  return (
    <div className="rounded-xl overflow-hidden border border-border shadow-sm text-[13px]" style={{ backgroundColor: bg, fontFamily: bodyFont }}>
      {/* Hero */}
      <div className="px-5 py-5" style={{ backgroundColor: primary }}>
        <div className="flex items-center gap-3 mb-1">
          {logoData && (
            <div className={`w-9 h-9 overflow-hidden shrink-0 ${shapeCls}`} style={shapeCls !== 'rounded-none' ? { background: 'rgba(255,255,255,0.15)' } : {}}>
              <img src={logoData} alt="" className="w-full h-full object-contain"
                style={logoScale && logoScale !== 1 ? { transform: `scale(${logoScale})`, transformOrigin: 'center' } : undefined} />
            </div>
          )}
          <div>
            <p style={{ fontFamily: displayFont, color: textHeading }} className="font-bold text-base leading-tight">
              {espacioName || 'Mi espacio'}
            </p>
            <p style={{ color: textHeading, opacity: 0.7, fontSize: '0.7rem' }}>Clases, talleres y más</p>
          </div>
        </div>
      </div>

      {/* Workshop card */}
      <div className="p-3">
        <div className="rounded-lg shadow-sm overflow-hidden" style={{ backgroundColor: card }}>
          <div className="h-10 w-full" style={{ backgroundColor: primary, opacity: 0.65 }} />
          <div className="px-3 py-2.5">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold" style={{ backgroundColor: secondary, color: contrastText(secondary) }}>Arte</span>
              <span style={{ color: '#888', fontSize: '10px' }}>8 cupos</span>
            </div>
            <p style={{ fontFamily: displayFont, color: textCard }} className="font-bold text-sm leading-tight mb-0.5">
              Taller de acuarela
            </p>
            <p style={{ color: textCard, opacity: 0.65, fontSize: '10px' }} className="mb-1.5">
              Aprende técnicas de acuarela para principiantes.
            </p>
            <style>{`
              @keyframes preview-pulse { 0%,100%{box-shadow:0 1px 6px ${secondary}22} 50%{box-shadow:0 1px 8px ${secondary}66} }
              .preview-pulse-btn{animation:preview-pulse 3s ease-in-out infinite}
            `}</style>
            <button type="button" className="preview-pulse-btn inline-flex items-center gap-1 border rounded-md px-2 py-1 text-[10px] font-semibold mb-2"
              style={{ borderColor: secondary + '40', color: secondary }}>
              ¿Qué aprenderás? <span className="text-[8px]">▾</span>
            </button>
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold" style={{ color: textCard }}>$3.500</p>
              <button className="px-2.5 py-1 text-[11px] font-semibold rounded-md"
                style={{ backgroundColor: button, color: contrastText(button) }}>
                Reservar
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Footer RRSS */}
      {redesSociales && Object.values(redesSociales.links || {}).some(v => v?.trim()) && (
        <div className="flex items-center justify-center gap-3 py-3 px-4" style={{ backgroundColor: primary }}>
          <SocialIconsRow redesSociales={redesSociales} size={16} />
        </div>
      )}
    </div>
  );
}

// ── Modal cancelación ─────────────────────────────────────────────────────────

function CancelSubscriptionModal({ nombre, fechaActivo, loading, error, onConfirm, onClose }) {
  const activoHasta = fechaActivo ? formatFechaLarga(new Date(fechaActivo)) : lastDayOfCurrentMonth();
  const sinCobros   = fechaActivo
    ? formatFechaLarga(new Date(new Date(fechaActivo).getTime() + 86_400_000))
    : firstDayOfNextMonth();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !loading && onClose()}>
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-[2px]" />
      <div className="relative bg-surface-0 border border-border rounded-xl shadow-2xl p-6 max-w-md w-full" onClick={e => e.stopPropagation()}>
        <h3 className="font-display text-lg text-ink mb-2">¿Cancelar suscripción de <em>{nombre}</em>?</h3>
        <p className="text-sm text-ink-muted mb-1.5">Tu espacio seguirá activo hasta el <strong className="text-ink">{activoHasta}</strong>.</p>
        <p className="text-sm text-ink-muted mb-5">A partir del <strong className="text-ink">{sinCobros}</strong> no se realizarán más cobros.</p>
        {error && <p className="mb-4 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-3">
          <button onClick={onClose} disabled={loading} className="px-4 py-2 text-sm font-medium text-ink hover:bg-surface-200 rounded-md border border-border disabled:opacity-50">Volver</button>
          <button onClick={onConfirm} disabled={loading} className="px-4 py-2 text-sm font-semibold text-white bg-danger hover:bg-danger/90 rounded-md disabled:opacity-50">
            {loading ? 'Procesando…' : 'Confirmar cancelación'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal: cuándo cobrar la suscripción (durante la prueba) ──────────────────

function CuandoCobrarModal({ plan, periodo, trial, cupon, loading, error, onConfirm, onClose }) {
  const [opcion, setOpcion] = useState('fin_prueba');
  const meses  = periodo === 'trimestral' ? 3 : periodo === 'anual' ? 12 : 1;
  const montoLista = precioConPeriodo(plan, periodo) * meses;
  const monto  = cupon ? Math.round(montoLista * (1 - cupon.descuento / 100)) : montoLista;
  const cadaCuanto = periodo === 'trimestral' ? 'cada 3 meses' : periodo === 'anual' ? 'cada año' : 'cada mes';
  const dias   = trial.diasRestantes === 1 ? '1 día' : `${trial.diasRestantes} días`;
  const hoy    = new Date();
  const opciones = [
    {
      id: 'fin_prueba',
      titulo: 'Al terminar la prueba',
      detalle: <>El primer cobro será el <strong className="text-ink">{formatFechaLarga(trial.fin)}</strong>. Seguís usando los {dias} de prueba sin costo.</>,
    },
    {
      id: 'ahora',
      titulo: 'Ahora',
      detalle: <>Se cobra hoy y la suscripción se renueva {cadaCuanto} desde el <strong className="text-ink">{formatFechaLarga(hoy)}</strong>. Los días de prueba que te quedan no se suman.</>,
    },
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !loading && onClose()}>
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-[2px]" />
      <div className="relative bg-surface-0 border border-border rounded-xl shadow-2xl p-6 max-w-md w-full" onClick={e => e.stopPropagation()}>
        <h3 className="font-display text-lg text-ink mb-2">¿Cuándo querés empezar a pagar?</h3>
        <p className="text-sm text-ink-muted mb-4">
          Todavía te {trial.diasRestantes === 1 ? 'queda' : 'quedan'} <strong className="text-ink">{dias} de prueba</strong>.
          Plan <strong className="text-ink">{plan.nombre}</strong>: <span className="font-mono text-ink">${monto.toLocaleString('es-AR')}</span> {cadaCuanto}.
        </p>
        <div className="flex flex-col gap-2 mb-5" role="radiogroup">
          {opciones.map(op => (
            <button
              key={op.id}
              type="button"
              role="radio"
              aria-checked={opcion === op.id}
              onClick={() => setOpcion(op.id)}
              disabled={loading}
              className={`text-left p-3 rounded-lg border transition-colors disabled:opacity-50 ${opcion === op.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-surface-100'}`}
            >
              <span className="flex items-center gap-2 mb-0.5">
                <span className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${opcion === op.id ? 'border-primary bg-primary' : 'border-border'}`} />
                <span className="text-sm font-semibold text-ink">{op.titulo}</span>
              </span>
              <span className="block text-xs text-ink-muted leading-relaxed" style={{ paddingLeft: '1.375rem' }}>{op.detalle}</span>
            </button>
          ))}
        </div>
        {error && <p className="mb-4 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-3">
          <button onClick={onClose} disabled={loading} className="px-4 py-2 text-sm font-medium text-ink hover:bg-surface-200 rounded-md border border-border disabled:opacity-50">Volver</button>
          <button onClick={() => onConfirm(opcion === 'ahora')} disabled={loading} className="px-4 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary/90 rounded-md disabled:opacity-50">
            {loading ? 'Procesando…' : 'Continuar a Mercado Pago'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Modal: eliminar espacio (general, con aviso de reservas activas) ─────────

function EliminarEspacioModal({ espacio, reservasActivas, phase, loading, error, onContinuar, onConfirm, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !loading && onClose()}>
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" />
      <div className="relative bg-surface-0 border border-border rounded-xl shadow-2xl p-6 max-w-md w-full" onClick={e => e.stopPropagation()}>

        {phase === 'warn' ? (
          <>
            {/* Ícono de advertencia */}
            <div className="w-11 h-11 rounded-full bg-amber-100 flex items-center justify-center mb-4">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <h3 className="font-display text-lg text-ink mb-2">
              Este espacio tiene reservas activas
            </h3>
            <p className="text-sm text-ink-muted mb-1.5">
              <strong className="text-ink">{reservasActivas} {reservasActivas === 1 ? 'reserva activa' : 'reservas activas'}</strong> se perderán al eliminar el espacio <em>{espacio?.nombre}</em>.
            </p>
            <p className="text-sm text-ink-muted mb-5">
              Los usuarios con reservas confirmadas no recibirán aviso automático. Considerá cancelarlas y notificarlos antes de continuar.
            </p>
            <div className="flex justify-end gap-3">
              <button onClick={onClose} disabled={loading}
                className="px-4 py-2 text-sm font-medium text-ink hover:bg-surface-200 rounded-md border border-border disabled:opacity-50">
                Volver
              </button>
              <button onClick={onContinuar} disabled={loading}
                className="px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md disabled:opacity-50">
                Entiendo, continuar
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Ícono de eliminar */}
            <div className="w-11 h-11 rounded-full bg-danger/10 flex items-center justify-center mb-4">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                <path d="M10 11v6"/><path d="M14 11v6"/>
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </div>
            <h3 className="font-display text-lg text-ink mb-2">
              ¿Eliminar <em>{espacio?.nombre}</em>?
            </h3>
            <p className="text-sm text-ink-muted mb-5">
              Se eliminarán permanentemente todas las actividades, reservas y la configuración de este espacio.
              <strong className="text-ink block mt-1.5">Esta acción no se puede deshacer.</strong>
            </p>
            {error && <p className="mb-4 text-xs text-danger bg-danger/5 border border-danger/20 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex justify-end gap-3">
              <button onClick={onClose} disabled={loading}
                className="px-4 py-2 text-sm font-medium text-ink hover:bg-surface-200 rounded-md border border-border disabled:opacity-50">
                Cancelar
              </button>
              <button onClick={onConfirm} disabled={loading}
                className="px-4 py-2 text-sm font-semibold text-white bg-danger hover:bg-danger/90 rounded-md disabled:opacity-50">
                {loading ? 'Eliminando…' : 'Sí, eliminar espacio'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Compartir espacio ────────────────────────────────────────────────────────

const QR_HI_SIZE  = 1200; // px del QR descargado (sin contar devicePixelRatio)
const QR_PRINT_CM = 5;    // tamaño físico al imprimir o insertar en un documento

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// Inserta un chunk pHYs (píxeles por metro) después del IHDR de un PNG.
function pngWithDensity(png, ppm) {
  const IHDR_END = 8 + 25; // firma + chunk IHDR completo
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // unidad: metro
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, IHDR_END), 0);
  out.set(chunk, IHDR_END);
  out.set(png.subarray(IHDR_END), IHDR_END + chunk.length);
  return out;
}

function CompartirEspacio({ espacio, refresh }) {
  const [copied, setCopied] = useState(false);
  const [useLogo, setUseLogo] = useState(true);
  const qrRef = useRef(null);
  const qrHiRef = useRef(null);

  const [slug, setSlug]             = useState(espacio.slug ?? '');
  const [slugDraft, setSlugDraft]   = useState(espacio.slug ?? '');
  const [slugSaving, setSlugSaving] = useState(false);
  const [slugError, setSlugError]   = useState('');
  const [slugSaved, setSlugSaved]   = useState(false);
  const [slugEditing, setSlugEditing] = useState(false);

  const publicUrl = slug
    ? `https://${slug}.antologico.app`
    : `https://www.antologico.app/p/${espacio.id}`;
  const logoUrl   = espacio.logoUrl ?? null;
  const QR_SIZE   = 200;
  const LOGO_SIZE = Math.round(QR_SIZE * 0.22);

  function handleCopy() {
    navigator.clipboard.writeText(publicUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  // Descarga desde un QR oculto de alta resolución (con margen blanco para que
  // escanee bien). El PNG lleva su densidad (pHYs), así al insertarlo en un
  // documento o imprimirlo mide QR_PRINT_CM y se ve nítido.
  function handleDownload() {
    const canvas = qrHiRef.current?.querySelector('canvas');
    if (!canvas) return;
    const name = `qr-${espacio.nombre?.toLowerCase().replace(/\s+/g, '-') ?? 'espacio'}.png`;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      let out = blob;
      try {
        const ppm = Math.round(canvas.width / (QR_PRINT_CM / 100));
        out = new Blob([pngWithDensity(new Uint8Array(await blob.arrayBuffer()), ppm)], { type: 'image/png' });
      } catch { /* si falla, se descarga sin la densidad */ }
      const url = URL.createObjectURL(out);
      const link = document.createElement('a');
      link.download = name;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  async function handleSlugSave() {
    const normalized = slugDraft.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
    if (!normalized) { setSlugError('Ingresá un subdominio.'); return; }
    setSlugSaving(true); setSlugError(''); setSlugSaved(false);
    try {
      await espacioApi.updateSlug(espacio.id, normalized);
      setSlug(normalized);
      setSlugDraft(normalized);
      setSlugEditing(false);
      setSlugSaved(true);
      if (refresh) await refresh();
      setTimeout(() => setSlugSaved(false), 3000);
    } catch (err) {
      setSlugError(err.message || 'Error al guardar.');
    } finally {
      setSlugSaving(false);
    }
  }

  return (
    <div>
      <h3 className="text-sm font-semibold text-ink mb-0.5">Compartir tu espacio</h3>
      <p className="text-xs text-ink-muted mb-5">Esta es la URL pública que podés compartir con tus clientes para que vean y reserven tus actividades.</p>

      {/* Subdominio */}
      <div className="mb-5">
        <label className="block text-xs font-medium text-ink-muted mb-1.5">Subdominio personalizado</label>
        {slug && !slugEditing ? (
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center bg-surface-100 border border-border rounded-md overflow-hidden">
              <span className="px-3 py-2 text-sm font-mono text-primary font-medium">{slug}</span>
              <span className="text-sm text-ink-muted">.antologico.app</span>
            </div>
            <button type="button" onClick={() => { setSlugEditing(true); setSlugDraft(slug); }}
              className="shrink-0 px-3 py-2 text-xs font-medium border border-border rounded-md bg-surface-100 hover:bg-surface-200 transition-colors text-ink-muted">
              Editar
            </button>
            {slugSaved && <span className="text-xs text-green-600 font-medium">¡Guardado!</span>}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center bg-surface-100 border border-border rounded-md overflow-hidden focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
                <input
                  type="text"
                  value={slugDraft}
                  onChange={e => { setSlugDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setSlugError(''); }}
                  placeholder="mi-espacio"
                  className="flex-1 px-3 py-2 text-sm font-mono bg-transparent text-ink focus:outline-none"
                  autoFocus={slugEditing}
                />
                <span className="pr-3 text-sm text-ink-muted whitespace-nowrap">.antologico.app</span>
              </div>
              <button type="button" onClick={handleSlugSave} disabled={slugSaving || !slugDraft.trim()}
                className="shrink-0 px-4 py-2 text-sm font-semibold bg-primary text-white rounded-md hover:bg-primary/90 transition-colors disabled:opacity-50">
                {slugSaving ? '…' : 'Guardar'}
              </button>
              {slug && slugEditing && (
                <button type="button" onClick={() => { setSlugEditing(false); setSlugDraft(slug); setSlugError(''); }}
                  className="shrink-0 px-3 py-2 text-xs text-ink-muted border border-border rounded-md hover:bg-surface-200 transition-colors">
                  Cancelar
                </button>
              )}
            </div>
            {slugError && <p className="text-xs text-danger">{slugError}</p>}
            <p className="text-[11px] text-ink-muted">Solo letras minúsculas, números y guiones. Mínimo 3 caracteres.</p>
          </div>
        )}
      </div>

      {/* URL */}
      <div className="flex items-center gap-2 mb-6">
        <div className="flex-1 px-3 py-2 bg-surface-100 border border-border rounded-md text-sm text-ink font-mono truncate">
          {publicUrl}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 px-4 py-2 text-sm font-medium border border-border rounded-md bg-surface-100 hover:bg-surface-200 transition-colors"
        >
          {copied ? '¡Copiado!' : 'Copiar'}
        </button>
        <a
          href={publicUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 px-4 py-2 text-sm font-medium border border-border rounded-md bg-surface-100 hover:bg-surface-200 transition-colors"
        >
          Abrir →
        </a>
      </div>

      {/* QR */}
      <div className="flex items-start gap-6">
        {/* QR de descarga: oculto, alta resolución */}
        <div ref={qrHiRef} style={{ display: 'none' }} aria-hidden="true">
          <QRCodeCanvas
            value={publicUrl}
            size={QR_HI_SIZE}
            marginSize={4}
            bgColor="#ffffff"
            fgColor="#1A1611"
            level="H"
            imageSettings={logoUrl && useLogo ? {
              src:    logoUrl,
              width:  Math.round(QR_HI_SIZE * 0.22),
              height: Math.round(QR_HI_SIZE * 0.22),
              excavate: true,
            } : undefined}
          />
        </div>
        <div ref={qrRef} className="shrink-0">
          <QRCodeCanvas
            value={publicUrl}
            size={QR_SIZE}
            bgColor="#ffffff"
            fgColor="#1A1611"
            level="H"
            imageSettings={logoUrl && useLogo ? {
              src:    logoUrl,
              width:  LOGO_SIZE,
              height: LOGO_SIZE,
              excavate: true,
            } : undefined}
          />
        </div>

        <div className="flex flex-col gap-3 pt-1">
          <p className="text-xs text-ink-muted">Imprimí o compartí este QR. Tus clientes llegan directo a tu página de actividades.</p>

          {logoUrl && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useLogo}
                onChange={e => setUseLogo(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span className="text-xs text-ink">Mostrar logo en el centro</span>
            </label>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="self-start px-4 py-2 text-sm font-medium bg-primary text-white rounded-md hover:bg-primary-strong transition-colors"
          >
            Descargar QR
          </button>

          {!logoUrl && (
            <p className="text-xs text-ink-muted">
              Subí tu logo en la pestaña <strong>Identidad</strong> para centrarlo en el QR.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Tab: Mi espacio ───────────────────────────────────────────────────────────

const EMPTY_DIR = { barrio: '', calle: '', altura: '', piso: '', apto: '' };

function normalize(s) { return (s ?? '').toLowerCase().trim().replace(/\s+/g, ' '); }

// ── Redes Sociales ────────────────────────────────────────────────────────────

function RedesSocialesSection({ espacio, livePalette, links, setLinks, style, setStyle, minimalColor, setMinimalColor, visible, setVisible }) {
  // Preferir la paleta live (estado del formulario) sobre la guardada en DB
  const palette = (() => {
    if (livePalette && livePalette.length > 0) return livePalette.filter(c => isValidColor(c));
    const bc = espacio.brandColors;
    if (!bc) return [];
    const arr = Array.isArray(bc) ? bc : (bc.palette ?? []);
    return arr.filter(c => isValidColor(c));
  })();

  // Si el color minimal no está elegido, usamos el primero de la paleta o primary
  const effectiveMinimalColor = minimalColor || palette[0] || '#E85D4A';

  const iconColor = (net) => style === 'brand' ? net.color : effectiveMinimalColor;

  return (
    <div className="border-t border-border pt-6">
      <h3 className="text-sm font-semibold text-ink mb-0.5">Redes Sociales</h3>
      <p className="text-xs text-ink-muted mb-5">Aparecen en el footer de tu página pública. Marcá las que querés mostrar (deben tener URL).</p>

      {/* Selector de estilo */}
      <div className="flex gap-2 mb-5">
        {[
          { v: 'brand',   label: 'Colores de la red' },
          { v: 'minimal', label: 'Minimalista'       },
        ].map(({ v, label }) => (
          <button
            key={v} type="button"
            onClick={() => setStyle(v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              style === v
                ? 'border-primary bg-primary/8 text-primary'
                : 'border-border text-ink-muted hover:border-primary/40 bg-surface-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Picker de color para modo minimal */}
      {style === 'minimal' && (
        <div className="mb-5">
          <p className="text-xs text-ink-muted mb-2">Color de los íconos</p>
          {palette.length > 0 ? (
            <div className="flex flex-wrap gap-2 items-center">
              {palette.map((c, i) => (
                <button
                  key={i} type="button"
                  onClick={() => setMinimalColor(c)}
                  title={c}
                  className="w-7 h-7 rounded-md border-2 transition-all"
                  style={{
                    backgroundColor: c,
                    borderColor: effectiveMinimalColor === c ? '#1A1611' : 'transparent',
                    transform: effectiveMinimalColor === c ? 'scale(1.15)' : 'none',
                  }}
                />
              ))}
              <span className="text-xs font-mono text-ink-muted ml-1">{effectiveMinimalColor}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={effectiveMinimalColor}
                onChange={e => setMinimalColor(e.target.value)}
                className="w-8 h-8 rounded cursor-pointer border border-border"
              />
              <span className="text-xs text-ink-muted">
                Definí tu paleta en <strong>Identidad</strong> para elegir desde ahí.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Inputs por red social */}
      <div className="flex flex-col gap-3 mb-5">
        {SOCIAL_NETWORKS.map(net => {
          const fullVal = links[net.key] ?? '';
          const username = stripPrefix(net.key, fullVal);
          return (
            <div key={net.key} className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={visible[net.key] !== false}
                onChange={e => setVisible(p => ({ ...p, [net.key]: e.target.checked }))}
                className="w-4 h-4 accent-primary cursor-pointer shrink-0"
                title="Mostrar en footer"
              />
              <div className="w-7 flex justify-center shrink-0">
                <SocialIcon id={net.key} color={iconColor(net)} size={20} />
              </div>
              <div className="flex-1 flex items-stretch border border-border rounded-md overflow-hidden focus-within:border-primary focus-within:ring-1 focus-within:ring-primary bg-surface-100">
                <span className="flex items-center px-2.5 text-xs text-ink-muted bg-surface-200 border-r border-border select-none whitespace-nowrap font-mono">
                  {net.prefix}
                </span>
                <input
                  type="text"
                  value={username}
                  onChange={e => {
                    const v = e.target.value;
                    setLinks(p => ({ ...p, [net.key]: v ? addPrefix(net.key, v) : '' }));
                  }}
                  placeholder={net.placeholder}
                  className="flex-1 px-2.5 py-1.5 bg-transparent text-xs text-ink focus:outline-none min-w-0"
                />
              </div>
            </div>
          );
        })}
      </div>

    </div>
  );
}

function TabEspacio({ espacio, refresh }) {
  const [nombre, setNombre]                = useState(espacio.nombre ?? '');
  const [selectedRubro, setSelectedRubro]  = useState(espacio.rubroPersonalizado ?? '');
  const [saving, setSaving]                = useState(false);
  const [saved, setSaved]                  = useState(false);
  const [error, setError]                  = useState('');
  const [rubros, setRubros]                = useState(RUBROS);

  useEffect(() => { fetchRubros().then(setRubros); }, []);

  // Sincronizar campos locales si el espacio del contexto se actualiza después del mount
  useEffect(() => {
    setNombre(espacio.nombre ?? '');
    setSelectedRubro(espacio.rubroPersonalizado ?? '');
  }, [espacio.id, espacio.nombre, espacio.rubroPersonalizado]);

  // ── Eliminar espacio ─────────────────────────────────────────────────────────
  const [delPhase,    setDelPhase]    = useState(null); // null | 'warn' | 'confirm'
  const [delReservas, setDelReservas] = useState(0);
  const [delLoading,  setDelLoading]  = useState(false);
  const [delError,    setDelError]    = useState('');

  async function handleOpenDelete() {
    setDelError(''); setDelLoading(true);
    try {
      const todas = await reservasApi.listByEspacio(espacio.id);
      const activas = todas.filter(r => r.estado !== 'CANCELADA').length;
      setDelReservas(activas);
      setDelPhase(activas > 0 ? 'warn' : 'confirm');
    } catch { setDelPhase('confirm'); }
    finally { setDelLoading(false); }
  }

  async function handleConfirmDelete() {
    setDelLoading(true); setDelError('');
    try {
      await espacioApi.eliminar(espacio.id);
      await refresh();
    } catch (e) { setDelError(e.message || 'Ocurrió un error.'); setDelLoading(false); }
  }

  // ── Direcciones ──────────────────────────────────────────────────────────────
  const [direcciones, setDirecciones] = useState(espacio.direcciones ?? []);
  const [showAddDir,  setShowAddDir]  = useState(false);
  const [newDir,      setNewDir]      = useState(EMPTY_DIR);
  const [dirError,    setDirError]    = useState('');
  const [dirSaving,   setDirSaving]   = useState(false);
  // Paso 2: asignar nombre
  const [pendingDir,  setPendingDir]  = useState(null); // dirección validada esperando nombre
  const [dirNombre,   setDirNombre]   = useState('');

  async function handleSave(e) {
    e.preventDefault();
    if (!nombre.trim()) { setError('El nombre es requerido.'); return; }
    setSaving(true); setError(''); setSaved(false);
    try {
      await espacioApi.update(espacio.id, {
        nombre: nombre.trim(),
        rubroId: null,
        rubroPersonalizado: selectedRubro || null,
      });
      await refresh();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e.message || 'Error al guardar.');
    } finally {
      setSaving(false);
    }
  }

  function setDir(field, val) { setNewDir(p => ({ ...p, [field]: val })); setDirError(''); }

  async function handleValidateDir() {
    const { barrio, calle, altura } = newDir;
    if (!barrio.trim() || !calle.trim() || !altura.trim()) {
      setDirError('Barrio, calle y altura son obligatorios');
      return;
    }
    const isDuplicate = direcciones.some(d =>
      normalize(d.barrio) === normalize(barrio) &&
      normalize(d.calle)  === normalize(calle)  &&
      normalize(d.altura) === normalize(altura)
    );
    if (isDuplicate) {
      await Swal.fire({
        toast: true, position: 'center', icon: 'warning',
        title: 'Esta dirección ya fue registrada',
        timer: 2500, showConfirmButton: false, width: '22rem',
      });
      return;
    }
    // Pasa al paso 2: pedir nombre
    setPendingDir({ ...newDir });
    setDirNombre(`Dirección ${direcciones.length + 1}`);
  }

  async function handleConfirmDir() {
    const entry = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
      nombre: dirNombre.trim() || `Dirección ${direcciones.length + 1}`,
      barrio: pendingDir.barrio.trim(), calle: pendingDir.calle.trim(), altura: pendingDir.altura.trim(),
      piso: pendingDir.piso.trim(), apto: pendingDir.apto.trim(),
    };
    const updated = [...direcciones, entry];
    setDirSaving(true);
    try {
      await espacioApi.updateDirecciones(espacio.id, updated);
      setDirecciones(updated);
      setNewDir(EMPTY_DIR);
      setPendingDir(null);
      setDirNombre('');
      setShowAddDir(false);
      await refresh();
    } catch(e) {
      setDirError(e.message || 'Error al guardar la dirección.');
    } finally { setDirSaving(false); }
  }

  function cancelAddDir() {
    setShowAddDir(false); setNewDir(EMPTY_DIR);
    setPendingDir(null); setDirNombre(''); setDirError('');
  }

  async function handleRemoveDir(id) {
    const updated = direcciones.filter(d => d.id !== id);
    setDirecciones(updated);
    await espacioApi.updateDirecciones(espacio.id, updated);
    await refresh();
  }

  return (
    <div className="flex flex-col gap-8 max-w-3xl">
      {/* ── Fila superior: QR + Datos ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-start">
        {/* Columna izquierda: Datos del espacio */}
        <form id="form-espacio" onSubmit={handleSave} className="flex flex-col gap-5">
          <div>
            <h3 className="text-sm font-semibold text-ink mb-3">Datos del espacio</h3>
            <label className={LABEL_CLS}>Nombre del espacio *</label>
            <input type="text" value={nombre} onChange={e => setNombre(e.target.value)} className={INPUT_CLS} placeholder="Ej: Estudio Coral" />
          </div>
          <div>
            <label className={LABEL_CLS}>Rubro</label>
            <select value={selectedRubro} onChange={e => setSelectedRubro(e.target.value)} className={INPUT_CLS}>
              <option value="">Seleccioná un rubro…</option>
              {rubros.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          {error && <p className="text-xs text-danger">{error}</p>}
        </form>

        {/* Columna derecha: Compartir */}
        <CompartirEspacio espacio={espacio} refresh={refresh} />
      </div>
      <FloatingSave saving={saving} saved={saved} type="submit" form="form-espacio" label="Guardar cambios" />

      {/* ── Direcciones ── */}
      <div>
        <div className="border-t border-border pt-6">
          <h3 className="text-sm font-semibold text-ink mb-1">Direcciones</h3>
          <p className="text-xs text-ink-muted mb-4">Agregá las ubicaciones donde se realizan tus actividades.</p>

          {/* Lista de direcciones guardadas */}
          {direcciones.length > 0 && (
            <div className="flex flex-col gap-2 mb-4">
              {direcciones.map(d => (
                <div key={d.id} className="flex items-start justify-between gap-3 bg-surface-1 border border-border rounded-lg px-4 py-3">
                  <div>
                    <p className="text-xs font-semibold text-ink">{d.nombre}</p>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {d.calle} {d.altura}{d.piso ? `, Piso ${d.piso}` : ''}{d.apto ? `, Apto ${d.apto}` : ''} — {d.barrio}
                    </p>
                  </div>
                  <button type="button" onClick={() => handleRemoveDir(d.id)}
                    className="text-ink-muted hover:text-danger transition-colors shrink-0 mt-0.5">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Formulario de nueva dirección */}
          {showAddDir ? (
            pendingDir ? (
              /* ── Paso 2: nombre identificador ── */
              <div className="border border-border rounded-xl p-4 flex flex-col gap-3 bg-surface-1">
                <div className="flex items-start gap-2 bg-[#F0EAE0] rounded-lg px-3 py-2.5">
                  <svg width="13" height="13" className="mt-0.5 shrink-0 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
                  </svg>
                  <p className="text-xs text-ink-muted">
                    {pendingDir.calle} {pendingDir.altura}{pendingDir.piso ? `, Piso ${pendingDir.piso}` : ''}{pendingDir.apto ? `, Apto ${pendingDir.apto}` : ''} — {pendingDir.barrio}
                  </p>
                </div>
                <div>
                  <label className={LABEL_CLS}>Usá un identificador para recordar esta dirección</label>
                  <input
                    type="text"
                    autoFocus
                    value={dirNombre}
                    onChange={e => setDirNombre(e.target.value)}
                    placeholder="Ej: Salón principal, Sede Norte, Estudio 2…"
                    className={INPUT_CLS}
                  />
                </div>
                {dirError && <p className="text-xs text-danger">{dirError}</p>}
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={handleConfirmDir} disabled={dirSaving}
                    className="px-4 py-2 bg-primary text-white rounded-md text-sm font-semibold hover:bg-primary-strong transition-colors disabled:opacity-50">
                    {dirSaving ? 'Guardando…' : 'Confirmar y guardar'}
                  </button>
                  <button type="button" onClick={cancelAddDir}
                    className="px-4 py-2 border border-border text-ink-muted rounded-md text-sm hover:text-ink transition-colors">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              /* ── Paso 1: datos de la dirección ── */
              <div className="border border-border rounded-xl p-4 flex flex-col gap-3 bg-surface-1">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Barrio *</label>
                    <input type="text" autoFocus value={newDir.barrio} onChange={e => setDir('barrio', e.target.value)}
                      placeholder="Palermo" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Calle *</label>
                    <input type="text" value={newDir.calle} onChange={e => setDir('calle', e.target.value)}
                      placeholder="Thames" className={INPUT_CLS} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Altura *</label>
                    <input type="text" value={newDir.altura} onChange={e => setDir('altura', e.target.value)}
                      placeholder="1234" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Piso</label>
                    <input type="text" value={newDir.piso} onChange={e => setDir('piso', e.target.value)}
                      placeholder="3" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Apto</label>
                    <input type="text" value={newDir.apto} onChange={e => setDir('apto', e.target.value)}
                      placeholder="B" className={INPUT_CLS} />
                  </div>
                </div>
                {dirError && <p className="text-xs text-danger">{dirError}</p>}
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={handleValidateDir}
                    className="px-4 py-2 bg-primary text-white rounded-md text-sm font-semibold hover:bg-primary-strong transition-colors">
                    Guardar Dirección
                  </button>
                  <button type="button" onClick={cancelAddDir}
                    className="px-4 py-2 border border-border text-ink-muted rounded-md text-sm hover:text-ink transition-colors">
                    Cancelar
                  </button>
                </div>
              </div>
            )
          ) : (
            <button type="button" onClick={() => setShowAddDir(true)}
              className="flex items-center gap-2 text-sm text-primary font-semibold hover:text-primary-strong transition-colors">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              Agregar Dirección
            </button>
          )}
        </div>
      </div>

      {/* ── Zona de peligro ── */}
      <div className="border border-danger/20 rounded-xl p-5 bg-danger/[0.03]">
        <h3 className="text-sm font-semibold text-danger mb-1">Zona de peligro</h3>
        <p className="text-xs text-ink-muted mb-4">
          Al eliminar este espacio se borrarán permanentemente todas sus actividades, reservas y configuración.
          Esta acción no se puede deshacer.
        </p>
        <button
          type="button"
          onClick={handleOpenDelete}
          disabled={delLoading}
          className="px-4 py-2 text-sm font-semibold text-danger border border-danger/30 rounded-lg hover:bg-danger hover:text-white transition-colors disabled:opacity-40"
        >
          {delLoading ? 'Verificando…' : 'Eliminar espacio'}
        </button>
      </div>

      {/* Modal eliminación */}
      {delPhase && (
        <EliminarEspacioModal
          espacio={espacio}
          reservasActivas={delReservas}
          phase={delPhase}
          loading={delLoading}
          error={delError}
          onContinuar={() => setDelPhase('confirm')}
          onConfirm={handleConfirmDelete}
          onClose={() => { setDelPhase(null); setDelError(''); }}
        />
      )}

    </div>
  );
}

// ── Tab: Identidad ────────────────────────────────────────────────────────────

function TabIdentidad({ espacio, refresh }) {
  const planes     = usePlanes();
  const planNombre = (espacio.plan?.nombre ?? '').trim();
  const planFromFirestore = planDeSql(espacio.plan, planes);
  const tipografiasDesbloqueadas = planFromFirestore
    ? planFromFirestore.capabilities?.tipografiasPremium === true
    : planNombre.toLowerCase() === 'estudio';

  const parseRedes = () => {
    const rs = espacio.redesSociales;
    const base = !rs
      ? { style: 'brand', minimalColor: '', links: {}, visible: {} }
      : { style: rs.style ?? 'brand', minimalColor: rs.minimalColor ?? '', links: rs.links ?? {}, visible: rs.visible ?? {} };
    // Auto-populate WhatsApp from espacio.telefono if the field is empty
    if (!base.links.whatsapp && espacio.telefono) {
      base.links = { ...base.links, whatsapp: phoneToWaLink(espacio.telefono) };
    }
    return base;
  };
  const initRedes = parseRedes();
  const [redesLinks,        setRedesLinks]        = useState(initRedes.links);
  const [redesStyle,        setRedesStyle]        = useState(initRedes.style);
  const [redesMinimalColor, setRedesMinimalColor] = useState(initRedes.minimalColor);
  const [redesVisible,      setRedesVisible]      = useState(initRedes.visible);

  const parseBrandColors = () => {
    const raw = espacio.brandColors;
    const emptyRoles = { primary: '', secondary: '', button: '', bg: '', card: '', textHeading: '', textCard: '' };
    if (!raw) return { palette: ['#E85D4A'], roles: emptyRoles };
    if (Array.isArray(raw)) return { palette: raw, roles: emptyRoles };
    return {
      palette: raw.palette ?? ['#E85D4A'],
      roles:   { ...emptyRoles, ...(raw.roles ?? {}) },
    };
  };

  const parsed = parseBrandColors();

  // Logo
  const [logoData,     setLogoData]     = useState(espacio.logoUrl   ?? '');
  const [logoShape,    setLogoShape]    = useState(espacio.logoShape  ?? 'rounded');
  const [logoScale,    setLogoScale]    = useState(espacio.logoScale  ?? 1);
  const [logoPosition, setLogoPosition] = useState(espacio.logoPosition ?? { x: 50, y: 50 });
  const [removingBg,   setRemovingBg]   = useState(false);
  const [bgError,      setBgError]     = useState('');
  const logoInputRef     = useRef(null);
  const logoImgRef       = useRef(null);
  const logoDragRef      = useRef(null);
  const addColorInputRef = useRef(null);

  function onLogoPointerDown(e) {
    if (logoScale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    logoDragRef.current = { startX: e.clientX, startY: e.clientY, startPosX: logoPosition.x, startPosY: logoPosition.y };
  }
  function onLogoPointerMove(e) {
    if (!logoDragRef.current) return;
    const { startX, startY, startPosX, startPosY } = logoDragRef.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, startPosX - (e.clientX - startX) / rect.width * 100));
    const y = Math.max(0, Math.min(100, startPosY - (e.clientY - startY) / rect.height * 100));
    setLogoPosition({ x, y });
  }
  function onLogoPointerUp() { logoDragRef.current = null; }

  // Palette
  const [colors,    setColors]    = useState(parsed.palette);
  const [hoveredChip, setHoveredChip] = useState(null);
  const swatchRefs = useRef({});

  // Roles
  const [roles, setRoles] = useState(parsed.roles);

  // Font pair
  const [fontPair, setFontPair] = useState(() =>
    FONT_PAIRS.find(p => p.key === espacio.brandFont) ?? null
  );

  // Save state
  const [saving, setSaving] = useState(false);
  const [saved,  setSaved]  = useState(false);
  const [error,  setError]  = useState('');

  const validPalette = colors.filter(c => isValidColor(c));

  // Inject Google Fonts once
  useEffect(() => {
    if (document.querySelector('#gf-identidad')) return;
    const link = document.createElement('link');
    link.id  = 'gf-identidad';
    link.rel = 'stylesheet';
    link.href = GOOGLE_FONTS_URL;
    document.head.appendChild(link);
  }, []);

  // ── Logo ──────────────────────────────────────────────────────────────────
  const extractOnLoad = useRef(false);

  function triggerExtract() {
    const img = logoImgRef.current;
    if (!img) return;
    const extracted = extractDominantColors(img, 6);
    if (extracted.length) setColors(extracted);
  }

  async function handleLogoFile(file) {
    if (!file?.type.startsWith('image/')) return;
    extractOnLoad.current = true;
    setLogoData(await compressImage(file, 480));
    setLogoPosition({ x: 50, y: 50 });
    setBgError('');
  }

  async function handleRemoveBg() {
    if (!logoData) return;
    setRemovingBg(true); setBgError('');
    try {
      const { removeBackground } = await import('@imgly/background-removal');
      const blob   = await (await fetch(logoData)).blob();
      const result = await removeBackground(blob);
      const base64 = await new Promise(res => {
        const reader = new FileReader();
        reader.onload = e => res(e.target.result);
        reader.readAsDataURL(result);
      });
      extractOnLoad.current = true;
      setLogoData(base64);
    } catch (e) {
      setBgError('No se pudo quitar el fondo. Probá con otra imagen.');
      console.error(e);
    } finally {
      setRemovingBg(false);
    }
  }

  // ── Colors ────────────────────────────────────────────────────────────────
  const addColorRef = useCallback((el) => {
    addColorInputRef.current = el;
    if (!el) return;
    el.addEventListener('change', (e) => {
      setColors(p => p.length < 8 ? [...p, e.target.value] : p);
    });
  }, []);

  function addColor()       { if (colors.length < 8) addColorInputRef.current?.click(); }
  function removeColor(i)   { setColors(p => p.filter((_, idx) => idx !== i)); }
  function updateColor(i,v) { setColors(p => p.map((c, idx) => idx === i ? v : c)); }


  // ── Save ──────────────────────────────────────────────────────────────────
  async function handleSave(e) {
    e?.preventDefault();
    setSaving(true); setError(''); setSaved(false);
    const validColors = colors.filter(c => isValidColor(c));
    try {
      await espacioApi.updateIdentidad(espacio.id, {
        logoUrl:      logoData || null,
        logoShape,
        logoScale,
        logoPosition: logoData ? logoPosition : null,
        brandColors: { palette: validColors, roles },
        brandFont:   fontPair?.key ?? null,
      });
      const cleanLinks = Object.fromEntries(
        Object.entries(redesLinks).filter(([, v]) => v?.trim())
      );
      const effectiveMinColor = redesMinimalColor || validColors[0] || '#E85D4A';
      await espacioApi.updateRedes(espacio.id, {
        style: redesStyle,
        minimalColor: redesStyle === 'minimal' ? effectiveMinColor : null,
        links: cleanLinks,
        visible: redesVisible,
      });
      await refresh();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err.message || 'Error al guardar.');
    } finally {
      setSaving(false);
    }
  }

  const shapeCls       = SHAPES.find(s => s.key === logoShape)?.cls ?? 'rounded-2xl';
  const effectivePrimary  = isValidColor(roles.primary) ? roles.primary : validPalette[0] ?? '#E85D4A';
  const selectedFontColor = complementaryColor(effectivePrimary);

  return (
    <>
    <form onSubmit={handleSave} className="flex flex-col gap-6" id="form-identidad">
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-8 items-start">

        {/* ── Left: config ────────────────────────────────────────────── */}
        <div className="flex flex-col gap-7 max-w-lg">

          {/* Logo */}
          <section className="flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-semibold text-ink mb-0.5">Logo</h3>
              <p className="text-xs text-ink-muted">Se comprime automáticamente al subir.</p>
            </div>
            <div className="flex items-start gap-5">
              <div
                className={`w-24 h-24 flex items-center justify-center overflow-hidden shrink-0 transition-colors ${shapeCls} ${
                  logoShape === 'square' && logoData
                    ? 'bg-transparent'
                    : 'bg-surface-200 border-2 border-dashed border-border hover:border-primary/50'
                } ${logoData && logoScale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                onClick={!logoData ? () => logoInputRef.current?.click() : undefined}
                onPointerDown={logoData ? onLogoPointerDown : undefined}
                onPointerMove={logoData ? onLogoPointerMove : undefined}
                onPointerUp={logoData ? onLogoPointerUp : undefined}
              >
                {logoData
                  ? <img ref={logoImgRef} src={logoData} alt="Logo" crossOrigin="anonymous"
                      className={`w-full h-full select-none ${logoScale > 1 ? 'object-cover pointer-events-none' : 'object-contain'}`}
                      style={logoScale > 1
                        ? { objectPosition: `${logoPosition.x}% ${logoPosition.y}%`, transform: `scale(${logoScale})`, transformOrigin: `${logoPosition.x}% ${logoPosition.y}%`, transition: 'transform 0.1s' }
                        : { transform: `scale(${logoScale})`, transformOrigin: 'center', transition: 'transform 0.1s' }
                      }
                      onLoad={() => { if (extractOnLoad.current) { extractOnLoad.current = false; triggerExtract(); } }} />
                  : <span className="font-display text-3xl text-ink-muted/40 select-none">A</span>}
              </div>
              <div className="flex flex-col gap-2 flex-1">
                <div>
                  <p className="text-xs text-ink-muted mb-1.5">Marco</p>
                  <div className="flex gap-2">
                    {SHAPES.map(s => (
                      <button key={s.key} type="button" onClick={() => setLogoShape(s.key)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${logoShape === s.key ? 'border-primary bg-primary/5 text-primary' : 'border-border text-ink-muted hover:border-primary/40 bg-surface-100'}`}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                {logoData && (
                  <div>
                    <p className="text-xs text-ink-muted mb-1.5">Tamaño <span className="font-mono text-ink ml-1">{Math.round(logoScale * 100)}%</span></p>
                    <input
                      type="range" min="0.4" max="2" step="0.05"
                      value={logoScale}
                      onChange={e => setLogoScale(parseFloat(e.target.value))}
                      className="w-full accent-primary"
                    />
                  </div>
                )}
                <div className="flex flex-wrap gap-2 mt-1">
                  <button type="button" onClick={() => logoInputRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-medium border border-border rounded-md bg-surface-100 text-ink hover:bg-surface-200 transition-colors">
                    {logoData ? 'Cambiar' : 'Subir logo'}
                  </button>
                  {logoData && !removingBg && (
                    <button type="button" onClick={handleRemoveBg}
                      className="px-3 py-1.5 text-xs font-medium border border-border rounded-md bg-surface-100 text-ink hover:bg-surface-200 transition-colors">
                      ✨ Quitar fondo
                    </button>
                  )}
                  {removingBg && (
                    <span className="px-3 py-1.5 text-xs text-ink-muted border border-border rounded-md bg-surface-100 flex items-center gap-1.5">
                      <span className="inline-block w-3 h-3 border-2 border-ink-muted/30 border-t-ink-muted rounded-full animate-spin" />
                      Procesando IA…
                    </span>
                  )}
                  {logoData && (
                    <button type="button" onClick={() => { setLogoData(''); setBgError(''); }}
                      className="px-3 py-1.5 text-xs font-medium border border-danger/30 rounded-md bg-surface-100 text-danger hover:bg-danger/5 transition-colors">
                      Quitar logo
                    </button>
                  )}
                </div>
                {bgError && <p className="text-xs text-danger">{bgError}</p>}
              </div>
            </div>
            <input ref={logoInputRef} type="file" accept="image/*" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleLogoFile(f); e.target.value = ''; }} />
          </section>

          {/* Paleta de marca */}
          <section className="flex flex-col gap-3">
            <div className="flex items-end justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink mb-0.5">Paleta de marca</h3>
                <p className="text-xs text-ink-muted">Aparecen primero al elegir color de encabezado de actividades.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
              {colors.map((color, i) => {
                const valid   = isValidColor(color) ? color : '#cccccc';
                const rgb     = hexToRgb(valid);
                const on      = contrastOnColor(valid);
                const text    = on === 'dark' ? 'rgba(26,22,17,0.95)' : 'rgba(255,255,255,0.95)';
                const muted   = on === 'dark' ? 'rgba(26,22,17,0.50)' : 'rgba(255,255,255,0.55)';
                const btnBg   = on === 'dark' ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.18)';
                return (
                  <div key={i} className="relative rounded-xl overflow-hidden" style={{ backgroundColor: valid }}>
                    {colors.length > 1 && (
                      <button type="button" onClick={() => removeColor(i)}
                        className="absolute top-1.5 right-1.5 w-5 h-5 flex items-center justify-center rounded-full transition-colors"
                        style={{ backgroundColor: btnBg }}
                        title="Eliminar">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke={text} strokeWidth="3" strokeLinecap="round">
                          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                      </button>
                    )}
                    <button type="button" onClick={() => swatchRefs.current[i]?.click()}
                      className="w-full p-3 pt-4 text-left">
                      <p className="text-[10px] font-semibold uppercase tracking-widest mb-0.5" style={{ color: muted }}>HEX</p>
                      <p className="text-sm font-mono font-bold mb-2.5 leading-none" style={{ color: text }}>{valid}</p>
                      <p className="text-[10px] font-semibold uppercase tracking-widest mb-0.5" style={{ color: muted }}>CSS</p>
                      <p className="text-xs font-mono leading-tight" style={{ color: text }}>
                        {rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : '—'}
                      </p>
                    </button>
                    <input ref={el => swatchRefs.current[i] = el} type="color"
                      value={valid} onChange={e => updateColor(i, e.target.value)} className="sr-only" />
                  </div>
                );
              })}
              {colors.length < 8 && (
                <>
                  <input
                    ref={addColorRef}
                    type="color"
                    defaultValue="#E85D4A"
                    className="sr-only"
                  />
                  <button type="button" onClick={addColor}
                    className="rounded-xl border-2 border-dashed border-border text-ink-muted hover:border-primary/40 hover:text-primary transition-colors flex flex-col items-center justify-center gap-1 min-h-[100px]">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                    </svg>
                    <span className="text-[11px] font-medium">Agregar</span>
                  </button>
                </>
              )}
            </div>
          </section>

          {/* Roles de color */}
          {validPalette.length > 0 && (
            <section className="flex flex-col gap-3">
              <div>
                <h3 className="text-sm font-semibold text-ink mb-0.5">Roles de color</h3>
                <p className="text-xs text-ink-muted">¿Qué hace cada color de tu paleta? Asignalo a cada función.</p>
              </div>
              <div className="flex flex-col divide-y divide-border border border-border rounded-xl overflow-hidden bg-surface-100">
                {COLOR_ROLES.map((role) => (
                  <div key={role.key} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-[7.5rem] shrink-0 text-xs font-medium text-ink" title={role.hint}>{role.label}</span>
                    <div className="flex items-center gap-1.5 flex-1 flex-wrap">
                      {validPalette.map((c, i) => {
                        const chipId   = `${role.key}-${i}`;
                        const selected = roles[role.key] === c;
                        const hovered  = hoveredChip === chipId && !selected;
                        return (
                          <button key={i} type="button"
                            onClick={() => setRoles(r => ({ ...r, [role.key]: c }))}
                            title={c}
                            className="w-6 h-6 rounded-full border-2 transition-all"
                            style={{
                              backgroundColor: c,
                              borderColor: selected ? '#1A1611' : 'rgba(0,0,0,0.18)',
                              transform: selected ? 'scale(1.18)' : hovered ? 'scale(1.12)' : 'scale(1)',
                              boxShadow: selected ? '0 0 0 2px rgba(0,0,0,0.12)' : 'none',
                            }}
                            onMouseEnter={() => { if (!selected) setHoveredChip(chipId); }}
                            onMouseLeave={() => setHoveredChip(null)}
                          />
                        );
                      })}
                      {!roles[role.key] && (
                        <span className="text-xs text-ink-muted italic opacity-50">sin asignar</span>
                      )}
                    </div>
                    {roles[role.key] && (
                      <button type="button" onClick={() => setRoles(r => ({ ...r, [role.key]: '' }))}
                        className="text-ink-muted hover:text-danger transition-colors shrink-0 leading-none" title="Quitar">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tipografía */}
          <section className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold text-ink mb-0.5">Tipografía</h3>
              <p className="text-xs text-ink-muted">Par de fuentes (display + cuerpo) para tu página pública.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FONT_PAIRS.map(pair => {
                const locked   = pair.pro && !tipografiasDesbloqueadas;
                const selected = fontPair?.key === pair.key;
                return (
                  <button key={pair.key} type="button" disabled={locked}
                    onClick={() => !locked && setFontPair(pair)}
                    className={`relative text-left px-4 py-3 rounded-xl border-2 transition-all ${locked ? 'border-border bg-surface-100 cursor-not-allowed opacity-55' : selected ? 'bg-surface-100' : 'border-border bg-surface-100 hover:border-primary/40'}`}
                    style={selected && !locked ? { borderColor: selectedFontColor } : {}}>
                    <p className="font-bold leading-tight" style={{ fontFamily: `'${pair.display}', serif`, fontSize: '1.1rem', color: '#2B241A' }}>
                      {pair.display}
                    </p>
                    <p className="text-xs mt-0.5 mb-1" style={{ fontFamily: `'${pair.body}', sans-serif`, color: '#6B5F4C' }}>
                      + {pair.body} · {pair.desc}
                    </p>
                    {locked && (
                      <span className="absolute top-2 right-2 text-[10px] bg-amber-100 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded font-medium">
                        Premium
                      </span>
                    )}
                    {selected && !locked && (
                      <span className="absolute top-2 right-2 w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12"/>
                        </svg>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!tipografiasDesbloqueadas && (
              <p className="text-xs text-ink-muted bg-surface-100 border border-border rounded-lg px-3 py-2">
                Las fuentes marcadas como <strong>Premium</strong> se desbloquean con un plan que incluya "Todas las tipografías" (pestaña Suscripción).
              </p>
            )}
          </section>
        </div>

        {/* ── Right: preview — al costado (sticky) en pantallas grandes, debajo en tablets/notebooks chicas ── */}
        <div className="flex flex-col gap-3 w-full max-w-[320px] xl:max-w-none xl:sticky xl:top-14 self-start">
          <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide">Vista previa · Página pública</p>
          <BrandPreview
            palette={validPalette}
            roles={roles}
            fontPair={fontPair}
            logoData={logoData}
            logoShape={logoShape}
            logoScale={logoScale}
            espacioName={espacio.nombre}
            redesSociales={{
              links: redesLinks,
              style: redesStyle,
              minimalColor: redesMinimalColor,
              visible: redesVisible,
            }}
          />

        </div>
      </div>

    </form>

    <div className="mt-2">
      <RedesSocialesSection
        espacio={espacio}
        livePalette={colors}
        links={redesLinks}        setLinks={setRedesLinks}
        style={redesStyle}        setStyle={setRedesStyle}
        minimalColor={redesMinimalColor} setMinimalColor={setRedesMinimalColor}
        visible={redesVisible}    setVisible={setRedesVisible}
      />
    </div>

    {error && <p className="text-xs text-danger mt-4">{error}</p>}

    <FloatingSave saving={saving} saved={saved} disabled={removingBg} type="submit" form="form-identidad" label="Guardar identidad" />
    </>
  );
}

// ── Tab: Términos y condiciones ───────────────────────────────────────────────

function TabTerminos({ espacio, refresh }) {
  const [tycHtml, setTycHtml]       = useState(espacio.terminosCondiciones ?? '');
  const [tycEnabled, setTycEnabled] = useState(espacio.tycEnabled ?? false);
  const [saving, setSaving]         = useState(false);
  const [saved, setSaved]           = useState(false);
  const [RichEditor, setRichEditor] = useState(null);

  useEffect(() => {
    import('../components/RichTextEditor').then(m => setRichEditor(() => m.default));
  }, []);

  async function handleSave() {
    setSaving(true); setSaved(false);
    try {
      await espacioApi.updateTyC(espacio.id, {
        terminosCondiciones: tycHtml || null,
        tycEnabled,
      });
      await refresh();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      // silently fail
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-surface-0 rounded-2xl border border-border p-6 space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-ink mb-1">Tus términos y condiciones</h3>
        <p className="text-xs text-ink-muted mb-4">
          Redactá los términos y condiciones que aplican a tus actividades. Podés incluir políticas de cancelación, reembolsos, requisitos, etc.
        </p>

        {RichEditor ? (
          <RichEditor
            content={tycHtml}
            onChange={setTycHtml}
            placeholder="Escribí tus términos y condiciones..."
          />
        ) : (
          <div className="border border-border rounded-xl p-8 flex items-center justify-center">
            <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>

      {/* Toggle para activar */}
      <div className="flex items-start gap-3 p-4 bg-surface-50 rounded-xl border border-border">
        <button
          type="button"
          role="switch"
          aria-checked={tycEnabled}
          onClick={() => setTycEnabled(!tycEnabled)}
          className={`relative flex-shrink-0 mt-0.5 w-10 h-6 rounded-full transition-colors ${tycEnabled ? 'bg-primary' : 'bg-border'}`}
        >
          <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${tycEnabled ? 'translate-x-4' : ''}`} />
        </button>
        <div>
          <p className="text-sm font-medium text-ink">
            {tycEnabled ? 'Tus clientes deberán leer y aceptar antes de reservar' : 'Tus T&C no se muestran al reservar'}
          </p>
          <p className="text-xs text-ink-muted mt-0.5">
            {tycEnabled
              ? 'Tus términos y condiciones aparecerán como un checkbox obligatorio en todas tus actividades.'
              : 'Activá esta opción para que tus clientes lean y acepten tus términos antes de confirmar una reserva.'}
          </p>
        </div>
      </div>

      {/* Guardar */}
      <FloatingSave saving={saving} saved={saved} onClick={handleSave} label="Guardar" savedLabel="Guardado" />
    </div>
  );
}

// ── Tab: Mis Cobros ───────────────────────────────────────────────────────────

function Toggle({ checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-200 focus:outline-none disabled:opacity-40 ${
        checked ? 'bg-primary border-primary' : 'bg-surface-200 border-surface-200'
      }`}
    >
      <span className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-surface-100 shadow-sm transform transition-transform duration-200 ${
        checked ? 'translate-x-4' : 'translate-x-0'
      }`} />
    </button>
  );
}

function TabCobros({ espacio, refresh }) {
  const parseCobros = () => {
    const c = espacio.cobros;
    if (!c) return { efectivo: false, mercadoPago: false, linksDePago: false, links: [], horasCancelacion: 24 };
    return {
      efectivo:         c.efectivo         ?? false,
      mercadoPago:      c.mercadoPago      ?? false,
      linksDePago:      c.linksDePago      ?? false,
      links:            c.links            ?? [],
      horasCancelacion: c.horasCancelacion ?? 24,
    };
  };

  const init = parseCobros();
  const [efectivo,    setEfectivo]    = useState(init.efectivo);
  const [mercadoPago, setMercadoPago] = useState(init.mercadoPago);
  const [linksDePago, setLinksDePago] = useState(init.linksDePago);
  const [links,              setLinks]              = useState(init.links);
  const [horasCancelacion,   setHorasCancelacion]   = useState(init.horasCancelacion);
  const [saving,             setSaving]             = useState(false);
  const [saved,       setSaved]       = useState(false);
  const [saveError,   setSaveError]   = useState('');

  // MP connection state
  const [mpConnected,     setMpConnected]     = useState(null);
  const [mpDisconnecting, setMpDisconnecting] = useState(false);
  const [mpConnecting,    setMpConnecting]    = useState(false);

  // New link form
  const [showAddLink, setShowAddLink] = useState(false);
  const [newLinkNombre, setNewLinkNombre] = useState('');
  const [newLinkUrl,    setNewLinkUrl]    = useState('');
  const [linkError,     setLinkError]     = useState('');

  useEffect(() => {
    // Handle OAuth redirect params
    const params = new URLSearchParams(window.location.search);
    const mpStatus = params.get('mp');
    if (mpStatus) {
      const url = new URL(window.location);
      url.searchParams.delete('mp');
      window.history.replaceState({}, '', url);
      if (mpStatus === 'connected') {
        setMpConnected(true);
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Mercado Pago conectado', timer: 3000, showConfirmButton: false });
      } else if (mpStatus === 'error') {
        const detail = params.get('detail');
        url.searchParams.delete('detail');
        window.history.replaceState({}, '', url);
        Swal.fire({ toast: true, position: 'top-end', icon: 'error', title: 'Error al conectar Mercado Pago', text: detail ? decodeURIComponent(detail) : 'Intentá de nuevo.', timer: 6000, showConfirmButton: false });
      }
    }
    fetch(`${MP_WORKER_URL}/tenant-mp-config?tenantId=${espacio.id}`)
      .then(r => r.json())
      .then(d => {
        setMpConnected(d.connected);
        if (!d.connected) setMercadoPago(false);
      })
      .catch(() => setMpConnected(false));
  }, [espacio.id]);

  async function handleSave(e) {
    e?.preventDefault();
    setSaving(true); setSaveError(''); setSaved(false);
    try {
      await espacioApi.updateCobros(espacio.id, { efectivo, mercadoPago, linksDePago, links, horasCancelacion });
      await refresh();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSaveError(err.message || 'Error al guardar.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddLink() {
    if (!newLinkNombre.trim()) { setLinkError('El nombre es obligatorio.'); return; }
    if (!newLinkUrl.trim())    { setLinkError('La URL es obligatoria.'); return; }
    let rawUrl = newLinkUrl.trim();
    if (!/^https?:\/\//i.test(rawUrl)) rawUrl = 'https://' + rawUrl;
    try { new URL(rawUrl); } catch { setLinkError('La URL no es válida.'); return; }
    setLinkError('');
    const entry = { id: crypto.randomUUID(), nombre: newLinkNombre.trim(), url: rawUrl };
    const updated = [...links, entry];
    setLinks(updated);
    setNewLinkNombre(''); setNewLinkUrl(''); setShowAddLink(false);
    await espacioApi.updateCobros(espacio.id, { efectivo, mercadoPago, linksDePago, links: updated, horasCancelacion });
    await refresh();
  }

  async function handleRemoveLink(id) {
    const updated = links.filter(l => l.id !== id);
    setLinks(updated);
    await espacioApi.updateCobros(espacio.id, { efectivo, mercadoPago, linksDePago, links: updated, horasCancelacion });
    await refresh();
  }

  async function handleMpDisconnect() {
    const result = await Swal.fire({
      title: '¿Desconectar Mercado Pago?',
      text: 'Las actividades que usen este método ya no podrán procesar pagos online hasta que vuelvas a conectar.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Desconectar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#DC2626',
    });
    if (!result.isConfirmed) return;
    setMpDisconnecting(true);
    try {
      await httpsCallable(functions, 'desconectarMp')({ espacioId: espacio.id });
      setMpConnected(false);
      setMercadoPago(false);
    } catch {
      Swal.fire({ toast: true, position: 'top-end', icon: 'error', title: 'Error al desconectar', timer: 3000, showConfirmButton: false });
    } finally {
      setMpDisconnecting(false);
    }
  }

  async function handleMpConnect() {
    setMpConnecting(true);
    try {
      const { data } = await httpsCallable(functions, 'iniciarConexionMp')({ espacioId: espacio.id });
      window.location.href = data.url;
    } catch (err) {
      setMpConnecting(false);
      Swal.fire({ toast: true, position: 'top-end', icon: 'error', title: 'No se pudo iniciar la conexión', text: err?.message || 'Intentá de nuevo.', timer: 4000, showConfirmButton: false });
    }
  }

  function handleMpToggle(val) {
    if (val && !mpConnected) {
      Swal.fire({
        title: 'Conectá tu cuenta de Mercado Pago',
        html: '<p style="color:#6B5F4C;font-size:14px;margin:0">Para habilitar cobros con Mercado Pago, primero necesitás conectar tu cuenta.</p>',
        iconHtml: '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#E85D4A" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>',
        showCancelButton: true,
        confirmButtonText: 'Conectar ahora',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#E85D4A',
        cancelButtonColor: '#D2C4A8',
        customClass: {
          popup: 'swal-antologico',
          icon: 'swal-antologico-icon',
        },
      }).then((result) => {
        if (result.isConfirmed) handleMpConnect();
      });
      return;
    }
    setMercadoPago(val);
  }

  return (
    <div className="max-w-lg flex flex-col gap-5">
      <div>
        <p className="text-sm text-ink-muted">
          Habilitá los métodos de cobro que querés ofrecer a tus clientes. Podrás elegir cuáles aplican a cada actividad al crearla o editarla.
        </p>
      </div>

      {/* ── Efectivo ── */}
      <div className={`border rounded-xl p-5 transition-colors ${efectivo ? 'border-primary/30 bg-primary/3' : 'border-border bg-surface-100'}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted shrink-0">
                <rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>
              </svg>
              <p className="text-sm font-semibold text-ink">Efectivo</p>
            </div>
            <p className="text-xs text-ink-muted">Los clientes reservan online y pagan al llegar a la actividad.</p>
          </div>
          <Toggle checked={efectivo} onChange={setEfectivo} />
        </div>
      </div>

      {/* ── Mercado Pago ── */}
      <div className={`border rounded-xl p-5 transition-colors ${mercadoPago ? 'border-primary/30 bg-primary/3' : 'border-border bg-surface-100'}`}>
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted shrink-0">
                <rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>
              </svg>
              <p className="text-sm font-semibold text-ink">Mercado Pago</p>
            </div>
            <p className="text-xs text-ink-muted">Cobros con tarjeta online. Requiere conectar tu cuenta de Mercado Pago.</p>
          </div>
          <Toggle checked={mercadoPago} onChange={handleMpToggle} />
        </div>

        <div className="border-t border-border/60 pt-4 mt-1">
            {mpConnected === null && <p className="text-xs text-ink-muted">Verificando conexión…</p>}
            {mpConnected === true && (
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />
                <span className="text-xs text-green-700 font-medium">Cuenta conectada</span>
              </div>
            )}
            {mpConnected === false && (
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                <span className="text-xs text-ink-muted">No conectado — las actividades con este método no aceptarán pagos online hasta que conectes tu cuenta</span>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleMpConnect}
                disabled={mpConnecting}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-[#009EE3] text-white rounded-md hover:bg-[#008CC9] transition-colors disabled:opacity-60"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                </svg>
                {mpConnecting ? 'Redirigiendo…' : mpConnected ? 'Reconectar cuenta' : 'Conectar con Mercado Pago'}
              </button>
              {mpConnected && (
                <button
                  onClick={handleMpDisconnect}
                  disabled={mpDisconnecting}
                  className="px-3 py-1.5 text-xs font-medium text-danger border border-danger/30 rounded-md hover:bg-danger/5 transition-colors disabled:opacity-50"
                >
                  {mpDisconnecting ? 'Desconectando…' : 'Desconectar'}
                </button>
              )}
            </div>
        </div>
      </div>

      {/* ── Links de pago ── */}
      <div className={`border rounded-xl p-5 transition-colors ${linksDePago ? 'border-primary/30 bg-primary/3' : 'border-border bg-surface-100'}`}>
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted shrink-0">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
              <p className="text-sm font-semibold text-ink">Links de pago</p>
            </div>
            <p className="text-xs text-ink-muted">Agregá links de pago de Mercado Pago, Cafecito, Ualá u otros. Al reservar, el alumno abre el link, paga y adjunta la captura o el comprobante; la reserva queda por aprobar hasta que revises el comprobante en Reservas.</p>
            <p className="text-xs text-ink-muted/70 mt-1">Este nombre aparecerá como botón de compra, por lo que se sugiere ingresar un nombre descriptivo y breve. Ej: "2 Cuotas sin interés", "Transferencia", "Cafecito".</p>
          </div>
          <Toggle checked={linksDePago} onChange={setLinksDePago} />
        </div>

        {linksDePago && (
          <div className="border-t border-border/60 pt-4 mt-1 flex flex-col gap-3">
            {links.length > 0 && (
              <div className="flex flex-col gap-2">
                {links.map(link => (
                  <div key={link.id} className="flex items-center gap-3 bg-surface-100 border border-border rounded-lg px-3 py-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-ink truncate">{link.nombre}</p>
                      <p className="text-[10px] text-ink-muted font-mono truncate">{link.url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveLink(link.id)}
                      className="text-ink-muted hover:text-danger transition-colors shrink-0"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {showAddLink ? (
              <div className="bg-surface-100 border border-border rounded-xl p-4 flex flex-col gap-3">
                <div>
                  <label className={LABEL_CLS}>Nombre del link *</label>
                  <input
                    type="text"
                    autoFocus
                    value={newLinkNombre}
                    onChange={e => { setNewLinkNombre(e.target.value); setLinkError(''); }}
                    placeholder="Ej: Pago básico, Cuota mensual…"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>URL del link *</label>
                  <input
                    type="url"
                    value={newLinkUrl}
                    onChange={e => { setNewLinkUrl(e.target.value); setLinkError(''); }}
                    placeholder="https://mpago.la/xxx"
                    className={INPUT_CLS}
                  />
                </div>
                {linkError && <p className="text-xs text-danger">{linkError}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={handleAddLink}
                    className="px-4 py-1.5 bg-primary text-white text-xs font-semibold rounded-md hover:bg-primary-strong transition-colors">
                    Agregar
                  </button>
                  <button type="button" onClick={() => { setShowAddLink(false); setNewLinkNombre(''); setNewLinkUrl(''); setLinkError(''); }}
                    className="px-4 py-1.5 border border-border text-ink-muted text-xs rounded-md hover:text-ink transition-colors">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddLink(true)}
                className="flex items-center gap-2 text-sm text-primary font-semibold hover:text-primary-strong transition-colors self-start"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Agregar link
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Política de cancelación ── */}
      <div className="border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-1">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted shrink-0">
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          <p className="text-sm font-semibold text-ink">Política de cancelación</p>
        </div>
        <p className="text-xs text-ink-muted mb-4">
          Cuántas horas antes del inicio de la actividad un usuario puede cancelar su reserva. Poné 0 para no permitir cancelaciones.
        </p>
        <div className="flex items-center gap-3">
          <input
            type="number"
            min="0"
            max="720"
            value={horasCancelacion}
            onChange={e => setHorasCancelacion(Math.max(0, parseInt(e.target.value) || 0))}
            className={INPUT_CLS + ' w-24 text-center font-mono'}
          />
          <span className="text-sm text-ink-muted">horas antes del inicio</span>
        </div>
        {horasCancelacion === 0 && (
          <p className="text-xs text-amber-600 mt-2 font-medium">Los usuarios no podrán cancelar sus reservas.</p>
        )}
      </div>

      {saveError && <p className="text-xs text-danger">{saveError}</p>}
      <FloatingSave saving={saving} saved={saved} onClick={handleSave} label="Guardar cambios" />
    </div>
  );
}

// ── Tab: Suscripción ──────────────────────────────────────────────────────────

function EspacioLogoThumb({ esp }) {
  if (esp.logoUrl) {
    return (
      <div className={`w-8 h-8 overflow-hidden shrink-0 ${
        esp.logoShape === 'round' ? 'rounded-full' : esp.logoShape === 'square' ? 'rounded-none' : 'rounded-lg'
      }`}>
        <img src={esp.logoUrl} alt={esp.nombre} className="w-full h-full object-contain" />
      </div>
    );
  }
  return (
    <div className="w-8 h-8 shrink-0 rounded-lg bg-surface-200 flex items-center justify-center">
      <IconAntologico size={20} />
    </div>
  );
}

// ── Modal: Cambiar plan (upgrade/downgrade con prorrateo) ──────────────────

function CambiarPlanModal({ espacio, planes, currentPlan, currentPeriodo, onClose, onUpgrade, onDowngrade, loading, error }) {
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [selectedPeriodo, setSelectedPeriodo] = useState(currentPeriodo);

  const selectedPlan = planes?.find(p => p.id === selectedPlanId) ?? null;
  const otrosPlanes  = (planes ?? []).filter(p => p.id !== currentPlan?.id);

  const precioActual = precioConPeriodo(currentPlan, currentPeriodo);
  const precioNuevo  = selectedPlan ? precioConPeriodo(selectedPlan, selectedPeriodo) : 0;

  // Misma regla que el servidor: upgrade = mismo período y precio mayor (se cobra
  // la diferencia ya). Todo otro cambio se programa para la próxima renovación.
  const isUpgrade   = selectedPlan && selectedPeriodo === currentPeriodo && precioNuevo > precioActual;
  const isDowngrade = selectedPlan && !isUpgrade && (selectedPlan.id !== currentPlan?.id || selectedPeriodo !== currentPeriodo);

  const renovacion      = espacio.proximaRenovacion ? new Date(espacio.proximaRenovacion) : proximaRenovacion(currentPeriodo);
  const mesesPeriodo    = currentPeriodo === 'trimestral' ? 3 : currentPeriodo === 'anual' ? 12 : 1;
  const diasTotales     = mesesPeriodo * 30;
  const diasRestantes   = Math.min(diasTotales, Math.max(0, Math.ceil((renovacion - new Date()) / 86_400_000)));
  const prorrateoBruto  = isUpgrade ? Math.max(0, Math.round((precioNuevo - precioActual) * mesesPeriodo * diasRestantes / diasTotales)) : 0;
  const prorrateo       = prorrateoBruto < 100 ? 0 : prorrateoBruto;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !loading && onClose()}>
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-[2px]" />
      <div className="relative bg-surface-0 border border-border rounded-xl shadow-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <h3 className="font-display text-lg text-ink mb-1">Cambiar plan</h3>
        <p className="text-sm text-ink-muted mb-4">
          Plan actual: <strong className="text-ink">{currentPlan?.nombre}</strong> · {currentPeriodo === 'mensual' ? 'Mensual' : currentPeriodo === 'trimestral' ? 'Trimestral' : 'Anual'} · <span className="font-mono">${precioActual.toLocaleString('es-AR')}/mes</span>
        </p>

        {/* Toggle de período */}
        <div className="flex gap-1 p-1 bg-surface-200 rounded-lg w-fit mb-4">
          {[
            { id: 'mensual', label: 'Mensual' },
            { id: 'trimestral', label: 'Trimestral' },
            { id: 'anual', label: 'Anual' },
          ].map(op => (
            <button key={op.id} onClick={() => setSelectedPeriodo(op.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${selectedPeriodo === op.id ? 'bg-surface-100 shadow-sm text-ink' : 'text-ink-muted hover:text-ink'}`}>
              {op.label}
              {op.id !== 'mensual' && (planes ?? [])[0] && (
                <span className="ml-1 text-success font-semibold">
                  −{op.id === 'trimestral' ? ((planes ?? [])[0].descuentoTrimestral ?? 0) : ((planes ?? [])[0].descuentoAnual ?? 0)}%
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Plan cards */}
        <div className="flex flex-col gap-3 mb-4">
          {(planes ?? []).map(plan => {
            if (plan.id === currentPlan?.id && selectedPeriodo === currentPeriodo) return null;
            const precio = precioConPeriodo(plan, selectedPeriodo);
            const up     = selectedPeriodo === currentPeriodo && precio > precioActual;
            const isSelected = selectedPlanId === plan.id;
            return (
              <button key={plan.id} onClick={() => setSelectedPlanId(plan.id)}
                className={`text-left w-full flex items-center gap-4 p-4 rounded-lg border-2 transition-colors ${
                  isSelected ? 'border-primary bg-primary/5' : 'border-border bg-surface-100 hover:border-primary/40'
                }`}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                    <p className="text-sm font-semibold text-ink">{plan.nombre}</p>
                    {up
                      ? <span className="text-[10px] px-1.5 py-0.5 bg-success/10 text-success rounded font-medium">Upgrade</span>
                      : <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded font-medium">En la renovación</span>
                    }
                  </div>
                  <ul className="flex flex-col gap-0.5 mt-1">
                    {(plan.features ?? []).slice(0, 3).map((f, i) => (
                      <li key={i} className="text-xs text-ink-muted flex items-center gap-1">
                        <span className="text-primary">✓</span> {f}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-semibold text-ink">${precio.toLocaleString('es-AR')}/mes</p>
                  {precio !== plan.precioMensual && (
                    <p className="text-xs text-ink-muted line-through">${plan.precioMensual.toLocaleString('es-AR')}</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Resumen de la acción */}
        {selectedPlan && isUpgrade && (
          <div className="bg-success/5 border border-success/25 rounded-lg p-4 mb-4">
            <p className="text-sm font-semibold text-ink mb-2">Resumen del upgrade</p>
            <div className="flex flex-col gap-1 text-xs text-ink-muted">
              <div className="flex justify-between">
                <span>Precio nuevo ({selectedPlan.nombre} {selectedPeriodo})</span>
                <span className="font-mono text-ink">${precioNuevo.toLocaleString('es-AR')}/mes</span>
              </div>
              <div className="flex justify-between">
                <span>Precio actual ({currentPlan.nombre} {currentPeriodo})</span>
                <span className="font-mono text-ink">−${precioActual.toLocaleString('es-AR')}/mes</span>
              </div>
              <div className="flex justify-between">
                <span>Días restantes del período</span>
                <span className="font-mono text-ink">{diasRestantes} de {diasTotales}</span>
              </div>
              <hr className="border-border my-1" />
              <div className="flex justify-between font-semibold text-ink">
                <span>Cobro inmediato (prorrateo)</span>
                <span className="font-mono">${prorrateo.toLocaleString('es-AR')}</span>
              </div>
            </div>
            <p className="text-[11px] text-ink-muted mt-2">
              {prorrateo > 0
                ? `Pagás la diferencia en Mercado Pago y el cambio se aplica en cuanto se acredite. Desde la próxima renovación (${formatFechaLarga(renovacion)}) se debitará el precio nuevo.`
                : `La diferencia es menor a $100, así que el cambio se aplica ya sin cargo. Desde la próxima renovación (${formatFechaLarga(renovacion)}) se debitará el precio nuevo.`}
            </p>
          </div>
        )}

        {selectedPlan && isDowngrade && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
            <p className="text-sm font-semibold text-ink mb-2">Cambio programado</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              Tu plan <strong className="text-ink">{currentPlan.nombre}</strong> seguirá activo hasta el <strong className="text-ink">{formatFechaLarga(renovacion)}</strong>.
              A partir de esa fecha se activará <strong className="text-ink">{selectedPlan.nombre}</strong> ({selectedPeriodo}) a <span className="font-mono font-semibold text-ink">${precioNuevo.toLocaleString('es-AR')}/mes</span>.
              Vas a autorizar el nuevo débito en Mercado Pago ahora, sin cobros hasta esa fecha.
            </p>
          </div>
        )}

        {error && <p className="mb-4 text-xs text-danger bg-danger/5 border border-danger/20 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex justify-end gap-3">
          <button onClick={onClose} disabled={loading}
            className="px-4 py-2 text-sm font-medium text-ink hover:bg-surface-200 rounded-md border border-border disabled:opacity-50">
            Cancelar
          </button>
          {selectedPlan && isUpgrade && (
            <button onClick={() => onUpgrade(selectedPlan, selectedPeriodo, prorrateo)} disabled={loading}
              className="px-4 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary/90 rounded-md disabled:opacity-50">
              {loading ? 'Procesando…' : prorrateo > 0 ? `Pagar diferencia · $${prorrateo.toLocaleString('es-AR')}` : 'Cambiar ahora sin cargo'}
            </button>
          )}
          {selectedPlan && isDowngrade && (
            <button onClick={() => onDowngrade(selectedPlan, selectedPeriodo)} disabled={loading}
              className="px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md disabled:opacity-50">
              {loading ? 'Procesando…' : 'Autorizar en Mercado Pago'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TabSuscripcion({ espacio, espacios, refresh }) {
  const { user } = useAuth();
  const planesDB = usePlanes();
  const trialDays = useTrialDays();
  const [loading,         setLoading]         = useState(false);
  const [cancelOpen,      setCancelOpen]      = useState(false);
  const [cambiarPlanOpen, setCambiarPlanOpen] = useState(false);
  const [cobroPlan,       setCobroPlan]       = useState(null); // plan a suscribir durante la prueba
  const [error,           setError]           = useState('');
  const [periodo,      setPeriodo]      = useState('mensual');
  const [cuponInput,   setCuponInput]   = useState('');
  const [cuponValido,  setCuponValido]  = useState(null);
  const [cuponError,   setCuponError]   = useState('');
  const [cuponLoading, setCuponLoading] = useState(false);
  const [sqlPlanes,    setSqlPlanes]    = useState([]);

  useEffect(() => {
    listSqlPlanes().then(r => setSqlPlanes(r.data?.planes ?? [])).catch(() => {});
  }, []);

  // Resolves a Firestore plan (with string id) to the SQL UUID needed by elegirPlan
  function resolvePlanId(firestorePlan) {
    return sqlDePlan(firestorePlan, sqlPlanes)?.id ?? firestorePlan.id; // UUID; si no hay, falla con aviso
  }

  const isSuperAdmin   = !!espacio.isSuperAdmin;
  const pendiente      = espacio.cancelacionPendiente;

  const trial          = trialInfo(espacio, trialDays);
  const trialActivo    = trial.activa;
  // Suscripción paga en Mercado Pago (activa, o en pausa por cancelación pedida).
  const suscripta      = espacio.suscripcionEstado === 'ACTIVA' || espacio.suscripcionEstado === 'PAUSADA';
  const activa         = espacio.suscripcionEstado === 'ACTIVA';
  const canceladaConAcceso = espacio.suscripcionEstado === 'CANCELADA'
    && espacio.proximaRenovacion && new Date(espacio.proximaRenovacion) > new Date();

  // planActivo: prefer Firestore plan (has descuentos + capabilities).
  // espacio.plan comes from SQL JOIN (has UUID id, lacks descuentoAnual).
  // Match by Firestore string id first, then by nombre against the SQL plan.
  const planActivo = (() => {
    const byId = planesDB?.find(p => p.id === espacio.planId);
    if (byId) return byId;
    const sqlPlan = espacio.plan ?? null;
    if (!sqlPlan) return null;
    return planDeSql(sqlPlan, planesDB) ?? sqlPlan;
  })();
  const periodoActivo   = espacio.periodoFacturacion ?? 'mensual';

  const precioBase   = precioConPeriodo(planActivo, periodoActivo);
  const totalMensual = precioBase;

  // Detecta cambio de precio por modificación del Super Admin
  const precioActualGuardado  = espacio.precioActual ?? precioBase;
  const nuevoPrecioCalculado  = precioConPeriodo(planActivo, periodoActivo);
  const hayCambioPrecio       = planActivo && precioActualGuardado !== nuevoPrecioCalculado;
  const fechaRenovacion       = espacio.proximaRenovacion
    ? new Date(espacio.proximaRenovacion)
    : proximaRenovacion(periodoActivo);

  async function handleValidarCupon() {
    const code = cuponInput.trim().toUpperCase();
    if (!code) return;
    setCuponLoading(true); setCuponError(''); setCuponValido(null);
    try {
      const { data } = await httpsCallable(functions, 'validarCuponSuscripcion')({ codigo: code });
      setCuponValido(data);
    } catch (e) {
      const kind = e?.code?.replace('functions/', '');
      if (kind === 'not-found' || kind === 'invalid-argument') setCuponError('Código inválido.');
      else if (kind === 'failed-precondition') setCuponError(e.message || 'Este cupón no se puede usar.');
      else setCuponError('No se pudo validar el cupón.');
    }
    finally { setCuponLoading(false); }
  }

  function errMsg(e) {
    return e?.code === 'functions/internal' ? 'Ocurrió un error. Intentá de nuevo.' : (e?.message || 'Ocurrió un error.');
  }

  // Durante la prueba: cambia el plan con el que se usa la prueba, sin cobrar.
  async function handleElegirPlan(plan) {
    setLoading(true); setError('');
    try {
      await espacioApi.elegirPlan(espacio.id, {
        planId: resolvePlanId(plan),
        periodoFacturacion: periodo,
        precioActual: precioConPeriodo(plan, periodo),
      });
      await refresh();
    } catch (e) { setError(errMsg(e)); }
    finally { setLoading(false); }
  }

  // El plan se activa recién cuando Mercado Pago autoriza la suscripción.
  // Durante la prueba se pregunta antes si cobrar ya o al terminarla.
  function handleSuscribirme(plan) {
    setError('');
    if (trialActivo) { setCobroPlan(plan); return; }
    iniciarSuscripcion(plan, false);
  }

  async function iniciarSuscripcion(plan, cobrarAhora) {
    setLoading(true); setError('');
    try {
      const data = await suscripcionApi.crear(espacio.id, { planId: plan.id, periodo, cupon: cuponValido?.id, cobrarAhora });
      window.location.href = data.initPoint;
    } catch (e) { setError(errMsg(e)); setLoading(false); }
  }

  async function handleCancelar() {
    setLoading(true); setError('');
    try {
      await suscripcionApi.cancelar(espacio.id);
      await refresh();
      setCancelOpen(false);
    } catch (e) { setError(errMsg(e)); }
    finally { setLoading(false); }
  }

  async function handleReactivar() {
    setLoading(true); setError('');
    try {
      await suscripcionApi.reactivar(espacio.id);
      await refresh();
    } catch (e) { setError(errMsg(e)); }
    finally { setLoading(false); }
  }

  async function handleCambiarPlan(plan, periodoNuevo) {
    setLoading(true); setError('');
    try {
      const data = await suscripcionApi.cambiarPlan(espacio.id, { planId: plan.id, periodo: periodoNuevo });
      if (data.initPoint) { window.location.href = data.initPoint; return; }
      await refresh();
      setCambiarPlanOpen(false);
      setLoading(false);
    } catch (e) { setError(errMsg(e)); setLoading(false); }
  }
  const handleUpgrade   = (plan, periodoNuevo) => handleCambiarPlan(plan, periodoNuevo);
  const handleDowngrade = (plan, periodoNuevo) => handleCambiarPlan(plan, periodoNuevo);

  async function handleCancelarDowngrade() {
    setLoading(true); setError('');
    try {
      await suscripcionApi.cancelarCambio(espacio.id);
      await refresh();
    } catch (e) { setError(errMsg(e)); }
    finally { setLoading(false); }
  }

  return (
    <div className="max-w-lg flex flex-col gap-6">

      {/* ── Banner Super Admin (sin cobro) ── */}
      {isSuperAdmin && (
        <div className="flex items-start gap-4 bg-[#B98527]/5 border border-[#B98527]/25 rounded-xl p-5">
          <div className="w-10 h-10 rounded-lg bg-[#B98527]/10 flex items-center justify-center shrink-0">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#B98527" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </div>
          <div>
            <p className="text-sm font-semibold text-ink mb-0.5">Espacio Super Admin</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              Este espacio tiene el plan <strong className="text-ink">Estudio</strong> activado sin costo ni vencimiento.
              No requiere suscripción.
            </p>
          </div>
        </div>
      )}

      {/* ── Selector de plan (sin suscripción paga) ── */}
      {!isSuperAdmin && !suscripta && (
        <div className="bg-surface-100 border border-border rounded-xl p-5">
          <p className="text-xs text-ink-muted mb-0.5">{trialActivo ? 'Plan elegido para la prueba' : 'Plan'}</p>
          <p className="text-xl font-display text-ink mb-1">
            {trialActivo ? (planActivo?.nombre ?? 'Sin plan elegido') : 'Sin suscripción'}
          </p>
          {trialActivo && (
            <p className="text-sm text-ink-muted mb-4">
              Prueba gratuita — te {trial.diasRestantes === 1 ? 'queda 1 día' : `quedan ${trial.diasRestantes} días`} (hasta el {formatFechaLarga(trial.fin)}).
              Al suscribirte vas a poder elegir si el primer cobro es al terminar la prueba o en el momento.
            </p>
          )}
          {!trialActivo && canceladaConAcceso && (
            <p className="text-sm text-ink-muted mb-4">
              Has cancelado tu suscripción. Seguís teniendo acceso hasta el {formatFechaLarga(new Date(espacio.proximaRenovacion))}; si te suscribís de nuevo, el primer cobro será en esa fecha.
            </p>
          )}
          {!trialActivo && !canceladaConAcceso && (
            <p className="text-sm text-ink-muted mb-4">Tu prueba terminó. Elegí un plan y suscribite con Mercado Pago para seguir usando Antológico.</p>
          )}

          {/* Toggle de período */}
          <div className="flex flex-col gap-2 mb-4">
            <div className="flex gap-1 p-1 bg-surface-200 rounded-lg w-fit">
              {[
                { id: 'mensual',    label: 'Mensual' },
                { id: 'trimestral', label: 'Trimestral' },
                { id: 'anual',      label: 'Anual' },
              ].map(op => (
                <button key={op.id} onClick={() => setPeriodo(op.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${periodo === op.id ? 'bg-surface-100 shadow-sm text-ink' : 'text-ink-muted hover:text-ink'}`}>
                  {op.label}
                  {op.id !== 'mensual' && (planesDB ?? [])[0] && (
                    <span className="ml-1 text-success font-semibold">
                      −{op.id === 'trimestral' ? ((planesDB ?? [])[0].descuentoTrimestral ?? 0) : ((planesDB ?? [])[0].descuentoAnual ?? 0)}%
                    </span>
                  )}
                </button>
              ))}
            </div>
            {periodo !== 'mensual' && (planesDB ?? []).length > 0 && (() => {
              const meses     = periodo === 'trimestral' ? 3 : 12;
              const maxAhorro = Math.max(...(planesDB ?? []).map(p => (p.precioMensual - precioConPeriodo(p, periodo)) * meses));
              const label     = periodo === 'trimestral' ? 'cada 3 meses' : 'por año';
              return (
                <p className="text-xs text-success font-medium">
                  ✓ Ahorrás hasta ${maxAhorro.toLocaleString('es-AR')} {label} comparado con el plan mensual
                </p>
              );
            })()}
          </div>

          <div className="flex flex-col gap-3">
            {(planesDB ?? []).map(plan => {
              const precioPlan = precioConPeriodo(plan, periodo);
              const dto    = periodo === 'trimestral' ? (plan.descuentoTrimestral ?? 0) : periodo === 'anual' ? (plan.descuentoAnual ?? 0) : 0;
              const meses  = periodo === 'trimestral' ? 3 : periodo === 'anual' ? 12 : 0;
              const ahorro = dto > 0 ? (plan.precioMensual - precioPlan) * meses : 0;
              return (
                <div key={plan.id} className={`flex items-center gap-4 p-4 rounded-lg border transition-colors ${plan.id === 'estudio' ? 'border-primary/40 bg-primary/5' : 'border-border bg-surface-100'}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                      <p className="text-sm font-semibold text-ink">{plan.nombre}</p>
                      {dto > 0 && <span className="text-xs px-1.5 py-0.5 bg-success/10 text-success rounded font-medium">−{dto}%</span>}
                    </div>
                    <ul className="flex flex-col gap-0.5 mt-1">
                      {(plan.features ?? []).slice(0, 3).map((f, i) => (
                        <li key={i} className="text-xs text-ink-muted flex items-center gap-1">
                          <span className="text-primary">✓</span> {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="shrink-0 text-right">
                    {cuponValido ? (
                      <>
                        <p className="font-mono text-xs line-through text-ink-muted">${precioPlan.toLocaleString('es-AR')}/mes</p>
                        <p className="font-mono text-sm font-semibold text-success">${Math.round(precioPlan * (1 - cuponValido.descuento / 100)).toLocaleString('es-AR')}/mes</p>
                        <p className="text-[10px] text-success">por {cuponValido.duracionMeses} {cuponValido.duracionMeses === 1 ? 'mes' : 'meses'}</p>
                      </>
                    ) : (
                      <>
                        <p className="font-mono text-sm font-semibold text-ink">${precioPlan.toLocaleString('es-AR')}/mes</p>
                        {ahorro > 0 && <p className="text-xs text-success font-medium">Ahorrás ${ahorro.toLocaleString('es-AR')}</p>}
                        {meses > 0 && <p className="text-xs text-ink-muted">${(precioPlan * meses).toLocaleString('es-AR')} c/{meses === 3 ? '3m' : 'año'}</p>}
                      </>
                    )}
                  </div>
                  <div className="shrink-0 flex flex-col gap-1.5">
                    <button
                      onClick={() => handleSuscribirme(plan)}
                      disabled={loading}
                      className="px-3 py-1.5 text-xs font-semibold bg-primary text-white rounded-md hover:bg-primary/90 disabled:opacity-50"
                    >
                      Suscribirme
                    </button>
                    {trialActivo && (
                      (planActivo?.id === plan.id || (planActivo?.nombre ?? '').toLowerCase() === (plan.nombre ?? '').toLowerCase()) ? (
                        <span className="text-[11px] text-center text-success font-medium">Elegido</span>
                      ) : (
                        <button
                          onClick={() => handleElegirPlan(plan)}
                          disabled={loading}
                          className="px-3 py-1 text-[11px] font-medium text-ink border border-border rounded-md hover:bg-surface-200 disabled:opacity-50"
                        >
                          Probar este
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {error && <p className="mt-3 text-xs text-danger">{error}</p>}

          {/* Cupón */}
          <div className="mt-4 pt-4 border-t border-border">
            <p className="text-xs font-medium text-ink-muted mb-2">¿Tenés un cupón de descuento?</p>
            <div className="flex gap-2">
              <input
                value={cuponInput}
                onChange={e => { setCuponInput(e.target.value.toUpperCase()); setCuponValido(null); setCuponError(''); }}
                onKeyDown={e => e.key === 'Enter' && handleValidarCupon()}
                placeholder="Ej: PROMO20"
                className="flex-1 px-3 py-2 bg-surface-100 border border-border rounded-md text-sm font-mono text-ink focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
              <button
                type="button"
                onClick={handleValidarCupon}
                disabled={!cuponInput.trim() || cuponLoading}
                className="px-3 py-2 text-xs font-semibold border border-border rounded-md hover:bg-surface-200 transition-colors disabled:opacity-40"
              >
                {cuponLoading ? '…' : 'Aplicar'}
              </button>
            </div>
            {cuponError && <p className="text-xs text-danger mt-1.5">{cuponError}</p>}
            {cuponValido && (
              <div className="flex items-center gap-2 mt-2 px-3 py-2 bg-success/5 border border-success/25 rounded-lg">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                <p className="text-xs text-success font-medium">
                  Cupón válido — {cuponValido.descuento}% de descuento por {cuponValido.duracionMeses} {cuponValido.duracionMeses === 1 ? 'mes' : 'meses'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Resumen de facturación (suscripción paga) ── */}
      {!isSuperAdmin && suscripta && planActivo && (
      <div className="bg-surface-100 border border-border rounded-xl p-5">
        <div className="flex items-baseline justify-between gap-3 mb-1">
          <div>
            <p className="text-xs text-ink-muted mb-0.5">Plan actual</p>
            <p className="text-xl font-display text-ink">{planActivo.nombre}</p>
          </div>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
            periodoActivo === 'anual'      ? 'bg-success/10 text-success' :
            periodoActivo === 'trimestral' ? 'bg-primary/10 text-primary' :
            'bg-surface-200 text-ink-muted'
          }`}>
            {periodoActivo === 'mensual' ? 'Mensual' : periodoActivo === 'trimestral' ? 'Trimestral' : 'Anual'}
          </span>
        </div>

        {/* Aviso de cambio de precio por Super Admin */}
        {hayCambioPrecio && (
          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3 mb-3">
            <span className="text-amber-600 shrink-0 text-sm">ℹ</span>
            <p className="text-xs text-amber-700">
              Tu tarifa actual es <strong>${precioActualGuardado.toLocaleString('es-AR')}/mes</strong> hasta el <strong>{formatFechaLarga(fechaRenovacion)}</strong>. A partir de esa fecha pasará a <strong>${nuevoPrecioCalculado.toLocaleString('es-AR')}/mes</strong>.
            </p>
          </div>
        )}

        {(() => {
          const cupon = espacio.cuponAplicado;
          const cuponActivo = cupon && new Date(cupon.venceCupon) > new Date();
          const precioConCupon = cuponActivo ? Math.round(precioBase * (1 - cupon.descuento / 100)) : null;
          return (
            <>
              {cuponActivo && (
                <div className="flex items-center gap-2 mt-3 mb-1 px-3 py-2 bg-success/5 border border-success/25 rounded-lg">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  <p className="text-xs text-success font-medium">
                    Cupón <span className="font-mono">{cupon.codigo}</span> — {cupon.descuento}% off hasta {formatFechaLarga(new Date(cupon.venceCupon))}
                  </p>
                </div>
              )}
              <div className="mt-2">
                <p className="text-xs text-ink-muted font-mono">
                  {cuponActivo
                    ? <><span className="line-through opacity-50">${precioBase.toLocaleString('es-AR')}/mes</span> → <span className="text-success font-semibold">${precioConCupon.toLocaleString('es-AR')}/mes</span></>
                    : <>${precioBase.toLocaleString('es-AR')}/mes equiv.{periodoActivo !== 'mensual' && <span className="ml-2">· ${(precioBase * (periodoActivo === 'trimestral' ? 3 : 12)).toLocaleString('es-AR')} cada {periodoActivo === 'trimestral' ? '3 meses' : 'año'}</span>}</>
                  }
                </p>
                <p className="text-xs text-ink-muted mt-0.5">Próxima renovación: {formatFechaLarga(fechaRenovacion)}</p>
              </div>
            </>
          );
        })()}

        {/* Botón cambiar plan */}
        {activa && !espacio.downgradePendiente && (
          <button
            onClick={() => { setCambiarPlanOpen(true); setError(''); }}
            className="mt-4 self-start px-4 py-2 text-sm font-medium text-ink border border-border rounded-md hover:bg-surface-200 transition-colors"
          >
            Cambiar plan
          </button>
        )}
      </div>
      )}

      {/* ── Downgrade pendiente banner ── */}
      {!isSuperAdmin && suscripta && espacio.downgradePendiente && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
          <div className="flex items-start gap-3">
            <span className="text-amber-600 mt-0.5 shrink-0 text-lg">⏳</span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-ink mb-1">Cambio de plan programado</p>
              <p className="text-xs text-ink-muted leading-relaxed">
                Tu plan actual (<strong className="text-ink">{planActivo.nombre}</strong>) estará activo hasta el <strong className="text-ink">{formatFechaLarga(new Date(espacio.downgradePendiente.activaEn))}</strong>.
                A partir de esa fecha se activará <strong className="text-ink">{espacio.downgradePendiente.planNombre}</strong> ({espacio.downgradePendiente.periodoFacturacion}) a <span className="font-mono font-semibold text-ink">${(espacio.downgradePendiente.precioNuevo ?? 0).toLocaleString('es-AR')}/mes</span>.
              </p>
              <button
                onClick={handleCancelarDowngrade}
                disabled={loading}
                className="mt-3 px-3 py-1.5 text-xs font-medium text-amber-700 border border-amber-300 rounded-md hover:bg-amber-100 transition-colors disabled:opacity-50"
              >
                {loading ? 'Cancelando…' : 'Cancelar cambio programado'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Estado de la suscripción (solo con plan activo, no admin) ── */}
      {!isSuperAdmin && suscripta && <div className="bg-surface-100 border border-border rounded-xl p-5">
        <h2 className="font-semibold text-sm text-ink mb-3">Estado de la suscripción</h2>
        {pendiente ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 bg-danger/5 border border-danger/20 rounded-lg px-4 py-3">
              <span className="text-danger mt-0.5 shrink-0">⚠</span>
              <div>
                <p className="text-sm font-medium text-danger">Cancelación solicitada</p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Activo hasta el <strong>{espacio.proximaRenovacion ? formatFechaLarga(new Date(espacio.proximaRenovacion)) : lastDayOfCurrentMonth()}</strong>. Sin cobros a partir de esa fecha.
                </p>
              </div>
            </div>
            <button onClick={handleReactivar} disabled={loading}
              className="self-start px-4 py-2 text-sm font-medium border border-border rounded-md hover:bg-surface-200 transition-colors disabled:opacity-50">
              {loading ? 'Procesando…' : 'Revertir cancelación'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink-muted">Tu suscripción está activa y se debita automáticamente con Mercado Pago. Podés cancelarla en cualquier momento.</p>
            <button onClick={() => setCancelOpen(true)}
              className="self-start px-4 py-2 text-sm font-medium text-danger border border-danger/30 rounded-md hover:bg-danger/5 transition-colors">
              Cancelar suscripción
            </button>
          </div>
        )}
        {error && <p className="mt-3 text-xs text-danger">{error}</p>}
      </div>}

      {cobroPlan && (
        <CuandoCobrarModal
          plan={cobroPlan}
          periodo={periodo}
          trial={trial}
          cupon={cuponValido}
          loading={loading}
          error={error}
          onConfirm={cobrarAhora => iniciarSuscripcion(cobroPlan, cobrarAhora)}
          onClose={() => { setCobroPlan(null); setError(''); }}
        />
      )}
      {cancelOpen && (
        <CancelSubscriptionModal
          nombre={espacio.nombre}
          fechaActivo={espacio.proximaRenovacion}
          loading={loading}
          error={error}
          onConfirm={handleCancelar}
          onClose={() => { setCancelOpen(false); setError(''); }}
        />
      )}
      {cambiarPlanOpen && activa && planActivo && (
        <CambiarPlanModal
          espacio={espacio}
          planes={planesDB}
          currentPlan={planActivo}
          currentPeriodo={periodoActivo}
          loading={loading}
          error={error}
          onClose={() => { setCambiarPlanOpen(false); setError(''); }}
          onUpgrade={handleUpgrade}
          onDowngrade={handleDowngrade}
        />
      )}
    </div>
  );
}

// ── Tab: Notificaciones ──────────────────────────────────────────────────────

function TabNotificaciones({ espacio }) {
  const { user } = useAuth();
  const uid = user?.uid;
  const [soportado, setSoportado] = useState(null);
  const [permiso, setPermiso] = useState(permisoActual());
  const [activo, setActivo] = useState(() => activadoEnEsteNavegador(uid));
  const [ocupado, setOcupado] = useState(false);
  const [prefs, setPrefs] = useState(null);
  const [error, setError] = useState('');
  const [seguidores, setSeguidores] = useState(null);

  useEffect(() => { notificacionesSoportadas().then(setSoportado); }, []);
  useEffect(() => (uid ? escucharPreferencias(uid, setPrefs) : undefined), [uid]);
  useEffect(() => {
    seguidoresDeMiEspacio({ espacioId: espacio.id }, { fetchPolicy: 'SERVER_ONLY' })
      .then(r => setSeguidores(r.data?.seguidores?.length ?? 0))
      .catch(() => setSeguidores(null));
  }, [espacio.id]);

  const valor = (k) => prefs?.[k] !== false;
  const todasActivas = TIPOS_TENANT.every(t => valor(t.key));

  async function guardar(cambios) {
    const nuevas = { ...(prefs || {}), ...cambios };
    setPrefs(nuevas);
    setError('');
    try { await guardarPreferencias(uid, nuevas); }
    catch { setError('No se pudo guardar. Probá de nuevo.'); }
  }

  async function activarNavegador() {
    setOcupado(true); setError('');
    try {
      const r = await activarEnEsteNavegador(uid);
      setPermiso(permisoActual());
      setActivo(r === 'granted');
      if (r === 'error') setError('No se pudo activar en este navegador. Probá de nuevo en unos minutos.');
    } catch (e) {
      console.warn('[notificaciones]', e);
      setError('No se pudo activar en este navegador. Probá de nuevo en unos minutos.');
    }
    setOcupado(false);
  }

  async function desactivarNavegador() {
    setOcupado(true); setError('');
    try { await desactivarEnEsteNavegador(uid); } catch { /* sigue desactivado localmente */ }
    setActivo(false);
    setOcupado(false);
  }

  let estado;
  if (soportado === false) estado = 'Este navegador no admite notificaciones. Probá con Chrome, Edge o Firefox actualizados.';
  else if (permiso === 'denied') estado = 'Las notificaciones están bloqueadas para antologico.app. Habilitalas desde el candado de la barra de direcciones y volvé a esta pestaña.';
  else if (activo) estado = 'Activadas en este navegador. Te llegan aunque el panel esté cerrado.';
  else estado = 'Desactivadas en este navegador.';

  return (
    <div className="flex flex-col gap-6">
      <section className="p-5 bg-surface-0 border border-border rounded-xl">
        <h2 className="font-display text-lg text-ink mb-1">Este navegador</h2>
        <p className="text-sm text-ink-muted mb-4">{estado}</p>
        {soportado && permiso !== 'denied' && (
          activo ? (
            <button onClick={desactivarNavegador} disabled={ocupado}
              className="px-4 py-2 text-sm font-medium text-ink border border-border rounded-md hover:bg-surface-200 disabled:opacity-50">
              {ocupado ? 'Procesando…' : 'Desactivar en este navegador'}
            </button>
          ) : (
            <button onClick={activarNavegador} disabled={ocupado}
              className="px-4 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary/90 rounded-md disabled:opacity-50">
              {ocupado ? 'Activando…' : 'Activar en este navegador'}
            </button>
          )
        )}
      </section>

      <section className="p-5 bg-surface-0 border border-border rounded-xl">
        <div className="flex items-start justify-between gap-4 pb-4 mb-1 border-b border-border">
          <div>
            <h2 className="font-display text-lg text-ink mb-1">Qué querés recibir</h2>
            <p className="text-sm text-ink-muted">Se aplica a todos los navegadores donde las activaste.</p>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-ink shrink-0">
            Todas
            <Toggle checked={todasActivas} disabled={!prefs}
              onChange={v => guardar(Object.fromEntries(TIPOS_TENANT.map(t => [t.key, v])))} />
          </label>
        </div>
        {TIPOS_TENANT.map(t => (
          <div key={t.key} className="flex items-center justify-between gap-4 py-3 border-b border-border last:border-b-0">
            <div>
              <p className="text-sm font-medium text-ink">{t.label}</p>
              <p className="text-xs text-ink-muted">{t.hint}</p>
            </div>
            <Toggle checked={valor(t.key)} disabled={!prefs} onChange={v => guardar({ [t.key]: v })} />
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 pt-4 mt-1 border-t border-border">
          <div>
            <p className="text-sm font-medium text-ink">Sonido</p>
            <p className="text-xs text-ink-muted">Un aviso sonoro suave al llegar cada notificación.</p>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={sonarAviso} className="text-xs text-primary hover:underline">Probar</button>
            <Toggle checked={valor('sonido')} disabled={!prefs} onChange={v => guardar({ sonido: v })} />
          </div>
        </div>
        {error && <p className="mt-3 text-xs text-danger">{error}</p>}
      </section>

      {seguidores != null && (
        <p className="text-sm text-ink-muted">
          Tu espacio tiene <span className="font-mono text-ink">{seguidores}</span> {seguidores === 1 ? 'seguidor' : 'seguidores'} en la app.
        </p>
      )}
    </div>
  );
}

// ── Root ──────────────────────────────────────────────────────────────────────

export default function Configuracion() {
  const { activeEspacio, espacios, refresh } = useEspacio();
  const [tab, setTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mp')) return 'cobros';
    if (params.get('sub_ref') || params.get('tab') === 'suscripcion') return 'suscripcion';
    if (params.get('tab') === 'notificaciones') return 'notificaciones';
    return sessionStorage.getItem('config_tab') || 'espacio';
  });

  function handleSetTab(t) {
    setTab(t);
    sessionStorage.setItem('config_tab', t);
  }

  if (!activeEspacio) return null;

  return (
    <Layout>
      {/* Bloqueo solo en celulares (< 768 px); tablets, notebooks y PC ven el panel */}
      <div className="md:hidden flex flex-col items-center justify-center min-h-[60vh] text-center px-6">
        <svg className="w-10 h-10 mb-4 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="12" rx="1.5" />
          <path d="M2 20h20" />
        </svg>
        <h2 className="font-display text-xl text-ink mb-2">Necesitás una pantalla más grande</h2>
        <p className="text-sm text-ink-muted max-w-xs">
          El panel de Configuración no está disponible en celulares.
          Accedé desde una tablet, notebook o computadora para personalizar tu espacio.
        </p>
      </div>

      <div className="hidden md:block w-full max-w-4xl">
        <h1 className="font-display text-3xl text-ink mb-1">Configuración</h1>
        <p className="text-sm text-ink-muted mb-6">{activeEspacio.nombre}</p>

        <div className="flex gap-1 mb-7 border-b border-border overflow-x-auto overflow-y-hidden">
          {TABS.map(t => (
            <button key={t.key} onClick={() => handleSetTab(t.key)}
              className={`shrink-0 whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors border-b-2 ${tab === t.key ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'espacio'     && <TabEspacio     espacio={activeEspacio} refresh={refresh} />}
        {tab === 'identidad'   && <TabIdentidad   espacio={activeEspacio} refresh={refresh} />}
        {tab === 'tyc'         && <TabTerminos    espacio={activeEspacio} refresh={refresh} />}
        {tab === 'cobros'      && <TabCobros      espacio={activeEspacio} refresh={refresh} />}
        {tab === 'suscripcion' && <TabSuscripcion espacio={activeEspacio} espacios={espacios} refresh={refresh} />}
        {tab === 'notificaciones' && <TabNotificaciones espacio={activeEspacio} />}
      </div>
    </Layout>
  );
}
