/** طلب JSON يرمي رسالة عربية مفهومة عند الفشل */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
export async function api<T = any>(url: string, data?: unknown, keepalive = false): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, data === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive,
    })
  } catch { throw new ApiError('لا يوجد اتصال بالإنترنت.', 0) }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(out.error ?? 'حدث خطأ، حاول مرة أخرى.', res.status)
  return out
}

/** الآيفون داخل سفاري (لا من أيقونة الشاشة الرئيسية ولا من تطبيق رِنّ): أبل تمنع التنبيهات هنا */
export const iosSafari = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !/RinnApp/.test(navigator.userAgent)
  && !(matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

const b64 = (v: string) => Uint8Array.from(atob(v.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
/** اشتراك تنبيهات المتصفح بمفتاح الخادم الحالي. اشتراك قديم بمفتاح آخر يُستبدل، وإلا يرفض المتصفح الاشتراك الجديد بصمت.
 *  يرجع null إن كان المتصفح لا يدعم التنبيهات أو لم يُسمح بها. ask=false لا يطلب الإذن (للتجديد الصامت) */
export async function subscribePush(vapid: string, ask = true) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null
  const allowed = Notification.permission === 'granted' || (ask && (await Notification.requestPermission()) === 'granted')
  if (!allowed) return null
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  const want = b64(vapid)
  let sub = await reg.pushManager.getSubscription()
  const had = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null
  if (sub && (!had || had.length !== want.length || had.some((x, i) => x !== want[i]))) { await sub.unsubscribe(); sub = null }
  // خدمة التنبيهات قد لا ترد (شبكة ضعيفة): لا نعلّق الصفحة بانتظارها
  const join = () => Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want }),
    new Promise<never>((_, no) => setTimeout(() => no(new Error('push timeout')), 15000))])
  sub ??= await join().catch(async () => { await new Promise((r) => setTimeout(r, 1500)); return join() })
  return sub.toJSON()
}
