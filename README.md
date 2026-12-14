<div align="center">

<img src="site/img/icono-512.png" width="96" alt="Ícono de Tabsy">

# Tabsy

### Gastos compartidos, sin discusiones.

Quién pagó, quién debe y cuánto, con el **mínimo de pagos** para quedar a mano y el **historial de cada cambio**.<br>
Gratis para Android y web · sin anuncios · sin registrarte · por **Nimbo Labs**

<a href="https://github.com/GabrielLimardo/tabsy/releases/latest/download/Tabsy.apk"><img src="site/img/boton-descargar.svg" height="64" alt="Descargar para Android"></a>&nbsp;&nbsp;<a href="https://tabsy-2b313.web.app/"><img src="site/img/boton-web.svg" height="64" alt="Usar en el navegador"></a>

<a href="https://github.com/GabrielLimardo/tabsy/releases"><img src="site/img/insignias/version.svg" alt="versión"></a>
<img src="site/img/insignias/android.svg" alt="Android 8 o más">
<img src="site/img/insignias/anuncios.svg" alt="anuncios: ninguno">
<img src="site/img/insignias/registro.svg" alt="registro: no hace falta">
<img src="site/img/insignias/idiomas.svg" alt="6 idiomas">
<a href="LICENSE"><img src="https://img.shields.io/badge/licencia-AGPL--3.0-blue" alt="Licencia AGPL-3.0"></a>

<br><br>

<img src="site/img/vitrina.png" alt="Tabsy: saldos del grupo, lista de gastos e historial de cambios" width="100%">

