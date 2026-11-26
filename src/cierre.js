// Cierre de cuentas con el proveedor (IDCIF / Jose Arambula).
// Al final del día: por cada persona (por color de corazón), cuántas
// búsquedas pidió, cuáles fueron y cuánto se le paga al proveedor ($28 c/u).
// También acumula la semana (lunes a domingo) para el corte del domingo.
const config = require('./config');
const store = require('./store');
const { PERSONAS } = require('./corazones');
const { dayISO } = require('./store');

function fechaBonita(day) {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  return new Intl.DateTimeFormat('es-MX', { timeZone: config.timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dt);
}

function mondayOf(day) {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const dow = dt.getUTCDay(); // 0 domingo .. 6 sábado
  const shift = (dow + 6) % 7; // días desde el lunes
  dt.setUTCDate(dt.getUTCDate() - shift);
  return dt.toISOString().slice(0, 10);
}

function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

function precio() {
  return config.pricePerSearch || 28;
}

function resumenPersona(entries, heart) {
  const list = entries.filter((e) => e.heart === heart);
  const total = list.length * precio();
  return { list, total };
}

function buildCierre(day = dayISO()) {
  const entries = store.listIdcif(day).filter((e) => !e.failed);
  const fallidas = store.listIdcif(day).filter((e) => e.failed);
  const lunes = mondayOf(day);
  const semana = [];
  for (let i = 0; i < 7; i++) semana.push(...store.listIdcif(addDays(lunes, i)));
  const semanaConCorazon = semana.filter((e) => e.heart && !e.failed);

  const p = precio();
  let out = `Cierre de cuentas — ${fechaBonita(day)}\nProveedor: Jose Arambula (IDCIF)\nPrecio por búsqueda: $${p}.00\n\n`;
  let totalDia = 0;
  for (const heart of ['rojo', 'verde', 'azul']) {
    const persona = PERSONAS[heart];
    const { list, total } = resumenPersona(entries, heart);
    totalDia += total;
    out += `${persona.emoji} ${persona.nombre} — ${list.length} búsqueda(s) × $${p} = $${total}.00\n`;
    for (const e of list) out += `• ${e.curp || e.rfc || e.texto}\n`;
    out += '\n';
  }
  const sinCorazon = entries.filter((e) => !e.heart);
  if (sinCorazon.length > 0) {
    out += `Sin corazón (no se cuentan): ${sinCorazon.length}\n`;
    for (const e of sinCorazon) out += `• ${e.curp || e.rfc || e.texto}\n`;
    out += '\n';
  }
  if (fallidas.length > 0) {
    out += `No se pudo generar (no se cobran): ${fallidas.length}\n`;
    for (const e of fallidas) out += `• ${e.curp || e.rfc || e.texto}\n`;
    out += '\n';
  }
  out += `Total a pagar al proveedor hoy: $${totalDia}.00\n`;
  const totalSemana = semanaConCorazon.length * p;
  out += `Acumulado de la semana (lun ${lunes.slice(5)} – dom ${addDays(lunes, 6).slice(5)}): ${semanaConCorazon.length} búsquedas = $${totalSemana}.00\n`;

  const tally = store.getTally(day);
  if (tally) {
    const partes = Object.entries(tally)
      .map(([h, n]) => `${PERSONAS[h].emoji}${n}`)
      .join(' ');
    out += `\nConteo reportado por Norma hoy: ${partes} (para comparar con este cierre)`;
  }
  return out.trim();
}

module.exports = { buildCierre, dayISO, mondayOf, precio };
