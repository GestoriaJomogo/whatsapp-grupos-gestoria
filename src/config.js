// Configuración: lee las variables de .env y valida las obligatorias.
require('dotenv').config();

function jids(list) {
  return String(list || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// En el .env los saltos de línea se escriben como \n (texto); aquí se
// convierten en saltos reales. En el texto por defecto ya son reales, así
// que no cambia nada si no hay .env.
function unescapeNewlines(s) {
  return String(s || '').replace(/\\n/g, '\n');
}

const required = ['ADMIN_JID'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length > 0) {
  console.error('Faltan variables en .env:', missing.join(', '));
  process.exit(1);
}

module.exports = {
  sessionDir: process.env.SESSION_DIR || './auth',
  adminJid: process.env.ADMIN_JID,
  // Número que se vincula por código (por defecto, el mismo de ADMIN_JID).
  // Se puede cambiar con PAIR_PHONE (solo dígitos, con código de país).
  pairPhone: (process.env.PAIR_PHONE || process.env.ADMIN_JID || '').replace(/\D/g, ''),
  clientGroups: jids(process.env.CLIENT_GROUP_JIDS),
  providerGroups: jids(process.env.PROVIDER_GROUP_JIDS),
  summaryGroup: process.env.SUMMARY_GROUP_JID || '',
  dailyCron: process.env.DAILY_SUMMARY_CRON || '0 19 * * *',
  timezone: process.env.TIMEZONE || 'America/Mexico_City',
  businessName: process.env.BUSINESS_NAME || 'Gestoría Jomogo',
  // Saludo que el bot manda cuando un cliente escribe "menu" en el grupo.
  // Texto dictado por Beatriz el 25 de noviembre de 2026. Se puede cambiar
  // en el .env con WELCOME_MESSAGE.
  welcomeMessage: unescapeNewlines(process.env.WELCOME_MESSAGE || 'Hola, gracias por escribir a Gestoría Jomogo. Te ayudo con trámites de Infonavit: reseteos, cambio de contraseña, Hoja de Aviso de Retención, registro en la app, Opinión de Cumplimiento y Resumen de Movimientos. ¿Qué trámite necesitas? Beatriz confirma el costo y te atiende personalmente si lo necesitas.'),
  // Presentación general de la gestoría: el bot la manda cuando un cliente
  // saluda en el grupo ("hola", "buenos días"...). Texto dictado por Beatriz
  // el 25 de noviembre de 2026. Se cambia en el .env con WELCOME_GENERAL.
  welcomeGeneral: unescapeNewlines(process.env.WELCOME_GENERAL || 'Hola, gracias por contactarnos. En Gestoría Jomogo somos la solución a tus trámites. Te apoyamos con correcciones y digitalización de actas del Registro Civil, RFC, CURP, NSS, Vigencias, Semanas, Sindos, trámites de IMSS, Infonavit, Afore, Renapo, citas, trámites vehiculares y Edo de saldos ctas de Afore.\n\nAtendemos de lunes a viernes de 8:30 a. m. a 7:00 p. m. y los sábados de 9:00 a. m. a 2:00 p. m.\nCuéntanos qué trámite necesitas y con gusto te orientamos.'),
  dbPath: process.env.DB_PATH || './data/db.json',
  // Cierre de cuentas con el proveedor (IDCIF): grupo y hora donde se publica.
  cierreCron: process.env.CIERRE_CRON || '0 19 * * *',
  cierreGroup: process.env.CIERRE_GROUP_JID || '',
  pricePerSearch: Number(process.env.PRICE_PER_SEARCH || 28),
  // Huellas (fileSha256 en base64) de los stickers de corazón, si los usan
  // como stickers en vez de emoji. Se consiguen del log del bot.
  heartStickerShas: {
    rojo: process.env.HEART_STICKER_ROJO_SHA || '',
    verde: process.env.HEART_STICKER_VERDE_SHA || '',
    azul: process.env.HEART_STICKER_AZUL_SHA || '',
  },
};
