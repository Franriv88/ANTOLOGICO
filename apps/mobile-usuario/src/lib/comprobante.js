// Comprobante de pago para reservar con un link de pago: una captura (imagen de
// la galería) o un PDF. Las imágenes se achican antes de subir; el servidor vuelve
// a validar el tipo y el peso.
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

export const MAX_COMPROBANTE_MB = 5;
const MAX_BYTES = MAX_COMPROBANTE_MB * 1024 * 1024;

function blobABase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    fr.readAsDataURL(blob);
  });
}

// Devuelve { base64, nombre, esPdf, preview } o null si la persona canceló.
export async function elegirImagenComprobante() {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Necesitamos acceso a tus fotos para adjuntar la captura del pago.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const acciones = (asset.width || 0) > 1600 ? [{ resize: { width: 1600 } }] : [];
  // WebP (como en la web): pesa bastante menos que JPEG con la misma nitidez.
  // Si el equipo no puede codificar WebP, se usa JPEG.
  let img;
  let ext = 'webp';
  try {
    img = await manipulateAsync(asset.uri, acciones, { compress: 0.8, format: SaveFormat.WEBP, base64: true });
  } catch {
    img = null;
  }
  if (!img?.base64) {
    img = await manipulateAsync(asset.uri, acciones, { compress: 0.8, format: SaveFormat.JPEG, base64: true });
    ext = 'jpg';
  }
  if (!img.base64) throw new Error('No se pudo procesar la imagen.');
  if (img.base64.length * 0.75 > MAX_BYTES) throw new Error(`La imagen pesa más de ${MAX_COMPROBANTE_MB} MB.`);
  const base = (asset.fileName || 'captura').replace(/\.[^.]+$/, '');
  return { base64: img.base64, nombre: `${base}.${ext}`, esPdf: false, preview: img.uri };
}

export async function elegirPdfComprobante() {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (asset.size && asset.size > MAX_BYTES) throw new Error(`El PDF pesa más de ${MAX_COMPROBANTE_MB} MB.`);
  const blob = await (await fetch(asset.uri)).blob();
  if (blob.size > MAX_BYTES) throw new Error(`El PDF pesa más de ${MAX_COMPROBANTE_MB} MB.`);
  return { base64: await blobABase64(blob), nombre: asset.name || 'comprobante.pdf', esPdf: true, preview: null };
}
