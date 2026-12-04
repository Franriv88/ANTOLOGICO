// Cuándo termina el taller: la última fecha del cronograma (o la única) más la duración.
export function finTaller(w) {
  if (!w?.fecha) return null;
  const inicio = new Date(w.fecha);
  const durMs = ((w.duracionHoras || 0) * 60 + (w.duracionMinutos || 0)) * 60000;
  const sd = w.scheduleData;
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
  return new Date(Math.max(ultimo.getTime(), inicio.getTime()) + durMs);
}

export function yaRealizado(w) {
  if (w.esBorrador) return false;
  const fin = finTaller(w);
  return !!fin && fin.getTime() < Date.now();
}
