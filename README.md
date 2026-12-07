# Tabsy

(Antes "Cuentas Claras". Paquete Android `app.tabsy`. Para publicar en Google Play: [docs/PUBLICAR.md](docs/PUBLICAR.md).)

Gastos compartidos (estilo Tricount) que funcionan igual **en el navegador y en el móvil** (PWA instalable),
con **historial de cada cambio**: quién agregó, editó o borró qué, cuándo, y el antes → después.

## Qué tiene (fase 1)

- **Grupos** con emoji y moneda; en la pantalla de inicio ves **tu saldo en cada grupo** y el total (te deben / debés / neto).
- **Lo último editado**: cada grupo muestra el último cambio ("Imman · Super · hace 5 min") y un punto si hay
  cambios de otros desde tu última visita. Pestaña **Actividad** general y por grupo, con los campos cambiados.
- **Gastos**: gasto / ingreso / transferencia, categoría, nota, fecha, **varios pagadores**, reparto en partes iguales,
  por partes, por importes o **por porcentaje**, con vista previa de cuánto le toca a cada uno. Todos marcados por defecto.
- **Sugerencia de títulos** ya usados (evita "Trasnfer") y **Duplicar** un gasto (p. ej. el alquiler del mes pasado).
- **Detalle del gasto** con "Creado por… / Última edición de…" y el historial de ese gasto.
- **Borrar con Deshacer** (borrado lógico; se puede restaurar).
- **Saldos** con barras, **"Pagué yo" vs "Mi parte"** separados, y **liquidación con el mínimo de pagos**
  (botón "Registrar pago" y "Compartir resumen").
- **Invitar por link**, elegir "¿quién sos?" en el grupo, editar participantes, archivar, **exportar CSV**.
- Búsqueda y filtro por persona.

### Agregado después (fase 1b)

- **Saldo a hoy**: los gastos con fecha futura no cuentan; la pestaña Saldos avisa "Hay gastos a futuro" y muestra
  cómo va a quedar cada uno en cada fecha (p. ej. "15 dic · Imman −30 €").
- **Campos obligatorios por grupo** (título, categoría, nota), marcados con `*` en el formulario.
- **Categoría automática** según el título (palabras clave en 6 idiomas + lo que ya usó el grupo) cuando no es obligatoria.
- **Por importes / por porcentaje se autocompleta**: escribís uno y el resto se reparte entre los demás.
- **Estadísticas** por grupo: por categoría, por mes (6 meses), quién pagó, en qué se gasta más; "Todo el grupo" o "Solo mi parte".
- **Grupos "Solo yo"** para llevar tus propios gastos (sin saldos ni deudas).
- **Idiomas**: español, inglés, italiano, francés, alemán y portugués (se detecta del navegador; se cambia en Perfil).
- **Instalar como app en Android**: botón "Instalar" (PWA con íconos PNG). Requiere https o localhost.
- **APK de Android** (Capacitor): el mismo código web envuelto en una app nativa liviana (ver "App Android").
- **Links de invitación de un solo uso**: al crear un grupo aparece la hoja para compartir el link. Cada link sirve
  para una persona: cuando alguien entra deja de funcionar; mientras nadie lo use sigue andando. Quien creó el grupo
  puede elegir que un link sirva para varios celulares (1 a 10), p. ej. una pareja que cuenta como una sola persona.

## Modos de datos

| Modo | Cuándo | Qué pasa |
|---|---|---|
| **Local** | Sin `.env.local` | Todo queda en el `localStorage` de ese navegador. Útil para probar. |
| **Nube (Firebase)** | Con `.env.local` | Entrar sin cuenta (anónimo, con un nombre) o con Google (solo web), sincronización en vivo, funciona sin conexión. "Vincular con Google" y "Borrar mi cuenta" en Perfil. |

### Activar la nube (una vez)

