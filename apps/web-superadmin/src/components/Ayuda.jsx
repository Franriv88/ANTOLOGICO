import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// "?" con una explicación breve. Aparece al pasar el mouse o al enfocarlo con
// el teclado, flota por encima de todo (portal en <body>) y se acomoda para no
// salirse de la pantalla.
export default function Ayuda({ titulo, children, className = '' }) {
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const cajaRef = useRef(null);
  const cerrarRef = useRef(null);
  const id = useId();

  const abrir = useCallback(() => { clearTimeout(cerrarRef.current); setAbierto(true); }, []);
  const cerrar = useCallback(() => {
    clearTimeout(cerrarRef.current);
    cerrarRef.current = setTimeout(() => setAbierto(false), 90);
  }, []);

  useLayoutEffect(() => {
    if (!abierto || !btnRef.current || !cajaRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const c = cajaRef.current.getBoundingClientRect();
    const margen = 10;
    let top = b.top - c.height - 8;
    let abajo = false;
    if (top < margen) { top = b.bottom + 8; abajo = true; }
    let left = b.left + b.width / 2 - c.width / 2;
    left = Math.max(margen, Math.min(left, window.innerWidth - c.width - margen));
    const flecha = Math.max(12, Math.min(c.width - 12, b.left + b.width / 2 - left));
    setPos({ top, left, abajo, flecha });
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const salir = () => setAbierto(false);
    const esc = (e) => { if (e.key === 'Escape') setAbierto(false); };
    window.addEventListener('scroll', salir, true);
    window.addEventListener('resize', salir);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('scroll', salir, true);
      window.removeEventListener('resize', salir);
      window.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  useEffect(() => () => clearTimeout(cerrarRef.current), []);
  useEffect(() => { if (!abierto) setPos(null); }, [abierto]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={titulo ? `Qué es ${titulo}` : 'Más información'}
        aria-describedby={abierto ? id : undefined}
        onMouseEnter={abrir}
        onMouseLeave={cerrar}
        onFocus={abrir}
        onBlur={cerrar}
        onClick={(e) => { e.stopPropagation(); setAbierto(v => !v); }}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-full border border-border text-[10px] font-semibold leading-none text-ink-muted hover:text-[#B98527] hover:border-[#B98527] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B98527]/40 transition-colors align-middle cursor-help shrink-0 ${className}`}
      >
        ?
      </button>
      {abierto && createPortal(
        <div
          ref={cajaRef}
          id={id}
          role="tooltip"
          onMouseEnter={abrir}
          onMouseLeave={cerrar}
          className="fixed z-[1000] w-64 max-w-[calc(100vw-20px)] rounded-lg border border-white/10 bg-[#1A1611] px-3.5 py-3 text-left shadow-2xl"
          style={{
            top: pos?.top ?? -9999,
            left: pos?.left ?? -9999,
            opacity: pos ? 1 : 0,
            transform: pos ? 'translateY(0)' : `translateY(${4}px)`,
            transition: 'opacity .15s ease, transform .15s ease',
            borderLeft: '2px solid #B98527',
          }}
        >
          {titulo && <p className="font-display text-[13px] text-[#EFE7D8] mb-1">{titulo}</p>}
          <div className="text-xs leading-relaxed text-[#EFE7D8]/75">{children}</div>
          {pos && (
            <span
              aria-hidden="true"
              className="absolute w-2 h-2 rotate-45 bg-[#1A1611] border-white/10"
              style={{
                left: pos.flecha - 4,
                ...(pos.abajo
                  ? { top: -5, borderTopWidth: 1, borderLeftWidth: 1 }
                  : { bottom: -5, borderBottomWidth: 1, borderRightWidth: 1 }),
              }}
            />
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
