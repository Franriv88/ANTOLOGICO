// Comprobante de pago para reservar con un link de pago.
// Acepta una imagen (captura de pantalla) o un PDF. Las imágenes se achican en
// el navegador para que suban rápido; el servidor vuelve a validar tipo y peso.
import { compressImageToDataUrl } from './imageCompression';

export const MAX_COMPROBANTE_MB = 5;
const MAX_BYTES = MAX_COMPROBANTE_MB * 1024 * 1024;
export const ACCEPT_COMPROBANTE = 'image/jpeg,image/png,image/webp,application/pdf';

function leerBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    fr.readAsDataURL(file);
  });
}

// Devuelve { base64, nombre, esPdf, preview } o lanza un Error con un mensaje para el alumno.
export async function prepararComprobante(file) {
  if (!file) throw new Error('Elegí un archivo.');
  const esPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (esPdf) {
    if (file.size > MAX_BYTES) throw new Error(`El PDF pesa más de ${MAX_COMPROBANTE_MB} MB.`);
    return { base64: await leerBase64(file), nombre: file.name, esPdf: true, preview: null };
  }
  if (!file.type.startsWith('image/')) {
    throw new Error('Subí una imagen (JPG, PNG o WEBP) o un PDF.');
  }
  let dataUrl;
  try {
    dataUrl = await compressImageToDataUrl(file, { maxPx: 1800, quality: 0.85 });
  } catch {
    throw new Error('No pudimos abrir esa imagen. Probá con una captura en JPG o PNG, o con un PDF.');
  }
  const base64 = dataUrl.split(',')[1] || '';
  if (base64.length * 0.75 > MAX_BYTES) throw new Error(`La imagen pesa más de ${MAX_COMPROBANTE_MB} MB.`);
  return { base64, nombre: file.name, esPdf: false, preview: dataUrl };
}
