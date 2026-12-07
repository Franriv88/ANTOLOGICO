import { useEffect, useRef, useState, useLayoutEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { espacios as espaciosApi, workshops as workshopsApi, reservas as reservasApi } from '../services/api';
import { getSlotStatus } from '../lib/slotStatus';
import { loginGoogle, loginEmail, register, logout, subscribeAuth, authErrorMsg, sendPasswordReset, checkRedirectResult, updateUserProfile, completeLinkedLogin } from '../services/userAuth';
import LinkAccountModal from '../components/LinkAccountModal';
import { pendingGoogleFromError } from '../lib/accountLink';
import mpLogo from '../assets/Mercado_Pago.png';
import { SocialIconsRow } from '../components/SocialIcons';
import { trackReserva } from '../lib/analytics';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { FullScreenLoader } from '../components/AntologicoLoader';
import useRealtimeQuery from '../hooks/useRealtimeQuery';
import { listPublicWorkshopsByEspacioRef } from '../dataconnect-generated';
import { useTerminos } from '../lib/terminos';
import { TerminosCheckbox, TerminosGate } from '../components/Terminos';
import { sanitizeHtml, htmlToText } from '../lib/sanitize';
import { yaRealizado, encuentros } from '../lib/talleres';
import { TIPO_CONFIG, tituloDescripcion } from '../lib/tipoWorkshop';
import { prepararComprobante, ACCEPT_COMPROBANTE, MAX_COMPROBANTE_MB } from '../lib/comprobante';

const MP_WORKER_URL = 'https://antologico-mp.franriv2388.workers.dev';
// SlotBadge no se usa aquí — reemplazado por PublicSlotBadge con fondo sólido

// Badge con fondo sólido para legibilidad sobre cualquier imagen o color
// Solo muestra Disponible/Agotado — nunca revela cantidad de cupos restantes
const SLOT_SOLID = {
  DISPONIBLE: { label: 'Disponible', bg: '#10B981', text: '#fff' },
  AGOTADO:    { label: 'Agotado',    bg: '#DC2626', text: '#fff' },
};
function PublicSlotBadge({ status }) {
  const key = status === 'AGOTADO' ? 'AGOTADO' : 'DISPONIBLE';
  const cfg = SLOT_SOLID[key];
  return (
    <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold shadow-sm" style={{ backgroundColor: cfg.bg, color: cfg.text }}>
      {cfg.label}
    </span>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatFecha(iso) {
  return new Date(iso).toLocaleDateString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}

function formatHora(iso) {
  return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
}

function formatDiaCorto(d) {
  return d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' });
}

function formatPrecio(n) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n);
}

function parseBrand(espacio) {
  const bc = espacio?.brandColors;
  const palette = Array.isArray(bc) ? bc : (bc?.palette ?? []);
  const roles   = (!bc || Array.isArray(bc)) ? {} : (bc.roles ?? {});
  const primary   = roles.primary   || palette[0] || '#E85D4A';
  const secondary = roles.secondary || palette[1] || '#B98527';
  const button    = roles.button    || primary;
  const bg        = roles.bg        || '#FAF8F4';
  const card      = roles.card      || '#ffffff';
  const textCard  = roles.textCard  || (contrastText(card) === '#ffffff' ? '#f0f0f0' : '#2B241A');
  return { primary, secondary, button, bg, card, textCard };
}

function contrastText(hex) {
  if (!hex?.startsWith('#') || hex.length < 7) return '#ffffff';
  const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return (0.299*r + 0.587*g + 0.114*b)/255 > 0.5 ? '#1A1611' : '#ffffff';
}

// ── AuthModal ─────────────────────────────────────────────────────────────────

function AuthModal({ brand, onClose, onSuccess }) {
  const terminos = useTerminos('usuarios');
  const [aceptoTerminos, setAceptoTerminos] = useState(false);
  const [tab,        setTab]        = useState('login');
  const [nombre,     setNombre]     = useState('');
  const [apellido,   setApellido]   = useState('');
  const [email,      setEmail]      = useState('');
  const [telefono,   setTelefono]   = useState('');
  const [password,   setPassword]   = useState('');
  const [loading,    setLoading]    = useState(false);
  const [error,      setError]      = useState('');
  // "Olvidé mi contraseña"
  const [resetMode,  setResetMode]  = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetDone,  setResetDone]  = useState(false);
  const [resetErr,   setResetErr]   = useState('');
  // verificación de email tras registro
  const [verifyEmail, setVerifyEmail] = useState(null); // null o email string
  const [pendingAuth, setPendingAuth] = useState(null);
  // Vincular Google y contraseña en una misma cuenta (ver lib/accountLink)
  const [link, setLink] = useState(null);

  const INPUT = 'w-full px-3 py-2 bg-white border border-[#D2C4A8] rounded-lg text-sm text-[#2B241A] focus:outline-none focus:ring-2 focus:ring-offset-1';
  const LABEL = 'block text-xs font-medium text-[#6B5F4C] mb-1';

  async function handleGoogle() {
    setLoading('google'); setError('');
    try {
      const result = await loginGoogle();
      if (result) onSuccess(result);
    } catch (e) {
      const pending = pendingGoogleFromError(e);
      if (pending) setLink({ mode: 'add-google', ...pending });
      else setError(authErrorMsg(e.code));
      setLoading(false);
    }
  }

  async function handleLinked(user) {
    const mode = link?.mode;
    setLink(null);
    setLoading('form');
    try {
      onSuccess(await completeLinkedLogin(user, mode === 'add-password'
        ? { nombre: nombre.trim(), apellido: apellido.trim(), telefono: telefono.trim(), terminosVersion: terminos?.version }
        : {}));
    } catch (e) { setError(authErrorMsg(e.code)); setLoading(false); }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading('form'); setError('');
    try {
      if (tab === 'login') {
        onSuccess(await loginEmail(email, password));
      } else {
        if (!nombre.trim()) { setError('El nombre es requerido'); setLoading(false); return; }
        if (!apellido.trim()) { setError('El apellido es requerido'); setLoading(false); return; }
        if (terminos && !aceptoTerminos) { setError('Tenés que aceptar los términos y condiciones'); setLoading(false); return; }
        const result = await register(email, password, nombre.trim(), telefono.trim(), terminos?.version, apellido.trim());
        // Muestra pantalla de verificación antes de continuar
        setPendingAuth(result);
        setVerifyEmail(email.trim());
        setLoading(false);
      }
    } catch (e) {
      if (tab !== 'login' && e.code === 'auth/email-already-in-use') {
        setLink({ mode: 'add-password', email: email.trim(), password });
        setLoading(false);
        return;
      }
      if (tab === 'login' && (e.code === 'auth/user-not-found' || e.code === 'auth/invalid-credential')) {
        setError('NO_ACCOUNT');
      } else {
        setError(authErrorMsg(e.code));
      }
      setLoading(false);
    }
  }

  async function handleReset(e) {
    e.preventDefault();
    if (!resetEmail.trim()) { setResetErr('Ingresá tu email'); return; }
    setLoading('reset'); setResetErr('');
    try {
      await sendPasswordReset(resetEmail.trim());
      setResetDone(true);
    } catch (e) {
      setResetErr(e.code === 'auth/user-not-found' ? 'No existe una cuenta con ese email' : 'No pudimos enviar el email. Intentá de nuevo.');
    } finally {
      setLoading(false);
    }
  }

  // ── Pantalla: verificación de email enviada ──────────────────────────────────
  if (verifyEmail) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/55" onClick={onClose} />
        <div className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden p-6 text-center">
          <div className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center" style={{ backgroundColor: brand.button + '22' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={brand.button} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
              <polyline points="22,6 12,13 2,6"/>
            </svg>
          </div>
          <h3 className="font-display text-lg text-[#1A1611] mb-1">¡Cuenta creada!</h3>
          <p className="text-sm text-[#6B5F4C] mb-1">Te enviamos un email de verificación a:</p>
          <p className="text-sm font-semibold text-[#2B241A] mb-4">{verifyEmail}</p>
          <p className="text-xs text-[#9B9083] mb-5">Revisá tu bandeja (y el spam) para confirmar tu cuenta. Podés continuar ahora si querés.</p>
          <button
            onClick={() => { if (pendingAuth) onSuccess(pendingAuth); else onClose(); }}
            className="w-full py-2.5 rounded-xl text-sm font-bold mb-2"
            style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}>
            Continuar
          </button>
          <button onClick={onClose} className="w-full py-2 text-xs text-[#6B5F4C] hover:text-[#2B241A] transition-colors">
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  // ── Pantalla: recuperar contraseña ───────────────────────────────────────────
  if (resetMode) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/55" onClick={onClose} />
        <div className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
          <div className="px-6 pt-6 pb-2">
            <h3 className="font-display text-lg text-[#1A1611] mb-1">Recuperar contraseña</h3>
            <p className="text-sm text-[#6B5F4C] mb-5">Te enviamos un enlace para crear una nueva contraseña.</p>
            {resetDone ? (
              <div className="flex flex-col gap-3 pb-2">
                <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
                  <svg width="16" height="16" className="mt-0.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                  <p className="text-sm text-emerald-800">¡Listo! Revisá tu email — el enlace llega en unos segundos.</p>
                </div>
                <button onClick={() => { setResetMode(false); setResetDone(false); setResetEmail(''); }}
                  className="w-full py-2.5 rounded-xl text-sm font-bold mt-1"
                  style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}>
                  Volver al inicio de sesión
                </button>
              </div>
            ) : (
              <form onSubmit={handleReset} className="flex flex-col gap-3 pb-2">
                <div>
                  <label className={LABEL}>Email *</label>
                  <input type="email" autoFocus value={resetEmail} onChange={e => setResetEmail(e.target.value)} placeholder="tu@email.com" className={INPUT} />
                </div>
                {resetErr && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{resetErr}</p>}
                <button type="submit" disabled={!!loading}
                  className="w-full py-2.5 rounded-xl text-sm font-bold transition-opacity disabled:opacity-50 mt-1"
                  style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}>
                  {loading === 'reset' ? 'Enviando…' : 'Enviar enlace de recuperación'}
                </button>
              </form>
            )}
          </div>
          <button type="button" onClick={() => setResetMode(false)}
            className="w-full py-3 text-xs text-[#6B5F4C] hover:text-[#2B241A] text-center transition-colors border-t border-[#D2C4A8]">
            ← Volver
          </button>
        </div>
      </div>
    );
  }

  // ── Pantalla principal: login / registro ──────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <LinkAccountModal
        link={link}
        accent={brand.button}
        accentText={contrastText(brand.button)}
        onDone={handleLinked}
        onCancel={() => setLink(null)}
        onLogin={() => { const em = link?.email || ''; setLink(null); setTab('login'); setEmail(em); setPassword(''); setError(''); }}
      />
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="px-6 pt-6 pb-2">
          {/* Tabs */}
          <div className="flex gap-1 p-1 bg-[#F0EAE0] rounded-xl mb-5">
            {['login', 'register'].map(t => (
              <button key={t} type="button" onClick={() => { setTab(t); setError(''); }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === t ? 'bg-white shadow-sm text-[#1A1611]' : 'text-[#6B5F4C] hover:text-[#1A1611]'}`}>
                {t === 'login' ? 'Ingresar' : 'Crear cuenta'}
              </button>
            ))}
          </div>

          {/* Google */}
          <button type="button" onClick={handleGoogle} disabled={!!loading}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 border border-[#D2C4A8] rounded-xl bg-white hover:bg-[#F8F5F0] transition-colors text-sm font-medium text-[#1A1611] mb-4 disabled:opacity-60">
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            {loading === 'google' ? 'Conectando…' : 'Continuar con Google'}
          </button>

          <div className="flex items-center gap-3 mb-4">
            <div className="flex-1 h-px bg-[#D2C4A8]" /><span className="text-xs text-[#9B9083]">o</span><div className="flex-1 h-px bg-[#D2C4A8]" />
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3 pb-2">
            {tab === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL}>Nombre *</label>
                    <input type="text" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Tu nombre" autoFocus autoComplete="given-name" className={INPUT} />
                  </div>
                  <div>
                    <label className={LABEL}>Apellido *</label>
                    <input type="text" value={apellido} onChange={e => setApellido(e.target.value)} placeholder="Tu apellido" autoComplete="family-name" className={INPUT} />
                  </div>
                </div>
                <div>
                  <label className={LABEL}>Teléfono</label>
                  <input type="tel" value={telefono} onChange={e => setTelefono(e.target.value)} placeholder="+54 9 11 1234-5678" className={INPUT} />
                </div>
              </>
            )}
            <div>
              <label className={LABEL}>Email *</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@email.com" autoFocus={tab === 'login'} className={INPUT} />
            </div>
            <div>
              <label className={LABEL}>Contraseña *</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={tab === 'register' ? 'Mínimo 6 caracteres' : '••••••••'} className={INPUT} />
              {tab === 'login' && (
                <button type="button" onClick={() => { setResetEmail(email); setResetMode(true); }}
                  className="text-xs text-[#9B9083] hover:text-[#6B5F4C] mt-1.5 float-right transition-colors">
                  ¿Olvidaste tu contraseña?
                </button>
              )}
            </div>
            {error === 'NO_ACCOUNT' ? (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 clear-both">
                <p className="text-xs text-amber-800 mb-1.5">No existe una cuenta con ese email.</p>
                <button type="button" onClick={() => { setTab('register'); setError(''); }}
                  className="text-xs font-semibold underline" style={{ color: brand.button }}>
                  Crear cuenta →
                </button>
              </div>
            ) : error ? (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 clear-both">{error}</p>
            ) : null}
            {tab === 'register' && (
              <div className="clear-both">
                <TerminosCheckbox vigente={terminos} checked={aceptoTerminos} onChange={setAceptoTerminos} color={brand.button} />
              </div>
            )}
            <button type="submit" disabled={!!loading || (tab === 'register' && !!terminos && !aceptoTerminos)}
              className="w-full py-2.5 rounded-xl text-sm font-bold transition-opacity disabled:opacity-50 mt-1 clear-both"
              style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}>
              {loading === 'form' ? (tab === 'login' ? 'Ingresando…' : 'Creando cuenta…') : (tab === 'login' ? 'Ingresar' : 'Crear cuenta')}
            </button>
          </form>
        </div>
        <button type="button" onClick={onClose} className="w-full py-3 text-xs text-[#6B5F4C] hover:text-[#2B241A] text-center transition-colors border-t border-[#D2C4A8]">
          Cancelar
        </button>
      </div>
    </div>
  );
}

// Nombre y apellido para precargar la reserva. Los perfiles anteriores al registro
// con apellido tienen el nombre completo en un solo campo: se separa en el primer
// espacio y la persona lo corrige si hace falta.
function nombreYApellidoDe(profile, fallback) {
  if (profile?.apellido) return { nombre: profile.nombre || '', apellido: profile.apellido };
  const partes = String(profile?.nombre || fallback || '').trim().split(/\s+/).filter(Boolean);
  return { nombre: partes[0] || '', apellido: partes.slice(1).join(' ') };
}

// ── BookingModal ──────────────────────────────────────────────────────────────

function BookingModal({ workshop, brand, prefill, tenantId, cobros, cobrosLinks, tyc, onConfirm, onLinkEnviado, onClose }) {
  const [cantidad,  setCantidad]  = useState(1);
  const [sinMasCupos, setSinMasCupos] = useState(false);
  // Un participante por cupo, con nombre y apellido por separado (el primero es quien reserva).
  const [participantes, setParticipantes] = useState([{ nombre: prefill?.nombre ?? '', apellido: prefill?.apellido ?? '' }]);
  const nombres   = participantes.map(p => `${p.nombre.trim()} ${p.apellido.trim()}`.trim());
  const apellidos = participantes.map(p => p.apellido.trim());
  const [email,    setEmail]    = useState(prefill?.email    ?? '');
  const [telefono, setTelefono] = useState(prefill?.telefono ?? '');
  const [loading,  setLoading]  = useState(false);
  const [error,       setError]       = useState('');
  const [tenantMpReady,   setTenantMpReady]   = useState(false);
  const [tycAccepted,     setTycAccepted]     = useState(!tyc);
  const [showTyc,         setShowTyc]         = useState(false);
  // Reserva con link de pago: el link elegido y el comprobante adjunto.
  const [linkSel,         setLinkSel]         = useState(null);
  const [comprobante,     setComprobante]     = useState(null);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);

  useEffect(() => {
    fetch(`${MP_WORKER_URL}/tenant-mp-config?tenantId=${tenantId}`)
      .then(r => r.json())
      .then(d => setTenantMpReady(!!d.connected))
      .catch(() => setTenantMpReady(false));
  }, [tenantId]);

  const cuposLive = workshop.cuposDisponibles ?? 0;
  const agotado = cuposLive <= 0;

  useEffect(() => {
    if (cuposLive > 0 && cantidad > cuposLive) {
      setCantidad(cuposLive);
      setParticipantes(prev => prev.slice(0, cuposLive));
    }
  }, [cuposLive, cantidad]);

  const INPUT = 'w-full px-3 py-2 bg-white border border-[#D2C4A8] rounded-lg text-sm text-[#2B241A] focus:outline-none focus:ring-2 focus:ring-offset-1';
  const LABEL = 'block text-xs font-medium text-[#6B5F4C] mb-1';

  // Tope en el propio formulario: con el máximo alcanzado, "+" avisa que no
  // quedan más cupos y los campos de participantes quedan en ese máximo.
  function adjustCantidad(delta) {
    const max = Math.max(1, workshop.cuposDisponibles ?? 1);
    if (delta > 0 && cantidad >= max) { setSinMasCupos(true); return; }
    setSinMasCupos(false);
    const next = Math.max(1, Math.min(max, cantidad + delta));
    setCantidad(next);
    setParticipantes(prev => {
      const arr = [...prev];
      while (arr.length < next) arr.push({ nombre: '', apellido: '' });
      return arr.slice(0, next);
    });
  }

  function updateParticipante(i, campo, val) {
    setParticipantes(prev => { const a = [...prev]; a[i] = { ...a[i], [campo]: val }; return a; });
    setError('');
  }

  function validateForm() {
    if (agotado) { setError('Esta actividad se agotó.'); return false; }
    if (cantidad > cuposLive) { setError(`Solo quedan ${cuposLive} cupo${cuposLive === 1 ? '' : 's'}.`); return false; }
    if (participantes.some(p => !p.nombre.trim() || !p.apellido.trim())) {
      setError(cantidad > 1 ? 'Completá el nombre y el apellido de cada participante' : 'El nombre y el apellido son requeridos');
      return false;
    }
    if (!email.trim() || !email.includes('@')) { setError('Email inválido'); return false; }
    if (!telefono.trim()) { setError('El teléfono es requerido'); return false; }
    if (tyc && !tycAccepted) { setError('Debés aceptar los términos y condiciones'); return false; }
    return true;
  }

  const headerBg  = workshop.headerType === 'COLOR' && workshop.headerValue ? workshop.headerValue : brand.primary;
  const headerImg = workshop.headerType === 'IMAGE' && workshop.headerValue ? workshop.headerValue : null;

  async function handleSubmitEfectivo() {
    if (!validateForm()) return;
    setLoading('EFECTIVO');
    setError('');
    try {
      const grupoId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
      // Una por una: si otra persona toma el último cupo en el medio, se sabe
      // exactamente cuántos cupos quedaron reservados.
      const reservas = [];
      try {
        for (let i = 0; i < nombres.length; i++) {
          reservas.push(await reservasApi.create(workshop.id, {
            nombre:   nombres[i],
            apellido: apellidos[i],
            titular:  nombres[0],
            email:    email.trim(),
            telefono: telefono.trim(),
            metodoPago: 'EFECTIVO',
            grupoId,
          }));
        }
      } catch (err) {
        if (reservas.length === 0) throw err;
        setError(`Se reservaron ${reservas.length} de ${nombres.length} cupos (${nombres.slice(0, reservas.length).join(', ')}): otra persona tomó los últimos lugares mientras reservabas. Podés ver o cancelar la reserva en Mis reservas.`);
        return;
      }
      onConfirm(reservas);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoToMP() {
    if (!validateForm()) return;
    setLoading('MERCADO_PAGO');
    setError('');
    try {
      const { data } = await httpsCallable(functions, 'crearPagoTaller')({
        workshopId: workshop.id,
        cantidad,
        nombres,
        apellidos,
        email:      email.trim(),
        telefono:   telefono.trim(),
        plataforma: 'web',
        returnUrl:  `${window.location.origin}${window.location.pathname}`,
      });
      if (!data?.initPoint) throw new Error('No se pudo obtener el enlace de pago.');
      window.location.href = data.initPoint;
    } catch (err) {
      const generic = 'Error al crear el enlace de pago. Intentá de nuevo.';
      setError(err?.code === 'functions/internal' ? generic : (err?.message || generic));
      setLoading(false);
    }
  }

  function elegirLink(link) {
    if (!validateForm()) return;
    setLinkSel(link);
    setComprobante(null);
    setError('');
  }

  async function handleArchivo(file) {
    if (!file) return;
    setProcesandoArchivo(true);
    setError('');
    try {
      setComprobante(await prepararComprobante(file));
    } catch (err) {
      setComprobante(null);
      setError(err.message);
    } finally {
      setProcesandoArchivo(false);
    }
  }

  async function handleEnviarLink() {
    if (!validateForm()) return;
    if (!comprobante) { setError('Adjuntá la captura o el comprobante del pago para reservar.'); return; }
    setLoading('LINK');
    setError('');
    try {
      const { data } = await httpsCallable(functions, 'reservarConLink', { timeout: 120000 })({
        workshopId: workshop.id,
        linkId:     linkSel.id,
        cantidad,
        nombres,
        apellidos,
        email:      email.trim(),
        telefono:   telefono.trim(),
        comprobante: { base64: comprobante.base64, nombre: comprobante.nombre },
      });
      onLinkEnviado({
        grupo: data?.grupo || '',
        linkNombre: linkSel.nombre,
        reservas: nombres.map((n, i) => ({ id: `${data?.grupo || 'lk'}-${i}`, nombre: n, email: email.trim(), telefono: telefono.trim(), grupoId: data?.grupo })),
      });
    } catch (err) {
      const generic = 'No se pudo enviar la reserva. Intentá de nuevo.';
      setError(err?.code === 'functions/internal' ? generic : (err?.message || generic));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl w-full max-w-sm overflow-y-auto max-h-[92vh]">
        {/* Mini header del taller */}
        <div
          className="h-24 relative flex items-end p-4"
          style={{
            backgroundColor: headerBg,
            ...(headerImg && {
              backgroundImage: `url(${headerImg})`,
              backgroundSize: 'cover',
              backgroundPosition: `${workshop.headerImagePosition?.x ?? 50}% ${workshop.headerImagePosition?.y ?? 50}%`,
            }),
          }}
        >
          <div className="bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-md text-white text-xs font-mono font-bold">
            {formatPrecio(workshop.precio)}
          </div>
        </div>

        <div className="p-5">
          <h2 className="font-display text-lg text-[#1A1611] leading-snug mb-0.5">{workshop.nombre}</h2>
          <p className="text-xs text-[#6B5F4C] font-mono mb-5 capitalize">
            {formatFecha(workshop.fecha)} · {formatHora(workshop.fecha)}
          </p>

          <form onSubmit={e => e.preventDefault()} className="flex flex-col gap-3">
              {workshop.cuposDisponibles >= 1 && (
                <div>
                  <label className={LABEL}>Cantidad de cupos</label>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => adjustCantidad(-1)} disabled={cantidad <= 1}
                      className="w-8 h-8 rounded-full border border-[#D2C4A8] flex items-center justify-center text-[#2B241A] hover:bg-[#F2EDE3] disabled:opacity-30 transition-colors text-lg font-bold select-none">−</button>
                    <span className="font-mono text-sm font-semibold text-[#2B241A] min-w-[2ch] text-center">{cantidad}</span>
                    <button type="button" onClick={() => adjustCantidad(1)} aria-disabled={cantidad >= workshop.cuposDisponibles}
                      className={`w-8 h-8 rounded-full border border-[#D2C4A8] flex items-center justify-center text-[#2B241A] hover:bg-[#F2EDE3] transition-colors text-lg font-bold select-none ${cantidad >= workshop.cuposDisponibles ? 'opacity-30' : ''}`}>+</button>
                    <span className="text-xs text-[#6B5F4C]">cupo{cantidad !== 1 ? 's' : ''}</span>
                  </div>
                  {sinMasCupos && (
                    <p role="status" className="mt-1.5 text-xs font-medium text-[#B4432F]">No quedan más cupos disponibles.</p>
                  )}
                </div>
              )}
              {participantes.map((p, i) => (
                <div key={i}>
                  {cantidad > 1 && <p className={LABEL}>Participante {i + 1}</p>}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={LABEL}>Nombre *</label>
                      <input
                        type="text"
                        value={p.nombre}
                        onChange={e => updateParticipante(i, 'nombre', e.target.value)}
                        placeholder={i === 0 ? 'Tu nombre' : 'Nombre'}
                        autoComplete={i === 0 ? 'given-name' : 'off'}
                        autoFocus={i === 0}
                        className={INPUT}
                        style={{ '--tw-ring-color': brand.primary }}
                      />
                    </div>
                    <div>
                      <label className={LABEL}>Apellido *</label>
                      <input
                        type="text"
                        value={p.apellido}
                        onChange={e => updateParticipante(i, 'apellido', e.target.value)}
                        placeholder={i === 0 ? 'Tu apellido' : 'Apellido'}
                        autoComplete={i === 0 ? 'family-name' : 'off'}
                        className={INPUT}
                        style={{ '--tw-ring-color': brand.primary }}
                      />
                    </div>
                  </div>
                </div>
              ))}
              <div>
                <label className={LABEL}>Email *</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError(''); }}
                  placeholder="tu@email.com"
                  className={INPUT}
                  style={{ '--tw-ring-color': brand.primary }}
                />
              </div>
              <div>
                <label className={LABEL}>Teléfono *</label>
                <input
                  type="tel"
                  value={telefono}
                  onChange={e => { setTelefono(e.target.value); setError(''); }}
                  placeholder="+54 9 11 1234-5678"
                  className={INPUT}
                  style={{ '--tw-ring-color': brand.primary }}
                />
              </div>
              {error && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
              )}
              {tyc && (
                <div className="flex items-start gap-2.5 p-3 bg-[#FAF7F2] rounded-xl border border-[#E5DDD0]">
                  <input
                    type="checkbox"
                    id="tyc-accept"
                    checked={tycAccepted}
                    onChange={e => setTycAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-[#D2C4A8] accent-[#E85D4A] flex-shrink-0"
                  />
                  <label htmlFor="tyc-accept" className="text-xs text-[#6B5F4C] leading-relaxed">
                    Leí y acepto los{' '}
                    <button type="button" onClick={() => setShowTyc(true)} className="underline font-medium text-[#2B241A] hover:text-[#E85D4A]">
                      términos y condiciones
                    </button>
                  </label>
                </div>
              )}
              {showTyc && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={() => setShowTyc(false)}>
                  <div className="bg-white rounded-2xl max-w-lg w-full max-h-[80vh] overflow-y-auto shadow-xl" onClick={e => e.stopPropagation()}>
                    <div className="sticky top-0 bg-white border-b border-[#E5DDD0] px-5 py-3 flex items-center justify-between">
                      <h3 className="font-semibold text-sm text-[#2B241A]">Términos y condiciones</h3>
                      <button type="button" onClick={() => setShowTyc(false)} className="text-[#9B9083] hover:text-[#2B241A]">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    </div>
                    <div className="px-5 py-4 prose prose-sm max-w-none text-[#2B241A] text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: sanitizeHtml(tyc) }} />
                  </div>
                </div>
              )}
              {(() => {
                // Determine which methods to show based on workshop.metodosPago
                // AND the espacio's cobros config (only show methods the tenant has enabled)
                const mp = Array.isArray(workshop.metodosPago) && workshop.metodosPago.length > 0
                  ? workshop.metodosPago
                  : null; // null = show all enabled in cobros

                const cobrosEfectivo    = cobros?.efectivo    ?? false;
                const cobrosMercadoPago = cobros?.mercadoPago ?? false;
                const cobrosLinksDePago = cobros?.linksDePago ?? false;

                const showEfectivo    = cobrosEfectivo    && (!mp || mp.includes('efectivo'));
                const showMercadoPago = cobrosMercadoPago && (!mp || mp.includes('mercadopago'));
                const linkIds         = cobrosLinksDePago
                  ? (mp ? mp.filter(id => id.startsWith('link-')) : (cobros?.links ?? []).map(l => `link-${l.id}`))
                  : [];

                // cobrosLinks comes from the espacio.cobros.links loaded by the page
                const links = cobrosLinks ?? [];

                if (linkSel && !agotado) {
                  const href = /^https?:\/\//i.test(linkSel.url) ? linkSel.url : `https://${linkSel.url}`;
                  return (
                    <div className="flex flex-col gap-2.5 mt-1">
                      <div className="p-3 rounded-xl border border-[#E5C9A0] bg-[#FBF3E6] text-xs text-[#5C4A2E] leading-relaxed">
                        <p className="font-semibold text-[#2B241A] mb-1">Pagar con {linkSel.nombre}</p>
                        <ol className="list-decimal pl-4 space-y-0.5">
                          <li>Abrí el link y hacé el pago.</li>
                          <li>Adjuntá la captura de pantalla del pago aprobado o el comprobante (imagen o PDF).</li>
                          <li>Enviá la reserva. Queda <b>pendiente</b> hasta que el organizador revise el comprobante y apruebe el pago.</li>
                        </ol>
                        <p className="mt-1.5">Sin el comprobante no se puede reservar con link de pago.</p>
                      </div>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 rounded-xl text-sm font-semibold border border-[#D2C4A8] text-[#2B241A] hover:bg-[#F2EDE3] transition-colors flex items-center justify-center gap-2"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
                        </svg>
                        Abrir link de pago
                      </a>
                      <label
                        className="w-full rounded-xl border-2 border-dashed border-[#D2C4A8] bg-white px-3 py-3 text-center cursor-pointer hover:bg-[#F7F2EA] transition-colors"
                        onDragOver={e => e.preventDefault()}
                        onDrop={e => { e.preventDefault(); handleArchivo(e.dataTransfer.files?.[0]); }}
                      >
                        <input type="file" accept={ACCEPT_COMPROBANTE} className="hidden" onChange={e => { handleArchivo(e.target.files?.[0]); e.target.value = ''; }} />
                        {procesandoArchivo ? (
                          <span className="text-xs text-[#6B5F4C]">Procesando archivo…</span>
                        ) : comprobante ? (
                          <span className="flex items-center gap-2.5 text-left">
                            {comprobante.preview
                              ? <img src={comprobante.preview} alt="Comprobante" className="w-12 h-12 rounded-md object-cover border border-[#E5DDD0] flex-shrink-0" />
                              : (
                                <span className="w-12 h-12 rounded-md border border-[#E5DDD0] bg-[#F2EDE3] flex items-center justify-center flex-shrink-0">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B5F4C" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                                </span>
                              )}
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold text-[#2B241A] truncate">{comprobante.nombre}</span>
                              <span className="block text-[11px] text-[#6B5F4C]">Tocá para cambiar el archivo</span>
                            </span>
                          </span>
                        ) : (
                          <span className="flex flex-col items-center gap-1">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B5F4C" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                            <span className="text-xs font-semibold text-[#2B241A]">Adjuntar comprobante *</span>
                            <span className="text-[11px] text-[#6B5F4C]">Captura o PDF · hasta {MAX_COMPROBANTE_MB} MB</span>
                          </span>
                        )}
                      </label>
                      <button
                        type="button"
                        onClick={handleEnviarLink}
                        disabled={!!loading || procesandoArchivo || !comprobante}
                        className="w-full py-2.5 rounded-xl text-sm font-semibold transition-opacity disabled:opacity-50"
                        style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}
                      >
                        {loading === 'LINK' ? 'Enviando…' : 'Enviar reserva con comprobante'}
                      </button>
                      <button type="button" onClick={() => { setLinkSel(null); setComprobante(null); setError(''); }} className="text-xs text-[#6B5F4C] hover:text-[#2B241A] underline">
                        Elegir otro medio de pago
                      </button>
                    </div>
                  );
                }

                if (agotado) {
                  return (
                    <div className="mt-1 py-2.5 rounded-xl text-sm font-semibold text-center bg-[#F2EDE3] border border-[#D2C4A8] text-[#6B5F4C]">
                      Agotado — ya no quedan cupos
                    </div>
                  );
                }

                return (
                  <div className="flex flex-col gap-2 mt-1">
                    <div className="flex gap-2">
                      {showEfectivo && (
                        <button
                          type="button"
                          onClick={handleSubmitEfectivo}
                          disabled={!!loading}
                          className="flex-1 py-2.5 rounded-xl text-sm font-semibold border border-[#D2C4A8] text-[#2B241A] hover:bg-[#F2EDE3] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {loading === 'EFECTIVO' ? 'Confirmando…' : (
                            <>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="2" y="6" width="20" height="12" rx="2"/>
                                <circle cx="12" cy="12" r="2.5"/>
                                <path d="M6 12h.01M18 12h.01"/>
                              </svg>
                              Efectivo
                            </>
                          )}
                        </button>
                      )}
                      {showMercadoPago && tenantMpReady && (
                        <button
                          type="button"
                          onClick={handleGoToMP}
                          disabled={!!loading}
                          className="flex-1 rounded-xl transition-opacity disabled:opacity-50 overflow-hidden"
                          style={{ backgroundColor: '#fee600', color: '#1B1464', height: '44px', padding: '4px 8px' }}
                        >
                          {loading === 'MERCADO_PAGO'
                            ? <span className="text-xs font-semibold">Redirigiendo…</span>
                            : <img src={mpLogo} alt="Mercado Pago" style={{ height: '100%', width: '100%', objectFit: 'contain' }} />
                          }
                        </button>
                      )}
                    </div>
                    {linkIds.map(linkId => {
                      const rawId = linkId.replace('link-', '');
                      const link = links.find(l => l.id === rawId);
                      if (!link) return null;
                      return (
                        <button
                          type="button"
                          key={linkId}
                          onClick={() => elegirLink(link)}
                          disabled={!!loading}
                          className="w-full py-2.5 rounded-xl text-sm font-semibold border border-[#D2C4A8] text-[#2B241A] hover:bg-[#F2EDE3] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                          </svg>
                          {link.nombre}
                        </button>
                      );
                    })}
                    {linkIds.some(id => links.some(l => `link-${l.id}` === id)) && (
                      <p className="text-[11px] text-[#6B5F4C] text-center leading-snug">
                        Con link de pago tenés que adjuntar la captura o el comprobante del pago. La reserva queda pendiente hasta que el organizador lo apruebe.
                      </p>
                    )}
                  </div>
                );
              })()}
              <button type="button" onClick={onClose} className="text-xs text-[#6B5F4C] hover:text-[#2B241A] text-center py-1 transition-colors">
                Cancelar
              </button>
            </form>
        </div>
      </div>
    </div>
  );
}

