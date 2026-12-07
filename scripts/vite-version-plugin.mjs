// Versión de cada build web: fecha de compilación (hora de Argentina) + commit.
// Queda disponible como __APP_VERSION__ en el código y se publica en /version.json
// para que el panel del Súper Admin pueda mostrar qué versión está en línea.
import { execSync } from 'node:child_process';

function commitCorto() {
  const env = process.env.VERCEL_GIT_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA;
  if (env) return env.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'local';
  }
}

function fechaAR() {
  const d = new Date(Date.now() - 3 * 3600 * 1000); // UTC-3, sin horario de verano
  return d.toISOString().slice(0, 10).replace(/-/g, '.');
}

export default function versionPlugin() {
  const version = `${fechaAR()}-${commitCorto()}`;
  return {
    name: 'antologico-version',
    config() {
      return { define: { __APP_VERSION__: JSON.stringify(version) } };
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version, builtAt: new Date().toISOString() }) + '\n',
      });
    },
  };
}
