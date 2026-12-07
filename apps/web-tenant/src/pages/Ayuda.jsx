// Centro de ayuda del panel del tenant: preguntas frecuentes y contacto con soporte.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';

const SOPORTE_EMAIL = 'soporte@antologico.app';

// Cada respuesta puede llevar un enlace a la sección del panel donde se hace.
const SECCIONES = [
  {
    titulo: 'Actividades',
    preguntas: [
      {
        p: '¿Qué diferencia hay entre Workshop, Clase, Taller y Experiencia?',
        r: 'El Workshop es un encuentro único e intensivo. La Clase es una sesión suelta. El Taller tiene varios encuentros con una cursada. La Experiencia es un encuentro pago para compartir, no para enseñar: cenas privadas, noches de juegos, clubes de lectura. En la Experiencia, el botón "¿Qué aprenderás?" de tu página pasa a decir "¿De qué se trata?".',
      },
      {
        p: '¿Cómo cargo una actividad con varios encuentros?',
        r: 'Al crear la actividad, elegí si se repite cada semana o cada quince días hasta una fecha de fin, o marcá las fechas sueltas en el calendario. Tus alumnos ven todas las fechas en la tarjeta de la actividad.',
        link: { to: '/workshops/nuevo', label: 'Crear una actividad' },
      },
      {
        p: '¿Puedo guardar una actividad sin publicarla?',
        r: 'Sí. Guardalo como borrador: no aparece en tu página hasta que lo publiques.',
      },
      {
        p: '¿Cómo se calcula si quedan cupos?',
        r: 'Antológico descuenta un cupo por cada reserva confirmada. La tarjeta muestra "Disponible", "Últimos cupos" o "Agotado", y cuando no quedan lugares nadie más puede reservar.',
      },
      {
        p: '¿Cuántas actividades puedo tener publicadas?',
        r: 'Depende de tu plan. Lo ves en Configuración, en la pestaña Suscripción.',
        link: { to: '/config?tab=suscripcion', label: 'Ver mi plan' },
      },
    ],
  },
  {
    titulo: 'Reservas y cobros',
    preguntas: [
      {
        p: '¿Cómo cobro las reservas con Mercado Pago?',
        r: 'Conectá tu cuenta de Mercado Pago en Configuración, en Mis Cobros. El cupo se confirma solo cuando el pago está aprobado, y el dinero llega a tu cuenta.',
        link: { to: '/config?tab=cobros', label: 'Ir a Mis Cobros' },
      },
      {
        p: '¿Puedo aceptar pagos en efectivo?',
        r: 'Sí. Las reservas en efectivo quedan pendientes de pago y las marcás como pagadas desde Reservas cuando recibís el dinero.',
        link: { to: '/reservas', label: 'Ir a Reservas' },
      },
      {
        p: '¿Puedo descargar la lista de alumnos?',
        r: 'Si tu plan incluye la exportación, en Reservas tenés el botón "Exportar CSV". Descarga las reservas que se ven en la tabla, con nombre, apellido, email, tipo de evento y estado del pago. Se abre con Excel o Google Sheets.',
        link: { to: '/reservas', label: 'Ir a Reservas' },
      },
      {
        p: '¿Mis alumnos reciben recordatorios?',
        r: 'Si tu plan incluye el recordatorio, cada alumno con reserva confirmada recibe un aviso en la app y un email el día anterior a cada encuentro. El alumno puede apagarlos desde la app.',
      },
      {
        p: '¿Qué pasa si cancelo una actividad con reservas?',
        r: 'Antológico avisa a los alumnos que tenían reserva. Los reintegros de pagos con Mercado Pago los hacés desde tu cuenta de Mercado Pago.',
      },
    ],
  },
  {
    titulo: 'Tu espacio',
    preguntas: [
      {
        p: '¿Cómo llegan los alumnos a mi página?',
        r: 'Compartí el link o el código QR de tu espacio en tus redes. Antológico no tiene un catálogo donde los alumnos comparen espacios: llegan a vos por tu link y después te siguen desde la app.',
        link: { to: '/config?tab=espacio', label: 'Ver mi link y QR' },
      },
      {
        p: '¿Puedo usar mis colores, mi logo y mi tipografía?',
        r: 'Sí, en Configuración, en Identidad. Los cambios se ven en tu página pública y en la app.',
        link: { to: '/config?tab=identidad', label: 'Ir a Identidad' },
      },
      {
        p: '¿Puedo elegir la dirección de mi página?',
        r: 'Si tu plan incluye dirección personalizada, elegís tu subdominio en Configuración, en Mi espacio. Tu página queda, por ejemplo, en tuespacio.antologico.app.',
        link: { to: '/config?tab=espacio', label: 'Ir a Mi espacio' },
      },
      {
        p: '¿Puedo poner mis propios términos y condiciones?',
        r: 'Sí, en Configuración, en Términos y condiciones. Tus alumnos los aceptan al reservar.',
        link: { to: '/config?tab=tyc', label: 'Ir a Términos' },
      },
    ],
  },
  {
    titulo: 'Suscripción',
    preguntas: [
      {
        p: '¿Cómo cambio de plan?',
        r: 'En Configuración, en Suscripción, elegí el plan y el período (mensual, trimestral o anual). Si tenés un cupón de descuento, lo cargás ahí mismo.',
        link: { to: '/config?tab=suscripcion', label: 'Ir a Suscripción' },
      },
      {
        p: '¿Cómo cancelo mi suscripción?',
        r: 'Desde Configuración, en Suscripción. Tu espacio sigue activo hasta el final del período que ya pagaste.',
      },
    ],
  },
];

