// Bot de WhatsApp POR GRUPOS para Gestoría Jomogo.
// Se conecta como dispositivo vinculado a tu WhatsApp (con código de
// vinculación de 8 caracteres, sin escanear QR) y trabaja dentro de los
// grupos que ya tienes: grupos de clientes y grupos de proveedores. Flujo:
//   Grupo de clientes: el cliente pide -> bot registra el pedido (folio)
//     -> bot lo publica en el grupo del proveedor.
//   Grupo de proveedores: el proveedor entrega el documento (PDF con el
//     folio o la CURP) -> bot lo reenvía solo al grupo del cliente.
//   19:00: el bot publica el resumen del día en el grupo específico.
//
// ADVERTENCIA: esto NO usa la API oficial de Meta, sino una librería de
// dispositivo vinculado (Baileys). WhatsApp puede detectar la automatización
// y suspender el número. Prueba primero con un número que no sea tu número
// principal de negocio. Ver README.md.
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const cron = require('node-cron');
const fs = require('fs');

const config = require('./config');
const store = require('./store');
const groups = require('./groups');
const { TRAMITES, menuTramites, tramitePorNumero, tramitePorPalabra } = require('./tramites');
const { findOrder } = require('./delivery');
const { buildDailySummary } = require('./summary');
const { heartFromText, heartFromStickerSha, extractCurpRfc, parseTally } = require('./corazones');
const { buildCierre, dayISO } = require('./cierre');

let sock = null;
const nombresGrupos = {}; // jid -> nombre (se llena al conectar)
const vistos = new Set(); // ids de mensajes ya procesados (evita duplicados)

async function nombreGrupo(jid) {
  if (!jid || !jid.endsWith('@g.us')) return jid;
  if (nombresGrupos[jid]) return nombresGrupos[jid];
  try {
    const meta = await sock.groupMetadata(jid);
    nombresGrupos[jid] = meta.subject || jid;
  } catch {
    nombresGrupos[jid] = jid;
  }
  return nombresGrupos[jid];
}

async function enviar(jid, text, quoted) {
  return sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
}

async function avisarAdmin(text) {
  try {
    await sock.sendMessage(config.adminJid, { text });
  } catch (e) {
    console.error('No pude avisar a la admin:', e.message);
  }
}

// ---------- Pedido en grupo de clientes ----------
function textoPedido(req) {
  const datos = Object.entries(req.datos || {})
    .map(([k, v]) => `• ${k}: ${v}`)
    .join('\n');
  return (
    `Nuevo pedido ${req.folio}\n${req.tramiteNombre}\nCliente: ${req.clienteNombre}\n${datos}\n\n` +
    `Por favor manden el documento con el folio ${req.folio} en el mensaje o en el nombre del archivo.`
  );
}

async function dispatchOrder(req, quoted) {
  const grupoProv = groups.grupoProveedorPara(req.tramiteId);
  if (!grupoProv) {
    await avisarAdmin(
      `Nuevo pedido ${req.folio}\n${req.tramiteNombre}\nCliente: ${req.clienteNombre}\n\n` +
        `No hay grupo de proveedor configurado. Mándalo tú al grupo con este texto:\n\n${textoPedido(req)}`
    );
    return { enviado: false };
  }
  await enviar(grupoProv, textoPedido(req));
  store.setEstado(req.folio, 'enviado_proveedor');
  return { enviado: true, grupo: grupoProv };
}