// ── ConfirmationView ──────────────────────────────────────────────────────────

function googleCalendarUrl(workshop) {
  const start = new Date(workshop.fecha);
  const durH  = workshop.duracionHoras   ?? 2;
  const durM  = workshop.duracionMinutos ?? 0;
  const end   = new Date(start.getTime() + durH * 3_600_000 + durM * 60_000);
  const fmt = d => {
    const y   = d.getFullYear();
    const mo  = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const h   = String(d.getHours()).padStart(2, '0');
    const mi  = String(d.getMinutes()).padStart(2, '0');
    return `${y}${mo}${day}T${h}${mi}00`;
  };
  const params = new URLSearchParams({
    action:  'TEMPLATE',
    text:    workshop.nombre,
    dates:   `${fmt(start)}/${fmt(end)}`,
    details: workshop.descripcion ? stripHtml(workshop.descripcion) : '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const PAGO_FASES = {
  verificando: { titulo: 'Confirmando tu pago…', texto: 'Estamos esperando la confirmación de Mercado Pago. No cierres esta página.', icon: 'spinner' },
  login:       { titulo: 'Iniciá sesión para continuar', texto: 'Ingresá con la misma cuenta con la que reservaste para ver el estado de tu pago.', icon: 'info' },
  pendiente:   { titulo: 'Pago pendiente de acreditación', texto: 'Mercado Pago todavía no acreditó tu pago. Apenas se apruebe, tu reserva se confirma sola y te avisamos por email.', icon: 'clock' },
  rechazado:   { titulo: 'El pago no se completó', texto: 'Mercado Pago no aprobó el pago, así que no se te cobró nada y el cupo sigue libre. Podés intentarlo de nuevo.', icon: 'error' },
  reembolsado: { titulo: 'Te devolvimos el pago', texto: 'No pudimos confirmar tu reserva y ya iniciamos la devolución del dinero a tu medio de pago.', icon: 'error' },
  timeout:     { titulo: 'Seguimos esperando a Mercado Pago', texto: 'La confirmación está tardando más de lo habitual. Tu reserva va a aparecer en "Mis reservas" en cuanto se acredite el pago, y te avisamos por email.', icon: 'clock' },
  error:       { titulo: 'No pudimos verificar el pago', texto: 'Si se te cobró, contactá al organizador de la actividad.', icon: 'error' },
};

function PagoEstadoView({ estado, brand, onClose }) {
  const cfg = PAGO_FASES[estado.fase] ?? PAGO_FASES.error;
  const color = cfg.icon === 'error' ? '#DC2626' : brand.primary;
  const canClose = estado.fase !== 'verificando';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/55" onClick={canClose ? onClose : undefined} />
      <div className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl p-7 max-w-sm w-full text-center">
        <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: color + '22' }}>
          {cfg.icon === 'spinner' && (
            <svg className="animate-spin" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round">
              <path d="M21 12a9 9 0 1 1-6.22-8.56" />
            </svg>
          )}
          {cfg.icon === 'clock' && (
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" />
            </svg>
          )}
          {cfg.icon === 'info' && (
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" /><line x1="12" y1="11" x2="12" y2="16" /><line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
          {cfg.icon === 'error' && (
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          )}
        </div>
        <h2 className="font-display text-xl text-[#1A1611] mb-2">{cfg.titulo}</h2>
        <p className="text-sm text-[#6B5F4C] leading-relaxed">{estado.mensaje ? `${estado.mensaje} ${cfg.texto}` : cfg.texto}</p>
        {canClose && estado.fase !== 'login' && (
          <button
            type="button"
            onClick={onClose}
            className="mt-6 w-full py-2.5 rounded-xl text-sm font-bold"
            style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}
          >
            Entendido
          </button>
        )}
      </div>
    </div>
  );
}

