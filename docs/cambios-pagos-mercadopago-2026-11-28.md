# Pagos de talleres con Mercado Pago — cambios del 28/11/2026

Rediseño del cobro de talleres con Mercado Pago en el sistema multi-tenant. Desplegado en producción el 28/11/2026 (commit `2f66f87`) y validado por Francisco.

## Regla principal

**El cupo de un taller se consume solo cuando Mercado Pago aprueba el pago.** La reserva la crea el servidor, nunca el navegador ni la app.

## Cómo funciona el flujo

1. El usuario elige pagar con Mercado Pago (web o app).
2. La Cloud Function `crearPagoTaller`:
   - lee el precio y los cupos desde la base de datos (el cliente ya no manda el precio),
   - valida que el taller esté publicado, que haya cupos y que el espacio acepte Mercado Pago,
   - guarda una "intención de pago" en Firestore (`mp_bookings/{ref}`),
   - pide al worker de Cloudflare que cree la preferencia **con la cuenta de Mercado Pago del espacio**.
3. El usuario paga en Mercado Pago.
4. Mercado Pago avisa al worker (webhook). El worker vuelve a consultar el pago directamente a Mercado Pago con el token del espacio (no confía en lo que dice el aviso) y lo reenvía a la Cloud Function `mpConfirmarPago`.
5. Si el pago está aprobado, la base de datos descuenta los cupos y crea una reserva por participante, en una sola operación atómica.

Respaldos por si el aviso de Mercado Pago no llega:
- La web y la app consultan el estado al volver de Mercado Pago (`estadoPagoTaller`).
- La tarea `barrerPagosMp` revisa los pagos pendientes cada 15 minutos.

Todos los caminos son idempotentes: si el mismo pago llega varias veces, la reserva se crea una sola vez.

## Qué pasa en cada caso

| Situación | Resultado |
|---|---|
| Pago aprobado y hay cupos | Reserva confirmada, cupos descontados, email al tenant y al comprador |
| Pago pendiente (por ejemplo, Rapipago) | No se toca el cupo; se confirma solo cuando se acredite |
| Pago rechazado | No se toca el cupo; el usuario puede reintentar |
| Se agotaron los cupos mientras pagaba | Devolución automática del dinero y email al comprador |
| El taller se canceló o despublicó mientras pagaba | Devolución automática |
| El monto pagado no coincide con el precio | Devolución automática |
| El usuario pagó dos veces | Se devuelve el segundo pago |
| El tenant devuelve el pago desde Mercado Pago, o hay contracargo | Se cancelan las reservas y se liberan los cupos |
| Error temporal del sistema | Se reintenta; nunca se duplica |

## Talleres agotados

- **Web:** la tarjeta y el botón aparecen como "Agotado". El modal de reserva se bloquea en el momento si otra persona compra el último cupo.
- **App:** el botón aparece como "Agotado" y no se puede tocar (antes, si el usuario ya tenía una reserva, seguía viendo "Reservar más"). Los cupos se actualizan al volver a la pantalla del espacio.

## Problemas de seguridad corregidos

1. **Los pagos desde la app iban a la cuenta de Mercado Pago de Antológico**, no a la del espacio. El worker ahora nunca usa el token de la plataforma para cobrar talleres.
2. **Cualquiera podía conectar su propia cuenta de Mercado Pago al espacio de otro tenant** (y quedarse con sus cobros) o desconectarlo. Ahora conectar y desconectar pasa por Cloud Functions que verifican que quien lo pide sea el dueño del espacio, con un código de un solo uso que vence a los 10 minutos.
3. **El precio lo calculaba el navegador**, así que se podía pagar menos. Ahora lo calcula el servidor.
4. **Cualquier usuario logueado podía crear reservas "pagadas" sin pagar**, o vaciar los cupos de cualquier taller. Las reservas creadas desde el cliente ahora solo pueden ser en efectivo y pendientes; la operación `DecrementarCupo` quedó retirada.
5. **Cualquiera podía hacerse Super Admin** (la colección `sa_admins` de Firestore era de escritura pública). Ahora cada admin solo lee su propio documento y solo los emails autorizados y verificados pueden darse de alta.
6. Los emails al tenant escapan los datos que escribe el comprador (evita inyección de HTML).

## Otras mejoras

- La conexión de Mercado Pago de cada tenant ahora se renueva sola antes de vencer (a los 180 días). **Los tenants que ya estaban conectados deben reconectar una vez** desde Configuración para que esto funcione.
- Reservas en efectivo para varios participantes: se reserva un cupo por participante (antes, en la app, se descontaba uno solo).
- Al volver de Mercado Pago, la web y la app muestran el estado del pago: confirmando, confirmado, pendiente, rechazado o devuelto.
- La app vuelve sola desde Mercado Pago (`antologico://pago`), con un botón de respaldo si el celular no la abre automáticamente.

