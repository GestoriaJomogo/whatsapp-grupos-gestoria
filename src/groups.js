// Grupos: qué grupo es de clientes, cuál es de proveedores y a qué grupo
// de proveedor va cada trámite.
// La lista de grupos (JID) se configura en .env. Consigue los JID con:
//   npm run groups
// y pégalos en CLIENT_GROUP_JIDS, PROVIDER_GROUP_JIDS y SUMMARY_GROUP_JID.
const config = require('./config');

// Trámite -> grupo de proveedor (por su posición en PROVIDER_GROUP_JIDS).
// Si hay un solo grupo de proveedor, todos los trámites van a ese grupo.
// Si hay varios, cambia el número (0 = primer grupo, 1 = segundo, ...).
// Ejemplo: las búsquedas IDCIF van al grupo 0 (IDCIF Arambula) y las actas
// van al grupo 1 (otro proveedor).
const RUTAS = {
  rfc: 0,
  curp: 0,
  nss: 0,
  vigencia: 0,
  semanas: 0,
  acta: 0,
  infonavit: 0,
};

function grupoProveedorPara(tramiteId) {
  const idx = RUTAS[tramiteId] ?? 0;
  return config.providerGroups[idx] || config.providerGroups[0] || null;
}

function esGrupoCliente(jid) {
  return config.clientGroups.includes(jid);
}

function esGrupoProveedor(jid) {
  return config.providerGroups.includes(jid);
}

function esGrupoResumen(jid) {
  return !!config.summaryGroup && jid === config.summaryGroup;
}

module.exports = { RUTAS, grupoProveedorPara, esGrupoCliente, esGrupoProveedor, esGrupoResumen };
