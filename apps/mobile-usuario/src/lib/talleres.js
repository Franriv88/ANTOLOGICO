// Misma regla que el panel del tenant (web-tenant/src/pages/Workshops.jsx):
// un taller termina en su última fecha del cronograma (o la única) más la duración.

function cronograma(w) {
  const sd = w?.scheduleData;
  if (!sd) return null;
  if (typeof sd === 'string') {
    try { return JSON.parse(sd); } catch { return null; }
  }
  return sd;
}

export function finTaller(w) {
  if (!w?.fecha) return null;
  const inicio = new Date(w.fecha);
  if (Number.isNaN(inicio.getTime())) return null;
  const durMs = ((w.duracionHoras || 0) * 60 + (w.duracionMinutos || 0)) * 60000;
  const sd = cronograma(w);
  let ultimo = inicio;
  const conHora = (ymd) => {
    const d = new Date(`${ymd}T12:00:00`);
    d.setHours(inicio.getHours(), inicio.getMinutes(), 0, 0);
    return d;
  };
  if (sd?.mode === 'WEEKLY' && sd.endDate) ultimo = conHora(sd.endDate);
  else if (sd?.mode === 'SPECIFIC_DATES' && sd.dates?.length) {
    ultimo = sd.dates.map(conHora).reduce((a, b) => (b > a ? b : a), inicio);
  }
  const fin = Math.max(ultimo.getTime(), inicio.getTime()) + durMs;
  return Number.isNaN(fin) ? null : new Date(fin);
}

export function yaRealizado(w, ahora = Date.now()) {
  const fin = finTaller(w);
  return !!fin && fin.getTime() < ahora;
}
