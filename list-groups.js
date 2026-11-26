// Lista todos los grupos a los que pertenece el número vinculado,
// con su nombre y su JID. Copia los JID que necesites en el .env.
// Uso: npm run groups  (primero escanea el QR si es la primera vez)
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const config = require('./src/config');

async function main() {
  const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
  const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async (update) => {
    if (update.qr) {
      console.log('\nEscanea este QR con el WhatsApp del negocio:\n');
      qrcode.generate(update.qr, { small: true });
    }
    if (update.connection === 'open') {
      console.log('\nGrupos:\n');
      const participating = await sock.groupFetchAllParticipating();
      for (const [jid, g] of Object.entries(participating)) {
        console.log(`- ${g.subject} | ${jid} | ${g.participants?.length || '?'} participantes`);
      }
      console.log('\nCopia los JID (@g.us) en el .env: CLIENT_GROUP_JIDS, PROVIDER_GROUP_JIDS, SUMMARY_GROUP_JID.');
      process.exit(0);
    }
    if (update.connection === 'close') {
      const codigo = update.lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut) {
        console.log('Sesión cerrada. Borra la carpeta auth y vuelve a escanear el QR.');
        process.exit(1);
      }
      setTimeout(main, 5000);
    }
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
