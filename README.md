# Tabsy

(Antes "Cuentas Claras". Paquete Android `app.tabsy`. Para publicar en Google Play: [docs/PUBLICAR.md](docs/PUBLICAR.md).)

Gastos compartidos (estilo Tricount) que funcionan igual **en el navegador y en el móvil** (PWA instalable),
con **historial de cada cambio**: quién agregó, editó o borró qué, cuándo, y el antes → después.

Este repositorio tiene el código. El **sitio público y las descargas del APK** están en otro repo,
[GabrielLimardo/tabsy](https://github.com/GabrielLimardo/tabsy): al publicar una versión hay que subir ahí
`Tabsy.apk` a una Release nueva y actualizar `img/insignias/version.svg`.

## Qué tiene

**Grupos y gente**
- Grupos con emoji, color, moneda y presupuesto opcional. En Inicio ves tu saldo en cada grupo y el total
  (te deben / debes / neto). Deslizar una fila archiva o elimina; mantenerla pulsada la cambia de lugar.
- Grupos **"Solo yo"** para llevar tus propios gastos, sin saldos ni deudas.
- Participantes con avatar (emoji, foto o iniciales) y **alias para cobrar** (Bizum, IBAN, CBU…) con botón Copiar.
- **Invitar con un link o QR**: un mismo link sirve para todo el grupo y cada uno entra y elige de la lista
  quién es. Sin PIN y sin tope de usos — el código de 24 caracteres del link es el secreto.

**Gastos**
- Gasto / ingreso / transferencia, con categoría, nota, fecha y **varios pagadores**.
- Reparto en partes iguales, por partes, por importes o por porcentaje, con vista previa de lo que le toca a
  cada uno. Por importes y por porcentaje se autocompletan, y aceptan cuentas: `10 + 5 - 2`.
- **Gastos a futuro**: los que tienen fecha posterior a hoy no cuentan en el saldo, y Saldos avisa de cómo va
  a quedar cada uno cuando lleguen.
- **Gastos fijos**: marcar "Repetir cada mes" y se cargan solos. Se puede marcar y desmarcar al editar.
- **Otra moneda** con tipo de cambio: el gasto se guarda convertido a la del grupo y se ve lo que pagaste.
- **Ticket**: escanearlo con OCR offline (se descarga aparte desde Perfil, ~unos MB) o cargar los productos a
  mano y marcar quién se llevó cada cosa. Se puede adjuntar el comprobante.
- Sugerencia de títulos ya usados, **Duplicar** un gasto, y **borrar con Deshacer** (borrado lógico).

**Saldos y cierre**
- Saldos con barras, "Pagué yo" vs "Mi parte" separados, y **liquidación con el mínimo de pagos**.
- Registrar un pago, compartir el resumen y **recordar por WhatsApp**.
- Saldo **con cada persona** cruzando todos los grupos, y "saldar todo" de una.

**Historial**
- Pestaña Actividad por grupo y general, con los campos que cambiaron. **Deshacer** un cambio desde ahí;
  quien creó el grupo decide si pueden deshacer todos, solo él o nadie.
- Un punto marca los cambios de otros desde tu última visita (el "visto hasta" es por dispositivo).

**Borrar un grupo**
- Si eres la única cuenta, se borra al momento, con un botón **Deshacer** que espera unos segundos.
- Si es compartido, **lo tienen que confirmar todos**: mientras falte gente queda en Archivados con
  "faltan N por confirmar". El voto es de la persona, no de la sesión (ver "Personas vs cuentas").

**Lo demás**
- Estadísticas por categoría, por mes y por quién pagó. Informe en PDF, exportar a CSV y a Excel.
- Copia de seguridad de todo en un JSON, y restaurarla.
- Seis idiomas (es, en, it, fr, de, pt), tema claro / oscuro / automático.
- Avisos push de los cambios del grupo (**solo en el APK**, y hace falta configurarlos: ver más abajo).

## Cómo está hecho

```
src/domain/   lógica pura, sin React ni Firebase: dinero en céntimos, reparto, saldos (a una fecha),
              liquidación, diff para el historial, categorías, estadísticas, tickets, gastos fijos
src/data/     ops.ts (qué escribir), repo.ts (la interfaz), localRepo.ts y firebaseRepo.ts
src/app/      store (suscripciones en vivo), router por hash, ficheros, OCR, push, tema, "visto hasta"
src/screens/  Inicio, Grupo (Gastos/Saldos/Estadísticas/Actividad), Gasto, Formulario, Grupo nuevo/editar,
              Actividad, Perfil, Unirse
src/ui/       piezas sueltas: hojas, listas, tarjetas
src/i18n/     t('texto en español') + dict.ts con en/it/fr/de/pt (un test avisa si falta alguna traducción)
```

**`ops.ts` no escribe nada.** Devuelve un `Write` (los documentos a tocar más el evento de actividad) y la
pantalla se lo pasa a `repo.commit(write)`. Por eso la lógica se puede testear sin base de datos.

**Hay dos repos** detrás de la misma interfaz (`src/data/repo.ts`): `localRepo` (localStorage) y
`firebaseRepo` (Firestore). Tienen que comportarse igual; los tests corren contra el local.

**El español no es una traducción.** Las claves de `dict.ts` *son* el texto en español y `t('…')` lo devuelve
tal cual. Para cambiar un texto en español hay que renombrar la clave y todas las llamadas que la usan; el
test de `src/i18n/i18n.test.ts` recorre los `t()` y avisa si algo queda descolgado.

### Personas vs cuentas

Tres cosas que se parecen y no son lo mismo:

- **`members`** — las *personas* del grupo (Gabo, Imman). Los gastos se reparten entre ids de miembro.
- **`memberUids`** — las *cuentas* con acceso. Es lo que miran las reglas de Firestore.
- **`links`** (uid → memberId) — el puente: "esta cuenta es esta persona".

No van uno a uno. Como el link de invitación lo puede usar cualquiera, **dos cuentas pueden sentarse en el
mismo nombre** (alguien que cambió de móvil, o que volvió a entrar), y puede haber cuentas que entraron y
**no eligieron ninguno**. Por eso, para borrar un grupo se cuenta la gente y no las sesiones: una cuenta por
nombre basta, y las que no ocupan nombre ni cuentan ni votan.

### Firestore

```
groups/{groupId}                      ← Group (memberUids controla el acceso)
groups/{groupId}/expenses/{expenseId}
groups/{groupId}/activity/{eventId}
groups/{groupId}/invites/{código}
groups/{groupId}/files/{fileId}       ← comprobantes, aparte para no pesar la lista de gastos
pushTokens/{uid}
```

Reglas (`firestore.rules`, testeadas contra el emulador en `rules-tests/`): solo los miembros ven un grupo;
quien tiene el link puede **sumarse a sí mismo** y nada más; nadie saca a otro, solo se sale uno mismo; el
historial (`activity`) es de solo agregar y cada evento va firmado con el uid de quien lo hizo; un grupo
compartido solo se borra cuando están todos los votos.

> **Firestore no acepta `undefined`.** Para borrar un campo hay que mandar `deleteField()`; de eso se ocupa
> `patchOps()` en `firebaseRepo.ts`. Si se usa el `clean()` normal, el campo se queda como estaba sin avisar.

## Modos de datos

| Modo | Cuándo | Qué pasa |
|---|---|---|
| **Local** | Sin `.env.local` | Todo queda en el `localStorage` de ese navegador. Útil para probar. |
| **Nube (Firebase)** | Con `.env.local` | Entrar sin cuenta (anónimo, con un nombre) o con Google (solo web), sincronización en vivo, funciona sin conexión. "Vincular con Google" y "Borrar mi cuenta" en Perfil. |

### Activar la nube (una vez)

1. En <https://console.firebase.google.com> crea un proyecto (o usa uno existente).
2. **Authentication → Sign-in method →** activa **Anónimo** y **Google**.
3. **Firestore Database →** crear base de datos (modo producción).
4. **Configuración del proyecto → Tus apps →** agrega una **app web** y copia los valores a `.env.local`
   (parte de `.env.example`).
5. Publica las reglas de seguridad y la web:
   ```powershell
   npm install -g firebase-tools
   firebase login
   firebase use --add
   npm run build
   firebase deploy
   ```
   Queda en `https://<tu-proyecto>.web.app`. Agrega ese dominio en **Authentication → Settings → Authorized
   domains** si no aparece.

> Hay **tres destinos que mantener en sincronía**: las reglas de Firestore, el Hosting y el APK. Más de un
> "no funciona" ha sido en realidad el Hosting sin desplegar.

### Avisos push

Van por un Worker de Cloudflare (`push-worker/`), que comprueba quién eres y que estés en el grupo antes de
mandar nada. La app solo los activa si existe **`VITE_PUSH_URL`**; sin esa variable no se manda ni se recibe
nada, aunque todo lo demás funcione. **Recibirlos solo funciona en el APK** (hace falta `google-services.json`),
nunca en el navegador. Qué eventos avisan está en la lista `NOTIFY` de `src/app/push.ts`.

## Desarrollo

```powershell
npm install
npm run dev         # http://localhost:5173 (y la IP de la red local, para abrirlo desde el móvil)
npm test            # tests unitarios (saldos, reparto, liquidación, historial, backend local, traducciones)
npm run build       # chequeo de tipos + build de producción en dist/
npm run test:rules  # firestore.rules contra el emulador (lo descarga la primera vez; necesita Java)
```

> El `.npmrc` del proyecto fuerza `script-shell=cmd.exe` porque el `.npmrc` global de esta PC tiene `/bin/bash`,
> que no existe en Windows y rompe `npm run`/`npx`.

## App Android (APK con Capacitor)

Es la misma app web (`dist/`) dentro de un APK: una sola base de código. Diferencias nativas en
`src/app/native.ts` (compartir con la hoja de Android, exportar CSV como archivo). El build `--mode android`
no lleva service worker.

```powershell
npm run apk          # APK de depuración
npm run apk:release  # APK firmada, la que va a la Release de GitHub
npm run aab          # AAB firmado para Google Play
```

Las dos últimas necesitan `android\keystore.properties` (`scripts\crear-keystore.cmd`). El APK queda en
`android\app\build\outputs\apk\{debug,release}\`. Requiere JDK 21 y el Android SDK (`android\local.properties`
apunta a `%LOCALAPPDATA%\Android\Sdk`; no se sube a git). Íconos y splash: generados desde
`public/icon-maskable-512.png`.

> **La APK firmada y la de depuración no se pueden instalar una encima de la otra**: Android las rechaza por
> firma distinta y hay que desinstalar. Si la sesión de la app es anónima, al desinstalar se pierde el uid y
> con él el acceso a los grupos; antes de cambiar, conviene vincular la cuenta con Google desde Perfil.

> Los links de invitación usan `VITE_PUBLIC_URL` (la web publicada, p. ej. `https://<tu-proyecto>.web.app/`)
> si existe; dentro del APK `location.origin` es `https://localhost`, que no le sirve a otra persona.
> Dentro del APK se entra sin cuenta (Firebase anónimo): el popup de Google no anda en el WebView.
> Para tener Google también en el APK hará falta login nativo (`@capacitor-firebase/authentication`; a dic. 2026
> su última versión pide firebase 12 y Capacitor 8, así que hay que esperar la compatible con Capacitor 9 / firebase 13).

## Pendientes conocidos

- **Avisos push apagados**: falta `VITE_PUSH_URL` en `.env.local` (y desplegar el Worker de `push-worker/`),
  así que ninguna build los lleva. La lista `NOTIFY` ya incluye `group.updated`, pero solo avisa si cambió
  el nombre, los participantes, el presupuesto o los gastos fijos; archivar, emoji, color, avatares y los
  votos de borrado no avisan (regla en `src/app/push.ts` y `push-worker/src/logic.ts`, mantener las dos iguales).
  Recibir avisos funciona solo en el APK; en navegador/PWA no hay service worker ni FCM web.
- **Agujero en las reglas**: `ownVoteOnly()` ya no puede exigir "solo tu uid", porque un voto para borrar toca
  todas las cuentas sentadas en el mismo nombre. Comprobar quién se sienta en qué nombre pediría recorrer el
  mapa `links`, y las reglas de Firestore no tienen bucles. Frena a los de afuera, no a un miembro decidido,
  que podría escribir los votos de todos y borrar el grupo. Cerrarlo pide guardar el mapa inverso
  (nombre → cuentas) en el documento y protegerlo aparte.
- **`assetlinks.json`**: falta el fingerprint de la App Signing Key de Play, para cuando el AAB vaya a Play Console.
- **Reparto "por días"** ya no se ofrece al cargar un gasto, pero sigue soportado para los gastos que ya lo usaban.
