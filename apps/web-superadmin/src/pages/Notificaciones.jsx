import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  TIPOS_SA, notificacionesSoportadas, permisoActual, activadoEnEsteNavegador,
  activarEnEsteNavegador, desactivarEnEsteNavegador, escucharPreferencias, guardarPreferencias,
} from '../lib/notificaciones';
import { sonarAviso } from '../lib/sonido';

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

export default function Notificaciones() {
  const { admin } = useAuth();
  const uid = admin?.uid;
  const [soportado, setSoportado] = useState(null);
  const [permiso, setPermiso] = useState(permisoActual());
  const [activo, setActivo] = useState(() => activadoEnEsteNavegador(uid));
  const [ocupado, setOcupado] = useState(false);
  const [prefs, setPrefs] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { notificacionesSoportadas().then(setSoportado); }, []);
  useEffect(() => (uid ? escucharPreferencias(uid, setPrefs) : undefined), [uid]);

  const valor = (k) => prefs?.[k] !== false;
  const todasActivas = TIPOS_SA.every(t => valor(t.key));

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
  else if (permiso === 'denied') estado = 'Las notificaciones están bloqueadas para este sitio. Habilitalas desde el candado de la barra de direcciones y volvé a esta página.';
  else if (activo) estado = 'Activadas en este navegador. Te llegan aunque el panel esté cerrado.';
  else estado = 'Desactivadas en este navegador.';

  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-2xl text-ink mb-1">Notificaciones</h1>
      <p className="text-sm text-ink-muted mb-6">Avisos push y sonoros del panel de administración.</p>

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
                onChange={v => guardar(Object.fromEntries(TIPOS_SA.map(t => [t.key, v])))} />
            </label>
          </div>
          {TIPOS_SA.map(t => (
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
      </div>
    </div>
  );
}
