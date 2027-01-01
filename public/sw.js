self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
/** تنبيه الجاهزية لا يضيع: إن أبعده العميل وطلبه ما زال ينتظره، يعود بعد قليل. ثلاث مرات كحد أقصى */
async function bringBack(n) {
  const d = n.data || {}
  if (!d.done || (d.back || 0) >= 3) return false
  await new Promise((r) => setTimeout(r, 8000))
  const res = await fetch(d.done.replace(/\/received$/, ''), { credentials: 'include', cache: 'no-store' }).catch(() => null)
  if (!res || !res.ok || (await res.json()).status !== 'ready') return false
  await self.registration.showNotification(n.title, {
    body: n.body, tag: n.tag, renotify: true, requireInteraction: true, icon: '/icon-192.png', badge: '/icon-192.png',
    dir: 'rtl', lang: 'ar', vibrate: [600, 200, 600], data: { ...d, back: (d.back || 0) + 1 },
    actions: [{ action: 'received', title: 'تم الاستلام' }],
  })
  return true
}
self.addEventListener('notificationclose', (e) => e.waitUntil(bringBack(e.notification)))
// المتصفح بدّل الاشتراك من نفسه: نجدّده في الخادم دون أن يفتح العميل شيئًا
self.addEventListener('pushsubscriptionchange', (e) => e.waitUntil((async () => {
  const key = e.oldSubscription && e.oldSubscription.options.applicationServerKey
  const sub = e.newSubscription || (key && await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
  if (sub) await fetch('/api/me/push', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub) })
})()))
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