async function handleClientGroup(remoteJid, sender, senderName, text, msg) {
  const key = `${remoteJid}|${sender}`;
  const session = store.getSession(key);
  const t = (text || '').trim();

  const esAdmin = sender === config.adminJid || msg.key.fromMe;
  if (esAdmin && t.startsWith('/')) return handleAdminCommand(remoteJid, t, msg);

  // Sin sesión: saludo general si el cliente saluda, menú si pide "menu",
  // o inicio de pedido si nombra un trámite. Lo demás se ignora.
  if (!session) {
    if (/^(hola|buenos d[ií]as|buenas tardes|buenas noches|buenas|qu[eé] tal|saludos)\b/i.test(t)) {
      await enviar(remoteJid, config.welcomeGeneral, msg);
      return;
    }
    if (/^menu$/i.test(t)) {
      store.setSession(key, { step: 'menu', grupoJid: remoteJid });
      await enviar(remoteJid, `${config.welcomeMessage}\n\n${menuTramites()}\n\nEscríbanme el número del trámite o la palabra (por ejemplo: pedido acta).`, msg);
      return;
    }
    const inicio = /^pedido\b/i.test(t) ? t.replace(/^pedido\b/i, '').trim() : t;
    const porPalabra = tramitePorPalabra(inicio);
    const porNumero = /^\d+$/.test(inicio) ? tramitePorNumero(inicio) : null;
    const elegido = porPalabra || porNumero;
    if (!elegido) return; // no es un pedido: el bot no interrumpe el grupo
    store.setSession(key, { step: 'dato', tramiteId: elegido.id, tramiteNombre: elegido.nombre, datos: {}, idx: 0, grupoJid: remoteJid });
    await enviar(remoteJid, `Perfecto, ${elegido.nombre}.\n\n¿Me pasas tu ${elegido.datos[0].label}, por favor?`, msg);
    return;
  }

  if (session.step === 'menu') {
    const elegido = tramitePorNumero(t) || tramitePorPalabra(t);
    if (!elegido) {
      await enviar(remoteJid, `No entendí el número. Elige del 1 al ${Object.keys(TRAMITES).length}:\n\n${menuTramites()}`, msg);
      return;
    }
    store.setSession(key, { ...session, step: 'dato', tramiteId: elegido.id, tramiteNombre: elegido.nombre, datos: {}, idx: 0 });
    await enviar(remoteJid, `Perfecto, ${elegido.nombre}.\n\n¿Me pasas tu ${elegido.datos[0].label}, por favor?`, msg);
    return;
  }

  if (session.step === 'dato') {
    const tramite = TRAMITES[session.tramiteId];
    const campo = tramite.datos[session.idx];
    if (/contrase[a-zñ]|password|clave|nip|c[oó]digo.*sms|c[oó]digo.*lleg/i.test(t)) {
      await enviar(remoteJid, 'Por seguridad no me pasen contraseñas ni códigos que lleguen por SMS. Solo necesito tu ' + campo.label + '.', msg);
      return;
    }
    const datos = { ...session.datos, [campo.key]: t };
    const nextIdx = session.idx + 1;
    if (nextIdx < tramite.datos.length) {
      store.setSession(key, { ...session, datos, idx: nextIdx });
      await enviar(remoteJid, `Gracias. Ahora, ¿me pasas tu ${tramite.datos[nextIdx].label}, por favor?`, msg);
      return;
    }
    const grupoProv = groups.grupoProveedorPara(session.tramiteId);
    const req = store.createRequest({
      clienteJid: sender,
      clienteNombre: senderName,
      grupoJid: remoteJid,
      tramiteId: session.tramiteId,
      tramiteNombre: tramite.nombre,
      datos,
      proveedorGrupo: grupoProv,
    });
    store.setSession(key, null);
    const disp = await dispatchOrder(req, msg);
    if (disp.enviado) {
      await enviar(
        remoteJid,
        `¡Listo! Pedido registrado (folio ${req.folio}). Ya se mandó al grupo del proveedor. En cuanto esté tu ${tramite.nombre}, te lo mando por aquí mismo.`,
        msg
      );
    } else {
      await enviar(
        remoteJid,
        `¡Listo! Pedido registrado (folio ${req.folio}). La gestoría confirma el costo (a cotizar) y te avisa cuando esté tu documento.`,
        msg
      );
    }
  }
}

