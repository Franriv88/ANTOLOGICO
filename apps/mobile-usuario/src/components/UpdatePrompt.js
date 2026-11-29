// Avisa cuando hay una versión más nueva en Google Play y lleva directo a actualizar.
// La versión publicada se lee de https://www.antologico.app/app-version.json, que se
// actualiza cuando el release ya está disponible en Play.
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import CustomAlert from './CustomAlert';
import appConfig from '../../app.json';

const VERSION_URL = 'https://www.antologico.app/app-version.json';
const PACKAGE = 'app.antologico.android';
const INSTALADA = appConfig.expo.android?.versionCode ?? 0;

async function abrirPlay() {
  try {
    await Linking.openURL(`market://details?id=${PACKAGE}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE}`);
  }
}

export default function UpdatePrompt() {
  const [aviso, setAviso] = useState(null); // { obligatoria }
  const descartada = useRef(false);

  useEffect(() => {
    async function revisar() {
      try {
        const res = await fetch(`${VERSION_URL}?t=${Date.now()}`);
        if (!res.ok) return;
        const { android } = await res.json();
        const ultima = Number(android?.versionCode) || 0;
        const minima = Number(android?.minVersionCode) || 0;
        if (INSTALADA < minima) setAviso({ obligatoria: true });
        else if (INSTALADA < ultima && !descartada.current) setAviso({ obligatoria: false });
      } catch {
        // Sin conexión: se vuelve a revisar al volver a la app.
      }
    }
    revisar();
    const sub = AppState.addEventListener('change', (estado) => { if (estado === 'active') revisar(); });
    return () => sub.remove();
  }, []);

  if (!aviso) return null;
  const botones = [{ text: 'Actualizar', onPress: abrirPlay }];
  if (!aviso.obligatoria) {
    botones.unshift({ text: 'Más tarde', style: 'cancel', onPress: () => { descartada.current = true; setAviso(null); } });
  }
  return (
    <CustomAlert
      visible
      title="Hay una versión nueva"
      message={aviso.obligatoria
        ? 'Para seguir usando Antológico tenés que actualizar la app.'
        : 'Actualizá Antológico para tener las últimas mejoras.'}
      buttons={botones}
      onClose={() => { if (!aviso.obligatoria) { descartada.current = true; setAviso(null); } }}
    />
  );
}
