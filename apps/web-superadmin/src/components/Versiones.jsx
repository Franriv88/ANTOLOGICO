import { useEffect, useState } from 'react';

// Versiones en línea de cada parte de Antológico.
// - Panel del Súper Admin: la de este build.
// - antologico.app: /version.json que publica cada build del panel del tenant.
// - App mobile: la última publicada en Google Play (app-version.json, el mismo
//   archivo que usa la app para avisar que hay una actualización).
const ESTE_PANEL = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'desarrollo';
const WEB = 'https://www.antologico.app';

async function leer(url) {
  const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function Item({ label, value, title }) {
  return (
    <span className="whitespace-nowrap" title={title}>
      <span className="text-ink-muted">{label}</span>{' '}
      <span className="font-mono text-ink">{value}</span>
    </span>
  );
}

export default function Versiones() {
  const [web, setWeb] = useState('…');
  const [app, setApp] = useState('…');

  useEffect(() => {
    leer(`${WEB}/version.json`)
      .then(d => setWeb(d.version || 'sin dato'))
      .catch(() => setWeb('sin dato'));
    leer(`${WEB}/app-version.json`)
      .then(d => {
        const a = d.android || {};
        if (!a.versionCode) return setApp('sin dato');
        setApp(a.versionName ? `${a.versionName} (${a.versionCode})` : `build ${a.versionCode}`);
      })
      .catch(() => setApp('sin dato'));
  }, []);

  return (
    <div className="ml-auto flex items-center gap-4 text-[11px]" aria-label="Versiones en línea">
      <Item label="antologico.app" value={web} title="Versión publicada del panel del tenant y las páginas de los espacios" />
      <Item label="admin" value={ESTE_PANEL} title="Versión de este panel" />
      <Item label="app" value={app} title="Última versión de la app publicada en Google Play" />
    </div>
  );
}
