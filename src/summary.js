// Resumen de fin de día, AGRUPADO por grupo de proveedor, por grupo de
// cliente y por trámite. nameFor(jid) es una función que devuelve el nombre
// del grupo (si no se pasa, se usa el JID).
const config = require('./config');
const store = require('./store');
const groups = require('./groups');

function todayISO(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function fechaBonita(date = new Date()) {
  return new Intl.DateTimeFormat('es-MX', { timeZone: config.timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

async function buildDailySummary(date = new Date(), nameFor = async (jid) => jid) {
  const day = todayISO(date);
  const reqs = store.listRequests({ day });
  const entregados = reqs.filter((r) => r.estado === 'entregado');
  const pendientes = reqs.filter((r) => r.estado !== 'entregado');

  const porProveedor = {};
  for (const r of reqs) {
    const g = r.proveedorGrupo || 'sin grupo';
    porProveedor[g] = porProveedor[g] || { pedidos: 0, entregados: 0 };
    porProveedor[g].pedidos++;
    if (r.estado === 'entregado') porProveedor[g].entregados++;
  }
  const porCliente = {};
  for (const r of reqs) {
    porCliente[r.grupoJid] = porCliente[r.grupoJid] || { pedidos: 0, entregados: 0 };
    porCliente[r.grupoJid].pedidos++;
    if (r.estado === 'entregado') porCliente[r.grupoJid].entregados++;
  }
  const porTramite = {};
  for (const r of reqs) {
    porTramite[r.tramiteNombre] = porTramite[r.tramiteNombre] || { recibidos: 0, entregados: 0 };
    porTramite[r.tramiteNombre].recibidos++;
    if (r.estado === 'entregado') porTramite[r.tramiteNombre].entregados++;
  }

  let out = `Resumen del día — ${fechaBonita(date)}\n${config.businessName}\n\n`;
  out += `Pedidos recibidos hoy: ${reqs.length}\nEntregados: ${entregados.length}\nPendientes: ${pendientes.length}\n\n`;
  if (Object.keys(porProveedor).length > 0) {
    out += 'Por grupo de proveedor:\n';
    for (const [g, c] of Object.entries(porProveedor)) {
      out += `• ${await nameFor(g)}: ${c.pedidos} pedidos, ${c.entregados} entregados\n`;
    }
    out += '\n';
  }
  if (Object.keys(porTramite).length > 0) {
    out += 'Por trámite:\n';
    for (const [nombre, c] of Object.entries(porTramite)) {
      out += `• ${nombre}: ${c.recibidos} recibidos, ${c.entregados} entregados\n`;
    }
    out += '\n';
  }
  if (Object.keys(porCliente).length > 0) {
    out += 'Por grupo de cliente:\n';
    for (const [g, c] of Object.entries(porCliente)) {
      out += `• ${await nameFor(g)}: ${c.pedidos} pedido(s), ${c.entregados} entregado(s)\n`;
    }
    out += '\n';
  }
  if (pendientes.length > 0) {
    out += 'Pendientes de entregar:\n';
    for (const r of pendientes) {
      out += `• ${r.folio} — ${r.tramiteNombre} — ${r.clienteNombre}\n`;
    }
  }
  return out.trim();
}

module.exports = { buildDailySummary, todayISO };
