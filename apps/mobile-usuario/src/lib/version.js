// Versión instalada en el dispositivo. app.json se empaqueta con la app, y EAS
// sube el versionCode antes de compilar, así que este valor es el del build.
import appConfig from '../../app.json';

const nombre = String(appConfig.expo.version ?? '').replace(/\.0$/, '');
const codigo = appConfig.expo.android?.versionCode;

export function versionInstalada() {
  return codigo ? `Versión ${nombre} (${codigo})` : `Versión ${nombre}`;
}
