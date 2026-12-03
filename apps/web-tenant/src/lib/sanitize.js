// Limpieza del HTML guardado antes de mostrarlo (descripción de talleres, términos
// del espacio y de la plataforma). Ese HTML lo escriben tenants y el Super Admin
// con el editor, pero la base acepta cualquier texto: sin esta limpieza, un
// <img onerror> o un <script> guardado se ejecutaría en el navegador de quien lo ve.
import DOMPurify from 'dompurify';

// Lo que produce el editor (StarterKit + Underline) y nada más.
const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'code', 'pre',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'span',
];
const ALLOWED_ATTR = ['href', 'target', 'rel'];

let hooked = false;
function ensureHook() {
  if (hooked) return;
  hooked = true;
  // Los enlaces abren en otra pestaña, sin acceso a la página que los abrió.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  });
}

export function sanitizeHtml(html) {
  if (!html || typeof html !== 'string') return '';
  ensureHook();
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:)/i,
  });
}

// Texto plano a partir del HTML, sin ejecutar nada: DOMParser crea un documento
// inerte (no carga imágenes ni corre scripts), a diferencia de innerHTML.
export function htmlToText(html) {
  if (!html || typeof html !== 'string') return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}