// ---------- Entrega en grupo de proveedores + conteo IDCIF por corazón ----------
// El grupo del proveedor cumple dos trabajos: ahí se entregan los documentos
// (flujo de pedidos) y ahí se piden las búsquedas IDCIF, marcadas con corazón
// (❤️ Norma, 💚 Jomogo, 💙 Oscar). El bot registra cada solicitud con CURP/RFC
// y le pone el corazón cuando llega como reacción, como emoji en el mensaje
// o como sticker.
async function handleProviderGroup(remoteJid, sender, text, msg, media, reaction) {
  const esAdmin = sender === config.adminJid || msg.key.fromMe;
  if (esAdmin && (text || '').trim().startsWith('/')) return handleAdminCommand(remoteJid, text.trim(), msg);

  // 1) Reacción con corazón sobre una solicitud (❤️/💚/💙).
  if (reaction) {
    const heart = heartFromText(reaction.text);
    if (heart) {
      const entry = store.findIdcifByMsgId(reaction.targetId);
      if (entry) store.assignHeartByMsgId(reaction.targetId, heart);
    }
    return;
  }

  // 2) Sticker de corazón: se marca la solicitud más reciente sin corazón.
  // Si la huella del sticker no está mapeada, se anota para configurarla.
  if (media && media.sticker) {
    const heart = heartFromStickerSha(media.sha);
    if (heart) {
      store.assignHeartToLatest(heart, remoteJid);
    } else if (store.noteUnknownSticker(media.sha)) {
      console.log('Sticker sin mapear (huella):', media.sha);
      await avisarAdmin(
        `En el grupo del proveedor llegó un sticker que no reconozco como corazón.\nHuella: ${media.sha}\nSi es un corazón, dime de qué color es y lo agrego al .env (HEART_STICKER_ROJO_SHA, _VERDE_SHA o _AZUL_SHA).`
      );
    }
    return;
  }

  // 3) Texto: conteo de Norma, solicitud IDCIF o "NO SE PUEDE GENERAR".
  if (!media) {
    const tally = parseTally(text);
    if (tally) {
      store.setTally(dayISO(), tally);
      return;
    }
    const { curp, rfc } = extractCurpRfc(text);
    if (curp || rfc) {
      const clave = curp || rfc;
      if (/NO SE PUEDE GENERAR/i.test(text)) {
        store.markIdcifFailed(clave);
        return;
      }
      store.addIdcif({ msgId: msg.key.id, curp, rfc, texto: text, grupoJid: remoteJid, senderJid: sender });
      const heart = heartFromText(text);
      if (heart) store.assignHeartByCurp(clave, heart);
      return;
    }
    const heart = heartFromText(text);
    if (heart) {
      store.assignHeartToLatest(heart, remoteJid);
      return;
    }
  }
  const { req, como } = findOrder({ text, filename: media?.filename });
  if (!req) {
    if (media) {
      console.log('Documento sin folio en el grupo del proveedor:', media.filename || 'sin nombre', '| texto:', (text || '').slice(0, 80));
      await enviar(remoteJid, 'Recibí un documento pero no encontré a qué pedido corresponde. Por favor mándenlo con el folio (por ejemplo: 20261125-001) en el mensaje o en el nombre del archivo.', msg);
      await avisarAdmin(`En el grupo del proveedor llegó un documento sin folio ni CURP reconocible.\nArchivo: ${media.filename || 'sin nombre'}\nTexto: ${text || ''}`);
    }
    return; // el resto de la conversación del grupo se ignora
  }
  if (!media) {
    await enviar(remoteJid, `Anotado el folio ${req.folio}. Por favor manden el documento (PDF) con ese folio para entregarlo al cliente.`, msg);
    return;
  }
  // Descargar el documento del proveedor y reenviarlo al grupo del cliente.
  let buffer;
  try {
    buffer = await downloadMediaMessage(msg, 'buffer', {});
  } catch (e) {
    await avisarAdmin(`No pude descargar el documento del folio ${req.folio}: ${e.message}`);
    return;
  }
  await sock.sendMessage(req.grupoJid, {
    document: buffer,
    mimetype: media.mime || 'application/pdf',
    fileName: media.filename || 'documento.pdf',
    caption: `Tu ${req.tramiteNombre} ya está listo (folio ${req.folio}). ¡Gracias!`,
  });
  console.log('Entregado en automático: folio', req.folio, 'al grupo del cliente.');
  store.setEstado(req.folio, 'entregado');
  await enviar(remoteJid, `Recibido el ${req.tramiteNombre} (folio ${req.folio}, por ${como}). Ya se entregó en el grupo del cliente. ¡Gracias!`, msg);
  await avisarAdmin(`Entregado en automático: folio ${req.folio} — ${req.tramiteNombre} — ${req.clienteNombre}.`);
}

