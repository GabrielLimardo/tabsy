# Contribuir a Tabsy

¡Gracias por querer ayudar! Tabsy es software libre ([AGPL-3.0](LICENSE)) y toda opinión, revisión o cambio es bienvenido.

## Formas de participar

- **Opinar o proponer una idea**: abre un *issue* con la plantilla «Idea o mejora».
- **Reportar un fallo**: plantilla «Fallo». Indica dispositivo, versión (Perfil → pie) y los pasos. Si es una vulnerabilidad, **no** abras un issue público: lee [SECURITY.md](SECURITY.md).
- **Revisar código**: comenta en los *pull requests* abiertos; las revisiones críticas y concretas son lo más útil.
- **Traducir o corregir textos**: los textos están en `src/i18n/dict.ts` (clave en español → en, it, fr, de, pt).
- **Enviar un cambio**: haz un fork, crea una rama, abre un PR pequeño y centrado en una sola cosa.

Antes de empezar algo grande, abre un issue para comentarlo: ahorra trabajo a todos.

## Entorno

```bash
npm ci
npm run dev          # http://localhost:5173 (modo local sin Firebase)
npm run typecheck    # tipos (app y push-worker)
npm test             # tests unitarios
npm run test:rules   # reglas de Firestore (emulador, necesita Java 21)
```

Para probar contra la nube necesitas **tu propio proyecto de Firebase** ([docs/releasing.md](docs/releasing.md)). Nunca uses ni pidas credenciales del proyecto oficial.

## Reglas del proyecto

- **Arquitectura por capas**: `domain` (reglas puras, sin Firebase) · `data` (repositorios) · `app` (coordinación) · `screens` y `ui` (vista). No mezcles capas.
- **Firestore**: no acepta `undefined`; para borrar un campo usa `deleteField()` con `patchOps()`. No confundas `members`, `memberUids` y `links` (ver README).
- **Cambios en datos o reglas**: cualquier cambio de estructura debe ser compatible con los datos que ya existen y actualizar `firestore.rules` **y** sus tests (`rules-tests/`). Explícalo en el PR.
- **TypeScript estricto**: sin `any`, ignores ni conversiones forzadas para esquivar errores.
- **Textos**: todo texto visible pasa por `t('…')` y debe tener su traducción en `dict.ts` (un test lo comprueba).
- **UI**: respeta el estilo actual, funciona en móvil y escritorio, con estados de carga, vacío y error. Cuida el contraste y la accesibilidad.
- **Sin dependencias nuevas** sin justificarlo en el PR. Esta app es ligera a propósito.
- **Sin secretos**: nada de claves, `.env`, keystores ni `google-services.json` en commits (el `.gitignore` los excluye; revisa tu diff).

## Pull requests

1. `npm run typecheck && npm test` en verde (y `npm run test:rules` si tocas reglas o la capa de datos).
2. Describe **qué** cambia y **por qué**; añade capturas si hay cambios visuales.
3. Un PR, un tema. Los refactors aparte.
4. Al enviar tu contribución aceptas que se publique bajo la licencia AGPL-3.0 del proyecto.

El despliegue (Firebase Hosting, reglas, APK) lo hace la persona mantenedora; los PR no despliegan nada.

## Convivencia

Sé amable y razona las críticas. No se toleran insultos, acoso ni discriminación; el mantenedor puede moderar o cerrar hilos y bloquear a quien no lo cumpla. Dudas o incidencias: nimbolabs.apps@gmail.com.
