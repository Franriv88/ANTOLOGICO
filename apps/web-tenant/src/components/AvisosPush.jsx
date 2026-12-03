import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  notificacionesSoportadas, permisoActual, activarEnEsteNavegador,
  renovarSiCorresponde, escucharEnPrimerPlano,
} from '../lib/notificaciones';

const DESCARTADO = (uid) => `notif_banner_descartado_${uid}`;

function IconCampana({ className = '' }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

// Aviso para activar las notificaciones + avisos en pantalla con el panel abierto.
export default function AvisosPush({ uid }) {
  const navigate = useNavigate();
  const [mostrarBanner, setMostrarBanner] = useState(false);
  const [activando, setActivando] = useState(false);
  const [avisos, setAvisos] = useState([]);

  useEffect(() => {
    if (!uid) return;
    let vivo = true;
    let dejar = () => {};
    (async () => {
      if (!(await notificacionesSoportadas()) || !vivo) return;
      renovarSiCorresponde(uid);
      let descartado = false;
      try { descartado = !!localStorage.getItem(DESCARTADO(uid)); } catch { /* sin storage */ }
      setMostrarBanner(permisoActual() === 'default' && !descartado);
      const off = await escucharEnPrimerPlano((aviso) => {
        const id = `${Date.now()}-${Math.random()}`;
        setAvisos(prev => [...prev.slice(-2), { ...aviso, id }]);
        setTimeout(() => setAvisos(prev => prev.filter(a => a.id !== id)), 8000);
      });
      if (vivo) dejar = off; else off();
    })();
    return () => { vivo = false; dejar(); };
  }, [uid]);

  async function activar() {
    setActivando(true);
    try { await activarEnEsteNavegador(uid); } catch (e) { console.warn('[notificaciones]', e); }
    setActivando(false);
    setMostrarBanner(false);
  }

  function descartar() {
    try { localStorage.setItem(DESCARTADO(uid), '1'); } catch { /* sin storage */ }
    setMostrarBanner(false);
  }

  return (
    <>
      {mostrarBanner && (
        <div className="shrink-0 flex items-center gap-3 px-5 py-2.5 bg-primary/8 border-b border-primary/20 text-sm text-ink">
          <IconCampana className="text-primary shrink-0" />
          <p className="flex-1 min-w-0">
            Activá las notificaciones para enterarte al instante de nuevas reservas, cancelaciones y seguidores.
          </p>
          <button onClick={activar} disabled={activando}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-primary hover:bg-primary/90 rounded-md disabled:opacity-50">
            {activando ? 'Activando…' : 'Activar'}
          </button>
          <button onClick={descartar} className="px-2 py-1.5 text-xs text-ink-muted hover:text-ink">
            Ahora no
          </button>
        </div>
      )}

      {avisos.length > 0 && (
        <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 w-80" role="status" aria-live="polite">
          {avisos.map(a => (
            <button key={a.id} type="button"
              onClick={() => { setAvisos(prev => prev.filter(x => x.id !== a.id)); if (a.link) navigate(a.link); }}
              className="text-left flex gap-3 p-3.5 bg-surface-0 border border-border rounded-xl shadow-xl hover:border-primary/40 transition-colors">
              <span className="mt-0.5 w-7 h-7 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <IconCampana />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{a.titulo}</span>
                <span className="block text-xs text-ink-muted leading-relaxed mt-0.5">{a.cuerpo}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