// ---------- Comandos de la gestoría (desde su número) ----------
async function handleAdminCommand(chatJid, text, msg) {
  const [cmd, arg] = text.trim().split(/\s+/);
  if (cmd === '/pendientes') {
    const pendientes = store.listRequests({}).filter((r) => r.estado !== 'entregado');
    if (pendientes.length === 0) return enviar(chatJid, 'No hay solicitudes pendientes. Todo entregado.', msg);
    return enviar(
      chatJid,
      'Pendientes:\n' + pendientes.map((r) => `• ${r.folio} — ${r.tramiteNombre} — ${r.clienteNombre}`).join('\n'),
      msg
    );
  }
  if (cmd === '/entregar') {
    const req = store.getRequest(arg || '');
    if (!req) return enviar(chatJid, `No encontré el folio ${arg || ''}.`, msg);
    store.setEstado(req.folio, 'entregado');
    await enviar(req.grupoJid, `El documento ${req.tramiteNombre} (folio ${req.folio}) ya está listo. Te lo mandamos en un momento por este grupo.`);
    return enviar(chatJid, `Folio ${req.folio} marcado como entregado.`, msg);
  }
  if (cmd === '/resumen') {
    const resumen = await buildDailySummary(new Date(), nombreGrupo);
    return enviar(chatJid, resumen, msg);
  }
  if (cmd === '/cierre') {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(arg || '') ? arg : dayISO();
    return enviar(chatJid, buildCierre(day), msg);
  }
  if (cmd === '/grupos') {
    return enviar(
      chatJid,
      `Grupos de clientes:\n${config.clientGroups.map((g) => `• ${nombresGrupos[g] || g}`).join('\n') || '(ninguno)'}\n\nGrupos de proveedores:\n${config.providerGroups.map((g) => `• ${nombresGrupos[g] || g}`).join('\n') || '(ninguno)'}\n\nResumen diario: ${config.summaryGroup ? nombresGrupos[config.summaryGroup] || config.summaryGroup : '(no configurado)'}`,
      msg
    );
  }
  return enviar(chatJid, 'Comandos: /pendientes, /entregar FOLIO, /resumen, /cierre [AAAA-MM-DD], /grupos', msg);
}

// ---------- Cierre de cuentas con el proveedor ----------
async function sendCierre() {
  const texto = buildCierre(dayISO());
  const destino = config.cierreGroup || config.summaryGroup || config.adminJid;
  try {
    await sock.sendMessage(destino, { text: texto });
    console.log('Cierre de cuentas publicado en', destino);
  } catch (e) {
    console.error('Falló el cierre de cuentas:', e.message);
    await avisarAdmin('No pude publicar el cierre de cuentas en el grupo. Te lo mando aquí:\n\n' + texto);
  }
}

// ---------- Resumen diario ----------
async function sendDailySummary() {
  const texto = await buildDailySummary(new Date(), nombreGrupo);
  const destino = config.summaryGroup || config.adminJid;
  try {
    await sock.sendMessage(destino, { text: texto });
    console.log('Resumen del día publicado en', destino);
  } catch (e) {
    console.error('Falló el resumen del día:', e.message);
    await avisarAdmin('No pude publicar el resumen del día en el grupo. Te lo mando aquí:\n\n' + texto);
  }
}