function ConfirmationView({ reservas, workshop, pendiente, brand, onBack }) {
  const first  = reservas[0];
  const isMulti = reservas.length > 1;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/55" onClick={onBack} />
      <div className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl p-7 max-w-sm w-full text-center">
        {/* Check icon */}
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
          style={{ backgroundColor: brand.primary + '22' }}
        >
          {pendiente ? (
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={brand.primary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>
            </svg>
          ) : (
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={brand.primary} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
          )}
        </div>

        {pendiente ? (
          <>
            <h2 className="font-display text-xl text-[#1A1611] mb-1">Pago en revisión</h2>
            <p className="text-sm text-[#6B5F4C] mb-5">Recibimos tu reserva y el comprobante de {pendiente.linkNombre}. El organizador tiene que aprobar el pago; te avisamos por email apenas lo haga. Tu cupo queda guardado mientras tanto.</p>
          </>
        ) : (
          <>
            <h2 className="font-display text-xl text-[#1A1611] mb-1">{isMulti ? '¡Reservas confirmadas!' : '¡Reserva confirmada!'}</h2>
            <p className="text-sm text-[#6B5F4C] mb-5">Te esperamos en la actividad</p>
          </>
        )}

        <div className="bg-[#F2EDE3] border border-[#D2C4A8] rounded-xl p-4 text-left mb-5">
          <p className="font-semibold text-sm text-[#1A1611] mb-1">{workshop.nombre}</p>
          <p className="text-xs font-mono text-[#6B5F4C] capitalize">{formatFecha(workshop.fecha)} · {formatHora(workshop.fecha)}</p>
          <div className="mt-3 pt-3 border-t border-[#D2C4A8]">
            {isMulti ? (
              <>
                <p className="text-xs font-semibold text-[#2B241A] mb-1.5">{reservas.length} cupos reservados</p>
                {reservas.map((r, i) => (
                  <p key={r.id} className="text-xs text-[#6B5F4C]">
                    Participante {i + 1}: <span className="font-semibold text-[#2B241A]">{r.nombre}</span>
                  </p>
                ))}
              </>
            ) : (
              <p className="text-xs text-[#6B5F4C]">A nombre de: <span className="font-semibold text-[#2B241A]">{first.nombre}</span></p>
            )}
            <p className="text-xs text-[#6B5F4C] mt-1">{first.email}</p>
            {first.telefono && <p className="text-xs text-[#6B5F4C]">{first.telefono}</p>}
            <p className="text-xs font-mono text-[#9B9083] mt-1.5">Código: #{(first.grupoId || first.id).slice(-8).toUpperCase()}</p>
          </div>
        </div>

        <button
          onClick={onBack}
          className="w-full py-2.5 rounded-xl text-sm font-semibold transition-opacity mb-2"
          style={{ backgroundColor: brand.button, color: contrastText(brand.button) }}
        >
          Ver más actividades
        </button>

        {workshop?.fecha && (
          <a
            href={googleCalendarUrl(workshop)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 rounded-xl text-sm font-medium border border-[#D2C4A8] text-[#2B241A] hover:bg-[#F2EDE3] flex items-center justify-center gap-2 transition-colors"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
              <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
              <line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            Agregar a Google Calendar
          </a>
        )}
      </div>
    </div>
  );
}

// ── Descripción con preview + "ver más" ──────────────────────────────────────

const stripHtml = htmlToText;

function DescripcionPreview({ html, inkMuted, brand, tipo }) {
  const [expanded, setExpanded] = useState(false);
  const plainText = stripHtml(html);
  if (!plainText) return null;

  return (
    <div className="mt-1">
      <style>{`
        @keyframes desc-pulse-shadow {
          0%, 100% { box-shadow: 0 2px 8px ${brand.secondary}14; }
          50% { box-shadow: 0 2px 12px ${brand.secondary}59; }
        }
        .desc-pulse-btn { animation: desc-pulse-shadow 3s ease-in-out infinite; }
      `}</style>
      {!expanded ? (
        <button
          type="button"
          onClick={e => { e.stopPropagation(); setExpanded(true); }}
          className="desc-pulse-btn inline-flex items-center gap-1.5 border rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-black/[0.03]"
          style={{ borderColor: brand.secondary + '40', color: brand.secondary }}
        >
          {tituloDescripcion(tipo)} <span className="text-[10px]">▾</span>
        </button>
      ) : (
        <div className="border rounded-lg p-3" style={{ borderColor: brand.secondary + '20' }}>
          <p className="text-xs font-semibold mb-1.5" style={{ color: brand.secondary }}>{tituloDescripcion(tipo)}</p>
          <div
            className="prose-compact text-xs leading-relaxed"
            style={{ color: inkMuted }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
          />
          <button type="button" onClick={e => { e.stopPropagation(); setExpanded(false); }}
            className="text-xs font-semibold mt-2" style={{ color: brand.secondary }}>
            Ver menos
          </button>
        </div>
      )}
    </div>
  );
}

// ── WorkshopCard ──────────────────────────────────────────────────────────────

function WorkshopCard({ w, brand, onReservar, bookedCount, direcciones }) {
  const isBooked   = bookedCount > 0;
  const slotStatus = getSlotStatus(w.cuposDisponibles, w.cuposTotales);
  const isAgotado  = (w.cuposDisponibles ?? 0) <= 0;
  const dir = direcciones?.find(d => d.id === w.direccionId);

  const headerBg  = w.headerType === 'COLOR' && w.headerValue ? w.headerValue : brand.primary;
  const headerImg = w.headerType === 'IMAGE' && w.headerValue ? w.headerValue : null;
  const hasImage  = !!headerImg;

  const cardOnLight = contrastText(brand.card) !== '#ffffff';
  const inkMain     = brand.textCard;
  const inkMuted    = cardOnLight ? 'rgba(43,36,26,0.55)' : 'rgba(255,255,255,0.60)';
  const borderColor = cardOnLight ? '#D2C4A8' : 'rgba(255,255,255,0.15)';
  const dividerColor = cardOnLight ? '#EDE8DE' : 'rgba(255,255,255,0.15)';

  return (
    <div
      className="rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
      style={{
        backgroundColor: brand.card,
        border: `1px solid ${borderColor}`,
        ...(isAgotado && !isBooked ? { opacity: 0.55, filter: 'grayscale(30%)' } : {}),
      }}
    >
      {/* Header: imagen grande con elementos flotantes O franja fina + info en body */}
      {hasImage ? (
        <div
          className="relative h-40 shrink-0"
          style={{
            backgroundColor: headerBg,
            backgroundImage: `url(${headerImg})`,
            backgroundSize: 'cover',
            backgroundPosition: `${w.headerImagePosition?.x ?? 50}% ${w.headerImagePosition?.y ?? 50}%`,
          }}
        >
          <div
            className="absolute top-3 left-3 px-3 py-1.5 rounded-lg font-mono font-bold text-sm text-white shadow-md"
            style={{ backgroundColor: 'rgba(0,0,0,0.52)', backdropFilter: 'blur(4px)' }}
          >
            {formatPrecio(w.precio)}
          </div>
          <div className="absolute top-3 right-3">
            <PublicSlotBadge status={slotStatus} />
          </div>
          {isBooked && (
            <div className="absolute bottom-3 left-3">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold text-white shadow-sm" style={{ backgroundColor: 'rgba(5,150,105,0.85)', backdropFilter: 'blur(4px)' }}>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                Ya reservaste
              </span>
            </div>
          )}
        </div>
      ) : (
        /* Franja fina de color — el cuerpo gana todo el espacio */
        <div className="h-2 shrink-0" style={{ backgroundColor: headerBg }} />
      )}

      {/* Body */}
      <div className="p-4 flex flex-col gap-1.5 flex-1">
        {/* Chips de precio/slot/ya reservaste — solo cuando NO hay imagen */}
        {!hasImage && (
          <div className="flex items-center flex-wrap gap-2 mb-1">
            <span
              className="px-2.5 py-1 rounded-lg font-mono font-bold text-xs text-white"
              style={{ backgroundColor: headerBg }}
            >
              {formatPrecio(w.precio)}
            </span>
            <PublicSlotBadge status={slotStatus} />
            {isBooked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold text-emerald-700 bg-emerald-100 border border-emerald-200">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                Ya reservaste
              </span>
            )}
          </div>
        )}

        {TIPO_CONFIG[w.tipo] && (
          <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: brand.secondary }}>
            {TIPO_CONFIG[w.tipo].label}
          </span>
        )}
        <h3 className="font-bold text-base leading-snug" style={{ color: inkMain }}>{w.nombre}</h3>
        {(() => {
          const fechas = encuentros(w);
          if (fechas.length <= 1) {
            return (
              <p className="text-xs font-mono capitalize" style={{ color: inkMuted }}>
                {formatFecha(w.fecha)} · {formatHora(w.fecha)}
              </p>
            );
          }
          return (
            <div className="text-xs font-mono" style={{ color: inkMuted }}>
              <p>{fechas.length} encuentros · {formatHora(w.fecha)}</p>
              <p className="capitalize leading-relaxed">{fechas.map(formatDiaCorto).join(' · ')}</p>
            </div>
          );
        })()}
        {w.descripcion && <DescripcionPreview html={w.descripcion} inkMuted={inkMuted} brand={brand} tipo={w.tipo} />}
        {w.experienciaPrevia === true && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300 rounded-full px-2.5 py-0.5 self-start">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            Se requiere experiencia previa
          </span>
        )}
        {w.experienciaPrevia === false && (
          <span className="inline-flex items-center gap-1 text-xs text-[#059669] bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5 self-start">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            No se requiere experiencia previa
          </span>
        )}

        <div className="mt-auto pt-3 flex flex-col gap-2" style={{ borderTop: `1px solid ${dividerColor}` }}>
          {dir && (
            <p className="text-xs flex items-center gap-1" style={{ color: inkMuted }}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
              </svg>
              {dir.calle} {dir.altura}{dir.piso ? `, Piso ${dir.piso}` : ''}{dir.apto ? `, Apto ${dir.apto}` : ''} — {dir.barrio}
            </p>
          )}
          <div className="flex items-center justify-end gap-3">
            <button
              onClick={() => !isAgotado && onReservar(w)}
              disabled={isAgotado}
              className="px-5 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0 hover:brightness-110 hover:scale-[1.03] active:scale-95 shadow-sm"
              style={{
                backgroundColor: isAgotado ? '#D2C4A8' : brand.button,
                color: isAgotado ? '#6B5F4C' : contrastText(brand.button),
              }}
            >
              {isAgotado ? 'Agotado' : isBooked ? 'Reservar más' : 'Reservar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── EspacioPublico ────────────────────────────────────────────────────────────

export default function EspacioPublico({ overrideEspacioId }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const prev = root.getAttribute('data-theme');
    root.removeAttribute('data-theme');
    return () => { if (prev) root.setAttribute('data-theme', prev); };
  }, []);
  const navigate = useNavigate();
  const params = useParams();
  const espacioId = overrideEspacioId || params.espacioId;
  const [espacio,   setEspacio]   = useState(null);
  const [workshops, setWorkshops] = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [notFound,  setNotFound]  = useState(false);
  const [booking,        setBooking]        = useState(null);
  const [confirmed,      setConfirmed]      = useState(null);
  const [bookedCounts,   setBookedCounts]   = useState({}); // workshopId → count
  const [currentUser,    setCurrentUser]    = useState(undefined); // undefined = loading, null = guest
  const [showAuth,       setShowAuth]       = useState(false);
  const [pendingWorkshop, setPendingWorkshop] = useState(null);
  const [userReservas,   setUserReservas]   = useState([]);
  const [menuOpen,       setMenuOpen]       = useState(false);
  const [showMisDatos,   setShowMisDatos]   = useState(false);
  const [view,           setView]           = useState('talleres'); // 'talleres' | 'mis-reservas'
  const [cancelConfirm,  setCancelConfirm]  = useState(null); // reservaId en espera de confirmación
  const espacioReservas = userReservas.filter(r => r.espacio?.id === espacioId || r.workshop?.espacioId === espacioId);

  const wsRealtime = useRealtimeQuery(listPublicWorkshopsByEspacioRef, { espacioId }, !!espacioId);

  useEffect(() => {
    if (wsRealtime.data?.workshops) setWorkshops(wsRealtime.data.workshops);
  }, [wsRealtime.data]);

  useEffect(() => {
    async function loadEspacio() {
      try {
        const esp = await espaciosApi.getPublic(espacioId);
        if (!esp) { setNotFound(true); return; }
        setEspacio(esp);
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    }
    loadEspacio();
  }, [espacioId]);

  useEffect(() => {
    checkRedirectResult().then(result => {
      if (result) handleAuthSuccess(result);
    }).catch(() => {});
  }, []);

  // Retorno de Mercado Pago: se lee una sola vez y se limpia la URL.
  const [mpReturn] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    const extRef = p.get('external_reference') || '';
    const ref = p.get('mp_ref') || (extRef.startsWith('bk_') ? extRef : '');
    if (!ref) return null;
    const status = p.get('collection_status') || p.get('status') || '';
    const url = new URL(window.location);
    ['mp_ref','mp_status','collection_id','collection_status','payment_id','status',
     'external_reference','payment_type','merchant_order_id','preference_id',
     'site_id','processing_mode','merchant_account_id',
    ].forEach(k => url.searchParams.delete(k));
    window.history.replaceState({}, '', url);
    return { ref, status };
  });
  const [mpPago, setMpPago] = useState(() => (mpReturn ? { fase: 'verificando' } : null));
  const workshopsRef = useRef(workshops);
  workshopsRef.current = workshops;

  // El servidor crea la reserva cuando Mercado Pago aprueba el pago; acá solo
  // consultamos el estado hasta que quede resuelto.
  useEffect(() => {
    if (!mpReturn) return;
    if (currentUser === undefined) return;
    if (currentUser === null) {
      setMpPago({ fase: 'login' });
      setShowAuth(true);
      return;
    }

    let cancelled = false;
    let timer;
    let intentos = 0;
    const consultar = httpsCallable(functions, 'estadoPagoTaller');
    const pagoFallido = ['failure', 'rejected', 'null', 'cancelled'].includes(mpReturn.status);

    async function tick() {
      intentos++;
      let r;
      try {
        r = (await consultar({ ref: mpReturn.ref })).data;
      } catch (err) {
        if (cancelled) return;
        if (err?.code === 'functions/not-found' || err?.code === 'functions/permission-denied') {
          setMpPago({ fase: 'error', mensaje: 'No encontramos este pago en tu cuenta.' });
          return;
        }
        if (intentos < 25) { timer = setTimeout(tick, 3000); return; }
        setMpPago({ fase: 'timeout' });
        return;
      }
      if (cancelled) return;

      if (r.estado === 'CONFIRMADA') {
        const ws = workshopsRef.current.find(w => w.id === r.workshopId)
          ?? { id: r.workshopId, nombre: r.workshopNombre, fecha: r.workshopFecha };
        setMpPago(null);
        setConfirmed({
          workshop: ws,
          reservas: r.nombres.map((nombre, i) => ({ id: `${r.ref}-${i}`, grupoId: r.ref, nombre, email: r.email, telefono: r.telefono })),
        });
        trackReserva({ workshopId: ws.id, espacioId, monto: r.monto });
        loadUserReservas(currentUser.user.email ?? currentUser.profile?.email ?? '');
        return;
      }
      if (r.estado === 'REEMBOLSADA' || r.estado === 'REEMBOLSO_PENDIENTE') {
        setMpPago({ fase: 'reembolsado', mensaje: r.mensaje });
        return;
      }
      if (r.estado === 'CANCELADA_POR_REEMBOLSO') {
        setMpPago({ fase: 'error', mensaje: 'Este pago fue devuelto y la reserva quedó cancelada.' });
        return;
      }
      if (r.mpStatus === 'pending' || r.mpStatus === 'in_process' || mpReturn.status === 'pending' || mpReturn.status === 'in_process') {
        setMpPago({ fase: 'pendiente' });
        return;
      }
      if ((r.mpStatus === 'rejected' || r.mpStatus === 'cancelled' || pagoFallido) && intentos >= 2) {
        setMpPago({ fase: 'rechazado' });
        return;
      }
      if (intentos < 25) { timer = setTimeout(tick, intentos < 5 ? 2000 : 3000); return; }
      setMpPago({ fase: 'timeout' });
    }

    setMpPago({ fase: 'verificando' });
    tick();
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mpReturn, currentUser?.user?.uid, currentUser === null]);

  useEffect(() => {
    return subscribeAuth((user, profile) => {
      if (!user) { setCurrentUser(null); setUserReservas([]); setBookedCounts({}); return; }
      setCurrentUser({ user, profile: profile ?? {} });
      loadUserReservas(user.email ?? profile?.email ?? '');
    });
  }, []);

  async function loadUserReservas(email) {
    if (!email) return;
    try {
      const list = await reservasApi.listByEmail(email);
      setUserReservas(list);
      const counts = {};
      list.filter(r => r.estado !== 'CANCELADA').forEach(r => {
        counts[r.workshopId] = (counts[r.workshopId] ?? 0) + 1;
      });
      setBookedCounts(counts);
    } catch { /* silencioso */ }
  }

  async function handleCancelReserva(reservaId) {
    setCancelConfirm(null);
    const objetivo = userReservas.find(r => r.id === reservaId);
    await reservasApi.cancelMia(reservaId, objetivo?.workshopId);
    setUserReservas(prev => prev.map(r => r.id === reservaId ? { ...r, estado: 'CANCELADA' } : r));
    setWorkshops(prev => {
      const res = userReservas.find(r => r.id === reservaId);
      if (!res) return prev;
      return prev.map(w => w.id === res.workshopId ? { ...w, cuposDisponibles: (w.cuposDisponibles ?? 0) + 1 } : w);
    });
    setBookedCounts(prev => {
      const res = userReservas.find(r => r.id === reservaId);
      if (!res) return prev;
      const curr = prev[res.workshopId] ?? 0;
      return { ...prev, [res.workshopId]: Math.max(0, curr - 1) };
    });
  }

  function handleReservar(w) {
    if (currentUser === undefined) return;
    if (!currentUser) {
      setPendingWorkshop(w);
      setShowAuth(true);
      return;
    }
    setBooking(w);
  }

  function handleAuthSuccess({ user, profile }) {
    setCurrentUser({ user, profile: profile ?? {} });
    setShowAuth(false);
    loadUserReservas(user.email ?? profile?.email ?? '');
    if (pendingWorkshop) {
      setBooking(pendingWorkshop);
      setPendingWorkshop(null);
    }
  }

  async function handleLogout() {
    await logout();
    setCurrentUser(null);
    setUserReservas([]);
    setBookedCounts({});
    // Al salir desde el espacio del tenant, llevamos al alumno de vuelta a
    // su home ("Mis espacios seguidos" = /inicio) en vez de dejarlo en la
    // página del tenant deslogueado.
    navigate('/inicio', { replace: true });
  }

  function handleConfirm(reservas) {
    const count = reservas.length;
    setWorkshops(prev =>
      prev.map(w => w.id === booking.id ? { ...w, cuposDisponibles: Math.max(0, w.cuposDisponibles - count) } : w)
    );
    setBookedCounts(prev => ({ ...prev, [booking.id]: (prev[booking.id] ?? 0) + count }));
    if (currentUser) loadUserReservas(currentUser.user.email ?? currentUser.profile?.email ?? '');
    trackReserva({ workshopId: booking.id, espacioId, monto: (booking.precio ?? 0) * count });
    setConfirmed({ reservas, workshop: booking });
    setBooking(null);

    // El servidor arma el aviso con la reserva guardada en la base.
    httpsCallable(functions, 'notifyTenantNewBooking')({ espacioId }).catch(() => {});
  }

  // Reserva con link de pago: ya quedó registrada como pendiente y el servidor
  // avisó al tenant que tiene que aprobar el comprobante.
  function handleLinkEnviado({ reservas, linkNombre }) {
    const count = reservas.length;
    setWorkshops(prev =>
      prev.map(w => w.id === booking.id ? { ...w, cuposDisponibles: Math.max(0, w.cuposDisponibles - count) } : w)
    );
    setBookedCounts(prev => ({ ...prev, [booking.id]: (prev[booking.id] ?? 0) + count }));
    if (currentUser) loadUserReservas(currentUser.user.email ?? currentUser.profile?.email ?? '');
    trackReserva({ workshopId: booking.id, espacioId, monto: (booking.precio ?? 0) * count });
    setConfirmed({ reservas, workshop: booking, pendiente: { linkNombre } });
    setBooking(null);
  }

  if (loading) {
    return <FullScreenLoader />;
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] flex items-center justify-center text-center px-4">
        <div>
          <p className="font-display text-2xl text-[#1A1611] mb-2">Espacio no encontrado</p>
          <p className="text-sm text-[#6B5F4C] mb-6">El link puede estar desactualizado o el espacio no existe.</p>
          <Link to="/" className="text-sm text-[#E85D4A] hover:underline">Volver al inicio</Link>
        </div>
      </div>
    );
  }

  const brand       = parseBrand(espacio);
  const headerText  = contrastText(brand.primary);
  // Los talleres que ya terminaron no se muestran ni se pueden reservar.
  const upcoming = workshops.filter(w => !yaRealizado(w)).sort((a, b) => {
    const da = a.fecha ? new Date(a.fecha).getTime() : Infinity;
    const db = b.fecha ? new Date(b.fecha).getTime() : Infinity;
    return da - db;
  });

  return (
    <div className="min-h-screen pb-28" style={{ backgroundColor: brand.bg }}>
      <TerminosGate tipo="usuarios" user={currentUser?.user} onLogout={handleLogout} color={brand.button} />
      {mpPago && !showAuth && (
        <PagoEstadoView estado={mpPago} brand={brand} onClose={() => setMpPago(null)} />
      )}
      {/* Modals */}
      {showAuth && <AuthModal brand={brand} onClose={() => setShowAuth(false)} onSuccess={handleAuthSuccess} />}
      {booking && (
        <BookingModal
          workshop={workshops.find(w => w.id === booking.id) ?? booking}
          brand={brand}
          tenantId={espacioId}
          cobros={espacio?.cobros}
          cobrosLinks={espacio?.cobros?.links ?? []}
          tyc={espacio.tycEnabled && espacio.terminosCondiciones ? espacio.terminosCondiciones : null}
          prefill={currentUser ? { ...nombreYApellidoDe(currentUser.profile, currentUser.user?.displayName || ''), email: currentUser.user?.email ?? '', telefono: currentUser.profile?.telefono ?? '' } : undefined}
          onConfirm={handleConfirm}
          onLinkEnviado={handleLinkEnviado}
          onClose={() => setBooking(null)}
        />
      )}
      {confirmed && (
        <ConfirmationView
          reservas={confirmed.reservas}
          workshop={confirmed.workshop}
          pendiente={confirmed.pendiente}
          brand={brand}
          onBack={() => setConfirmed(null)}
        />
      )}

      {/* Hamburger menu overlay (mobile only) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white h-full shadow-xl flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#EDE8DE]">
              <span className="font-semibold text-sm text-[#1A1611]">Menú</span>
              <button onClick={() => setMenuOpen(false)} className="p-1 rounded-md hover:bg-[#FAF7F2] text-[#6B5F4C] transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
            <nav className="flex flex-col p-3">
              {view === 'talleres' ? (
                <button
                  onClick={() => { setMenuOpen(false); setView('mis-reservas'); }}
                  className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-[#2B241A] hover:bg-[#FAF7F2] transition-colors w-full text-left"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E85D4A" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                  </svg>
                  Mis reservas
                </button>
              ) : (
                <button
                  onClick={() => { setMenuOpen(false); setView('talleres'); }}
                  className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-[#2B241A] hover:bg-[#FAF7F2] transition-colors w-full text-left"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E85D4A" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
                  </svg>
                  Ver eventos
                </button>
              )}
              <button
                onClick={() => { setMenuOpen(false); setShowMisDatos(true); }}
                className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-[#2B241A] hover:bg-[#FAF7F2] transition-colors w-full text-left"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E85D4A" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                </svg>
                Mis datos
              </button>

              <div className="mx-3 my-2 border-t border-[#EDE8DE]" />

              <a
                href="https://www.antologico.app/inicio"
                className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-[#6B5F4C] hover:bg-[#FAF7F2] transition-colors w-full text-left"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9B9083" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
                Mis espacios seguidos
              </a>
            </nav>
          </div>
        </div>
      )}

      {/* Hero */}
      <div className="w-full pt-4 pb-10 px-4" style={{ backgroundColor: brand.primary }}>
        {/* Nav usuario */}
        <div className="max-w-4xl mx-auto flex items-center justify-between mb-6">
          {/* Hamburger: mobile only */}
          <button
            onClick={() => setMenuOpen(true)}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors md:hidden"
            style={{ color: headerText }}
            aria-label="Abrir menú"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
          </button>
          {/* Desktop navbar */}
          <nav className="hidden md:flex items-center gap-1">
            <button
              onClick={() => setView('talleres')}
              className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
              style={{ color: headerText, backgroundColor: view === 'talleres' ? 'rgba(255,255,255,0.15)' : 'transparent' }}
            >
              Eventos
            </button>
            <button
              onClick={() => setView('mis-reservas')}
              className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
              style={{ color: headerText, backgroundColor: view === 'mis-reservas' ? 'rgba(255,255,255,0.15)' : 'transparent' }}
            >
              Mis reservas
            </button>
            <button
              onClick={() => setShowMisDatos(true)}
              className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors hover:bg-white/10"
              style={{ color: headerText }}
            >
              Mis datos
            </button>
            <a
              href="https://www.antologico.app/inicio"
              className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors hover:bg-white/10"
              style={{ color: headerText, opacity: 0.8 }}
            >
              Mis espacios
            </a>
          </nav>
          {currentUser === undefined ? <div /> : currentUser ? (
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium drop-shadow" style={{ color: headerText, opacity: 0.9 }}>
                Hola, {currentUser.profile?.nombre?.split(' ')[0] ?? 'tú'}
              </span>
              <button onClick={handleLogout}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/30 hover:bg-white/10 transition-colors"
                style={{ color: headerText }}>
                Salir
              </button>
            </div>
          ) : (
            <button onClick={() => setShowAuth(true)}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-white/30 hover:bg-white/10 transition-colors"
              style={{ color: headerText }}>
              Ingresar
            </button>
          )}
        </div>
        <div className="max-w-4xl mx-auto text-center">
          {espacio.logoUrl ? (
            <div className={`w-20 h-20 mx-auto mb-5 overflow-hidden shadow-lg shrink-0 ${
              espacio.logoShape === 'round'   ? 'rounded-full border-2 border-white/30' :
              espacio.logoShape === 'square'  ? 'rounded-none' :
                                                'rounded-2xl border-2 border-white/30'
            }`}>
              <img
                src={espacio.logoUrl}
                alt={espacio.nombre}
                className="w-full h-full object-contain"
                style={{ transform: `scale(${espacio.logoScale ?? 1})`, transformOrigin: 'center' }}
              />
            </div>
          ) : (
            <div
              className="w-20 h-20 rounded-full mx-auto mb-5 flex items-center justify-center text-3xl font-bold border-2 border-white/25 shadow-lg"
              style={{ backgroundColor: 'rgba(0,0,0,0.22)', color: headerText }}
            >
              {espacio.nombre?.[0]?.toUpperCase()}
            </div>
          )}
          <h1 className="font-display text-3xl sm:text-4xl font-bold mb-1" style={{ color: headerText }}>
            {espacio.nombre}
          </h1>
          {(espacio.rubroPersonalizado || espacio.rubro?.nombre) && (
            <p className="text-sm mt-1" style={{ color: headerText, opacity: 0.75 }}>
              {espacio.rubro?.nombre ?? espacio.rubroPersonalizado}
            </p>
          )}
        </div>
      </div>

      {/* Vista: Talleres */}
      {view === 'talleres' && (
        <div className="max-w-4xl mx-auto px-4 py-10">
          {upcoming.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-[#6B5F4C]">No hay actividades disponibles en este momento.</p>
            </div>
          ) : (
            <>
              <h2 className="font-display text-xl mb-5" style={{ color: contrastText(brand.bg) }}>Actividades disponibles</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {upcoming.map(w => (
                  <WorkshopCard key={w.id} w={w} brand={brand} onReservar={handleReservar} bookedCount={bookedCounts[w.id] ?? 0} direcciones={espacio.direcciones ?? []} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Vista: Mis reservas (solo de este espacio) */}
      {view === 'mis-reservas' && (
        <div className="max-w-4xl mx-auto px-4 py-10">
          <h2 className="font-display text-xl mb-4" style={{ color: contrastText(brand.bg) }}>Mis Reservas en {espacio?.nombre ?? 'este espacio'}</h2>
          {!currentUser ? (
            <div className="text-center py-12">
              <p className="text-sm mb-4" style={{ color: contrastText(brand.bg) === '#ffffff' ? 'rgba(255,255,255,0.65)' : '#6B5F4C' }}>Iniciá sesión para ver tus reservas.</p>
              <button
                onClick={() => setShowAuth(true)}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-white"
                style={{ backgroundColor: brand.button }}
              >
                Ingresar
              </button>
            </div>
          ) : espacioReservas.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-sm" style={{ color: contrastText(brand.bg) === '#ffffff' ? 'rgba(255,255,255,0.65)' : '#6B5F4C' }}>No tenés reservas en este espacio.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {espacioReservas.map(r => {
                const ws = r.workshop;
                const hBg = ws?.headerType === 'COLOR' && ws?.headerValue ? ws.headerValue : brand.primary;
                const isCancelada = r.estado === 'CANCELADA';
                return (
                  <div key={r.id} className="rounded-xl overflow-hidden border border-[#D2C4A8] bg-[#FAF8F4] flex">
                    <div className="w-2 shrink-0" style={{ backgroundColor: hBg }} />
                    <div className="flex-1 px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#1A1611] leading-snug">{ws?.nombre ?? '—'}</p>
                        {r.participante && (
                          <p className="text-xs text-[#6B5F4C] mt-0.5">Participante: {r.participante}</p>
                        )}
                        {ws?.fecha && (
                          <p className="text-xs font-mono text-[#6B5F4C] mt-0.5 capitalize">
                            {formatFecha(ws.fecha)} · {formatHora(ws.fecha)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${isCancelada ? 'bg-[#F2EDE3] text-[#9B9083]' : 'bg-emerald-100 text-emerald-700'}`}>
                          {isCancelada ? 'Cancelada' : 'Confirmada'}
                        </span>
                        {!isCancelada && (() => {
                          const horasCancelacion = espacio?.cobros?.horasCancelacion ?? 24;
                          const isPast    = ws?.fecha ? new Date(ws.fecha) < new Date() : false;
                          const msUntil   = ws?.fecha ? new Date(ws.fecha) - Date.now() : 0;
                          const canCancel = !isPast && horasCancelacion > 0 && msUntil > horasCancelacion * 3_600_000;
                          const pastWindow = !isPast && horasCancelacion > 0 && msUntil <= horasCancelacion * 3_600_000;

                          if (isPast || horasCancelacion === 0) return null;

                          if (cancelConfirm === r.id) {
                            return (
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs text-[#6B5F4C]">¿Seguro?</span>
                                <button onClick={() => handleCancelReserva(r.id)} className="text-xs font-semibold text-red-500 hover:text-red-700 px-1.5 py-0.5 rounded transition-colors">Sí</button>
                                <button onClick={() => setCancelConfirm(null)} className="text-xs text-[#9B9083] hover:text-[#2B241A] px-1.5 py-0.5 rounded transition-colors">No</button>
                              </div>
                            );
                          }

                          if (pastWindow) {
                            return (
                              <span className="text-xs text-[#9B9083] border border-[#D2C4A8] rounded-lg px-2.5 py-1" title={`El plazo de cancelación venció (${horasCancelacion}h antes del evento)`}>
                                Plazo vencido
                              </span>
                            );
                          }

                          if (canCancel) {
                            return (
                              <button
                                onClick={() => setCancelConfirm(r.id)}
                                className="text-xs text-[#9B9083] hover:text-red-500 transition-colors border border-[#D2C4A8] rounded-lg px-2.5 py-1 hover:border-red-300">
                                Cancelar
                              </button>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Footer con redes sociales del tenant (sin CTA de Antológico) */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 py-4 flex items-center justify-center"
        style={{ backgroundColor: brand.primary }}
      >
        <SocialIconsRow redesSociales={espacio.redesSociales} size={22} />
      </div>

      {/* Modal Mis datos (editable) */}
      {showMisDatos && currentUser && (
        <MisDatosModal
          currentUser={currentUser}
          brand={brand}
          onClose={() => setShowMisDatos(false)}
          onLogout={async () => {
            await logout();
            setShowMisDatos(false);
            setCurrentUser(null);
            navigate('/inicio', { replace: true });
          }}
          onSaved={(updated) => setCurrentUser(prev => ({ ...prev, profile: { ...prev.profile, ...updated } }))}
        />
      )}
    </div>
  );
}

// ─── Modal editable "Mis datos" ─────────────────────────────────────────────
const GENEROS_PUBLIC = [
  { value: '',                    label: 'Prefiero no decirlo' },
  { value: 'masculino',           label: 'Masculino' },
  { value: 'femenino',            label: 'Femenino' },
  { value: 'no-binario',          label: 'No binario' },
  { value: 'prefiero-no-decirlo', label: 'Prefiero no decirlo' },
];

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

function MisDatosModal({ currentUser, brand, onClose, onLogout, onSaved }) {
  const p = currentUser.profile || {};
  const [nombre, setNombre]     = useState(p.nombre || currentUser.user?.displayName || '');
  const [apellido, setApellido] = useState(p.apellido || '');
  const [telefono, setTelefono] = useState(p.telefono || '');
  const [genero, setGenero]     = useState(p.genero || '');
  const [fechaNac, setFechaNac] = useState(p.fechaNac || '');
  const [saving, setSaving]     = useState(false);
  const [saved, setSaved]       = useState(false);

  const today = new Date();
  const maxYear = today.getFullYear() - 13;
  const minYear = today.getFullYear() - 100;

  const parsed = fechaNac ? fechaNac.split('-') : [];
  const [bdYear, setBdYear]   = useState(parsed[0] || '');
  const [bdMonth, setBdMonth] = useState(parsed[1] ? String(parseInt(parsed[1])) : '');
  const [bdDay, setBdDay]     = useState(parsed[2] ? String(parseInt(parsed[2])) : '');

  function daysInMonth(m, y) {
    if (!m || !y) return 31;
    return new Date(Number(y), Number(m), 0).getDate();
  }

  useEffect(() => {
    if (bdYear && bdMonth && bdDay) {
      const mm = bdMonth.padStart(2, '0');
      const dd = bdDay.padStart(2, '0');
      setFechaNac(`${bdYear}-${mm}-${dd}`);
    } else {
      setFechaNac('');
    }
  }, [bdYear, bdMonth, bdDay]);

  useEffect(() => {
    if (bdDay && bdMonth && bdYear) {
      const max = daysInMonth(bdMonth, bdYear);
      if (Number(bdDay) > max) setBdDay(String(max));
    }
  }, [bdMonth, bdYear]);

  async function handleSave() {
    setSaving(true);
    try {
      const data = {
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        telefono: telefono.trim(),
        genero: genero || 'prefiero-no-decirlo',
        fechaNac: fechaNac || null,
      };
      await updateUserProfile(currentUser.user.uid, data);
      onSaved(data);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
    } finally {
      setSaving(false);
    }
  }

  const inputCls = 'w-full px-3 py-2 bg-[#FAF8F4] border border-[#E0D8CC] rounded-lg text-sm text-[#2B241A] focus:outline-none focus:border-[#E85D4A] focus:ring-1 focus:ring-[#E85D4A]/30';
  const selectCls = inputCls + ' appearance-none';
  const labelCls = 'text-[10px] font-medium text-[#9B9083] uppercase tracking-wide mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-sm max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EDE8DF] sticky top-0 bg-white rounded-t-2xl z-10">
          <h2 className="font-display text-lg text-[#1A1611]">Mis datos</h2>
          <button onClick={onClose} className="text-[#9B9083] hover:text-[#2B241A] transition-colors">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div className="px-5 py-5 flex flex-col gap-4">
          {/* Avatar */}
          <div className="flex items-center gap-3">
            {currentUser.profile?.photoURL ? (
              <img src={currentUser.profile.photoURL} alt="" className="w-12 h-12 rounded-full object-cover" />
            ) : (
              <div className="w-12 h-12 rounded-full flex items-center justify-center text-white font-semibold text-lg" style={{ backgroundColor: brand.primary }}>
                {(nombre || currentUser.user?.email || '?')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-medium text-[#1A1611] text-sm truncate">{nombre || '—'}</p>
              <p className="text-xs text-[#9B9083] truncate">{currentUser.user?.email}</p>
            </div>
          </div>

          {/* Nombre y apellido */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Nombre</label>
              <input type="text" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Tu nombre" autoComplete="given-name" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Apellido</label>
              <input type="text" value={apellido} onChange={e => setApellido(e.target.value)} placeholder="Tu apellido" autoComplete="family-name" className={inputCls} />
            </div>
          </div>

          {/* Teléfono */}
          <div>
            <label className={labelCls}>Teléfono <span className="font-normal normal-case">(opcional)</span></label>
            <input type="tel" value={telefono} onChange={e => setTelefono(e.target.value)} placeholder="+54 9 11 1234-5678" className={inputCls} />
          </div>

          {/* Fecha de nacimiento */}
          <div>
            <label className={labelCls}>Fecha de nacimiento <span className="font-normal normal-case">(opcional)</span></label>
            <div className="grid grid-cols-[1fr_2fr_1.2fr] gap-2">
              <select value={bdDay} onChange={e => setBdDay(e.target.value)} className={selectCls}>
                <option value="">Día</option>
                {Array.from({ length: daysInMonth(bdMonth || 1, bdYear || 2000) }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{i + 1}</option>
                ))}
              </select>
              <select value={bdMonth} onChange={e => setBdMonth(e.target.value)} className={selectCls}>
                <option value="">Mes</option>
                {MESES.map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </select>
              <select value={bdYear} onChange={e => setBdYear(e.target.value)} className={selectCls}>
                <option value="">Año</option>
                {Array.from({ length: maxYear - minYear + 1 }, (_, i) => maxYear - i).map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Género */}
          <div>
            <label className={labelCls}>Género <span className="font-normal normal-case">(opcional)</span></label>
            <select value={genero} onChange={e => setGenero(e.target.value)} className={selectCls}>
              {GENEROS_PUBLIC.map(g => (
                <option key={g.value} value={g.value}>{g.label}</option>
              ))}
            </select>
          </div>

          {/* Guardar */}
          {saved && (
            <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 font-medium">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              Datos guardados
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={saving || !nombre.trim()}
            className="w-full py-2.5 text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50"
            style={{ backgroundColor: brand.primary }}
          >
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>

        {/* Footer */}
        <div className="px-5 pb-5">
          <button
            onClick={onLogout}
            className="w-full py-2.5 border border-[#E0D8CC] text-sm font-medium text-[#6B5F4C] rounded-xl hover:bg-[#FAF8F4] transition-colors"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  );
}
