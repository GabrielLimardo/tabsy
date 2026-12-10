# Tabsy · Ficha de Google Play

Textos e imágenes para copiar en Play Console. Paquete: `app.tabsy`. Desarrollador: **Nimbo Labs**.

## Textos

**Nombre (máx. 30):** `Tabsy: gastos compartidos` · en inglés: `Tabsy: Split Group Expenses`

**Descripción breve (máx. 80):**
- ES: `Gastos compartidos con amigos, pareja o viajes. Quién pagó, quién debe y cuánto.`
- EN: `Split expenses with friends, partners and trips. See who paid and who owes.`

**Descripción completa (ES):**

```
Tabsy anota los gastos de tu grupo y te dice quién le debe a quién, con el mínimo de pagos para quedar a mano.

• Sin registrarte: poné tu nombre y empezá.
• Invitá con un link: cada uno carga gastos desde su celular.
• Historial de cada cambio: quién agregó, editó o borró qué, y cuándo.
• Reparto en partes iguales, por partes, por importes o por porcentaje, y varios pagadores.
• Saldos a hoy y gastos a futuro, estadísticas por categoría y por mes.
• Grupos "solo yo" para tus propios gastos.
• Funciona sin conexión y se sincroniza al volver.
• Exportá a CSV. En 6 idiomas.

Sin publicidad. Tabsy no mueve dinero: solo lleva las cuentas.
```

**Descripción completa (EN):**

```
Tabsy keeps track of your group's expenses and tells you who owes whom, with the fewest payments to settle up.

• No sign-up: enter your name and start.
• Invite with a link: everyone adds expenses from their own phone.
• Full history: who added, edited or deleted what, and when.
• Split equally, by shares, by amounts or by percentage, with several payers.
• Balances as of today and future expenses, stats by category and month.
• "Just me" groups for your own spending.
• Works offline and syncs when you're back.
• Export to CSV. In 6 languages.

No ads. Tabsy doesn't move money: it just keeps the accounts.
```

**Categoría:** Finanzas · **Etiquetas:** gastos compartidos, dividir cuentas, viajes, compañeros de piso

## Enlaces

- **Política de privacidad:** https://gabriellimardo.github.io/tabsy/privacidad.html
- **Borrar la cuenta y los datos (sin la app):** https://gabriellimardo.github.io/tabsy/privacidad.html#borrar
- **Sitio web:** https://gabriellimardo.github.io/tabsy/
- **Email de contacto:** nimbolabs.apps@gmail.com

## Imágenes

| Qué | Archivo |
|---|---|
| Ícono 512 × 512 | [img/icono-512.png](img/icono-512.png) |
| Gráfico destacado 1024 × 500 | [img/grafico-destacado.png](img/grafico-destacado.png) |
| Capturas del teléfono (2–8, vertical) | Ver `site/img/telefonos/` |

Capturas sugeridas: inicio con saldos, un grupo con gastos, nuevo gasto con reparto, liquidación "para quedar a mano",
historial de cambios y estadísticas. Sin datos reales de nadie: usar un grupo de ejemplo.

## Contenido de la app (respuestas sugeridas)

| Formulario | Respuesta |
|---|---|
| Acceso a la app | Todo disponible sin restricciones (se entra con un nombre, sin usuario ni contraseña). |
| Anuncios | No contiene anuncios. |
| Clasificación de contenido | Utilidad/productividad. Sin violencia, sexo, drogas ni apuestas. Los usuarios **sí** interactúan (comparten grupos). |
| Público objetivo | 18 años o más. |
| Funciones financieras | No ofrece servicios financieros: solo registra gastos, no presta, no paga ni mueve dinero. |
| Apps de salud | No. |
| Borrado de cuenta | En la app: Perfil → Borrar mi cuenta. URL: la de "Borrar la cuenta" de arriba. |

## Seguridad de los datos

| Dato | Recopilado | Obligatorio | Para qué |
|---|---|---|---|
| Nombre | Sí | Sí | Funcionalidad de la app |
| ID de usuario (UID anónimo de Firebase) | Sí | Sí | Funcionalidad de la app |
| Otra información financiera (gastos que carga el usuario) | Sí | Sí | Funcionalidad de la app |
| Otro contenido generado por el usuario (títulos, notas) | Sí | No | Funcionalidad de la app |
| Fotos (comprobantes que adjunta el usuario) | Sí | No | Funcionalidad de la app |
| ID de dispositivo u otros (token de notificaciones FCM, en la app o en el navegador) | Sí | No (solo si activa avisos) | Funcionalidad de la app |
| Interacciones en la app (solo si activa Estadísticas en Perfil) | Sí | No | Analítica |
| Registros de fallos y diagnósticos (solo si activa Informes de fallos en Perfil; error técnico sin contenido ni identificadores) | Sí | No | Análisis / Funcionalidad de la app |

No se recopila email (ya no hay inicio de sesión con Google). Si el build de producción no lleva `VITE_FIREBASE_MEASUREMENT_ID`,
quita la última fila y la opción "Estadísticas" de Perfil.

- Cifrado en tránsito: **sí**. El usuario puede pedir que se borren: **sí**.
- Compartido con terceros: **no** (Google Firebase es proveedor de servicios).
