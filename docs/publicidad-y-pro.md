# Publicidad y Tabsy Pro

Todo está preparado en `src/app/monetization.tsx`, pero **apagado**: hoy la app no muestra anuncios ni cobra nada.

## Dónde va la publicidad

| Lugar | Tipo | Por qué ahí |
|---|---|---|
| Inicio (lista de grupos), al pie | Banner | Pantalla de consulta, no interrumpe |
| Pestaña Estadísticas, al pie | Banner | Se mira con calma, no se carga nada ahí |
| Al terminar un viaje (`maybeInterstitial('trip-finished')`) | Pantalla completa | Como mucho una vez por viaje cerrado |

**Nunca** en: el formulario de gasto, el detalle, Actividad, Saldos ni al escanear un ticket.
Quien tiene Pro no ve ninguno (`adsVisible(pro)`).

## Probar dónde quedan

En `.env.local` (o `.env.android` para el APK):

```
VITE_ADS=preview
```

Aparecen recuadros punteados "Publicidad · Quitar anuncios" en los lugares de arriba, y un aviso al terminar un viaje.
Sin la variable (o `off`) no se ve nada.

## Encender anuncios reales (falta, decisión de Gabo)

1. Crear la cuenta de AdMob y la app "Tabsy" (Android). Anotar el App ID y los IDs de bloque (banner e intersticial).
2. `npm i @capacitor-community/admob` y `npx cap sync android`; poner el App ID en `AndroidManifest.xml`
   (`com.google.android.gms.ads.APPLICATION_ID`).
3. En `AdSlot` y `maybeInterstitial`, con `ADS_MODE === 'on'`, llamar al plugin (banner abajo / intersticial).
   Mientras tanto, `on` se comporta como `off`.
4. Consentimiento en Europa (UMP de Google): el plugin lo trae (`AdMob.requestConsentInfo` / `showConsentForm`).
5. **Play Console**: en "Contenido de la app" marcar que tiene anuncios y actualizar **Seguridad de los datos**
   (el SDK de anuncios recopila el ID de publicidad). Política de privacidad: agregar la sección de anuncios.
6. En la web (PWA) no hay AdMob: ahí no se muestran anuncios (o AdSense, aparte).

## Tabsy Pro (pago único)

- Pantalla: `#/pro` (`src/screens/Pro.tsx`), con acceso desde Perfil y desde "Quitar anuncios".
- Qué incluye: `PRO_FEATURES` (hoy solo "Sin publicidad"). Al sumar algo, agregar su texto en español
  y su traducción en `src/i18n/dict.ts` (y en `EXTRA` del test de i18n, porque se muestra con `t(f)`).
- Precio: `PRO_PRICE` (`null` = botón "Próximamente", deshabilitado).
- Estado: `isPro()` / `setPro()`; hoy se guarda en el dispositivo (`tabsy:pro`).

Para cobrar de verdad (falta):

1. Play Console → Monetizar → Productos → **Producto integrado** `tabsy_pro` (no consumible).
2. Plugin de compras (p. ej. `@capgo/native-purchases`): comprar `tabsy_pro`, y al confirmarse `setPro(true)`.
   Al abrir la app, "restaurar compras" para quien reinstala o cambia de teléfono.
3. Si Pro tiene que valer en la web o en otro teléfono con la misma cuenta, guardar la compra verificada
   en Firestore (`users/{uid}.pro`), con regla para que el cliente no se lo pueda escribir solo.
