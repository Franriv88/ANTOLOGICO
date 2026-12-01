import { useEffect, useState } from 'react';
import { terminosApi } from '../services/adminApi';
import RichTextEditor from '../components/RichTextEditor';
import ConfirmModal from '../components/ConfirmModal';

const TIPOS = [
  { id: 'tenants',  label: 'Tenants',  desc: 'Los aceptan los profesionales al crear su cuenta y su espacio.' },
  { id: 'usuarios', label: 'Usuarios', desc: 'Los aceptan los alumnos al registrarse en la app o en la web.' },
];

function formatFecha(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function esVacio(html) {
  return !html || !html.replace(/<[^>]*>/g, '').trim();
}

function EditorTerminos({ tipo }) {
  const [vigente, setVigente]       = useState(undefined); // undefined = cargando, null = sin publicar
  const [html, setHtml]             = useState('');
  const [nuevaVersion, setNueva]    = useState(true);
  const [aceptaciones, setAcept]    = useState(null);
  const [confirmar, setConfirmar]   = useState(false);
  const [saving, setSaving]         = useState(false);
  const [saved, setSaved]           = useState(false);
  const [error, setError]           = useState('');

  useEffect(() => {
    let alive = true;
    terminosApi.get(tipo.id).then(d => {
      if (!alive) return;
      setVigente(d);
      setHtml(d?.html ?? '');
      if (d?.version) terminosApi.contarAceptaciones(tipo.id, d.version).then(n => alive && setAcept(n)).catch(() => {});
    }).catch(() => alive && setVigente(null));
    return () => { alive = false; };
  }, [tipo.id]);

  const cambios = vigente !== undefined && html !== (vigente?.html ?? '');
  const primeraVez = !vigente?.version;
  const subeVersion = primeraVez || nuevaVersion;

  async function publicar() {
    setConfirmar(false);
    setSaving(true); setError(''); setSaved(false);
    try {
      const d = await terminosApi.save(tipo.id, html, { nuevaVersion: subeVersion });
      setVigente(d);
      setAcept(subeVersion ? 0 : aceptaciones);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e?.message || 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  }

  if (vigente === undefined) return <p className="text-sm text-ink-muted py-10">Cargando…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
        {primeraVez ? (
          <span className="px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-700">
            Todavía no publicaste estos términos. Mientras no existan, no se pide aceptación.
          </span>
        ) : (
          <>
            <span>Versión vigente: <strong className="text-ink font-mono">{vigente.version}</strong></span>
            <span>Publicada el {formatFecha(vigente.updatedAt)}{vigente.updatedBy ? ` por ${vigente.updatedBy}` : ''}</span>
            {aceptaciones != null && <span>{aceptaciones} aceptaci{aceptaciones === 1 ? 'ón' : 'ones'} de esta versión</span>}
          </>
        )}
      </div>

      <RichTextEditor
        key={tipo.id}
        content={vigente?.html ?? ''}
        onChange={setHtml}
        placeholder={`Escribí los términos y condiciones para ${tipo.label.toLowerCase()}...`}
      />

      {!primeraVez && (
        <label className="flex items-start gap-2.5 text-sm text-ink cursor-pointer select-none">
          <input type="checkbox" checked={nuevaVersion} onChange={e => setNueva(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#E85D4A]" />
          <span>
            Es un cambio importante: publicar como <strong>versión {vigente.version + 1}</strong> y pedir que todos vuelvan a aceptarlos.
            <span className="block text-xs text-ink-muted mt-0.5">Desmarcalo solo para correcciones menores (errores de tipeo, formato). En ese caso se mantiene la versión {vigente.version}.</span>
          </span>
        </label>
      )}

      {error && <p className="text-xs text-danger bg-danger/5 border border-danger/20 rounded-lg px-3 py-2">{error}</p>}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setConfirmar(true)}
          disabled={saving || !cambios || esVacio(html)}
          className="px-4 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary/90 rounded-md disabled:opacity-40"
        >
          {saving ? 'Publicando…' : primeraVez ? 'Publicar términos' : 'Publicar cambios'}
        </button>
        {saved && <span className="text-xs text-success font-medium">Publicado</span>}
        {!cambios && !primeraVez && <span className="text-xs text-ink-muted">Sin cambios</span>}
      </div>

      {confirmar && (
        <ConfirmModal
          title={subeVersion ? `Publicar versión ${primeraVez ? 1 : vigente.version + 1}` : 'Guardar corrección'}
          text={subeVersion
            ? `Todos los ${tipo.label.toLowerCase()} van a tener que leer y aceptar estos términos en su próximo ingreso, y los nuevos registros los aceptan al crear su cuenta.`
            : `Se actualiza el texto sin pedir una nueva aceptación (se mantiene la versión ${vigente?.version}).`}
          confirmText="Publicar"
          onConfirm={publicar}
          onClose={() => setConfirmar(false)}
        />
      )}
    </div>
  );
}

export default function Terminos() {
  const [tipo, setTipo] = useState(TIPOS[0]);
  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <h1 className="font-display text-2xl text-ink">Términos y condiciones</h1>
        <p className="text-sm text-ink-muted mt-1">
          Los que deben leer y aceptar tenants y usuarios para registrarse en Antológico. Cada aceptación queda registrada con versión, fecha, IP y dispositivo.
        </p>
      </div>

      <div className="flex gap-1 p-1 bg-surface-200 rounded-lg w-fit mb-2">
        {TIPOS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTipo(t)}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${tipo.id === t.id ? 'bg-surface-100 shadow-sm text-ink' : 'text-ink-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-muted mb-5">{tipo.desc}</p>

      <EditorTerminos key={tipo.id} tipo={tipo} />
    </div>
  );
}