1. En <https://console.firebase.google.com> creá un proyecto (o usá uno existente).
2. **Authentication → Sign-in method →** activá **Anónimo** y **Google**.
3. **Firestore Database →** crear base de datos (modo producción).
4. **Configuración del proyecto → Tus apps →** agregá una **app web** y copiá los valores a `.env.local`
   (partí de `.env.example`).
5. Publicá las reglas de seguridad y la web:
   ```powershell
   npm install -g firebase-tools
   firebase login
   firebase use --add
   npm run build
   firebase deploy
   ```
   Queda en `https://<tu-proyecto>.web.app`. Agregá ese dominio en **Authentication → Settings → Authorized domains** si no aparece.

Reglas (`firestore.rules`): solo los miembros ven un grupo; quien tiene un link con usos libres puede **sumarse a sí mismo**
y nada más, gastando un uso del link (`groups/{id}/invites/{código}`); solo quien creó el grupo hace links de varios usos;
el historial (`activity`) es de solo agregar (nadie lo puede reescribir ni borrar) y cada evento va firmado con el uid de quien lo hizo.

## Desarrollo

```powershell
npm install
npm run dev      # http://localhost:5173 (y la IP de la red local para abrirlo desde el móvil)
npm test         # tests unitarios (saldos, reparto, liquidación, historial, backend local)
npm run build    # chequeo de tipos + build de producción en dist/
npm run test:rules  # firestore.rules contra el emulador (descarga el emulador la primera vez; necesita Java)
```

> El `.npmrc` del proyecto fuerza `script-shell=cmd.exe` porque el `.npmrc` global de esta PC tiene `/bin/bash`,
> que no existe en Windows y rompe `npm run`/`npx`.

## App Android (APK con Capacitor)

Es la misma app web (`dist/`) dentro de un APK: una sola base de código. Diferencias nativas en `src/app/native.ts`
(compartir con la hoja de Android, exportar CSV como archivo). El build `--mode android` no lleva service worker.

```powershell
npm run apk      # build web modo android + cap sync + gradlew assembleDebug
npm run aab      # AAB firmado para Google Play (necesita android\keystore.properties: scripts\crear-keystore.cmd)
```

El APK queda en `android\app\build\outputs\apk\debug\app-debug.apk`. Requiere JDK 21 y el Android SDK
(`android\local.properties` apunta a `%LOCALAPPDATA%\Android\Sdk`; no se sube a git).
Íconos y splash: generados desde `public/icon-maskable-512.png`.

> Los links de invitación usan `VITE_PUBLIC_URL` (la web publicada, p. ej. `https://<tu-proyecto>.web.app/`) si existe;
> dentro del APK `location.origin` es `https://localhost`, que no le sirve a otra persona.
> Dentro del APK se entra sin cuenta (Firebase anónimo): el popup de Google no anda en el WebView.
> Para tener Google también en el APK hará falta login nativo (`@capacitor-firebase/authentication`; a dic. 2026 su última versión
> pide firebase 12 y Capacitor 8, así que hay que esperar la compatible con Capacitor 9 / firebase 13).

## Estructura

```
src/domain/   lógica pura y testeada: dinero en céntimos, reparto, saldos (a una fecha), liquidación, diff, categorías, estadísticas
src/i18n/     t('texto en español') + dict.ts con en/it/fr/de/pt (un test avisa si falta alguna traducción)
src/data/     ops.ts (qué escribir: gasto + evento de actividad), localRepo.ts, firebaseRepo.ts
src/app/      store (suscripciones en vivo), router por hash, "visto hasta" por dispositivo
src/screens/  Inicio, Grupo (Gastos/Saldos/Actividad), Gasto, Formulario, Grupo nuevo/editar, Actividad, Perfil, Unirse
```

## Próximas fases

- **Fase 2:** gastos recurrentes automáticos, foto del ticket con lectura automática (OCR), estadísticas por mes y categoría.
- **Fase 3:** links de pago (Bizum/PayPal/IBAN), recordatorios, varias monedas con tipo de cambio, notificaciones push.
