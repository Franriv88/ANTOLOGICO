// Las 24 jurisdicciones de Argentina. `clave` es el valor del enum Provincia en
// la base; `iso` es el código ISO 3166-2:AR (el que manda Vercel por la IP).
export const PROVINCIAS = [
  { clave: 'BUENOS_AIRES',        iso: 'B', nombre: 'Buenos Aires' },
  { clave: 'CABA',                iso: 'C', nombre: 'Ciudad Autónoma de Buenos Aires' },
  { clave: 'CATAMARCA',           iso: 'K', nombre: 'Catamarca' },
  { clave: 'CHACO',               iso: 'H', nombre: 'Chaco' },
  { clave: 'CHUBUT',              iso: 'U', nombre: 'Chubut' },
  { clave: 'CORDOBA',             iso: 'X', nombre: 'Córdoba' },
  { clave: 'CORRIENTES',          iso: 'W', nombre: 'Corrientes' },
  { clave: 'ENTRE_RIOS',          iso: 'E', nombre: 'Entre Ríos' },
  { clave: 'FORMOSA',             iso: 'P', nombre: 'Formosa' },
  { clave: 'JUJUY',               iso: 'Y', nombre: 'Jujuy' },
  { clave: 'LA_PAMPA',            iso: 'L', nombre: 'La Pampa' },
  { clave: 'LA_RIOJA',            iso: 'F', nombre: 'La Rioja' },
  { clave: 'MENDOZA',             iso: 'M', nombre: 'Mendoza' },
  { clave: 'MISIONES',            iso: 'N', nombre: 'Misiones' },
  { clave: 'NEUQUEN',             iso: 'Q', nombre: 'Neuquén' },
  { clave: 'RIO_NEGRO',           iso: 'R', nombre: 'Río Negro' },
  { clave: 'SALTA',               iso: 'A', nombre: 'Salta' },
  { clave: 'SAN_JUAN',            iso: 'J', nombre: 'San Juan' },
  { clave: 'SAN_LUIS',            iso: 'D', nombre: 'San Luis' },
  { clave: 'SANTA_CRUZ',          iso: 'Z', nombre: 'Santa Cruz' },
  { clave: 'SANTA_FE',            iso: 'S', nombre: 'Santa Fe' },
  { clave: 'SANTIAGO_DEL_ESTERO', iso: 'G', nombre: 'Santiago del Estero' },
  { clave: 'TIERRA_DEL_FUEGO',    iso: 'V', nombre: 'Tierra del Fuego' },
  { clave: 'TUCUMAN',             iso: 'T', nombre: 'Tucumán' },
];

export const provinciaPorIso = (iso) => PROVINCIAS.find(p => p.iso === String(iso || '').toUpperCase()) || null;
export const provinciaPorClave = (clave) => PROVINCIAS.find(p => p.clave === clave) || null;
