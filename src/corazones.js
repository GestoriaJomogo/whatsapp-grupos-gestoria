// Corazones del grupo IDCIF: el color decide a quién se le cobra la búsqueda,
// no importa quién envió el mensaje.
//   ❤️ Norma — 💚 Jomogo — 💙 Oscar
// (El verde es Jomogo, no Jorge: así lo corrigió Beatriz el 12 de noviembre.)
// Cada búsqueda exitosa cuesta $28.00 MXN al proveedor (Jose Arambula).
const config = require('./config');

const PERSONAS = {
  rojo: { emoji: '❤️', nombre: 'Norma' },
  verde: { emoji: '💚', nombre: 'Jomogo' },
  azul: { emoji: '💙', nombre: 'Oscar' },
};

const CURP_RE = /[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d/;
const RFC_RE = /[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}/;

function heartFromText(text) {
  const t = String(text || '');
  if (t.includes('💚')) return 'verde';
  if (t.includes('💙')) return 'azul';
  if (t.includes('❤')) return 'rojo'; // ❤️ es U+2764 + variante
  return null;
}

// Los corazones también pueden llegar como stickers. Cada sticker tiene una
// huella (fileSha256). El bot anota las huellas que no conoce en el log para
// que las mapees en el .env: HEART_STICKER_ROJO_SHA, _VERDE_SHA, _AZUL_SHA.
function heartFromStickerSha(shaBase64) {
  if (!shaBase64) return null;
  const map = config.heartStickerShas || {};
  if (map.rojo && map.rojo === shaBase64) return 'rojo';
  if (map.verde && map.verde === shaBase64) return 'verde';
  if (map.azul && map.azul === shaBase64) return 'azul';
  return null;
}

function extractCurpRfc(text) {
  const t = String(text || '').toUpperCase();
  const curp = (t.match(CURP_RE) || [])[0] || null;
  const rfc = (t.match(RFC_RE) || [])[0] || null;
  return { curp, rfc };
}

// Mensaje de conteo de Norma, por ejemplo: "❤️159 💙20 💚6".
// No es un pedido: es su reporte del día, se guarda para compararlo.
function parseTally(text) {
  const t = String(text || '');
  const out = {};
  const reRojo = /❤️?\s*(\d+)/;
  const mRojo = t.match(/❤(?:️|︎)?\s*(\d+)/);
  const mVerde = t.match(/💚\s*(\d+)/);
  const mAzul = t.match(/💙\s*(\d+)/);
  if (mRojo) out.rojo = Number(mRojo[1]);
  if (mVerde) out.verde = Number(mVerde[1]);
  if (mAzul) out.azul = Number(mAzul[1]);
  if (Object.keys(out).length === 0) return null;
  // Un conteo trae al menos 2 colores o un número grande; un solo corazón
  // suelto con un número pequeño no es un conteo.
  if (Object.keys(out).length === 1 && Object.values(out)[0] < 10) return null;
  return out;
}

module.exports = { PERSONAS, CURP_RE, RFC_RE, heartFromText, heartFromStickerSha, extractCurpRfc, parseTally };
