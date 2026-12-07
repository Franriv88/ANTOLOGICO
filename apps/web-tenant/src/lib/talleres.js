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

// Fecha y hora de cada encuentro del taller (la primera es w.fecha).
// WEEKLY repite cada 7 o 14 días hasta endDate; SPECIFIC_DATES suma esas fechas
// a la hora del taller. Misma regla que el recordatorio del servidor.
export function encuentros(w) {
  if (!w?.fecha) return [];
  const inicio = new Date(w.fecha);
  if (Number.isNaN(inicio.getTime())) return [];
  let sd = w.scheduleData;
  if (typeof sd === 'string') { try { sd = JSON.parse(sd); } catch { sd = null; } }
  const lista = [inicio];
  if (sd?.mode === 'WEEKLY' && sd.endDate) {
    const paso = sd.frequency === 'QUINCENAL' ? 14 : 7;
    const fin = new Date(`${sd.endDate}T23:59:59`);
    const d = new Date(inicio);
    for (let i = 0; i < 200; i++) {
      d.setDate(d.getDate() + paso);
      if (d > fin) break;
      lista.push(new Date(d));
    }
  } else if (sd?.mode === 'SPECIFIC_DATES' && Array.isArray(sd.dates)) {
    for (const ymd of sd.dates) {
      const d = new Date(`${ymd}T12:00:00`);
      if (Number.isNaN(d.getTime())) continue;
      d.setHours(inicio.getHours(), inicio.getMinutes(), 0, 0);
      if (!lista.some(x => x.getTime() === d.getTime())) lista.push(d);
    }
  }
  return lista.sort((a, b) => a - b);
}
