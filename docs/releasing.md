# Publicar tu propia copia de Tabsy

Pasos para levantar Tabsy con **tu** proyecto de Firebase y, si quieres, compilar un APK/AAB firmado.
Nada de esto usa el proyecto de Tabsy: cada copia necesita el suyo.

## 1. Firebase (una vez)

1. <https://console.firebase.google.com> → **Crear proyecto**.
2. **Authentication → Sign-in method**: activa **Anónimo**.
   - ⚠️ No actives la "limpieza automática de cuentas anónimas" (solo aparece con Identity Platform): borraría a quienes no abren la app en 30 días.
3. **Firestore Database → Crear base de datos** en modo producción y en la región que prefieras (no se puede cambiar después).
4. **Configuración del proyecto → Tus apps → Web**: copia los valores a `.env.local` (parte de `.env.example`) y añade
   `VITE_PUBLIC_URL=https://<tu-proyecto>.web.app/` (sin esto, los links de invitación del APK apuntan a `https://localhost`).
5. Publica reglas y web:
   ```bash
   npx firebase login
   npx firebase use --add
   npm run build
   npx firebase deploy
   ```
6. Recomendado antes de abrirlo a otras personas:
   - **App Check** (Firebase → App Check) para que solo tu app use tu base.
   - **Restringe la API key** en Google Cloud Console (referrer de tu dominio y, para Android, paquete + huella SHA).
   - **Alerta de presupuesto** (Google Cloud → Facturación → Presupuestos). Avisa, no corta el gasto.

## 2. Clave de subida (solo si compilas el AAB/APK firmado)

En Windows: `scripts\crear-keystore.cmd` (usa `keytool`). Te pide las contraseñas; después completa `android/keystore.properties`
(parte de `android/keystore.properties.example`). **Ni el `.jks` ni `keystore.properties` van nunca al repositorio** (están en `.gitignore`).
Guarda una copia del `.jks` y de las contraseñas en un lugar seguro.

## 3. Compilar

```bash
npm test
npm run test:rules   # reglas de Firestore en el emulador (necesita Java 21)
npm run aab          # AAB firmado (scripts de Windows; en Linux/macOS usa ./android/gradlew bundleRelease)
npm run apk:release  # APK firmado
```

El AAB queda en `android/app/build/outputs/bundle/release/app-release.aab`. En cada entrega nueva sube `versionCode` en `android/app/build.gradle`.
El `applicationId` (`app.tabsy`) es el de la app publicada: **si publicas tu propia versión, cámbialo** (y el paquete Java de `MainActivity`).

## 4. Avisos push (opcional)

Ver [`push-worker/README.md`](../push-worker/README.md). Hace falta tu propio `google-services.json` en `android/app/` (no se versiona).

## 5. Google Play (opcional)

Los textos de la ficha de la app oficial están en [`play-listing.md`](play-listing.md). La política de privacidad de la web es `public/privacy.html`.