## Archivos modificados

| Archivo | Cambio |
|---|---|
| `functions/pagos.js` (nuevo) | Toda la lógica de pagos de talleres y conexión de Mercado Pago |
| `functions/index.js` | Registra las funciones nuevas; email para el comprador; escape de HTML en emails |
| `server/mp-worker/worker.js` | Endpoints internos protegidos con clave, webhook de pagos, OAuth seguro, renovación de tokens, página de regreso a la app |
| `dataconnect/connector/mutations.gql` | `ConfirmarReservasMp` (SQL atómico), `CancelarReservasPorPagoMp`, `AdminInsertUsuario`; `CreateReservaConUsuario` limitada a efectivo; `DecrementarCupo` retirada |
| `dataconnect/connector/queries.gql` | Queries solo-servidor; refresco en vivo de cupos tras confirmar o revertir un pago |
| `firestore.rules` | Regla de `sa_admins` cerrada |
| `apps/web-tenant/src/pages/EspacioPublico.jsx` | Nuevo flujo de pago, verificación al volver, bloqueo de agotados |
| `apps/web-tenant/src/pages/Configuracion.jsx` | Conectar/desconectar Mercado Pago vía Cloud Functions |
| `apps/web-tenant/src/services/api.js` | Reservas del cliente solo en efectivo |
| `apps/mobile-usuario/src/screens/BookingScreen.js` | Nuevo flujo de pago, pantalla de estado, bloqueo de agotados |
| `apps/mobile-usuario/src/screens/EspacioScreen.js` | Botón "Agotado" y recarga de cupos al volver |
| `apps/mobile-usuario/src/services/api.js`, `src/lib/firebase.js` | Llamadas a las Cloud Functions de pago |

Los cambios de la app mobile todavía no están commiteados en el repo, porque están mezclados con trabajo previo sin commitear.

## Cloud Functions nuevas

| Función | Para qué |
|---|---|
| `crearPagoTaller` | Crea la intención de pago y la preferencia de Mercado Pago |
| `estadoPagoTaller` | Devuelve el estado del pago al comprador (y lo verifica con Mercado Pago) |
| `mpConfirmarPago` | Recibe los pagos verificados por el worker y confirma o devuelve |
| `barrerPagosMp` | Revisa pagos pendientes cada 15 minutos |
| `iniciarConexionMp` | Inicia la conexión de Mercado Pago (solo el dueño del espacio) |
| `desconectarMp` | Desconecta Mercado Pago (solo el dueño del espacio) |

## Configuración en producción

- Clave secreta compartida entre el worker y Firebase: `INTERNAL_SECRET` en Cloudflare y `MP_INTERNAL_SECRET` en Firebase, con el mismo valor. Si se cambia, hay que cambiarla en los dos lados a la vez.
- Si se agrega un Super Admin nuevo, hay que sumar su email en `firestore.rules` **y** en `SEED_ADMIN_EMAILS` (`apps/web-superadmin/src/services/adminApi.js`).

## Deploy realizado

1. Clave secreta en Cloudflare y Firebase.
2. Data Connect (la base de producción coincidía con el esquema; no se modificó ninguna tabla).
3. Cloud Functions y reglas de Firestore.
4. Worker de Cloudflare.
5. Web (`www.antologico.app`) vía Vercel.
6. APK v2.1 (versionCode 20), publicado en https://github.com/Franriv88/antologico-apk/releases/tag/v2.1

Descarga siempre de la última versión: https://github.com/Franriv88/antologico-apk/releases/latest/download/Antologico.apk

## Pruebas

- Operación SQL de confirmación probada sobre una copia de la base: no sobrevende y no duplica.
- 17 escenarios de la lógica de pagos probados con dependencias simuladas.
- Pruebas contra producción de los endpoints (clave, endpoints viejos cerrados, página de regreso a la app).
- Configuración de Mercado Pago validada por Francisco en producción.

## Pendientes

- Revisar en la consola de Firebase la colección `sa_admins` y borrar documentos de uids desconocidos (pudieron crearse mientras la regla estuvo abierta).
- Las colecciones `demo_*` de Firestore siguen con lectura y escritura pública.
- Devolución automática al cancelar un taller con reservas pagadas por Mercado Pago (hoy el email lo promete, pero la devolución la hace el tenant a mano).
- Los nombres de los participantes no se guardan en cada reserva (la reserva no tiene campo de nombre).
