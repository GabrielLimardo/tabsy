## Qué cambia y por qué

<!-- Un PR, un tema. Enlaza el issue si existe: Closes #123 -->

## Cómo se ha comprobado

- [ ] `npm run typecheck` y `npm test` en verde
- [ ] `npm run test:rules` si toca reglas o la capa de datos
- [ ] Probado en móvil y escritorio (si hay cambios visuales; adjunta capturas)

## Revisión de seguridad y datos

- [ ] No incluye secretos, `.env`, keystores ni `google-services.json`
- [ ] No cambia estructuras de Firestore, o es compatible con los datos existentes y actualiza `firestore.rules` y sus tests
- [ ] Sin dependencias nuevas (o están justificadas arriba)
- [ ] Textos nuevos traducidos en `src/i18n/dict.ts`
