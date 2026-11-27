# Bot de WhatsApp POR GRUPOS para Gestoría Jomogo

Todo por grupos: los clientes piden en su grupo, el bot publica el pedido
en el grupo del proveedor, el proveedor entrega el documento en su grupo y
el bot lo reenvía solo al grupo del cliente. A las 19:00 publica el resumen
del día, agrupado, en el grupo que elijas.

## ⚠️ LÉELO PRIMERO: esto no es la API oficial

Este bot **no usa la API oficial de Meta**. Se conecta a tu WhatsApp como
un **dispositivo vinculado** (igual que cuando vinculas WhatsApp Web),
con la librería Baileys. Eso es lo único que puede leer y escribir dentro
de los grupos que ya existen, porque la API oficial no los ve.

El riesgo es real: **WhatsApp puede detectar la automatización y suspender
el número vinculado**. Por eso:

1. **Prueba primero con un número que NO sea tu número principal** de
   negocio (un número extra, con sus propios grupos de prueba).
2. No lo uses para mandar cientos de mensajes por hora; el uso debe
   parecerse al de una persona.
3. Si el número es tu principal fuente de clientes, la opción segura sigue
   siendo la versión oficial (`~/workspace/whatsapp-api-gestoria/`) o
   respond.io, aunque esas no entran a los grupos viejos.

Si aceptas el riesgo, sigue.

## Qué hace

1. **Grupo de clientes:** un cliente escribe `menu` o `pedido acta` (o el
   número del trámite). El bot le pide los datos uno por uno en el mismo
   grupo y registra el pedido con un folio.
2. **Grupo de proveedores:** el bot publica el pedido en el grupo del
   proveedor que hace ese trámite (por ejemplo, el grupo IDCIF), con el
   folio y los datos.
3. **Entrega automática:** el proveedor manda el documento (PDF) en su
   grupo con el folio o la CURP en el mensaje o en el nombre del archivo.
   El bot lo descarga y lo reenvía solo al grupo del cliente. Si no trae
   folio ni CURP reconocible, no entrega nada y te avisa a ti.
4. **Resumen diario:** a las 19:00 publica en el grupo que elijas el
   conteo agrupado por grupo de proveedor, por grupo de cliente y por
   trámite, con los pendientes.

## Requisitos

1. Un número de WhatsApp que sea el del bot (de preferencia uno de prueba
   primero). Ese número debe estar en los grupos de clientes y de
   proveedores.
2. Una computadora o servidor prendido 24/7 donde corra el código.
3. Node.js 20 o más.

## Instalación

```bash
npm install
cp .env.example .env
# llena el .env (ver abajo)
npm run groups   # pide el código de vinculación y copia los JID de tus grupos
# pega los JID en el .env
npm start        # pide el código otra vez si hace falta y listo
```

## El bot contesta como Gestoría Jomogo, no como Beatriz

