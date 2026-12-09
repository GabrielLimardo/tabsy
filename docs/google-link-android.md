# Vincular con Google en el APK (conservando el UID anónimo)

## Cómo funciona
- `@capacitor-firebase/authentication` con `skipNativeAuth: true` abre el selector nativo de Google y solo devuelve un `idToken`. No inicia sesión en Firebase por su cuenta.
- `FirebaseRepo` convierte el token en credencial (`GoogleAuthProvider.credential`) y la usa con el SDK web:
  - `linkGoogle` → `linkWithCredential` (el UID anónimo se conserva, los grupos siguen siendo tuyos).
  - `signIn` sin nombre → `signInWithCredential`.
  - `deleteAccount` (reautenticación) → `reauthenticateWithCredential`.
  - `signOut` también cierra la sesión nativa de Google.
- Si la cuenta de Google ya está en uso (`auth/credential-already-in-use`) no se inicia sesión sola: se avisa, porque se perderían los grupos de la cuenta anónima.
- La web sigue usando popup/redirect como antes. No cambian reglas de Firestore, índices ni Hosting.

## Pendiente de tu parte (configuración)
1. Firebase Console → proyecto `tabsy-2b313` → añadir app Android `app.tabsy` con las huellas **SHA-1 y SHA-256** de: keystore debug, clave de subida (`tabsy-upload.jks`) y firma de app de Play (Play Console → Integridad de la app).
2. Activar el proveedor Google en Authentication (ya activo para la web).
3. Descargar `google-services.json` y dejarlo en `android/app/` (está en `.gitignore`). Debe incluir un cliente OAuth tipo web (`client_type: 3`); es de donde sale `default_web_client_id`.
4. `npm run build:android` y generar el APK.

## Antes de instalar
- **No desinstales el APK de desarrollo** (perderías el UID anónimo). Instala encima, con la misma firma.
- Perfil → Exportar copia de seguridad antes de vincular.

## Notas técnicas
- No existe versión 9.x del plugin; la última es 8.7.0 (peer `@capacitor/core >=8`, `firebase ^12.6` opcional). Se instaló con `--legacy-peer-deps` porque el proyecto usa `firebase` 13. Con `skipNativeAuth` el código web del plugin no se usa en el APK. Hay que confirmar a mano que compila y arranca con Capacitor 9.
- `android/variables.gradle` define `rgcfaIncludeGoogle = true` (si no, las librerías de Google quedan `compileOnly` y falla en ejecución).
- Sin `google-services.json` el APK compila pero el login nativo de Google no funciona.
