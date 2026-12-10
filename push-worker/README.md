# tabsy-push — avisos push gratis

Worker de Cloudflare (plan gratis: 100.000 pedidos/día, sin tarjeta) que manda las notificaciones de Tabsy.

Cómo funciona:

1. La app, después de guardar un cambio en un grupo, hace `POST /notify` con el ID token de Firebase del usuario.
2. El worker verifica el token y lee el grupo y el evento en Firestore. Confirma que quien avisa es miembro y autor del
   evento, y que el evento es reciente.
3. Busca `pushTokens/{uid}` de los demás miembros y manda el aviso por FCM HTTP v1, en el idioma de cada uno.
4. Borra los tokens que FCM da por muertos.

El cliente no puede mandar texto propio: el aviso se arma con lo que hay en Firestore.

## Lo que tienes que hacer tú (una sola vez)

### 1. App Android en Firebase

1. En Firebase console → Configuración del proyecto → Tus apps → Agregar app Android.
2. En "Nombre del paquete" poné el `appId` de `capacitor.config.ts`.
3. Descargá `google-services.json` y copialo a `android/app/google-services.json`. No se sube a git.

Sin ese archivo la app compila igual, pero los avisos quedan apagados.

### 2. Cuenta de servicio para el worker

1. En Google Cloud console (mismo proyecto `tabsy-2b313`) → IAM → Cuentas de servicio → Crear.
2. Ponele de nombre, por ejemplo, `tabsy-push`.
3. Dale estos roles:
   - **Cloud Datastore User**, para leer grupos y tokens.
   - **Firebase Cloud Messaging API Admin**, o "Firebase Cloud Messaging Admin" según cómo lo muestre la consola.
4. En la cuenta → Claves → Agregar clave → JSON. Guardalo fuera del repo.

### 3. Desplegar el worker

```powershell
cd push-worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put SA_EMAIL
npx wrangler secret put SA_PRIVATE_KEY
```

- `npx wrangler login` abre el navegador para crear la cuenta de Cloudflare o entrar a la tuya.
- En `SA_EMAIL` pegá el `client_email` del JSON.
- En `SA_PRIVATE_KEY` pegá el `private_key` del JSON, tal cual, con los `\n` incluidos.

`deploy` te muestra la URL, por ejemplo `https://tabsy-push.<tu-subdominio>.workers.dev`.

### 4. Conectar la app

Agregá la URL del worker en `.env.local`:

```
VITE_PUSH_URL=https://tabsy-push.<tu-subdominio>.workers.dev
```

Después volvé a armar la app (`npm run build` y `npm run apk`). En Perfil aparece el interruptor 🔔 Avisos.

Si la versión web corre en un dominio propio, agregalo en `wrangler.toml`: `ALLOWED_ORIGINS = "https://tu-dominio.com"`.

### 5. Reglas de Firestore

```powershell
npx firebase deploy --only firestore:rules
```

Este paso suma la colección `pushTokens`.

## Desarrollo

- Tests: `npm test` desde la raíz. Corre `push-worker/src/*.test.ts` junto con el resto.
- Tipos: `npx tsc -p push-worker`.
- Logs en vivo: `npx wrangler tail`.
