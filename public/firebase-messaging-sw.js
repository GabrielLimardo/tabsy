/* Service worker de los avisos push de la web (Chrome, Firefox, Safari en iPhone con la PWA instalada).
 * No usa el SDK de Firebase: el Worker de avisos manda un mensaje solo con `data` y acá se arma la notificación.
 * Corre en su propio scope (/firebase-cloud-messaging-push-scope), aparte del service worker de la PWA. */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    return;
  }
  // FCM web entrega { data: {...} }; por si llegara con `notification`, también se entiende.
  const d = payload.data || {};
  const n = payload.notification || {};
  const title = d.title || n.title || 'Tabsy';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || n.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      // Mismo tag por grupo: varios avisos del mismo grupo se reemplazan en vez de amontonarse.
      tag: d.groupId || 'tabsy',
      data: { url: d.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (wins) => {
      // Si Tabsy ya está abierta, la usa y la lleva al grupo; si no, abre una ventana.
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
          if ('navigate' in w) await w.navigate(url).catch(() => {});
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
