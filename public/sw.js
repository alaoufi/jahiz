self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {}
  // الصفحة المفتوحة تُوقَظ فورًا لترنّ، والإشعار يظهر بصوت النظام واهتزاز طويل ويبقى حتى يُلمس
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((list) => list.forEach((c) => c.postMessage({ type: 'ring' }))))
  e.waitUntil(self.registration.showNotification(d.title || 'طلبك جاهز', {
    body: d.body, tag: d.tag, renotify: !!d.tag, requireInteraction: true, silent: false,
    icon: '/icon-192.png', badge: '/icon-192.png', timestamp: Date.now(),
    dir: 'rtl', lang: 'ar', vibrate: [600, 200, 600, 200, 600, 200, 1000], data: { url: d.url || '/', done: d.done },
    // زر «تم الاستلام» داخل الإشعار نفسه (المتصفحات التي لا تدعم الأزرار تفتح الصفحة وفيها الزر)
    actions: d.done ? [{ action: 'received', title: 'تم الاستلام' }] : [],
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { url, done } = e.notification.data
  if (e.action === 'received' && done) {
    // نفس الموقع، فيُرسل ملف تعريف الجوال معه. إن فشل نفتح صفحة الطلب ليؤكد منها
    e.waitUntil(fetch(done, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)) })
      .catch(() => self.clients.openWindow(url)))
    return
  }
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    const open = list.find((c) => c.url === url)
    return open ? open.focus() : self.clients.openWindow(url)
  }))
})
