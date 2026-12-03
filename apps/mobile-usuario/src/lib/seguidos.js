// Espacios que sigue el alumno. La fuente de verdad es el servidor (tabla
// seguidores, para avisar de talleres nuevos); AsyncStorage queda como copia
// local para mostrar rápido y funcionar sin conexión.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDC } from './firebase';
import { misSeguidos, seguirEspacio, dejarDeSeguirEspacio, importarSeguido } from '../dataconnect-generated';

const FOLLOWS_KEY = '@antologico_follows';
const claveLista = (uid) => (uid ? `${FOLLOWS_KEY}_${uid}` : FOLLOWS_KEY);
const claveMigrado = (uid) => `${FOLLOWS_KEY}_migrado_${uid}`;

export async function seguidosLocales(uid) {
  try {
    const raw = await AsyncStorage.getItem(claveLista(uid));
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

async function guardarLocales(uid, ids) {
  try { await AsyncStorage.setItem(claveLista(uid), JSON.stringify(ids)); } catch {}
}

// Los que el alumno ya seguía antes (solo en el teléfono) se suben una vez,
// sin avisar al tenant (no son seguidores nuevos).
async function migrarLocales(uid) {
  try { if (await AsyncStorage.getItem(claveMigrado(uid))) return; } catch { return; }
  const locales = await seguidosLocales(uid);
  for (const espacioId of locales) {
    try { await importarSeguido(getDC(), { espacioId }); } catch { /* espacio borrado: se ignora */ }
  }
  try { await AsyncStorage.setItem(claveMigrado(uid), '1'); } catch {}
}

// Lista actualizada desde el servidor; si no hay conexión, la copia local.
export async function listarSeguidos(uid) {
  if (!uid) return seguidosLocales(uid);
  try {
    await migrarLocales(uid);
    const { data } = await misSeguidos(getDC(), { fetchPolicy: 'SERVER_ONLY' });
    const ids = [...new Set((data?.seguidores || []).map(s => s.espacioId))];
    await guardarLocales(uid, ids);
    return ids;
  } catch {
    return seguidosLocales(uid);
  }
}

export async function seguir(uid, espacioId) {
  await seguirEspacio(getDC(), { espacioId });
  const ids = await seguidosLocales(uid);
  if (!ids.includes(espacioId)) await guardarLocales(uid, [...ids, espacioId]);
}

export async function dejarDeSeguir(uid, espacioId) {
  await dejarDeSeguirEspacio(getDC(), { espacioId });
  await guardarLocales(uid, (await seguidosLocales(uid)).filter(id => id !== espacioId));
}