// ---------- Vinculación por código (sin QR) ----------
// Si el número aún no está vinculado, el bot le pide a WhatsApp un código
// de 8 caracteres y lo imprime en los logs. En el teléfono con ese número:
// WhatsApp > Dispositivos vinculados > Vincular un dispositivo >
// "Vincular con el número de teléfono" y se escribe el código.
// El código cambia cada 2 minutos: siempre se usa el último que salga.
let pairingTimer = null;
async function pedirCodigoVinculacion() {
  try {
    if (!sock || sock.authState.creds.registered) return false;
    const code = await sock.requestPairingCode(config.pairPhone);
    console.log('==============================================');
    console.log('  CÓDIGO DE VINCULACIÓN: ' + code);
    console.log('  En el WhatsApp del número de prueba:');
    console.log('  Dispositivos vinculados > Vincular un dispositivo');
    console.log('  > Vincular con el número de teléfono');
    console.log('  (El código cambia cada 2 minutos: usa el último.)');
    console.log('==============================================');
    return true;
  } catch (e) {
    console.log('No se pudo pedir el código de vinculación:', e && e.message ? e.message : e);
    return false;
  }
}

// ---------- Conexión ----------
function extraer(msg) {
  let m = msg.message || {};
  // Desenvolver mensajes efímeros o de visualización única
  m = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m;
  // Reacción (por ejemplo un corazón sobre una solicitud IDCIF)
  if (m.reactionMessage) {
    return {
      text: '',
      media: null,
      reaction: { text: m.reactionMessage.text || '', targetId: m.reactionMessage.key?.id || '' },
    };
  }
  const text = m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.documentMessage?.caption || m.videoMessage?.caption || '';
  let media = null;
  if (m.documentMessage) media = { id: m.documentMessage, filename: m.documentMessage.fileName || '', mime: m.documentMessage.mimetype || '' };
  else if (m.imageMessage) media = { id: m.imageMessage, filename: '', mime: m.imageMessage.mimetype || '' };
  else if (m.stickerMessage) {
    const sha = m.stickerMessage.fileSha256 ? Buffer.from(m.stickerMessage.fileSha256).toString('base64') : null;
    media = { sticker: true, sha };
  }
  return { text, media, reaction: null };
}

async function onMessages({ messages, type }) {
  // Al reconectar, Baileys reenvía el historial ('append'): sin este filtro
  // el bot reprocesaría pedidos viejos y los mandaría otra vez.
  if (type && type !== 'notify') return;
  for (const msg of messages) {
    try {
      if (!msg.message) continue;
      // Baileys puede entregar el mismo mensaje dos veces: se procesa una sola vez.
      if (vistos.has(msg.key.id)) continue;
      vistos.add(msg.key.id);
      if (vistos.size > 2000) vistos.delete(vistos.values().next().value);
      const remoteJid = msg.key.remoteJid;
      const esGrupo = remoteJid.endsWith('@g.us');
      const sender = msg.key.participant || remoteJid;
      const senderName = msg.pushName || sender;
      const { text, media, reaction } = extraer(msg);
      const t = (text || '').trim();
      // Ignorar los mensajes del propio bot: sus textos contienen la palabra
      // del trámite y el folio, así que si los procesa se contesta a sí mismo
      // y reenvía todo muchas veces. Solo se atienden los comandos /
      // enviados desde el número del bot.
      if (msg.key.fromMe) {
        if (t.startsWith('/')) await handleAdminCommand(remoteJid, t, msg);
        continue;
      }
      // Registro corto para diagnosticar desde los logs (usa solo el nombre
      // ya guardado del grupo, sin pedir datos a WhatsApp).
      if (esGrupo) {
        console.log('Mensaje en', nombresGrupos[remoteJid] || remoteJid, '| de:', senderName, '|', (text || '').slice(0, 80), media ? (media.sticker ? '| sticker' : '| archivo: ' + (media.filename || 'imagen')) : '');
      }

      if (!esGrupo) {
        // Chat 1 a 1: solo comandos de la admin; el trabajo es en grupos.
        if ((sender === config.adminJid || msg.key.fromMe) && (text || '').trim().startsWith('/')) {
          await handleAdminCommand(remoteJid, text.trim(), msg);
        } else if (sender !== config.adminJid && !msg.key.fromMe) {
          await enviar(remoteJid, `Hola, los pedidos se hacen en el grupo de clientes de ${config.businessName}. Escríbeme ahí "menu" y te ayudo.`);
        }
        continue;
      }
      if (groups.esGrupoProveedor(remoteJid)) {
        await handleProviderGroup(remoteJid, sender, text, msg, media, reaction);
      } else if (groups.esGrupoCliente(remoteJid) || groups.esGrupoResumen(remoteJid)) {
        await handleClientGroup(remoteJid, sender, senderName, text, msg);
      }
      // Los demás grupos se ignoran.
    } catch (e) {
      console.error('Error procesando mensaje:', e);
    }
  }
}