function Pregunta({ p, r, link, abierta, onToggle }) {
  return (
    <div className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={abierta}
        className="w-full flex items-center justify-between gap-4 py-3.5 text-left text-sm font-medium text-ink hover:text-primary transition-colors"
      >
        {p}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"
          className={`shrink-0 transition-transform ${abierta ? 'rotate-180' : ''}`}>
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {abierta && (
        <div className="pb-4 pr-8 text-sm text-ink-muted leading-relaxed">
          <p>{r}</p>
          {link && (
            <Link to={link.to} className="inline-block mt-2 text-primary font-medium hover:underline">
              {link.label} →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function Soporte() {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(SOPORTE_EMAIL);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <aside className="bg-surface-0 border border-border rounded-xl p-5 h-fit">
      <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3.5 6.5l8.5 6.5 8.5-6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h2 className="font-display text-lg text-ink mb-1">Soporte</h2>
      <p className="text-sm text-ink-muted mb-4 leading-relaxed">
        ¿No encontraste la respuesta? Escribinos y contanos qué pasó. Si es un error, sumá una captura de pantalla.
      </p>
      <p className="font-mono text-sm text-ink bg-surface-100 rounded-lg px-3 py-2 mb-3 select-all break-all">
        {SOPORTE_EMAIL}
      </p>
      <div className="flex gap-2">
        <a
          href={`mailto:${SOPORTE_EMAIL}?subject=${encodeURIComponent('Consulta desde el panel')}`}
          className="flex-1 text-center px-3 py-2 text-sm font-medium rounded-lg bg-primary text-white hover:opacity-90 transition-opacity"
        >
          Escribir
        </a>
        <button
          type="button"
          onClick={copiar}
          className="flex-1 px-3 py-2 text-sm font-medium rounded-lg border border-border text-ink hover:bg-surface-100 transition-colors"
        >
          {copiado ? 'Copiado' : 'Copiar email'}
        </button>
      </div>
    </aside>
  );
}

export default function Ayuda() {
  const [abierta, setAbierta] = useState(null);
  const [busqueda, setBusqueda] = useState('');

  const q = busqueda.trim().toLowerCase();
  const secciones = SECCIONES
    .map(s => ({
      ...s,
      preguntas: q ? s.preguntas.filter(x => `${x.p} ${x.r}`.toLowerCase().includes(q)) : s.preguntas,
    }))
    .filter(s => s.preguntas.length);

  return (
    <Layout>
      <div className="max-w-5xl mx-auto">
        <h1 className="font-display text-2xl text-ink mb-1">Centro de ayuda</h1>
        <p className="text-sm text-ink-muted mb-6">Preguntas frecuentes sobre tu espacio en Antológico.</p>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">
          <div className="min-w-0">
            <input
              type="search"
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              placeholder="Buscar una pregunta…"
              className="w-full mb-5 px-3 py-2 text-sm rounded-lg border border-border bg-surface-0 text-ink focus:outline-none focus:border-primary"
            />

            {secciones.length === 0 && (
              <p className="text-sm text-ink-muted">No encontramos preguntas con esas palabras. Escribinos a soporte.</p>
            )}

            {secciones.map(s => (
              <section key={s.titulo} className="mb-6">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-light mb-2">{s.titulo}</h2>
                <div className="bg-surface-0 border border-border rounded-xl px-5">
                  {s.preguntas.map(x => {
                    const id = `${s.titulo}:${x.p}`;
                    return (
                      <Pregunta
                        key={id}
                        {...x}
                        abierta={abierta === id || (!!q && secciones.reduce((n, y) => n + y.preguntas.length, 0) <= 3)}
                        onToggle={() => setAbierta(a => (a === id ? null : id))}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <Soporte />
        </div>
      </div>
    </Layout>
  );
}
