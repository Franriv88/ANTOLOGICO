// Ubicación aproximada de quien usa el panel, a partir de los encabezados que
// agrega Vercel según la IP. No guarda nada: el panel decide qué hacer.
export default function handler(req, res) {
  const h = (k) => {
    const v = req.headers[k];
    return typeof v === 'string' && v ? decodeURIComponent(v) : null;
  };
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    pais: h('x-vercel-ip-country'),
    region: h('x-vercel-ip-country-region'),
    ciudad: h('x-vercel-ip-city'),
  });
}
