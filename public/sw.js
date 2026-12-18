self.addEventListener('push', e => {
  const d = e.data.json();
  e.waitUntil(self.registration.showNotification(d.titolo, {
    body: d.corpo, icon: 'icona-192.png', tag: 'msg-' + d.da, renotify: true,
    vibrate: [600, 200, 600, 200, 600], data: { da: d.da } // vibrate: solo Android
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const da = e.notification.data.da;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
    if (lista[0]) { lista[0].postMessage({ chat: da }); return lista[0].focus(); }
    return clients.openWindow('/?chat=' + encodeURIComponent(da));
  }));
});
