// Relaciona la entrega del proveedor con el pedido y la reenvía al grupo
// del cliente. Coincide primero por folio, si no por CURP o RFC.
const store = require('./store');

const FOLIO_RE = /\b\d{8}-\d{3}\b/;
const CURP_RE = /[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d/;
const RFC_RE = /[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}/;

function normaliza(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function findOrder({ text, filename }) {
  const hay = `${text || ''} ${filename || ''}`.toUpperCase();
  const pendientes = store.listRequests({}).filter((r) => r.estado !== 'entregado');
  const folio = (hay.match(FOLIO_RE) || [])[0];
  if (folio) {
    const req = pendientes.find((r) => r.folio === folio);
    if (req) return { req, como: 'folio' };
  }
  const curp = (hay.match(CURP_RE) || [])[0];
  const rfc = (hay.match(RFC_RE) || [])[0];
  for (const req of pendientes) {
    const datos = Object.values(req.datos || {}).map(normaliza);
    if (curp && datos.includes(normaliza(curp))) return { req, como: 'CURP' };
    if (rfc && datos.includes(normaliza(rfc))) return { req, como: 'RFC' };
  }
  return { req: null, como: null };
}

module.exports = { findOrder };
