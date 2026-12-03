// Sonido de aviso: dos notas suaves generadas en el navegador (sin archivo).
// Los navegadores solo dejan sonar audio después de un click del usuario, así
// que el contexto de audio se prepara en el primer click de la página.
let ctx = null;

function contexto() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

if (typeof window !== 'undefined') {
  const preparar = () => {
    const c = contexto();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
    window.removeEventListener('pointerdown', preparar);
    window.removeEventListener('keydown', preparar);
  };
  window.addEventListener('pointerdown', preparar);
  window.addEventListener('keydown', preparar);
}

function nota(c, frecuencia, inicio, duracion, volumen) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.value = frecuencia;
  gain.gain.setValueAtTime(0.0001, inicio);
  gain.gain.exponentialRampToValueAtTime(volumen, inicio + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion);
  osc.connect(gain).connect(c.destination);
  osc.start(inicio);
  osc.stop(inicio + duracion + 0.05);
}

export function sonarAviso() {
  try {
    const c = contexto();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const t = c.currentTime + 0.02;
    nota(c, 880, t, 0.35, 0.08);          // La5
    nota(c, 1318.5, t + 0.13, 0.5, 0.07); // Mi6
  } catch { /* sin audio: el aviso se ve igual */ }
}
