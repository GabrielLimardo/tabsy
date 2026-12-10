# Publicar Tabsy en Google Play

Pasos en orden. Lo marcado con 👤 lo tienes que hacer tú (cuenta, pagos, contraseñas); lo demás ya está en el proyecto.

## 0. Lo que ya está hecho

- Nombre **Tabsy**, paquete `app.tabsy` (no se puede cambiar después de la primera subida).
- Entrar **sin cuenta** (Firebase anónimo, anda dentro del APK y en la web) y pasar los datos a otro dispositivo con la copia de seguridad de Perfil.
- **Borrar mi cuenta** en Perfil (lo exige Play a las apps donde se crea una cuenta).
- Reglas de Firestore endurecidas y probadas con el emulador (`npm run test:rules`, 16 casos).
- Firma de release desde `android/keystore.properties`, AAB con `npm run aab`, R8 + shrinkResources.
- Política de privacidad en `public/privacy.html` (queda publicada en `https://<proyecto>.web.app/privacy.html`).

## 1. Firebase (una vez) 👤

1. <https://console.firebase.google.com> → **Crear proyecto** (sin Google Analytics: la app no lo usa y simplifica la ficha de privacidad).
2. **Authentication → Sign-in method**: activá **Anónimo**.
   - ⚠️ **No** actives "limpieza automática de cuentas anónimas" (solo aparece con Identity Platform): borraría a los usuarios que no abren la app en 30 días.
3. **Firestore Database → Crear base de datos** en modo producción, región `eur3` (Europa) o la más cercana a tus usuarios. No se puede cambiar después.
4. **Configuración del proyecto → Tus apps → Web** → copiá los valores a `.env.local` (partí de `.env.example`) y agregá:
   `VITE_PUBLIC_URL=https://<proyecto>.web.app/` (sin esto, los links de invitación del APK apuntan a `https://localhost`).
5. Publicá reglas + web:
   ```powershell
   npx firebase login
   npx firebase use --add
   npm run build
   npx firebase deploy
   ```
6. **App Check** (recomendado antes de abrir al público): Firebase → App Check → registrar la web con reCAPTCHA Enterprise. Evita que alguien use tu base desde fuera de la app. (Para el APK haría falta el plugin nativo de Play Integrity: queda como mejora.)
7. **Alertas de presupuesto**: Google Cloud → Facturación → Presupuestos → alerta en 5 USD. Ojo: avisa, no corta el gasto.

## 2. Clave de subida 👤

```powershell
scripts\crear-keystore.cmd
```
Te pide dos contraseñas y tus datos. Después completá `android\keystore.properties` con esas contraseñas.
**Guardá una copia** de `android\keystore\tabsy-upload.jks` y de las contraseñas fuera de esta PC (Drive, gestor de contraseñas).
Con "Firma de apps de Play" (viene activada) Google guarda la clave final; si perdés la de subida se puede pedir otra.

## 3. Compilar el AAB

```powershell
npm test
npm run test:rules
npm run aab
```
Sale en `android\app\build\outputs\bundle\release\app-release.aab`.
En cada entrega nueva, subí `versionCode` en `android\app\build.gradle`.

## 4. Play Console 👤

**Cuenta**: 25 USD una sola vez (sirve para Tabsy, Lluvia Nocturna y SinReels). Verificación de identidad: unos días.
Si la cuenta es **personal**, Play exige una **prueba cerrada con al menos 12 testers durante 14 días seguidos** antes de pedir producción.
Una sola tanda de testers puede probar las tres apps a la vez.

### Ficha (textos para copiar)

- **Nombre**: `Tabsy: Split Group Expenses` (máx. 30). En español: `Tabsy: gastos compartidos`.
- **Descripción breve** (máx. 80):
  - ES: `Gastos compartidos con amigos, pareja o viajes. Quién pagó, quién debe y cuánto.`
  - EN: `Split expenses with friends, partners and trips. See who paid and who owes.`
- **Descripción completa** (ES):
  > Tabsy anota los gastos de tu grupo y te dice quién le debe a quién, con el mínimo de pagos para quedar a mano.
  >
  > • Sin registrarte: poné tu nombre y empezá.
  > • Invitá con un link: cada uno carga gastos desde su celular.
  > • Historial de cada cambio: quién agregó, editó o borró qué, y cuándo.
  > • Reparto en partes iguales, por partes, por importes o por porcentaje, y varios pagadores.
  > • Saldos a hoy y gastos a futuro, estadísticas por categoría y por mes.
  > • Grupos "solo yo" para tus propios gastos.
  > • Funciona sin conexión y se sincroniza al volver.
  > • Exportá a CSV. En 6 idiomas.
  >
  > Sin publicidad. Tabsy no mueve dinero: solo lleva las cuentas.
- **Categoría**: Finanzas. **Email de contacto**: el tuyo. **Política de privacidad**: `https://gabriellimardo.github.io/tabsy/privacidad.html` (repo público `GabrielLimardo/tabsy`, contacto nimbolabs.apps@gmail.com).
- **Gráficos**: ícono 512×512 (`public/icon-512.png`), gráfico destacado 1024×500 y 2–8 capturas del teléfono (faltan: se sacan cuando pruebes la app a mano).

### Contenido de la app

| Sección | Respuesta |
|---|---|
| Acceso a la app | No hace falta login especial (se entra con un nombre). |
| Anuncios | No contiene anuncios. |
| Clasificación de contenido | Cuestionario IARC: utilidad/productividad, sin violencia, sin compras, los usuarios **sí** interactúan (comparten grupos). Sale "Para todos" / PEGI 3. |
| Público objetivo | 18+ (evita las reglas de apps para niños). |
| Funciones financieras | Declarar que **no** ofrece servicios financieros (no presta, no paga, no mueve dinero): solo lleva un registro. |
| Apps de salud | No. |
| Borrado de cuenta | Sí, en la app (Perfil → Borrar mi cuenta). URL para pedirlo sin la app: `https://gabriellimardo.github.io/tabsy/privacidad.html#borrar`. |

### Seguridad de los datos

| Pregunta | Respuesta |
|---|---|
| ¿Recopila datos? | Sí. |
| ¿Cifrados en tránsito? | Sí (HTTPS de Firebase). |
| ¿El usuario puede pedir que se borren? | Sí. |
| Información personal → **Nombre** | Recopilado, obligatorio, funcionalidad de la app. |
| Información personal → **Dirección de email** | Recopilado, **opcional** (solo con Google), funcionalidad de la app / gestión de la cuenta. |
| Información personal → **ID de usuario** | Recopilado, obligatorio, funcionalidad de la app. |
| Información financiera → **Otra información financiera** | Recopilado (los gastos que carga el usuario), obligatorio, funcionalidad. |
| Actividad en la app → **Otro contenido generado por el usuario** | Recopilado (títulos y notas), funcionalidad. |
| ¿Se comparte con terceros? | No (Firebase es proveedor de servicios, no cuenta como "compartir"). |

## 5. Antes de subir: probar a mano

Nada de esto se probó todavía en el teléfono:
- Entrar sin cuenta en el APK con Firebase configurado, crear grupo, invitar con el link a otro teléfono, entrar con él.
- Borrar la cuenta (en un grupo compartido y en uno "solo yo").
- Exportar una copia de seguridad en un dispositivo y restaurarla en otro.
- El AAB release (R8 puede romper algo que el debug no muestra): instalarlo con `bundletool` o subirlo a prueba interna y abrirlo.
- Ícono, splash, barra de estado, compartir, exportar CSV, idioma, márgenes.
