// Catálogo de trámites de la gestoría.
// Cada trámite dice qué datos pedirle al cliente. El bot los pide uno por uno.
// Para agregar un trámite, copia un bloque y cambia id, nombre y datos.

const TRAMITES = {
  rfc: {
    nombre: 'RFC (inscripción / constancia)',
    datos: [
      { key: 'nombre', label: 'Nombre completo' },
      { key: 'curp', label: 'CURP' },
      { key: 'correo', label: 'Correo electrónico' },
      { key: 'telefono', label: 'Teléfono' },
    ],
    entrega: 'Constancia de RFC',
  },
  acta: {
    nombre: 'Acta de nacimiento',
    datos: [
      { key: 'nombre', label: 'Nombre completo' },
      { key: 'fecha_nacimiento', label: 'Fecha de nacimiento (dd/mm/aaaa)' },
      { key: 'lugar_nacimiento', label: 'Lugar de nacimiento (estado)' },
      { key: 'curp', label: 'CURP (si la tiene)' },
    ],
    entrega: 'Acta de nacimiento (PDF)',
  },
  nss: {
    nombre: 'Número de Seguro Social (NSS)',
    datos: [
      { key: 'nombre', label: 'Nombre completo' },
      { key: 'curp', label: 'CURP' },
      { key: 'fecha_nacimiento', label: 'Fecha de nacimiento (dd/mm/aaaa)' },
    ],
    entrega: 'NSS',
  },
  vigencia: {
    nombre: 'Vigencia de derechos IMSS',
    datos: [
      { key: 'nss', label: 'NSS' },
      { key: 'curp', label: 'CURP' },
      { key: 'correo', label: 'Correo electrónico' },
    ],
    entrega: 'Constancia de vigencia (solo válida el día que se emite)',
  },
  semanas: {
    nombre: 'Semanas cotizadas IMSS',
    datos: [
      { key: 'nss', label: 'NSS' },
      { key: 'curp', label: 'CURP' },
    ],
    entrega: 'Reporte de semanas cotizadas',
  },
  infonavit: {
    nombre: 'Trámite Infonavit (reseteo, contraseña, retención, app, opinión, movimientos)',
    datos: [{ key: 'nss', label: 'NSS' }],
    entrega: 'Documento o confirmación del trámite Infonavit',
  },
  curp: {
    nombre: 'CURP',
    datos: [
      { key: 'nombre', label: 'Nombre completo' },
      { key: 'fecha_nacimiento', label: 'Fecha de nacimiento (dd/mm/aaaa)' },
      { key: 'lugar_nacimiento', label: 'Lugar de nacimiento (estado)' },
    ],
    entrega: 'CURP (PDF)',
  },
};

// Palabras con las que el cliente puede pedir cada trámite en el grupo.
const PALABRAS = {
  rfc: ['rfc'],
  acta: ['acta'],
  nss: ['nss', 'seguro social', 'numero de seguro'],
  vigencia: ['vigencia'],
  semanas: ['semanas'],
  infonavit: ['infonavit', 'reseteo', 'contraseña', 'retencion', 'retención', 'opinion', 'opinión', 'movimientos'],
  curp: ['curp'],
};

function menuTramites() {
  return Object.entries(TRAMITES)
    .map(([id, t], i) => `${i + 1}. ${t.nombre}`)
    .join('\n');
}

function tramitePorNumero(n) {
  const ids = Object.keys(TRAMITES);
  return ids[Number(n) - 1] ? { id: ids[Number(n) - 1], ...TRAMITES[ids[Number(n) - 1]] } : null;
}

function tramitePorPalabra(texto) {
  const t = String(texto || '').toLowerCase();
  for (const [id, palabras] of Object.entries(PALABRAS)) {
    if (palabras.some((p) => t.includes(p))) return { id, ...TRAMITES[id] };
  }
  return null;
}

module.exports = { TRAMITES, menuTramites, tramitePorNumero, tramitePorPalabra };