**[Sitio web](https://gabriellimardo.github.io/tabsy/)** ·
**[Funciones](#funciones)** ·
**[Capturas](#capturas)** ·
**[Instalar](#instalar)** ·
**[Desarrollo](#desarrollo)** ·
**[Licencia](#licencia)**

</div>

---

## 💡 Qué es

Tabsy anota los gastos de tu grupo (la casa, un viaje, una cena, tu pareja) y te dice **quién le debe a quién**.
Cada uno carga los gastos desde su móvil, y cada cambio queda en el historial: quién agregó, editó o borró qué, y cuándo.
Funciona igual **en el navegador (PWA instalable) y en Android** (Capacitor): una sola base de código.

<a id="funciones"></a>

## ✨ Funciones

<table>
<tr>
<td width="50%" valign="top">

**👤 Sin registrarte**<br>
Entras con un nombre y empiezas. Sin cuenta, sin correo.

</td>
<td width="50%" valign="top">

**🔗 Invitar con un link**<br>
Un mismo link para todo el grupo: cada uno entra y elige quién es de la lista.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🤝 Mínimo de pagos**<br>
Liquidación con la menor cantidad de transferencias, y recordatorio por WhatsApp.

</td>
<td width="50%" valign="top">

**🕒 Historial de cada cambio**<br>
Quién agregó, editó o borró qué, con los campos que cambiaron. Se puede deshacer.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**➗ Repartos flexibles**<br>
Partes iguales, por partes, por importes o por porcentaje. Varios pagadores.

</td>
<td width="50%" valign="top">

**🧾 Tickets**<br>
Escaneo con OCR offline o productos a mano, marcando quién se llevó cada cosa.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💱 Varias monedas**<br>
Gasto en otra moneda con tipo de cambio: se guarda convertido y ves lo que pagaste.

</td>
<td width="50%" valign="top">

**📊 Estadísticas e informe**<br>
Por categoría, por mes y por quién pagó. Informe en PDF, CSV y Excel.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🔁 Gastos fijos y a futuro**<br>
"Repetir cada mes" y se cargan solos. Los gastos con fecha futura no cuentan hasta su día.

</td>
<td width="50%" valign="top">

**💾 Copia de seguridad**<br>
Exporta todo a un JSON y restáuralo en otro móvil.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**📶 Sin conexión**<br>
La nube sincroniza en vivo y funciona sin conexión.

</td>
<td width="50%" valign="top">

**🌍 6 idiomas · tema claro y oscuro**<br>
es, en, it, fr, de y pt. Tema claro, oscuro o automático.

</td>
</tr>
</table>

<details>
<summary><b>Ver la lista completa de funciones</b></summary>

**Grupos y gente**
- Grupos con emoji, color, moneda y presupuesto opcional. En Inicio ves tu saldo en cada grupo y el total
  (te deben / debes / neto). Deslizar una fila archiva o elimina; mantenerla pulsada la cambia de lugar.
- Grupos **"Solo yo"** para llevar tus propios gastos, sin saldos ni deudas.
- Participantes con avatar (emoji, foto o iniciales) y **alias para cobrar** (Bizum, IBAN, CBU…) con botón Copiar.
- **Invitar con un link**: un mismo link sirve para todo el grupo y cada uno entra y elige de la lista
  quién es. Sin PIN y sin tope de usos — el código de 24 caracteres del link es el secreto.

**Gastos**
- Gasto / ingreso / transferencia, con categoría, nota, fecha y **varios pagadores**.
- Reparto en partes iguales, por partes, por importes o por porcentaje, con vista previa de lo que le toca a
  cada uno. Por importes y por porcentaje se autocompletan, y aceptan cuentas: `10 + 5 - 2`.
- **Gastos a futuro**: los que tienen fecha posterior a hoy no cuentan en el saldo, y Saldos avisa de cómo va
  a quedar cada uno cuando lleguen.
- **Gastos fijos**: cada semana, cada 2 semanas, cada 1, 2, 3 o 6 meses, o cada año, y se cargan solos.
  Se puede marcar y desmarcar al editar.
- **Otra moneda** con tipo de cambio automático (se guarda el último para usarlo sin conexión): el gasto se
  guarda convertido a la del grupo y se ve lo que pagaste.
- **Ticket**: escanearlo con OCR offline (se descarga aparte desde Perfil, ~unos MB) o cargar los productos a
  mano y marcar quién se llevó cada cosa. Se puede adjuntar el comprobante.
- Sugerencia de títulos ya usados, **Duplicar** un gasto, y **borrar con Deshacer** (borrado lógico).
- **Comentarios** en cada gasto (con aviso a los demás) y **buscar** gastos en todos los grupos.

**Saldos y cierre**
- Saldos con barras, "Pagué yo" vs "Mi parte" separados, y **liquidación con el mínimo de pagos**.
- Registrar un pago, compartir el resumen y **recordar por WhatsApp**.
- **Pagar con un toque**: si el alias es un link de PayPal.me, Revolut, Mercado Pago o Wise, se abre con el
  importe.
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
- Estadísticas por categoría, por mes y por quién pagó, y **presupuesto por categoría** con aviso al 80 % y al
  pasarse. Informe en PDF, exportar a CSV y a Excel.
- Copia de seguridad de todo en un JSON, y restaurarla. **Importar un grupo de Splitwise** (su CSV) con los
  mismos saldos.
- **Pasar a otro móvil con un QR**: el móvil nuevo entra a los mismos grupos, con el mismo nombre.
- En pantallas anchas, dos columnas (gastos y saldos lado a lado).
- Seis idiomas (es, en, it, fr, de, pt), tema claro / oscuro / automático.
- Avisos push de los cambios del grupo, en el APK y en el navegador (hace falta configurarlos: ver más abajo).

**Tabsy+ (opcional, para apoyar el proyecto)** — todo lo anterior sigue gratis y sin anuncios. Tabsy+ suma:
colores de la app, ícono alternativo, insignia de apoyo, comparar este año con el anterior, fotos de
comprobantes en más calidad, copia automática para recuperar tus grupos en otra instalación, recordatorios
programados para saldar y un widget de Android con tu saldo. Se activa con un código de compra (Perfil →
Tabsy+); cada código sirve en 3 instalaciones.

</details>

<a id="capturas"></a>

## 📱 Capturas

<img src="site/img/tira-capturas.png" alt="Inicio, gastos, productos del ticket, saldos, actividad y estadísticas" width="100%">

<table>
<tr>
<td width="50%" align="center"><img src="site/img/telefonos/7-home.png" width="210" alt="Inicio"><br><sub>Inicio</sub></td>
<td width="50%" align="center"><img src="site/img/telefonos/1-gastos.png" width="210" alt="Gastos"><br><sub>Gastos</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="site/img/telefonos/4-saldos.png" width="210" alt="Saldos"><br><sub>Saldos</sub></td>
<td width="50%" align="center"><img src="site/img/telefonos/5-actividad.png" width="210" alt="Actividad"><br><sub>Actividad</sub></td>
</tr>
</table>

<a id="instalar"></a>

## 📥 Descargar e instalar

1. Desde el móvil, toca **[Descargar para Android](https://github.com/GabrielLimardo/tabsy/releases/latest/download/Tabsy.apk)**.
2. Abre el archivo **Tabsy.apk** descargado.
3. Si Android lo pide, permite instalar apps de esa fuente y toca **Instalar**.
4. Para actualizar, descarga la versión nueva desde [Releases](https://github.com/GabrielLimardo/tabsy/releases) e instálala encima.

Necesita Android 8 o superior.<br>
¿Sin Android? Úsala desde el navegador: **[tabsy-2b313.web.app](https://tabsy-2b313.web.app/)**.<br>
¿iPhone? Instala la versión web desde Safari: [guía paso a paso](https://gabriellimardo.github.io/tabsy/guia-iphone.html).

<p align="center">
<img src="site/img/qr-descarga.svg" width="170" alt="QR para descargar Tabsy"><br>
<sub>¿Estás en el ordenador? Escanea con el móvil.</sub>
</p>

## 🔒 Privacidad

Sin anuncios, sin herramientas de seguimiento y sin vender datos. Puedes borrar tu cuenta desde la app
(Perfil → Borrar mi cuenta). [Política de privacidad](https://gabriellimardo.github.io/tabsy/privacidad.html) ·
[Términos de uso y aviso legal](https://gabriellimardo.github.io/tabsy/terminos.html) ·
[Licencias de terceros](https://gabriellimardo.github.io/tabsy/licencias.html) (se regenera con `node scripts/licenses.mjs`).
Al empezar, la app pide aceptar los términos y confirmar que tienes 14 años o más.

## 🤝 Código abierto

Tabsy es **software libre**. Puedes leer el código, abrir *issues* con ideas o fallos y proponer cambios:
mira [CONTRIBUTING.md](CONTRIBUTING.md). Para reportar una vulnerabilidad, [SECURITY.md](SECURITY.md).

---

<a id="desarrollo"></a>

## 🛠️ Para desarrolladores

### 🗂️ Estructura del repositorio

```
src/            App web/PWA. Capas: domain (reglas puras) · data (Firebase y local) · app (coordinación) · screens · ui
android/        Proyecto Capacitor (paquete app.tabsy)
push-worker/    Worker de Cloudflare para los avisos push
rules-tests/    Tests de las reglas de Firestore (emulador)
public/         Iconos, política de privacidad de la app, assetlinks.json
site/           Sitio público (landing, capturas), publicado en GitHub Pages
docs/           Publicar tu propia copia, ficha de Google Play
firestore.rules Reglas de seguridad de Firestore
```

### 🧱 Cómo está hecho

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

#### Personas vs cuentas

Tres cosas que se parecen y no son lo mismo:

- **`members`** — las *personas* del grupo (Gabo, Imman). Los gastos se reparten entre ids de miembro.
- **`memberUids`** — las *cuentas* con acceso. Es lo que miran las reglas de Firestore.
- **`links`** (uid → memberId) — el puente: "esta cuenta es esta persona".

No van uno a uno. Como el link de invitación lo puede usar cualquiera, **dos cuentas pueden sentarse en el
mismo nombre** (alguien que cambió de móvil, o que volvió a entrar), y puede haber cuentas que entraron y
**no eligieron ninguno**. Por eso, para borrar un grupo se cuenta la gente y no las sesiones: una cuenta por
nombre basta, y las que no ocupan nombre ni cuentan ni votan.

#### Firestore

```
groups/{groupId}                      ← Group (memberUids controla el acceso)
groups/{groupId}/expenses/{expenseId}
groups/{groupId}/activity/{eventId}
groups/{groupId}/invites/{código}
groups/{groupId}/files/{fileId}       ← comprobantes, aparte para no pesar la lista de gastos
pushTokens/{uid}
transfers/{código}                    ← pasar a otro móvil (vence a los 30 min)
codes/{código}                        ← códigos de Tabsy+ (los crea el mantenedor)
entitlements/{uid}                    ← Tabsy+ activo en esta cuenta
backups/{código de Tabsy+}            ← copia automática (Tabsy+)
reminders/{id}                        ← recordatorios programados (Tabsy+; los manda el Worker)
config/app                            ← interruptor remoto (se edita en la consola de Firebase)
```

**Interruptor remoto de Tabsy+** (`config/app`, sin actualizar la app): si el documento no existe, Tabsy+
está activo para todos. Para empezar a cobrar, crear `config/app` con `paidSince` (marca de tiempo: desde
cuándo se cobra), `plusForAll: false` (booleano) y `plusUrl: "https://…"` (dónde se compra un código).
Durante los 30 días siguientes a `paidSince` sigue gratis para todos (gracia, con aviso en Perfil); después,
solo con código. `plusForAll: true` lo regala otra vez a todos. La app, `firestore.rules` y el Worker usan
el mismo criterio.

**Códigos de Tabsy+**: `npm run plus:codes -- 5 "nota"` crea 5 códigos y los imprime (con `--dry` no guarda
nada). Necesita la cuenta de servicio en `TABSY_SA_KEY` (ruta al JSON) o `SA_EMAIL` + `SA_PRIVATE_KEY`; nunca
en el repositorio. `VITE_PLUS_URL` (opcional) es el enlace donde se compra un código.

Reglas (`firestore.rules`, testeadas contra el emulador en `rules-tests/`): solo los miembros ven un grupo;
quien tiene el link puede **sumarse a sí mismo** y nada más; nadie saca a otro, solo se sale uno mismo; el
historial (`activity`) es de solo agregar y cada evento va firmado con el uid de quien lo hizo; un grupo
compartido solo se borra cuando están todos los votos.

> **Firestore no acepta `undefined`.** Para borrar un campo hay que mandar `deleteField()`; de eso se ocupa
> `patchOps()` en `firebaseRepo.ts`. Si se usa el `clean()` normal, el campo se queda como estaba sin avisar.

### Modos de datos

| Modo | Cuándo | Qué pasa |
|---|---|---|
| **Local** | Sin `.env.local` | Todo queda en el `localStorage` de ese navegador. Útil para probar. |
| **Nube (Firebase)** | Con `.env.local` | Entrar sin cuenta (anónimo, con un nombre), sincronización en vivo, funciona sin conexión. Para pasar los datos a otro dispositivo, "Copia de seguridad" (Exportar / Restaurar) en Perfil; "Borrar mi cuenta" también. |

#### Activar la nube (una vez)

1. En <https://console.firebase.google.com> crea un proyecto (o usa uno existente).
2. **Authentication → Sign-in method →** activa **Anónimo**.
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

#### Avisos push

Van por un Worker de Cloudflare (`push-worker/`), que comprueba quién eres y que estés en el grupo antes de
mandar nada. La app solo los activa si existe **`VITE_PUSH_URL`**; sin esa variable no se manda ni se recibe
nada, aunque todo lo demás funcione. En el APK hace falta `google-services.json`; en el navegador,
`VITE_FIREBASE_VAPID_KEY`, `VITE_FIREBASE_MESSAGING_SENDER_ID` y el service worker `public/firebase-messaging-sw.js`.
Qué eventos avisan está en la lista `NOTIFY` de `src/app/push.ts`. El Worker también corre cada 15 minutos
(`[triggers]` en `wrangler.toml`) para mandar los recordatorios programados de Tabsy+.

### Desarrollo

```powershell
npm install
npm run dev         # http://localhost:5173 (y la IP de la red local, para abrirlo desde el móvil)
npm test            # tests unitarios (saldos, reparto, liquidación, historial, backend local, traducciones)
npm run build       # chequeo de tipos + build de producción en dist/
npm run test:rules  # firestore.rules contra el emulador (lo descarga la primera vez; necesita Java)
```

> En Windows, si tu `.npmrc` global apunta a `/bin/bash` (que no existe), `npm run` falla: crea un `.npmrc` local con `script-shell=cmd.exe` (está en `.gitignore`).

### App Android (APK con Capacitor)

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

> **Una sola firma para todo**: con `android/keystore.properties` presente, también `npm run apk` (depuración)
> sale firmada con la clave de subida, así que cualquier APK se instala encima de otro (`adb install -r`) sin
> desinstalar. Sin ese archivo (otra PC, CI) la de depuración usa la clave de depuración y no se puede instalar
> encima de una Release: desinstalar borra el uid anónimo y con él el acceso a los grupos. Para cambiar de
> instalación sin perder nada, usa Perfil → Pasar a otro móvil (o Exportar antes).

> Los links de invitación usan `VITE_PUBLIC_URL` (la web publicada, p. ej. `https://<tu-proyecto>.web.app/`)
> si existe; dentro del APK `location.origin` es `https://localhost`, que no le sirve a otra persona.
> Dentro del APK se entra sin cuenta (Firebase anónimo), igual que en la web.

### Pendientes conocidos

- **Avisos push**: la lista `NOTIFY` incluye `group.updated`, pero solo avisa si cambió
  el nombre, los participantes, el presupuesto o los gastos fijos; archivar, emoji, color, avatares y los
  votos de borrado no avisan (regla en `src/app/push.ts` y `push-worker/src/logic.ts`, mantener las dos iguales).
- **Agujero en las reglas**: `ownVoteOnly()` ya no puede exigir "solo tu uid", porque un voto para borrar toca
  todas las cuentas sentadas en el mismo nombre. Comprobar quién se sienta en qué nombre pediría recorrer el
  mapa `links`, y las reglas de Firestore no tienen bucles. Frena a los de afuera, no a un miembro decidido,
  que podría escribir los votos de todos y borrar el grupo. Cerrarlo pide guardar el mapa inverso
  (nombre → cuentas) en el documento y protegerlo aparte.
- **`assetlinks.json`**: falta el fingerprint de la App Signing Key de Play, para cuando el AAB vaya a Play Console.
- **Reparto "por días"** ya no se ofrece al cargar un gasto, pero sigue soportado para los gastos que ya lo usaban.

### Ejecutar tu propia copia

Tabsy no usa servidor propio: cada copia necesita su proyecto de Firebase (gratis para empezar). Sin `.env.local` la app arranca en
**modo local** (los datos quedan en tu navegador), útil para probar. Para la nube y para Android, sigue [docs/releasing.md](docs/releasing.md).
**No uses el proyecto de Firebase de la app oficial**: crea el tuyo.

---

<a id="licencia"></a>

## 📄 Licencia y marca

Copyright © 2026 Nimbo Labs. Licenciado bajo **GNU Affero General Public License v3.0** ([LICENSE](LICENSE)): puedes usar, estudiar,
modificar y distribuir Tabsy, y si ofreces una versión modificada como servicio en red debes publicar su código fuente con la misma licencia.
El nombre «Tabsy», «Nimbo Labs» y los iconos/logotipos no se licencian para uso comercial como marca: si publicas tu propia versión, usa otro nombre y otro `applicationId`.

<div align="center">

**Contacto:** nimbolabs.apps@gmail.com<br>
Más apps de Nimbo Labs: [Lluvia Nocturna](https://gabriellimardo.github.io/lluvia-nocturna/) · [SinReels](https://gabriellimardo.github.io/sinreels/)

</div>
