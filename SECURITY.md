# Política de seguridad

## Reportar una vulnerabilidad

Si encuentras un fallo de seguridad (por ejemplo, saltarte las reglas de Firestore, ver datos de grupos ajenos o suplantar a otra cuenta),
**no abras un issue público**. Escribe a **nimbolabs.apps@gmail.com** con asunto «Seguridad Tabsy» e incluye:

- qué ocurre y qué impacto tiene,
- pasos para reproducirlo (idealmente contra el emulador o tu propia copia, nunca contra datos de otras personas),
- versión o commit.

Respondemos en unos días y te avisamos cuando esté corregido. Agradecemos el reporte responsable y, si quieres, te mencionamos en la corrección.

## Alcance

- Código de este repositorio, `firestore.rules` y el Worker de `push-worker/`.
- La app publicada (web `tabsy-2b313.web.app` y APK oficial). **No** hagas pruebas que degraden el servicio, ni automatizadas masivas, ni accedas a datos de otras personas.

## Qué es público por diseño

- Los valores `VITE_FIREBASE_*` (API key web, project id) **no son secretos**: van dentro de cualquier app web. La protección real son las reglas de Firestore.
- Las huellas SHA-256 de `public/.well-known/assetlinks.json`.

Los secretos de verdad (keystore de firma, cuenta de servicio del Worker, `google-services.json`) **no están ni estarán** en el repositorio. Si crees ver alguno, repórtalo igual.

## Limitaciones conocidas

Están documentadas en el README (sección «Pendientes conocidos»), por ejemplo el hueco de `ownVoteOnly()` en las reglas.