Todos los mensajes del bot hablan en nombre de la gestoría ("Hola, gracias
por escribir a Gestoría Jomogo", "Te lo mandamos en un momento"). El nombre
de Beatriz no aparece en ningún mensaje que vean los clientes ni los
proveedores. Para que así se vea en WhatsApp, el número del bot debe tener
como **nombre de perfil "Gestoría Jomogo"** (en WhatsApp: Configuración >
tu foto > Nombre). Los avisos internos (por ejemplo, cuando llega un
documento sin folio) solo los recibe el número de la gestoría por privado.

## Conseguir los grupos (JID)

Cada grupo de WhatsApp tiene un código (JID) que termina en `@g.us`.
Para conseguirlos:

```bash
npm run groups
```

El bot imprime en la consola un CÓDIGO DE VINCULACIÓN de 8 caracteres.
Escríbelo en el WhatsApp del número del bot: Dispositivos vinculados >
Vincular un dispositivo > "Vincular con el número de teléfono". El código
cambia cada 2 minutos: usa siempre el último que salga. Te imprime todos
tus grupos con su nombre y su JID. Copia los JID en el `.env`:

- `CLIENT_GROUP_JIDS`: grupos de clientes, separados por comas.
- `PROVIDER_GROUP_JIDS`: grupos de proveedores, separados por comas.
- `SUMMARY_GROUP_JID`: grupo donde se publica el resumen diario.
- `ADMIN_JID`: tu número con código de país (ej: `5219841234567@s.whatsapp.net`).

## Qué trámite va a cada grupo de proveedor

Edita `src/groups.js` (tabla `RUTAS`): el número es la posición del grupo
en `PROVIDER_GROUP_JIDS` (0 = primer grupo, 1 = segundo, ...). Si solo
tienes un grupo de proveedor, todos van ahí.

## Cómo piden los clientes (en el grupo)

- `hola` — el bot contesta con la presentación general de la gestoría
  (servicios y horario). Se cambia en el `.env` (`WELCOME_GENERAL`).
- `menu` — el bot saluda con el mensaje de Infonavit y muestra los
  trámites. El saludo se cambia en el `.env` (`WELCOME_MESSAGE`).
- `pedido acta` — o el número del trámite. Después el bot pide los datos
  uno por uno en el grupo.
- El bot solo responde a quien está pidiendo; los demás mensajes del grupo
  los ignora.

## Cómo entrega el proveedor (en su grupo)

Manda el PDF con el **folio** en el mensaje o en el nombre del archivo
(ej: `20261125-001` o `VIGENCIA-20261125-001.pdf`). Si no trae folio,
con la **CURP o el RFC** también lo relaciona. Sin folio ni CURP ni RFC,
el bot no entrega y te avisa.

## Cierre de cuentas con el proveedor (IDCIF)

Al final del día el bot publica en el grupo que elijas (`CIERRE_GROUP_JID`,
o el del resumen si lo dejas vacío) el cierre con el proveedor Jose
Arambula, con el nombre de cada quien y el documento que pidió:

```
Cierre de cuentas — martes 25 de noviembre de 2026
Proveedor: Jose Arambula (IDCIF)
Precio por búsqueda: $28.00

❤️ Norma — 3 búsqueda(s) × $28 = $84.00
• GOGB750212HVZMPN04
• ...

💚 Jomogo — 1 búsqueda(s) × $28 = $28.00
• ...

💙 Oscar — 2 búsqueda(s) × $28 = $56.00
• ...

Total a pagar al proveedor hoy: $168.00
Acumulado de la semana (lun 11-23 a dom): 12 búsquedas = $336.00
```

La regla es la de siempre: **solo cuenta la búsqueda marcada con corazón,
y el color decide, no importa quién envió el mensaje** — ❤️ Norma, 💚
**Jomogo** (no Jorge), 💙 Oscar. Las que dicen "NO SE PUEDE GENERAR" no se
cobran y las sin corazón se listan aparte, sin contar.

El bot lee los corazones en vivo, de tres formas:

1. **Reacción** con ❤️/💚/💙 sobre el mensaje de la solicitud (lo mejor).
2. **Emoji en el mismo mensaje** que la CURP o el RFC.
3. **Sticker de corazón** justo después de la solicitud: el bot marca la
   solicitud más reciente sin corazón. La primera vez que ve un sticker que
   no conoce, te avisa por privado con su huella para que la pegues en el
   `.env` (`HEART_STICKER_ROJO_SHA`, `_VERDE_SHA`, `_AZUL_SHA`).

Si Norma manda su conteo ("❤️159 💙20 💚6"), el bot lo guarda y lo pone en
el cierre para compararlo con su propio conteo.

Esto solo funciona en vivo, mientras el bot está conectado al grupo. De un
archivo `.txt` exportado no se puede, porque el export no guarda los
colores de los stickers.

Comando manual (desde el número de la gestoría): `/cierre` para el día de
hoy, o `/cierre 2026-11-24` para otro día.

## Comandos (desde el número de la gestoría, en cualquier grupo o por privado)

- `/pendientes` — pedidos sin entregar.
- `/entregar FOLIO` — marca entregado y avisa en el grupo del cliente.
- `/resumen` — publica el resumen del día ahora mismo.
- `/cierre` — publica el cierre de cuentas del día (o `/cierre AAAA-MM-DD`).
- `/grupos` — lista los grupos configurados.

## Si se cierra la sesión

Si el teléfono se desvincula o WhatsApp cierra la sesión, borra la carpeta
`auth/` y vuelve a correr `npm start` para pedir un código nuevo.

## Costos

No hay mensualidad de plataforma. Solo los costos normales de tu línea y
del servidor donde corre. Si el número se suspende por automatización,
WhatsApp no devuelve nada: por eso la prueba con un número extra.

## La versión oficial (sin grupos)

Si prefieres no arriesgar el número, la versión con la API oficial de Meta
está en `~/workspace/whatsapp-api-gestoria/`: atiende 1 a 1, manda pedidos
al proveedor por privado y entrega en automático, pero no entra a los
grupos viejos. O respond.io, que ya tienes configurado con el Agente de IA.
