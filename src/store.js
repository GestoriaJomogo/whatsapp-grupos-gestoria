// Guardado simple en un archivo JSON (data/db.json).
// Guarda: pedidos, sesiones de chat por persona y grupo.
const fs = require('fs');
const path = require('path');
const config = require('./config');

const dbFile = path.resolve(config.dbPath);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

function load() {
  try {
    return JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  } catch {
    return { requests: [], sessions: {}, seq: 0, idcif: [], tallies: {}, unknownStickers: [] };
  }
}

function save(db) {
  fs.writeFileSync(dbFile, JSON.stringify(db, null, 2));
}

// Día local (America/Mexico_City) en formato AAAA-MM-DD.
function dayISO(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function newFolio(db) {
  db.seq += 1;
  const d = new Date();
  const yyyymmdd = d.toISOString().slice(0, 10).replace(/-/g, '');
  return `${yyyymmdd}-${String(db.seq).padStart(3, '0')}`;
}

function createRequest({ clienteJid, clienteNombre, grupoJid, tramiteId, tramiteNombre, datos, proveedorGrupo }) {
  const db = load();
  const req = {
    folio: newFolio(db),
    clienteJid,
    clienteNombre: clienteNombre || clienteJid,
    grupoJid, // grupo del cliente donde se pidió
    tramiteId,
    tramiteNombre,
    datos,
    proveedorGrupo: proveedorGrupo || null,
    estado: 'recibido', // recibido -> enviado_proveedor -> entregado
    creado: new Date().toISOString(),
    entregado: null,
  };
  db.requests.push(req);
  save(db);
  return req;
}

function getRequest(folio) {
  return load().requests.find((r) => r.folio === folio);
}

function setEstado(folio, estado) {
  const db = load();
  const req = db.requests.find((r) => r.folio === folio);
  if (!req) return null;
  req.estado = estado;
  if (estado === 'entregado') req.entregado = new Date().toISOString();
  save(db);
  return req;
}

function listRequests(filter = {}) {
  const db = load();
  return db.requests.filter((r) => {
    if (filter.estado && r.estado !== filter.estado) return false;
    if (filter.day && r.creado.slice(0, 10) !== filter.day) return false;
    if (filter.grupoJid && r.grupoJid !== filter.grupoJid) return false;
    return true;
  });
}

// Sesión por persona dentro de un grupo: en qué paso del pedido va.
// Clave: grupoJid + '|' + senderJid
function getSession(key) {
  return load().sessions[key] || null;
}
function setSession(key, session) {
  const db = load();
  if (session === null) delete db.sessions[key];
  else db.sessions[key] = session;
  save(db);
}

// ---------- IDCIF / cierre de cuentas por corazón ----------
// Cada solicitud del grupo del proveedor se guarda con su CURP/RFC y el
// corazón que la marca (rojo/verde/azul). Sin corazón no se cuenta.
function addIdcif({ msgId, curp, rfc, texto, grupoJid, senderJid }) {
  const db = load();
  db.idcif = db.idcif || [];
  const day = dayISO();
  const clave = curp || rfc;
  const existente = db.idcif.find((e) => e.day === day && (e.curp === clave || e.rfc === clave));
  if (existente) return existente; // no contar dos veces la misma solicitud
  const entry = { msgId, curp: curp || null, rfc: rfc || null, texto: String(texto || '').slice(0, 120), grupoJid, senderJid, day, heart: null, failed: false, creado: new Date().toISOString() };
  db.idcif.push(entry);
  save(db);
  return entry;
}

function findIdcifByMsgId(msgId) {
  const db = load();
  return (db.idcif || []).find((e) => e.msgId === msgId) || null;
}

function assignHeartByMsgId(msgId, heart) {
  const db = load();
  const entry = (db.idcif || []).find((e) => e.msgId === msgId);
  if (!entry || entry.heart) return null;
  entry.heart = heart;
  save(db);
  return entry;
}

function assignHeartByCurp(clave, heart) {
  const db = load();
  const day = dayISO();
  const entry = (db.idcif || []).filter((e) => e.day === day && !e.heart && (e.curp === clave || e.rfc === clave)).pop();
  if (!entry) return null;
  entry.heart = heart;
  save(db);
  return entry;
}

// Un corazón suelto (reacción o sticker) marca la solicitud más reciente
// del grupo que todavía no tiene corazón (así trabaja Norma).
function assignHeartToLatest(heart, grupoJid, minutes = 120) {
  const db = load();
  const ahora = Date.now();
  const candidatos = (db.idcif || []).filter(
    (e) => e.grupoJid === grupoJid && !e.heart && !e.failed && ahora - new Date(e.creado).getTime() <= minutes * 60000
  );
  const entry = candidatos.pop();
  if (!entry) return null;
  entry.heart = heart;
  save(db);
  return entry;
}

function markIdcifFailed(clave) {
  const db = load();
  const day = dayISO();
  const entry = (db.idcif || []).filter((e) => e.day === day && (e.curp === clave || e.rfc === clave)).pop();
  if (!entry) return null;
  entry.failed = true;
  save(db);
  return entry;
}

function listIdcif(day) {
  const db = load();
  return (db.idcif || []).filter((e) => e.day === day);
}

function setTally(day, tally) {
  const db = load();
  db.tallies = db.tallies || {};
  db.tallies[day] = tally;
  save(db);
}

function getTally(day) {
  const db = load();
  return (db.tallies || {})[day] || null;
}

function noteUnknownSticker(sha) {
  const db = load();
  db.unknownStickers = db.unknownStickers || [];
  if (!sha || db.unknownStickers.includes(sha)) return false;
  db.unknownStickers.push(sha);
  save(db);
  return true;
}

// Limpia los pedidos, sesiones y solicitudes IDCIF creados por el propio
// bot (cuando se contestaba a sí mismo). Un cliente real nunca tiene el
// JID del bot, así que esto solo borra basura del bucle; los pedidos
// entregados no se tocan.
function limpiarCreadosPorBot(jid) {
  const db = load();
  let n = 0;
  // Del bot: su propio JID, o el JID del grupo (cuando el mensaje propio
  // no trae participante). Un cliente real siempre trae su JID personal.
  const esDelBot = (s) => s === jid || (s && s.endsWith('@g.us'));
  db.requests = (db.requests || []).filter((r) => {
    if (esDelBot(r.clienteJid) && r.estado !== 'entregado') { n++; return false; }
    return true;
  });
  for (const k of Object.keys(db.sessions || {})) {
    const sender = k.split('|')[1] || '';
    if (esDelBot(sender)) delete db.sessions[k];
  }
  const antes = (db.idcif || []).length;
  db.idcif = (db.idcif || []).filter((e) => !esDelBot(e.senderJid));
  n += antes - db.idcif.length;
  save(db);
  return n;
}

module.exports = { createRequest, getRequest, setEstado, listRequests, getSession, setSession, dayISO, addIdcif, findIdcifByMsgId, assignHeartByMsgId, assignHeartByCurp, assignHeartToLatest, markIdcifFailed, listIdcif, setTally, getTally, noteUnknownSticker, limpiarCreadosPorBot };