async function conectar() {
  const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      // El socket ya está abierto y el servidor espera la vinculación.
      // En vez del QR, el bot pide un código de 8 caracteres (ver pedirCodigoVinculacion).
      console.log('Servidor listo para vincular. El código de vinculación aparece abajo en los logs (no hace falta escanear el QR).');
      if (!pairingTimer) {
        pedirCodigoVinculacion();
        pairingTimer = setInterval(pedirCodigoVinculacion, 120000);
      }
    }
    if (connection === 'open') {
      if (pairingTimer) { clearInterval(pairingTimer); pairingTimer = null; }
      console.log('Conectado a WhatsApp como dispositivo vinculado.');
      try {
        const participating = await sock.groupFetchAllParticipating();
        for (const [jid, g] of Object.entries(participating)) {
          nombresGrupos[jid] = g.subject;
          console.log(`Grupo: ${g.subject} — JID: ${jid}`);
        }
        console.log(`Grupos detectados: ${Object.keys(participating).length}`);
      } catch (e) {
        console.error('No pude listar los grupos:', e.message);
      }
      // Limpieza: borrar los pedidos y solicitudes IDCIF que el propio bot
      // creó cuando se contestaba a sí mismo (antes de la corrección).
      try {
        const limpiados = store.limpiarCreadosPorBot(config.adminJid);
        if (limpiados > 0) console.log('Limpieza: se borraron', limpiados, 'pedidos/solicitudes creados por el propio bot.');
      } catch (e) {
        console.error('No pude limpiar los pedidos del bot:', e.message);
      }
      if (!globalThis.__cronIniciado) {
        globalThis.__cronIniciado = true;
        cron.schedule(config.dailyCron, sendDailySummary, { timezone: config.timezone });
        console.log(`Resumen diario programado: "${config.dailyCron}" (${config.timezone})`);
        cron.schedule(config.cierreCron, sendCierre, { timezone: config.timezone });
        console.log(`Cierre de cuentas programado: "${config.cierreCron}" (${config.timezone})`);
      }
    }
    if (connection === 'close') {
      if (pairingTimer) { clearInterval(pairingTimer); pairingTimer = null; }
      const codigo = lastDisconnect?.error?.output?.statusCode;
      console.log('Conexión cerrada, código:', codigo);
      if (codigo === DisconnectReason.loggedOut) {
        console.log('Sesión cerrada. Se borra la sesión y el proceso se reinicia para pedir un código nuevo.');
        fs.rmSync(config.sessionDir, { recursive: true, force: true });
        process.exit(1);
      }
      setTimeout(conectar, 5000);
    }
  });
  sock.ev.on('messages.upsert', onMessages);
}

conectar().catch((e) => {
  console.error('No pude conectar:', e);
  process.exit(1);
});
