import { useEffect, useState } from 'react';
import { obtenerTerminos, versionAceptada, aceptarTerminos, sincronizarMarcaTerminos } from '../lib/terminos';
import { sanitizeHtml } from '../lib/sanitize';

const TERMINOS_CSS = `
  .terminos-html h2 { font-size: 1.05rem; font-weight: 600; margin: 1rem 0 0.4rem; color: #2B241A; }
  .terminos-html h3 { font-size: 0.95rem; font-weight: 600; margin: 0.8rem 0 0.3rem; color: #2B241A; }
  .terminos-html p { margin: 0.35rem 0; line-height: 1.6; }
  .terminos-html ul { list-style: disc; padding-left: 1.4rem; margin: 0.4rem 0; }
  .terminos-html ol { list-style: decimal; padding-left: 1.4rem; margin: 0.4rem 0; }
  .terminos-html li { margin: 0.15rem 0; }
  .terminos-html blockquote { border-left: 3px solid #E5DDD0; padding-left: 0.9rem; color: #6B5F4C; margin: 0.5rem 0; }
  .terminos-html hr { border: none; border-top: 1px solid #E5DDD0; margin: 1rem 0; }
  .terminos-html strong { font-weight: 600; }
  .terminos-html em { font-style: italic; }
  .terminos-html u { text-decoration: underline; }
`;

// El HTML lo redacta solo el Super Admin (demo_config tiene escritura restringida);
// igual se limpia antes de mostrarlo.
function TerminosHtml({ html }) {
  return (
    <>
      <style>{TERMINOS_CSS}</style>
      <div className="terminos-html text-sm text-[#2B241A]" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
    </>
  );
}

export function TerminosModal({ html, onClose }) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/55" />
      <div className="relative bg-white rounded-2xl max-w-lg w-full max-h-[80vh] flex flex-col shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-[#E5DDD0] flex items-center justify-between">
          <h3 className="font-semibold text-sm text-[#2B241A]">Términos y condiciones</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="text-[#9B9083] hover:text-[#2B241A]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto"><TerminosHtml html={html} /></div>
      </div>
    </div>
  );
}

// Casilla obligatoria para los formularios de registro. Sin términos publicados no se muestra.
export function TerminosCheckbox({ vigente, checked, onChange, color = '#E85D4A' }) {
  const [ver, setVer] = useState(false);
  if (!vigente) return null;
  return (
    <div className="flex items-start gap-2.5 p-3 bg-[#FAF7F2] rounded-xl border border-[#E5DDD0]">
      <input
        type="checkbox"
        id="acepto-terminos"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 rounded flex-shrink-0"
        style={{ accentColor: color }}
      />
      <label htmlFor="acepto-terminos" className="text-xs text-[#6B5F4C] leading-relaxed">
        Leí y acepto los{' '}
        <button type="button" onClick={() => setVer(true)} className="underline font-medium text-[#2B241A] hover:opacity-80">
          términos y condiciones
        </button>
        {' '}de Antológico.
      </label>
      {ver && <TerminosModal html={vigente.html} onClose={() => setVer(false)} />}
    </div>
  );
}

// Bloquea la app hasta que el usuario logueado acepte la versión vigente.
export function TerminosGate({ tipo, user, onLogout, color = '#E85D4A' }) {
  const [estado, setEstado] = useState(null); // { vigente, aceptada }
  const [acepto, setAcepto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  useEffect(() => {
    setEstado(null);
    if (!user?.uid) return;
    let alive = true;
    (async () => {
      const vigente = await obtenerTerminos(tipo);
      if (!vigente) {
        if (tipo === 'tenants') sincronizarMarcaTerminos(tipo);
        return;
      }
      const aceptada = await versionAceptada(user.uid, tipo);
      if (alive) setEstado({ vigente, aceptada });
      // Ya aceptados: asegura que el token lleve la marca que exige el servidor.
      if (tipo === 'tenants' && aceptada >= vigente.version) sincronizarMarcaTerminos(tipo);
    })();
    return () => { alive = false; };
  }, [user?.uid, tipo]);

  if (!estado || estado.aceptada >= estado.vigente.version) return null;

  async function handleAceptar() {
    setSaving(true); setError('');
    try {
      await aceptarTerminos(tipo, estado.vigente.version);
      setEstado(s => ({ ...s, aceptada: s.vigente.version }));
    } catch (e) {
      if (e?.code === 'functions/failed-precondition') {
        const vigente = await obtenerTerminos(tipo);
        if (vigente) setEstado(s => ({ ...s, vigente }));
        setAcepto(false);
        setError('Los términos se acaban de actualizar. Leé la nueva versión y volvé a aceptarla.');
      } else {
        setError('No pudimos registrar tu aceptación. Intentá de nuevo.');
      }
    } finally {
      setSaving(false);
    }
  }

  const actualizacion = estado.aceptada > 0;
  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" />
      <div className="relative bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl">
        <div className="px-6 pt-5 pb-3 border-b border-[#E5DDD0]">
          <h2 className="font-display text-lg text-[#1A1611]">
            {actualizacion ? 'Actualizamos los términos y condiciones' : 'Términos y condiciones'}
          </h2>
          <p className="text-xs text-[#6B5F4C] mt-1">
            {actualizacion
              ? 'Para seguir usando Antológico, leé y aceptá la nueva versión.'
              : 'Para terminar tu registro, leé y aceptá los términos y condiciones.'}
          </p>
        </div>
        <div className="px-6 py-4 overflow-y-auto flex-1"><TerminosHtml html={estado.vigente.html} /></div>
        <div className="px-6 py-4 border-t border-[#E5DDD0] flex flex-col gap-3">
          <label className="flex items-start gap-2.5 text-sm text-[#2B241A] cursor-pointer select-none">
            <input type="checkbox" checked={acepto} onChange={e => setAcepto(e.target.checked)} className="mt-0.5 w-4 h-4" style={{ accentColor: color }} />
            Leí y acepto los términos y condiciones.
          </label>
          {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 justify-end">
            {onLogout && (
              <button type="button" onClick={onLogout} disabled={saving}
                className="px-4 py-2 text-sm font-medium text-[#6B5F4C] border border-[#D2C4A8] rounded-lg hover:bg-[#FAF7F2] disabled:opacity-50">
                Cerrar sesión
              </button>
            )}
            <button type="button" onClick={handleAceptar} disabled={!acepto || saving}
              className="px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-40"
              style={{ backgroundColor: color }}>
              {saving ? 'Guardando…' : 'Aceptar y continuar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
