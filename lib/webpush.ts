import { generateRequestDetails } from 'web-push'
import { q } from './db'
import { appUrl } from './env'
import { vapidKeys } from './keys'

// نقبل خدمات المتصفحات المعروفة فقط، حتى لا يُستغل الخادم لإرسال طلبات لعناوين عشوائية
// jmt17.google.com: عنوان قوقل الثاني، تستخدمه بعض نسخ كروم
const HOSTS = [/^fcm\.googleapis\.com$/, /^jmt\d{1,4}\.google\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/]

export function validEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && !u.port && HOSTS.some((h) => h.test(u.hostname))
  } catch { return false }
}

type Payload = { title: string; body: string; url: string; tag: string; done?: string }
type Sub = { endpoint: string; p256dh: string; auth: string; mine: number }
/** خدمة التنبيهات تحتفظ بالرسالة يومًا كاملًا: الجوال المغلق أو بلا إنترنت تصله عند عودته */
const TTL = 24 * 3600

/** يرسل لاشتراك واحد ويرجع رمز خدمة التنبيهات (201 نجاح)، أو نص الخطأ إن لم يصل الطلب أصلًا */
async function send(s: Sub, payload: Payload): Promise<number | string> {
  try {
    const r = await generateRequestDetails(
      { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
      { TTL, urgency: 'high', vapidDetails: { subject: appUrl(), ...vapidKeys() } })
    const headers = new Headers(r.headers as Record<string, string>)
    headers.delete('content-length')
    const res = await fetch(r.endpoint, {
      method: 'POST', headers, body: new Uint8Array(r.body as Buffer), signal: AbortSignal.timeout(8000),
    })
    // 404 و410: الاشتراك انتهى. 403: مفتاح الخادم تغيّر بعد الاشتراك. في الحالتين لا فائدة من بقائه
    if (res.status === 404 || res.status === 410 || res.status === 403) await q(`delete from ${s.mine ? 'customer_subs' : 'push_subs'} where endpoint = ?1`, [s.endpoint])
    if (!res.ok) console.error('web push failed', res.status)
    return res.status
  } catch (e) {
    console.error('web push error', (e as Error).message)
    return (e as Error).message || 'error'
  }
}

export async function pushWeb(cardId: string, payload: Payload) {
  // «السماح» مرة واحدة يصلح لكل المحلات: اشتراكات كل بطاقات هذا الجوال، وما فعّله من صفحة «رمزي»
  const subs = await q<Sub>(
    `select endpoint, p256dh, auth, 0 as mine from push_subs where card_id in (select x.id from cards x where x.device_id = (select device_id from cards where id = ?1))
     union select endpoint, p256dh, auth, 1 from customer_subs where device_id = (select device_id from cards where id = ?1) limit 8`, [cardId])
  return Promise.all(subs.map((s) => send(s, payload)))
}

/** تنبيه تجريبي لكل اشتراكات هذا الجوال: يرجع نتيجة كل اشتراك ليعرف العميل هل تصله التنبيهات */
export async function pushDevice(deviceId: string, payload: Payload) {
  const subs = await q<Sub>(
    `select endpoint, p256dh, auth, 1 as mine from customer_subs where device_id = ?1
     union select p.endpoint, p.p256dh, p.auth, 0 from push_subs p join cards c on c.id = p.card_id where c.device_id = ?1 limit 8`, [deviceId])
  return Promise.all(subs.map((s) => send(s, payload)))
}

/** سبب رفض الاشتراك بكلمات تفيد في التشخيص: اسم الخدمة فقط، لا الرابط السري */
export function refused(endpoint: unknown) {
  let host = 'بلا عنوان'
  try { host = new URL(String(endpoint)).hostname.slice(0, 80) } catch { /* ليس رابطًا */ }
  return validEndpoint(endpoint) ? 'مفاتيح الاشتراك غير صالحة.' : `خدمة تنبيهات غير معروفة: ${host}`
}

/** مفاتيح اشتراك المتصفح: مفتاح عام 65 بايت وسر 16 بايت */
export function validKeys(p256dh: string, auth: string) {
  const len = (v: string) => { try { return Buffer.from(v, 'base64url').length } catch { return 0 } }
  return /^[\w-]+=*$/.test(p256dh) && /^[\w-]+=*$/.test(auth) && len(p256dh) === 65 && len(auth) === 16
}
