import { useState } from 'react';
import { addGoogleWithPassword, addPasswordWithGoogle, linkErrorMsg } from '../lib/accountLink';

// link = { mode: 'add-password', email, password }  → la cuenta existe con Google
//      | { mode: 'add-google', email, credential }  → la cuenta existe con contraseña
export default function LinkAccountModal(props) {
  // Se vuelve a montar en cada apertura: el estado (clave, error, carga) arranca limpio.
  return props.link ? <LinkAccountDialog key={props.link.mode + props.link.email} {...props} /> : null;
}

function LinkAccountDialog({ link, accent = '#E85D4A', accentText = '#FFFFFF', onDone, onCancel, onLogin }) {
  const [pass, setPass]       = useState('');
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);
  const addPassword = link.mode === 'add-password';

  async function run(e) {
    e?.preventDefault();
    setError('');
    if (!addPassword && !pass) { setError('Ingresá tu contraseña.'); return; }
    setLoading(true);
    try {
      const user = addPassword
        ? await addPasswordWithGoogle(link.email, link.password)
        : await addGoogleWithPassword(link.email, pass, link.credential);
      onDone(user);
    } catch (err) {
      setError(linkErrorMsg(err));
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/55" onClick={loading ? undefined : onCancel} />
      <form
        onSubmit={run}
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-title"
        className="relative bg-[#FAF8F4] border border-[#D2C4A8] rounded-2xl shadow-2xl w-full max-w-sm p-6"
      >
        <h3 id="link-title" className="font-display text-lg text-[#1A1611] mb-2">
          {addPassword ? 'Ese email ya tiene una cuenta' : 'Vinculá Google a tu cuenta'}
        </h3>
        {addPassword ? (
          <p className="text-sm text-[#6B5F4C] mb-4 leading-relaxed">
            <span className="font-semibold text-[#2B241A]">{link.email}</span> ya está registrado.
            Si lo creaste con Google, entrá con Google una vez y le agregamos esta contraseña.
            Después vas a poder ingresar de las dos formas, con la misma cuenta.
          </p>
        ) : (
          <>
            <p className="text-sm text-[#6B5F4C] mb-4 leading-relaxed">
              <span className="font-semibold text-[#2B241A]">{link.email}</span> ya tiene una cuenta con contraseña.
              Ingresala una vez y vinculamos Google: vas a poder entrar de las dos formas, sin crear otra cuenta.
            </p>
            <label htmlFor="link-pass" className="block text-xs font-medium text-[#6B5F4C] mb-1">Contraseña</label>
            <input
              id="link-pass"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={pass}
              onChange={e => setPass(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#D2C4A8] rounded-lg text-sm text-[#2B241A] focus:outline-none focus:ring-2 focus:ring-offset-1 mb-3"
            />
          </>
        )}
        {error && <p className="text-xs text-[#C4412F] mb-3" role="alert">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-xl text-sm font-bold disabled:opacity-60 mb-2"
          style={{ backgroundColor: accent, color: accentText }}
        >
          {loading ? 'Vinculando…' : addPassword ? 'Continuar con Google' : 'Vincular y entrar'}
        </button>
        {addPassword && onLogin && (
          <button type="button" disabled={loading} onClick={onLogin}
            className="w-full py-2 text-sm font-medium text-[#2B241A] border border-[#D2C4A8] rounded-xl mb-2 hover:bg-white transition-colors">
            Ya tengo contraseña, iniciar sesión
          </button>
        )}
        <button type="button" disabled={loading} onClick={onCancel}
          className="w-full py-2 text-xs text-[#6B5F4C] hover:text-[#2B241A] transition-colors">
          Cancelar
        </button>
      </form>
    </div>
  );
}
